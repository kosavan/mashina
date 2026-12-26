"""A local heartbeat does not send anything. Only admins may retry failed backups."""

from datetime import datetime, timezone
import time

from fastapi.testclient import TestClient

from backend.backup import restore_backup
from backend.notification_delivery import dispatch
from backend.scheduled_backup import BackupSchedule, ScheduledBackups, schedule_status
from backend.tests.test_access import account


def test_dispatch_time_excludes_previews_paused_runs_and_old_installations(client, tmp_path):
    endpoint = "/api/v1/notifications"
    store = client.app.state.store

    def timestamp():
        return client.get(endpoint).json()["last_dispatch_at"]

    now = int(time.time()) - 120
    dispatch(store, now=now)
    assert timestamp() is None
    dispatch(store, now=now, send=True)
    assert timestamp() == now
    marker = tmp_path / ".notification-dispatch-success"
    assert marker.read_bytes() == b""
    dispatch(store, now=now + 5)
    assert timestamp() == now
    restore_backup(store, client.get("/api/v1/backup").content)
    dispatch(store, now=now + 10, send=True)
    assert int(marker.stat().st_mtime) == now
    with store.transaction() as c:
        c.exec_driver_sql("UPDATE notification_identity SET paused=0")
    from backend.notifications import last_dispatch

    assert last_dispatch(store) is None
    dispatch(store, send=True, now=int(time.time()) + 5)
    assert last_dispatch(store) > now


def test_next_backup_rolls_to_tomorrow_only_after_attempt(client):
    service = ScheduledBackups(client.app.state.store)
    at = datetime(2026, 12, 31, 4, tzinfo=timezone.utc)
    assert schedule_status(service.read(), at)["next_run_at"] is None
    data = service.configure(BackupSchedule(enabled=True, hour_utc=4))
    assert not schedule_status(data, at.replace(hour=3))["due"]
    assert schedule_status(data, at)["due"]
    service.tick(at)
    status = schedule_status(service.read(), at)
    assert not status["due"]
    assert status["next_run_at"] == "2027-01-01T04:00:00+00:00"
    assert "next_run_at" not in service.read()


def test_backup_retry_checks_role_is_single_use_and_retains_previous_copy(client, monkeypatch):
    endpoint = "/api/v1/admin/backup-schedule"
    retry = endpoint + "/retry"
    other, _ = account(client, "backup-reader")
    service = ScheduledBackups(client.app.state.store)
    service.configure(BackupSchedule(enabled=True, hour_utc=0, keep=3))
    service.tick(datetime(2024, 1, 1, tzinfo=timezone.utc))
    first = service.read()["last_verified"]
    calls = []

    def fail(*args, **kwargs):
        calls.append(True)
        raise OSError("private filesystem error")

    with monkeypatch.context() as patch:
        patch.setattr("backend.scheduled_backup.save_backup", fail)
        service.tick(datetime(2024, 1, 2, tzinfo=timezone.utc))
        failed = client.get(endpoint).json()["last_run"]
        body = {"failed_at": failed["finished_at"]}
        assert TestClient(client.app).post(retry, json=body).status_code == 401
        assert other.post(retry, json=body).status_code == 403
        assert client.post(retry, json={**body, "directory": "other"}).status_code == 422
        assert len(calls) == 1
        attempted = client.post(retry, json=body)
        attempted.raise_for_status()
        assert "filesystem" not in attempted.text
        assert attempted.json()["last_verified"] == first
        assert not attempted.json()["last_run"]["verified"]
        assert len(calls) == 2
        assert client.post(retry, json=body).json()["last_run"] == attempted.json()["last_run"]
        assert len(calls) == 2
    body = {"failed_at": attempted.json()["last_run"]["finished_at"]}
    verified = client.post(retry, json=body).json()
    assert verified["last_run"]["verified"]
    assert verified["last_verified"] == verified["last_run"]
    assert client.post(retry, json=body).json() == verified
