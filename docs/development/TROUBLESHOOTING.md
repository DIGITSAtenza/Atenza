# Troubleshooting

## Setup

| Problem | Fix |
|---|---|
| `npm.ps1 cannot be loaded` / script disabled | Use `npm.cmd` and `npx.cmd` on Windows. |
| `node` version errors | Install the latest Node.js 22 release (at least 22.23.4). Check with `node --version`. |
| `npm.cmd ci` fails | Confirm the Node.js version above, then retry `npm.cmd ci`. |
| App loads but login fails | Check `frontend/.env.local` has correct `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. |
| Local API calls fail | Start backend (`npm.cmd run dev` in `backend`) and set `VITE_API_BASE=http://localhost:8787`. |

## Git

| Problem | Fix |
|---|---|
| `git merge --ff-only origin/staging` fails | Your branch diverged. Ask lead before manual merge/rebase. |
| Accidentally edited on wrong branch | Do not commit yet; stash or move changes with lead guidance. |
| Push rejected | You may be on protected `main`/`staging` or behind remote. Push your developer/docs branch and open a PR. |

## Attendance / scanning

| Problem | Fix |
|---|---|
| Camera does not start | Allow camera permission, use HTTPS/localhost, close other camera apps. |
| Scan says duplicate | The same student/session/event/date was already recorded. Check recent scans/reviews. |
| Scan queued/offline | Expected when offline. Keep data, reconnect as same account, replay from Offline/Scan flow. |
| Queued scans won't replay | Confirm same browser/device, same officer account, same organization, and online status. |
| Wrong session recorded | Session is selected before scan; verify AM/PM time-in/time-out and event date (Philippine time). |

## Finance

| Problem | Fix |
|---|---|
| `/finance` says disabled | `VITE_FINANCE_FOUNDATIONS` is off in that environment. Use staging config or `/finance/test` sample desk. |
| Finance actions fail on staging | Migration `028_finance_ledger.sql` may not be applied, or your role lacks permission. |
| Balance looks wrong | Check pending vs verified amounts separately; pending collections do not mean cleared. |

## When asking for help

Post in the issue: what you tried, exact error text, branch/commit, and synthetic reproduction steps. Do not post secrets or real student data.
