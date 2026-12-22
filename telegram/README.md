# MASHINA for Telegram

English · [Russian](README.ru.md)

Open the Volvo XC60 and Porsche 911 garage without signing up. The Mini App uses
the [MASHINA](https://github.com/kosavan/mashina) interface and a fictional
dataset. It runs on [Telegram Serverless](https://core.telegram.org/bots/serverless)
without Python, Proxmox or access to a MASHINA installation.

**Use test data only.** Telegram verifies the caller. The bot stores changes and
preferences in its own KV store under the verified Telegram user ID. Each account
has its own garage. Reset removes the saved changes and keeps a revision number
to prevent stale writes. The demo accepts up to 60 KiB of changes per account,
subject to Telegram's 64 KB limit on the encoded value. Outside Telegram the
preview is temporary. Reloading discards edits.

Explore history, fill-ups, expenses, maintenance, tires, reminders, body damage,
budgets and interactive analytics. File uploads, imports, receipt recognition,
account sharing and server reports require the full installation. The app starts
with Telegram's language and theme. Use the top bar to switch either preference.
Fullscreen requires Mini Apps API 8.0 or later. Sharing sends a link to the demo
bot without any of your records.

## Publish the ready-made build

Use Node.js 22.15+ and a **dedicated, initially empty bot**. A full push replaces
the bot's modules and hosted files and configures its webhook. Keep the last
working archive before each update. Run these commands in the extracted folder
containing `tgcloud.jsonc`, `tgcloud/`, `tests/` and `dist/index.html`.

```sh
npm ci --ignore-scripts
npm test
npx tgcloud login
npx tgcloud fetch
npx tgcloud status
npx tgcloud diff
```

In [BotFather](https://t.me/BotFather), enable Serverless on the demo bot. Use
**Serverless → CLI Access → Access token** at the interactive login prompt.
This token is separate from the Bot API token. Keep it out of chat, Git, logs and
archives. The CLI manages `.tgcloud/` locally. An existing `TGCLOUD_TOKEN`
environment variable takes precedence over the saved login.

Check the target and proposed changes. Expect the garage endpoint, message
handler, shared bot helper and static files. Stop on unexpected deletions or
conflicts. After CI passes for the exact source of the build, publish with

```sh
npx tgcloud push
npx tgcloud status
npx tgcloud webhook
```

No schema migration is required. Set the HTTPS URL printed by `push` as the bot's
[Main Mini App](https://core.telegram.org/bots/webapps#launching-the-main-mini-app)
in BotFather. The bot discovers its own name. Open it with `/start` or share
`https://t.me/<bot_username>?startapp`.

## Verify and roll back

Check that the webhook is in sync. Add a fill-up, edit its price and check the
analytics after reopening Telegram. Open the shared link with a second account.
Confirm it has a fresh garage. Reset the first account and verify the second is
unchanged. Check both languages, themes, fullscreen and the GitHub and install links.

To roll back, unpack the previous **compatible** archive in a clean folder and
repeat the publish steps for the same demo bot. Review the diff before pushing.
Deploying code leaves KV records in place. If the saved format changed, restore
compatibility before deploying older code. `tgcloud reset` only changes local files.
Never use `--force` to resolve a conflict.

## Rebuild from the repository

From the repository root, install the two locked dependency sets and build
`telegram/dist/`. The standalone archive already contains this output.

```sh
npm --prefix frontend ci
npm --prefix telegram ci --ignore-scripts
npm --prefix frontend test
npm --prefix telegram test
npm --prefix telegram run build
npm --prefix frontend run test:telegram
```

The browser tests require Playwright Chromium and WebKit. Install them once with
`npx playwright install chromium webkit` in `frontend/`. To inspect the temporary preview,
run `npm --prefix frontend run preview:telegram` from the repository root.
Publish from `telegram/` using the steps above. The CLI uploads the current
contents of `dist/` as-is.

When the upstream demo changes, run `uv run --frozen python -m tools.telegram_seed`
from the repository root. This development tool uses a temporary synthetic store.
Review the changed fixture and stable IDs against existing saved changes, run
`uv run --frozen python -m tools.telegram_seed --check`, then rebuild and retest.

Run `python tools/package_telegram.py` at the repository root to verify the build
and create a deployable ZIP under `dist/`. CI provides the same ZIP in the
`mashina-telegram` artifact. The archive includes deployment files, handler tests,
the license and instructions. Keep webhook command output private.
