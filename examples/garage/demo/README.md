# A car wash saved offline

[Watch the 20-second recording](mashina-offline.mp4) · [Offline history](02b-offline-history.png) · [Synced history](03-synced.png) · [Test observations](checks.json)

On 24 December 2026, an automated Playwright test ran [MASHINA 1.22.1](https://github.com/kosavan/mashina/tree/c8f6960a041fc62aefeca6d83eb2304c4641c765) on a local server with a fresh fictional garage. Chromium 156 used a 480 × 1080 mobile viewport. The recording is silent and omits the initial setup.

1. Choose English and **Explore the demo garage**. Let the service worker finish loading, then reload online.
2. Take the browser offline. Choose **Add record → Expense** and save [Offline car wash for RUB 777.77](01-expense.png).
3. [Reload while offline](02-offline-reload.png) and open **History**. The expense appears with **On this device**.
4. Reconnect with the page open. Check **All saved**, reload and select the sync badge again. [The record](04-details.png) should still appear only once.

A separate test client read the same demo session through `GET /api/v1/state` while the page was offline. The counts include both cars. The History screenshot filters the list to the Volvo.

| Checkpoint | Server events | Exact description matches | Stored amount in kopecks |
|---|---:|---:|---:|
| Before entry | 64 | 0 | — |
| After offline reload | 64 | 0 | — |
| After reconnect | 65 | 1 | 77,777 |
| After online reload and another sync | 65 | 1 | 77,777 |

The released [outbox regression](https://github.com/kosavan/mashina/blob/v1.22.1/frontend/tests/app.spec.ts#L173) and [English mobile regression](https://github.com/kosavan/mashina/blob/v1.22.1/frontend/tests/localization.spec.ts#L64) passed separately. The recorded test uses an English description and checks the server count at four stages. This run covers a browser reload with the page reopened online for sync. It does not test a physical phone, background sync or attachments.

## Desktop gallery

[Garage](product-hunt-garage.png) · [Analytics](product-hunt-analytics.png)

Both 1270 × 760 screenshots come from a separate English demo session before the test expense was added. All vehicle records are fictional.
