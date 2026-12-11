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

## To do

- [x] Set `ADMIN_PASS`: `cd worker && npx wrangler secret put ADMIN_PASS`
- [ ] Log in as `semaj` and test all three tabs on desktop and phone
