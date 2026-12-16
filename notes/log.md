# naomiland: dev log

> Programming changes only, newest at the bottom. Public file: no passwords, no personal content.

## 2026-12-10: initial build and backend setup

- Initial code: commit `a037079`, "naomiland: letters, promises doc, facetime planner".
  Stack: GitHub Pages (frontend) + Cloudflare Worker + D1 (API and data).
- Installed worker dependencies (`npm install`).
- Cloudflare login: the browser login fails in a Codespace ("localhost not found").
  Fix: `npx wrangler login --device`.
- Created D1 database `naomiland` (id `d6768d22-8d93-4911-ba9a-cf52e696ce67`, region ENAM),
  added the id to `worker/wrangler.toml`, and loaded `schema.sql` (5 tables).
- Deployed Worker `naomiland-api` to https://naomiland-api.semajjohnson.workers.dev
- Set secrets `NAOMI_PASS` and `SESSION_SECRET`.
- Tested the live API: the reader login works and a wrong password is rejected.
- Commit `31319ea`, "add D1 database id".
- Enabling GitHub Pages through the API returned a 403 (token lacks permission), so it
  has to be done in the repo settings.

## 2026-12-11: rename and seed content

- Renamed the second tab "our promises" → "my process & promises" (window title
  `my_process_and_promises.doc`), and updated `schema.sql` and the README. Commit `3511588`.
- Loaded the first version of the process doc and the first letter directly into D1
  with `wrangler d1 execute --remote`.
- Gotcha: a line starting with `- ` in a letter renders as a bullet, so sign letters `— Semaj`.
- Added `notes/context.md` and `notes/log.md`.

## 2026-12-11: login tagline

- Changed the login page tagline to "a process journal & digital reminder of my commitment to you."

## 2026-12-11: Pages deploy fix

- Problem: pushes from the Codespace didn't trigger GitHub Pages rebuilds (the site was stuck on `31319ea`).
- Fix: added `.github/workflows/pages.yml`, which deploys on every push to `main` and
  can also be run by hand from the Actions tab. It publishes only `index.html`, `app.js`,
  `styles.css` and `robots.txt`, so `notes/` and `worker/` aren't served on the site.
- Verified the new tagline is live and `/notes/context.md` returns a 404.

## 2026-12-12: feedback box

- New **feedback** tab (4th tab).
  - Naomi sends notes; per note she chooses whether Semaj can reply (can toggle later) and can delete her notes.
  - Semaj marks notes read/unread anytime; Naomi sees "✓ read by semaj <time>".
  - Replies: thread on a note, only while Naomi has replies on (enforced by the API).
  - Feedback requests: Semaj asks a question; Naomi taps "answer this" and her note is linked
    to it, and the request is marked answered.
  - Semaj rating: 5 animated pixel glasses of milk (pour, slosh, bubbles; tap the top glass again
    to empty it). Naomi chooses private/shared. When private, the API returns `glasses: null` to
    Semaj, so the number never reaches his browser.
  - Notifications: badge on the tab (Semaj: unread notes, Naomi: open requests) plus a pop-up
    window. The page checks `/feedback/summary` every 60s and when the tab regains focus. The
    "already notified" id is stored per browser in localStorage (`nl_fb_seen_<who>`).
- DB: new tables `feedback`, `feedback_replies`, `feedback_requests`, `rating` (added to
  `schema.sql`; re-running `npm run db:init` is safe because everything is `IF NOT EXISTS` / `OR IGNORE`).
- API: `GET /feedback`, `GET /feedback/summary`, `POST /feedback`, `DELETE /feedback/:id`,
  `PUT /feedback/:id/read`, `PUT /feedback/:id/allow-reply`, `POST /feedback/:id/replies`,
  `DELETE /feedback-replies/:id`, `POST|DELETE /feedback-requests[/:id]`, `PUT /rating`.
- Layout: under 1180px wide the tabs move to their own row; on phones they're a 2×2 grid.
- Tested locally (wrangler dev + local D1): 18 API checks for permissions and privacy, plus
  headless-Chromium screenshots for both users on desktop and phone.
- Gotcha: `pkill -f <pattern>` inside a bash command can kill that same shell. Kill by PID instead.

## 2026-12-16: feedback request pop-up fix

- Bug: Naomi got the "semaj is asking for your feedback" pop-up every time she opened the site.
  Which pop-ups she had seen was stored only in localStorage, which her browser kept
  wiping (private tabs and in-app browsers do this).
- Fix: tracked on the server instead. New columns `feedback_requests.seen_at` and `dismissed_at`.
  - Pop-up: shows only for requests with `seen_at` NULL, then `PUT /feedback-requests/seen`
    sets it, so each request pops up once on any device.
  - Clear: a **clear** button on the pop-up (`PUT /feedback-requests/all/dismiss`) and on each
    request card (`PUT /feedback-requests/:id/dismiss`). Cleared requests leave the badge but stay
    on her page, still answerable.
  - `/feedback/summary` for Naomi now returns `{ openRequests, unseen }`: the badge counts
    unanswered, uncleared requests, and the pop-up shows when `unseen > 0`.
  - Semaj sees each request's status: waiting / naomi has seen it / naomi cleared it / answered ✓.
- Migration run on the live DB: `ALTER TABLE feedback_requests ADD COLUMN seen_at TEXT;` and
  `... ADD COLUMN dismissed_at TEXT;` (`schema.sql` has them for fresh installs). Marked the
  one existing request as seen so it won't pop up again.
- Semaj's pop-up (new feedback) still uses localStorage; marking notes read clears his badge.

## To do

- [x] Set `ADMIN_PASS`: `cd worker && npx wrangler secret put ADMIN_PASS`
- [x] Log in as `semaj` and test all three tabs on desktop and phone
