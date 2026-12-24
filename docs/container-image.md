# Install the pre-built Docker image

[Russian](container-image.ru.md) · [Install without Docker](standalone.md)

MASHINA is distributed through GitHub Container Registry for `linux/amd64` and `linux/arm64`. Install Docker Engine with Compose on Linux or Docker Desktop with Linux containers on macOS or Windows. Use a specific published release version.

## Set up the first owner in a NAS or container dashboard

1. Select `ghcr.io/kosavan/mashina:1.23.0`. Mount a **dedicated, local, persistent** directory at `/app/data`. Use the default user `10001:10001` or set the runtime user to your own non-root UID and GID. Give that user ownership of the directory and its contents. The service sets private permissions. For a pre-owned empty Docker named volume, use `volume-nocopy` to preserve its owner on first mount. Bind mounts do not need this option. Use a writable temporary filesystem at `/tmp` if the root filesystem is read-only.
2. In the dashboard, set **MASHINA_BOOTSTRAP_TOKEN** to a unique random code from your password manager. Use 32 random letters and digits, or 16–256 printable characters without leading or trailing spaces. Treat the dashboard, environment and exported settings as private. Never reuse an account password here.
3. Start the container. Use HTTPS through a trusted proxy for network access. Set `MASHINA_ORIGIN` to the exact browser origin, including any nonstandard port, and `MASHINA_SECURE_COOKIES=1` for HTTPS. Open the web interface, choose a language, enter your username, a **different** password of at least 12 characters and the setup code. Submit once to open your garage.
4. Sign out and check that you can sign in with just the username and password. Remove the code and recreate the container with the **same data mount** where the platform allows. A configured code cannot add or reset an account on an initialized database. Use a fresh code for each new installation.

Without a valid code, the browser shows setup instructions. Fix the setting, recreate the container with the same mount and retry. The local `bootstrap` file and interactive `create-admin` command remain available as alternatives. An explicit nonempty installer code takes precedence over the file. If an existing installation unexpectedly asks for setup, **stop and verify the data mount**.

The image listens on port 8000 by default. In host networking, choose a free port by setting the **container** variable `MASHINA_PORT` (1024–65535). The image health check follows it. A platform can issue its own HTTP GET to `/api/v1/health` on that port. With bridge networking, map the host port to the listening port. In the supplied Compose files, `MASHINA_PORT` in `.env` continues to select only the host port.

## Install with Docker Compose

1. Download [compose.registry.yml](https://github.com/kosavan/mashina/releases/download/v1.23.0/compose.registry.yml) from the [release](https://github.com/kosavan/mashina/releases/tag/v1.23.0) into a dedicated installation directory. Create a file named `.env` there and add the line below. See [.env.example](https://github.com/kosavan/mashina/blob/v1.23.0/.env.example) for optional settings.

   ```dotenv
   MASHINA_IMAGE=ghcr.io/kosavan/mashina:1.23.0
   ```

   For a fresh install, also set `MASHINA_BOOTSTRAP_TOKEN` in the private `.env` as described above. Skip the code on upgrades.

2. Create `data` alongside the Compose file. On Docker Desktop, use a directory outside synchronized folders or network drives. The `chown` command below prepares the new data mount for the non-root service.
3. From that directory, run:

   ```sh
   docker compose -f compose.registry.yml pull
   docker compose -f compose.registry.yml run --rm --no-deps --user 0:0 --cap-add CHOWN --entrypoint sh mashina -c 'chown 10001:10001 /app/data'
   docker compose -f compose.registry.yml up -d --no-build
   ```

Open `http://localhost:8000` and create the owner as above. Remove the code from `.env` and repeat the `up` command. Open `/api/v1/health` on the same address to verify the version and schema. Compose restarts the service in the background whenever the Docker engine is running. On a desktop, configure Docker Desktop to start at sign-in if you want automatic startup. For remote access, follow the [HTTPS instructions](self-hosting.md).

## Update and rollback

1. Synchronize all devices. Follow the [backup procedure](updating.md) to stop the current service, create a complete backup with the current runtime and retain the current image. Copy the backup and old `.env` to a safe location. Remember the Compose project name (including `-p` or `COMPOSE_PROJECT_NAME` if used).
2. Keep using the same project, directory, `./data` mount and browser origin. Place the new `compose.registry.yml` beside the old installation’s Compose file and set `MASHINA_IMAGE` in `.env` to the new version. Run the `pull` and `up` commands above. Use the existing account.
3. Check `/api/v1/health`, sign in and verify records and attachments. Reopen each browser/PWA online and verify any pending entries sync.
4. For rollback, stop the new service and retain a separate backup of any new entries. Restore the matching pre-update archive using the previous image and the [rollback procedure](updating.md). Use the old Compose file for a previous source-built installation, or point the previous registry Compose file’s `MASHINA_IMAGE` to the retained previous image. Start that version using the same project and data mount.
