# Income Target Tracker v2.4

Mobile-first, offline-capable Progressive Web App (PWA). All amounts are whole Hungarian forints (HUF). No server, third-party libraries, API keys, or account required.

## Install on your phone

1. Extract the ZIP. Keep every file together, including `.nojekyll`.
2. Create a GitHub repository, e.g. `income-tracker`, or use your existing one. For free GitHub Pages on a personal free account, use a public repository. Upload the contents of the extracted folder to the repository root, not inside a nested folder. Do not upload personal JSON or CSV backups.
3. In repository Settings > Pages, select Deploy from a branch, `main`, `/(root)`, and save.
4. Open the published HTTPS address in Chrome on Android. Use Chrome's Install app or Add to Home screen menu, or the app's Install button if offered.
5. After a successful online load and service worker installation, the app is designed to work offline.

To update from v1, first export your JSON backup. Replace the old repository files with v2 files and open the same URL on the same device/browser profile. Reload again if an older cached version is shown. The active v1 goal is migrated automatically; older archived periods are preserved separately in the JSON backup and listed in Goals. Alternatively, import a v1 backup from Settings. For net-income migration, negative-income days remain visible but cannot subtract money already allocated, and earnings above the goal remain unallocated. Existing v1 data is not deleted by migration.

## Daily use

- Add each goal separately with name, amount, inclusive start date, deadline, priority and optional early-finish buffer. Add up to 200 goals including archived goals; each goal can span up to 731 calendar days and the combined pending planning horizon is limited to 10 years.
- Set gross or net income basis before the first daily entry. Net available income is floored at zero when expenses exceed gross earnings; losses remain visible in the net-income statistics. The mode cannot change after recording begins.
- Enter each day's gross income, expenses, hours and optional note once. Review the proposed distribution and edit allocations if desired. Completed daily targets and planned per-goal allocations stay frozen; editing actuals changes only the edited day's allocation and recalculates pending targets. Record income for today or any earlier unrecorded date using Schedule. Missing past days are excluded from remaining earning days; entering actual past earnings later reduces the outstanding balances. No future income entries are permitted.
- The Schedule tab shows daily planned allocations, actuals, variances, and rest-day controls. Weekend weights and rest days affect all pending goals. Goal-specific buffers reserve days before the legal/user-entered deadline.
- Pause or archive goals to exclude them from new automatic planning. Resume/restore them when needed. Archived records remain available. Edit a goal's amount or deadline; its amount cannot fall below funds already allocated. Goal deadline edits can change the displayed on-time status.
- If a goal misses its deadline, it is flagged. Late funding is possible through manual allocation and recorded as late completion. If a goal has no planned workdays left, the planner warns instead of assigning an impossible target.
- Extra earnings are allocated to eligible goals up to their balances. Excess funds are recorded as unallocated income and are not automatically carried into a new goal. To use a previous surplus, edit the relevant recorded day's allocation (the goal must be eligible for that date). No earnings can fund two goals simultaneously.

- Delete an individual goal in Goals. Previously earned money stays recorded and its former allocations become unallocated; saved total daily targets remain unchanged. Delete an income entry in Schedule to reverse its allocations and reopen the date. Other saved entries and targets are preserved. Re-record deleted dates using the date field in Schedule. Both actions require confirmation; export a backup before permanent deletion.

The dashboard's Current daily target is based on today or the next unrecorded date after today, never an old missing date. New goals default to that date. Recording any income including zero, editing or deleting a record, and changing goals immediately recalculates the live plan, remaining workdays, balances, progress and forecasts. Today's saved target is separately visible. Past dates may be entered via Schedule without altering other saved targets.

## Allocation strategies

The daily target is the sum of each active goal's independent daily saving requirement: remaining balance divided by remaining eligible workdays (weighted for weekends and rest days). Each goal's daily share is rounded up to whole HUF and capped at its remaining balance. Goals are funded simultaneously, not sequentially. Start dates, deadlines and early completion buffers are respected. This is a feasibility plan, not an income guarantee. Past unrecorded days are not counted as remaining workdays and no earnings are assumed for them. Goals with future start dates are included only from their start date; the goal cards show their next scheduled contribution.

Choose how actual income is distributed in Settings:

- **Smart (default):** split a shortfall proportionally across the day's goal shares; when all shares are met, allocate surplus by earliest effective deadline.
- **Nearest deadline:** prioritize earliest effective deadline first.
- **Balanced:** allocate proportionally to remaining goal balances, respecting funding caps.
- **Custom priority:** fund priority 1 first, followed by higher numbers, then deadlines.
- **Manual:** change proposed allocation amounts before saving; unallocated funds are allowed, double counting and overfunding are rejected.

Example: 240,000 Ft in 30 days, 80,000 Ft in 40 days and 100,000 Ft in 50 days, all starting together with no rest days, equal weights and no buffers. The initial combined daily target is 12,000 Ft (8,000 + 2,000 + 2,000). Each goal is funded concurrently; the target falls as goals are completed. Logging less or more than planned automatically adjusts pending targets.

## Data and limitations

Dashboard includes goal progress, combined daily targets, next deadline, cumulative planned vs allocated progress, income and net hourly earnings, surplus/deficit and forecast. The chart compares cumulative saved/adaptive targets, not a permanently fixed original baseline. The comfortable target threshold and current-pace warnings are estimates. No cloud synchronization, real bank transactions, push reminders or automatic background recording. Data is saved locally in the browser; it is not encrypted by the app. Download regular JSON backups. CSV exports are for analysis, not restoration.

## Development and testing

Run `python3 -m http.server 8000` from this folder, then open `http://localhost:8000` on your laptop. Direct file opening does not support service workers. Use HTTPS for installation on a phone.

Run `node test-model.js` for 34 automated calculation and migration tests. `node --check app.js` and `node --check model.js` verify syntax. Browser installation and offline functionality have not been independently verified in this environment (browser navigation is blocked by policy); test on the hosted site before relying on it.
