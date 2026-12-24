"""Local-only administration; never prints passwords or bootstrap secrets."""

from contextlib import ExitStack
from datetime import datetime
import getpass
import json
import os
from pathlib import Path
import secrets
import uuid
from backend.storage import Store
from backend.backup import save_backup, restore_backup
from backend.cli_locale import cli_parser, error_message, message


def main():
    parser, commands, options = cli_parser("admin_help")
    commands.add_argument(
        "command",
        choices=[
            "bootstrap",
            "create-admin",
            "backup",
            "restore",
            "notification-keys",
            "notification-resume",
            "notifications-dispatch",
        ],
    )
    options.add_argument("--data", default=os.getenv("MASHINA_DATA", "data"))
    options.add_argument("--file")
    options.add_argument("--backup-dir", default="backups")
    options.add_argument("--keep", type=int, default=int(os.getenv("MASHINA_BACKUP_KEEP", "7")))
    options.add_argument("--send", action="store_true", help=message("send"))
    options.add_argument("--receive-links", action="store_true", help=message("links"))
    args = parser.parse_args()
    if args.receive_links and (not args.send or args.command != "notifications-dispatch"):
        parser.error(message("need_send"))
    stack = ExitStack()
    if args.command == "notifications-dispatch":
        from backend.notifications import notification_guard

        try:
            stack.enter_context(notification_guard(args.data))
        except ValueError as exc:
            parser.error(error_message(exc))
    store = Store(args.data)
    try:
        if args.command in {"bootstrap", "create-admin"}:
            if store.query("SELECT id FROM users"):
                parser.error(message("exists"))
            if args.command == "bootstrap":
                target = store.path / ".bootstrap-token"
                target.write_text(secrets.token_urlsafe(32))
                target.chmod(0o600)
                print(message("token", path=target.resolve()))
            else:
                from backend.app import HASHER

                username = input(message("username") + " ").strip()
                password = getpass.getpass(message("password") + " ")
                if not 3 <= len(username) <= 64 or not 12 <= len(password) <= 256:
                    parser.error(message("credentials_invalid"))
                if password != getpass.getpass(message("confirm") + " "):
                    parser.error(message("different"))
                with store.transaction() as c:
                    c.exec_driver_sql("BEGIN IMMEDIATE")
                    if c.exec_driver_sql("SELECT id FROM users LIMIT 1").first():
                        parser.error(message("exists"))
                    c.exec_driver_sql(
                        "INSERT INTO users(id,username,password_hash,is_admin) VALUES(?,?,?,1)",
                        (str(uuid.uuid4()), username, HASHER.hash(password)),
                    )
                (store.path / ".bootstrap-token").unlink(missing_ok=True)
                print(message("created"))
        elif args.command == "backup":
            if args.keep < 1:
                parser.error(message("keep"))
            directory = Path(args.backup_dir)
            directory.mkdir(parents=True, exist_ok=True)
            target = directory / f"mashina-{datetime.now():%Y%m%d-%H%M%S-%f}.zip"
            save_backup(store, target)
            target.chmod(0o600)
            for old in sorted(directory.glob("mashina-*.zip"), reverse=True)[args.keep :]:
                old.unlink()
            print(message("backup", path=target.resolve()))
        elif args.command == "notification-keys":
            from backend.notifications import initialize_identity

            initialize_identity(store)
            print(message("push"))
        elif args.command == "notification-resume":
            with store.transaction() as c:
                c.exec_driver_sql("UPDATE notification_identity SET paused=0")
            print(message("resume"))
        elif args.command == "notifications-dispatch":
            from backend.notification_delivery import dispatch, receive_telegram_links

            linked = receive_telegram_links(store) if args.receive_links else 0
            print(
                json.dumps(
                    {"linked": linked, "dry_run": not args.send, **dispatch(store, send=args.send)}
                )
            )
        else:
            if not args.file:
                parser.error(message("restore_required"))
            restore_backup(store, Path(args.file))
            print(message("restored"))
    except ValueError as exc:
        parser.error(error_message(exc))
    finally:
        store.close()
        stack.close()


if __name__ == "__main__":
    main()
