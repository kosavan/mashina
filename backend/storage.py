"""SQLAlchemy 2 Core storage, serialized WAL transactions and mutation receipts."""

from contextlib import contextmanager, nullcontext
from datetime import datetime, timedelta
import hashlib
import json
import os
from pathlib import Path
import sqlite3
from threading import RLock
import uuid

from alembic import command
from alembic.config import Config
from alembic.runtime.migration import MigrationContext
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, event as sa_event
from sqlalchemy.pool import StaticPool

from backend.domain import (
    CONSUMPTION_UNITS,
    DISTANCE_UNITS,
    VOLUME_UNITS,
    currency,
    normalize_vehicle,
    normalize_event,
    normalize_reminder,
    current_odometer,
    reminder_status,
    text,
    iso,
    integer,
)
from backend.output_locale import LOCALES
from backend.renewal_schedule import latest_renewal, project_renewal, renewal_cycle, validate_schedule

TABLES = {
    "vehicle": "vehicles",
    "event": "events",
    "category": "categories",
    "reminder": "reminders",
    "tire_set": "tire_sets",
    "budget": "budgets",
    "recurring_cost": "recurring_costs",
    "body_damage": "body_damages",
}


class Conflict(ValueError):
    pass


class Denied(ValueError):
    pass


def dumps(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def uid(value):
    try:
        return str(uuid.UUID(str(value)))
    except ValueError:
        raise ValueError("Некорректный идентификатор") from None


def row_data(row):
    result = json.loads(row["data"])
    result.update(id=row["id"], version=row["version"], deleted=bool(row["deleted"]))
    if "vehicle_id" in row:
        result["vehicle_id"] = row["vehicle_id"]
    if "created_by" in row:
        result["created_by"] = row["created_by"]
    return result


class Store:
    def __init__(self, path):
        self.path = Path(path)
        self.path.mkdir(parents=True, exist_ok=True)
        self.uploads = self.path / "uploads"
        self.uploads.mkdir(exist_ok=True)
        if os.name != "nt":
            self.path.chmod(0o700)
            self.uploads.chmod(0o700)
        self.lock = RLock()
        if os.getenv("MASHINA_PRODUCTION") == "1" and sqlite3.sqlite_version_info < (3, 51, 3):
            raise RuntimeError("Production WAL requires SQLite 3.51.3+; rebuild the provided image")
        self.engine = create_engine(
            f"sqlite:///{(self.path / 'mashina.db').as_posix()}",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )

        @sa_event.listens_for(self.engine, "connect")
        def configure(conn, _):
            if os.name != "nt":
                (self.path / "mashina.db").chmod(0o600)
            conn.execute("PRAGMA foreign_keys=ON")
            conn.execute("PRAGMA busy_timeout=5000")
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA synchronous=FULL")

        try:
            self.migrate()
        except Exception:
            self.engine.dispose()
            raise

    def migrate(self):
        with self.lock, self.engine.connect() as connection:
            cfg = Config()
            cfg.set_main_option("script_location", str(Path(__file__).parent / "migrations"))
            scripts = ScriptDirectory.from_config(cfg)
            current = MigrationContext.configure(connection).get_current_heads()
            known = {revision.revision for revision in scripts.walk_revisions()}
            if len(current) > 1 or any(revision not in known for revision in current):
                raise RuntimeError(
                    "Database schema is newer or unsupported. Use a matching release; do not downgrade the database."
                )
            tables = {
                r[0]
                for r in connection.exec_driver_sql(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                )
            }
            if not current and tables - {"alembic_version"}:
                raise RuntimeError(
                    "Unversioned existing database refused. Preserve it and restore a verified backup."
                )
            connection.commit()
            if current and set(current) != set(scripts.get_heads()):
                from backend.backup import save_backup

                directory = self.path / "upgrades"
                directory.mkdir(mode=0o700, exist_ok=True)
                snapshot = (
                    directory / f"before-{'-'.join(current)}-{datetime.now():%Y%m%d-%H%M%S-%f}.zip"
                )
                save_backup(self, snapshot)
                snapshot.chmod(0o600)
                for old in sorted(directory.glob("before-*.zip"), reverse=True)[3:]:
                    old.unlink(missing_ok=True)
            cfg.attributes["connection"] = connection
            with connection.begin():
                command.upgrade(cfg, "head")

    @contextmanager
    def transaction(self):
        with self.lock, self.engine.begin() as c:
            yield c

    def query(self, sql, params=()):
        with self.lock, self.engine.connect() as c:
            return [dict(row) for row in c.exec_driver_sql(sql, params).mappings()]

    def owned(self, c, table, record_id, owner):
        row = (
            c.exec_driver_sql(
                f"SELECT * FROM {table} WHERE id=? AND owner_id=?", (record_id, owner)
            )
            .mappings()
            .first()
        )
        if row is None:
            raise Denied("Запись недоступна")
        return dict(row)

    def state(self, owner):
        with self.lock:
            return self._state(owner)

    def _state(self, owner):
        from backend.access import vehicle_access

        result = {}
        with self.transaction() as c:
            cars = [
                dict(r)
                for r in c.exec_driver_sql(
                    "SELECT * FROM vehicles WHERE owner_id=? OR id IN (SELECT vehicle_id FROM vehicle_access WHERE user_id=?)",
                    (owner, owner),
                ).mappings()
            ]
            roles = {r["id"]: vehicle_access(c, r["id"], owner)[1] for r in cars}
            result["vehicles"] = [
                {
                    **row_data(r),
                    "role": roles[r["id"]],
                    "can_edit": roles[r["id"]] == "owner",
                    "is_original_owner": r["owner_id"] == owner,
                }
                for r in cars
            ]
            for vehicle in result["vehicles"]:
                if not vehicle["can_edit"] and vehicle.get("care"):
                    for group in ("warranties", "faults"):
                        for item in vehicle["care"].get(group, []):
                            item.pop("files", None)
            for table in TABLES.values():
                if table == "vehicles":
                    continue
                if table == "categories":
                    rows = c.exec_driver_sql(
                        "SELECT * FROM categories WHERE owner_id=?", (owner,)
                    ).mappings()
                else:
                    rows = c.exec_driver_sql(
                        f"SELECT * FROM {table} WHERE vehicle_id IN (SELECT id FROM vehicles WHERE owner_id=? OR id IN (SELECT vehicle_id FROM vehicle_access WHERE user_id=?))",
                        (owner, owner),
                    ).mappings()
                result[table] = []
                for raw in rows:
                    row = dict(raw)
                    role = roles.get(row.get("vehicle_id"))
                    if table in {"budgets", "recurring_costs"} and role != "owner":
                        continue
                    can_edit = (
                        table == "categories"
                        or role == "owner"
                        or (table == "events" and row["created_by"] == owner)
                    )
                    data = {**row_data(row), "can_edit": can_edit}
                    if table == "reminders" and data.get("warranty_id"):
                        from backend.care import project_warranty

                        data = project_warranty(c, data["vehicle_id"], data)
                    if table == "reminders" and data.get("renewal_schedule"):
                        data = project_renewal(
                            data, latest_renewal(c, data["vehicle_id"], data["renewal_schedule"]["type"])
                        )
                    result[table].append(data)
            result["attachments"] = []
            for car in cars:
                role = roles[car["id"]]
                cover_id = json.loads(car["data"]).get("photo_id")
                for raw in c.exec_driver_sql(
                    "SELECT * FROM attachments WHERE vehicle_id=?", (car["id"],)
                ).mappings():
                    row = dict(raw)
                    own = row["created_by"] == owner
                    if role != "owner" and not own and row["visibility"] != "shared":
                        continue
                    can_edit = role == "owner" or (own and cover_id != row["id"])
                    result["attachments"].append(
                        {
                            **json.loads(row["data"]),
                            "id": row["id"],
                            "vehicle_id": row["vehicle_id"],
                            "event_id": row["event_id"],
                            "created_by": row["created_by"],
                            "visibility": row["visibility"],
                            "can_edit": can_edit,
                            "can_share": role == "owner",
                        }
                    )
            user = c.exec_driver_sql("SELECT settings FROM users WHERE id=?", (owner,)).first()
            result["settings"] = json.loads(user[0]) if user else {}
        for v in result["vehicles"]:
            v["current_odometer"] = current_odometer(v, result["events"])
        for r in result["reminders"]:
            car = next((v for v in result["vehicles"] if v["id"] == r["vehicle_id"]), {})
            r.update(reminder_status(r, car.get("current_odometer", 0)))
        return result

    def mutate(self, owner, payload, connection=None):
        operation_id, record_id = uid(payload["operation_id"]), uid(payload["id"])
        entity, action = payload["entity"], payload["action"]
        digest = hashlib.sha256(dumps(payload).encode()).hexdigest()
        from backend.access import mutation_access, vehicle_access

        with nullcontext(connection) if connection is not None else self.transaction() as c:
            # A receipt must not bypass a revoked grant. Categories/settings remain actor-local.
            existing, resource_owner = mutation_access(
                c, owner, entity, action, record_id, payload.get("data") or {}
            )
            prior = (
                c.exec_driver_sql(
                    "SELECT * FROM receipts WHERE owner_id=? AND operation_id=?",
                    (owner, operation_id),
                )
                .mappings()
                .first()
            )
            if prior:
                if prior["payload_hash"] != digest:
                    raise Conflict("Этот идентификатор операции уже использован с другими данными")
                return json.loads(prior["response"])
            if entity == "settings":
                raw_data = dict(payload.get("data") or {})
                if "locale" in raw_data and (
                    not isinstance(raw_data["locale"], str)
                    or raw_data["locale"] not in LOCALES
                ):
                    raise ValueError("Неподдерживаемый язык интерфейса")
                if "currency" in raw_data:
                    if not isinstance(raw_data["currency"], str) or not raw_data["currency"].strip():
                        raise ValueError("Валюта: трёхбуквенный код")
                    raw_data["currency"] = currency(raw_data["currency"].strip())
                if "distance_unit" in raw_data and raw_data["distance_unit"] not in DISTANCE_UNITS:
                    raise ValueError("Неподдерживаемая единица расстояния")
                if "volume_unit" in raw_data and raw_data["volume_unit"] not in VOLUME_UNITS:
                    raise ValueError("Неподдерживаемая единица объёма топлива")
                if (
                    "consumption_unit" in raw_data
                    and raw_data["consumption_unit"] not in CONSUMPTION_UNITS
                ):
                    raise ValueError("Неподдерживаемая единица расхода топлива")
                prior_settings = c.exec_driver_sql(
                    "SELECT settings FROM users WHERE id=?", (owner,)
                ).scalar_one()
                settings = {
                    **json.loads(prior_settings),
                    **{
                        k: v
                        for k, v in raw_data.items()
                        if k
                        in {
                            "theme",
                            "locale",
                            "currency",
                            "distance_unit",
                            "volume_unit",
                            "consumption_unit",
                            "units",
                            "last_vehicle",
                            "last_category",
                        }
                    },
                }
                c.exec_driver_sql(
                    "UPDATE users SET settings=? WHERE id=?", (dumps(settings), owner)
                )
                response = {"record": settings}
            else:
                if entity not in TABLES:
                    raise ValueError("Неизвестная сущность")
                table = TABLES[entity]
                before = None
                data = dict(payload.get("data") or {})
                if action != "create":
                    before = row_data(existing)
                    if payload.get("expected_version") != existing["version"]:
                        raise Conflict(
                            "Запись изменена на другом устройстве. Выберите версию для сохранения."
                        )
                    data = {**before, **data}
                elif c.exec_driver_sql(f"SELECT id FROM {table} WHERE id=?", (record_id,)).first():
                    raise Conflict("Запись с таким идентификатором уже существует")
                version = before["version"] + 1 if before else 1
                deleted = bool(before and before.get("deleted"))
                if action == "delete":
                    if entity == "vehicle":
                        raise ValueError("Автомобиль можно архивировать, история не удаляется")
                    deleted = True
                elif action == "restore":
                    deleted = False
                elif action == "complete" and entity == "reminder":
                    from datetime import date

                    done = iso(
                        payload.get("data", {}).get("completion_date") or date.today().isoformat()
                    )[:10]
                    km = (
                        integer(payload.get("data", {}).get("completion_odometer"))
                        if data.get("repeat_km")
                        else None
                    )
                    if data.get("repeat_days") or data.get("repeat_km"):
                        if data.get("repeat_days"):
                            data["due_date"] = (
                                (datetime.fromisoformat(done) + timedelta(days=data["repeat_days"]))
                                .date()
                                .isoformat()
                            )
                        else:
                            data["due_date"] = ""
                        if data.get("repeat_km"):
                            data["due_odometer"] = km + data["repeat_km"]
                        else:
                            data["due_odometer"] = None
                        data["completed_at"] = ""
                    else:
                        data["completed_at"] = done
                    data.pop("completion_date", None)
                    data.pop("completion_odometer", None)
                elif action not in {"create", "update"}:
                    raise ValueError("Неизвестное действие")
                data.pop("current_odometer", None)
                initial = data.pop("initial_reading", None)
                if initial is not None and (entity != "vehicle" or action != "create" or not isinstance(initial, dict)):
                    raise ValueError("Проверьте начальное показание")
                if entity in {
                    "event",
                    "reminder",
                    "tire_set",
                    "budget",
                    "recurring_cost",
                    "body_damage",
                }:
                    vehicle_id = uid(data.get("vehicle_id"))
                    vehicle_access(c, vehicle_id, owner, write=entity != "event")
                    if before and vehicle_id != before["vehicle_id"]:
                        raise ValueError("Перенос записи между автомобилями не поддерживается")
                if action == "create":
                    user_settings_raw = c.exec_driver_sql(
                        "SELECT settings FROM users WHERE id=?", (owner,)
                    ).scalar()
                    user_settings = json.loads(user_settings_raw) if user_settings_raw else {}
                    default_curr = user_settings.get("currency") or "RUB"
                    if entity == "vehicle" and not data.get("currency"):
                        data["currency"] = default_curr
                    elif entity in {"event", "budget", "recurring_cost", "body_damage"} and not data.get("currency"):
                        car_raw = c.exec_driver_sql(
                            "SELECT data FROM vehicles WHERE id=?", (vehicle_id,)
                        ).scalar()
                        data["currency"] = (
                            json.loads(car_raw).get("currency") if car_raw else None
                        ) or default_curr
                    elif entity == "reminder" and not data.get("cost_currency"):
                        car_raw = c.exec_driver_sql(
                            "SELECT data FROM vehicles WHERE id=?", (vehicle_id,)
                        ).scalar()
                        data["cost_currency"] = (
                            json.loads(car_raw).get("currency") if car_raw else None
                        ) or default_curr
                if entity == "vehicle":
                    data = normalize_vehicle(data)
                    if "garage_details" in (payload.get("data") or {}):
                        from backend.garage_details import normalize_garage_details

                        data["garage_details"] = normalize_garage_details(
                            c, record_id, data["garage_details"], (before or {}).get("garage_details") or {}
                        )
                    if "care" in (payload.get("data") or {}):
                        from backend.care import normalize_care

                        data["care"] = normalize_care(c, record_id, owner, data, before or {})
                    if data.get("photo_id"):
                        image = self.owned(c, "attachments", data["photo_id"], resource_owner)
                        if not json.loads(image["data"]).get("media_type", "").startswith("image/"):
                            raise ValueError("Обложка должна быть изображением")
                        if image["vehicle_id"] != record_id:
                            raise ValueError("Фото относится к другому автомобилю")
                        c.exec_driver_sql(
                            "UPDATE attachments SET visibility='shared' WHERE id=?", (image["id"],)
                        )
                elif entity == "event":
                    from backend.service_visits import normalize_service_visit

                    visit_links = data.pop("visit_links", None)
                    data = normalize_event(data)
                    normalize_service_visit(c, record_id, owner, data, before, deleted)
                    if (
                        data.get("odometer") is not None
                        and not data.get("odometer_confirmed")
                        and not deleted
                    ):
                        self.validate_odometer(c, owner, record_id, data)
                elif entity == "body_damage":
                    from backend.body_damage import normalize_damage, validate_damage_links
                    from datetime import timezone

                    data = normalize_damage(data)
                    validate_damage_links(c, data, owner, before)
                    history = list((before or {}).get("status_history", []))
                    if not history or history[-1]["status"] != data["status"]:
                        if len(history) >= 10000:
                            raise ValueError("Достигнут предел истории статусов повреждения")
                        history.append(
                            {
                                "status": data["status"],
                                "changed_at": datetime.now(timezone.utc).isoformat(
                                    timespec="seconds"
                                ),
                                "repaired_on": data["repaired_on"],
                            }
                        )
                    data["status_history"] = history
                elif entity == "reminder":
                    if data.get("warranty_id") or (before or {}).get("warranty_id"):
                        from backend.care import project_warranty

                        if before and data.get("warranty_id") != before.get("warranty_id"):
                            raise ValueError("Проверьте гарантию")
                        data = project_warranty(c, vehicle_id, data, creating=not before)
                        if action in {"create", "restore"} and c.exec_driver_sql(
                            """SELECT 1 FROM reminders WHERE vehicle_id=? AND deleted=0
                               AND json_extract(data, '$.warranty_id')=? AND id<>? LIMIT 1""",
                            (vehicle_id, data["warranty_id"], record_id),
                        ).first():
                            raise Conflict("Напоминание уже существует")
                    submitted_cycle = data.pop("renewal_expected_cycle", None)
                    for field in ("renewal_active", "renewal_cycle", "renewal_completed_at"):
                        data.pop(field, None)
                    data.pop("renewal_completed_for", None)
                    if before and before.get("renewal_completed_for"):
                        data["renewal_completed_for"] = before["renewal_completed_for"]
                    renewal_event = validate_schedule(c, vehicle_id, record_id, data, before, action)
                    if data.get("renewal_schedule"):
                        if action == "complete":
                            cycle = renewal_cycle(renewal_event)
                            if not cycle or submitted_cycle != cycle:
                                raise Conflict("Срок продления изменился. Откройте напоминание заново.")
                            data["renewal_completed_for"] = cycle
                        else:
                            data["completed_at"] = (before or {}).get("completed_at", "")
                    from backend.visit_links import retain_history

                    data = normalize_reminder(data)
                    retain_history(data, before, action)
                elif entity in {"tire_set", "budget", "recurring_cost"}:
                    from backend.ownership import normalize_ownership

                    data = normalize_ownership(entity, data)
                else:
                    data["name"] = text(data.get("name"), maximum=80, required=True)
                    if data.get("parent_id"):
                        if data["parent_id"] == record_id:
                            raise ValueError("Категория не может быть своим родителем")
                        parent = self.owned(c, "categories", data["parent_id"], owner)
                        if json.loads(parent["data"]).get("parent_id"):
                            raise ValueError("Поддерживается один уровень подкатегорий")
                for field in (
                    "owner_id",
                    "created_by",
                    "can_edit",
                    "role",
                    "is_original_owner",
                    "can_share",
                ):
                    data.pop(field, None)
                if entity == "event":
                    data["created_by"] = existing["created_by"] if existing else owner
                data.update(id=record_id, version=version, deleted=deleted)
                if before:
                    c.exec_driver_sql(
                        f"UPDATE {table} SET data=?,version=?,deleted=? WHERE id=?",
                        (dumps(data), version, int(deleted), record_id),
                    )
                else:
                    cols = "id,owner_id,version,data,deleted"
                    args = [record_id, resource_owner, version, dumps(data), int(deleted)]
                    if entity in {
                        "event",
                        "reminder",
                        "tire_set",
                        "budget",
                        "recurring_cost",
                        "body_damage",
                    }:
                        cols += ",vehicle_id"
                        args.append(vehicle_id)
                    if entity == "event":
                        cols += ",created_by"
                        args.append(owner)
                    c.exec_driver_sql(
                        f"INSERT INTO {table} ({cols}) VALUES ({','.join('?' for _ in args)})",
                        tuple(args),
                    )
                if initial is not None:
                    # Same transaction and outer replay receipt as the new vehicle.
                    from uuid import uuid4

                    self.mutate(owner, {
                        "entity": "event", "action": "create", "id": str(uuid4()),
                        "operation_id": str(uuid4()),
                        "data": {"kind": "odometer", "vehicle_id": record_id,
                                 "occurred_at": initial.get("occurred_at"),
                                 "odometer": initial.get("odometer")},
                    }, connection=c)
                c.exec_driver_sql(
                    "INSERT INTO audit(owner_id,entity_id,action,occurred_at,before_data,after_data) VALUES(?,?,?,?,?,?)",
                    (
                        owner,
                        record_id,
                        action,
                        datetime.now().isoformat(),
                        dumps(before),
                        dumps(data),
                    ),
                )
                if entity == "event":
                    from backend.visit_links import apply_visit_links

                    apply_visit_links(c, owner, data, before, visit_links)
                if entity == "reminder" and data.get("renewal_schedule"):
                    data = project_renewal(data, renewal_event)
                response = {"record": {**data, "can_edit": True}}
            c.exec_driver_sql(
                "INSERT INTO receipts VALUES(?,?,?,?)",
                (owner, operation_id, digest, dumps(response)),
            )
            return response

    def validate_odometer(self, c, owner, record_id, data):
        from backend.access import vehicle_access

        car = row_data(vehicle_access(c, data["vehicle_id"], owner)[0])
        readings = [(car.get("purchase_date") or "0001-01-01", car.get("purchase_odometer", 0))]
        for row in c.exec_driver_sql(
            "SELECT * FROM events WHERE vehicle_id=? AND deleted=0 AND id<>?",
            (data["vehicle_id"], record_id),
        ).mappings():
            e = row_data(row)
            if e.get("odometer") is not None:
                readings.append((e["occurred_at"], e["odometer"]))
        earlier = [km for d, km in readings if d <= data["occurred_at"]]
        later = [km for d, km in readings if d > data["occurred_at"]]
        if (earlier and data["odometer"] < max(earlier)) or (
            later and data["odometer"] > min(later)
        ):
            raise ValueError(
                "Пробег нарушает хронологию. Проверьте показание и подтвердите осознанное исправление."
            )

    def close(self):
        with self.lock:
            self.engine.dispose()
