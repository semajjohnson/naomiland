# naomiland

A private site for Naomi: daily letters with comments, my process & promises doc, and a weekly FaceTime planner.

- Front end: GitHub Pages (`index.html`, `styles.css`, `app.js`)
- API: Cloudflare Worker + D1 (`worker/`, `schema.sql`)
- Passwords are Worker secrets. They never go in this repo.

## Logins

| who   | username | password                     | can do                                      |
|-------|----------|------------------------------|---------------------------------------------|
| Naomi | `naomi8` | set as `NAOMI_PASS` secret   | read, comment, mark availability, lock FaceTime |
| Semaj | `semaj`  | set as `ADMIN_PASS` secret   | everything + write letters, edit the doc    |

## First-time deploy

From the repo root:

```bash
cd worker
npm install
npx wrangler login
npx wrangler d1 create naomiland
```

Paste the printed `database_id` into `worker/wrangler.toml`, then:

```bash
npm run db:init
npx wrangler secret put NAOMI_PASS
npx wrangler secret put ADMIN_PASS
npx wrangler secret put SESSION_SECRET
npm run deploy
```

(For `SESSION_SECRET`, type any long random string.)

Check: open https://naomiland-api.semajjohnson.workers.dev, which should show `{"ok":true,"app":"naomiland"}`.

GitHub Pages: repo **Settings → Pages → Source: Deploy from a branch → `main` / root → Save**.

Site: https://semajjohnson.github.io/naomiland/

## Everyday editing (no code)

Log in as `semaj` on the site:

- **daily letters** → write in the box at the top → *post letter*. Use *edit* / *delete* on any letter.
- **my process & promises** → *edit* → type on the left, preview on the right → *save*.
- **facetime** → tap or drag over the hours you're free (it saves itself). Hearts = both free. Tap a heart's button to lock in the call.

Formatting in letters and the doc:

```
# Big title
## Section        (3 or more sections make a contents list)
### Small heading
**bold**  *italic*
- bullet
- [ ] promise not done yet
- [x] promise kept
> quote
---               (divider line)
```

## Changing the code

```bash
git pull
# edit files
git add -A && git commit -m "what changed" && git push
```

- Front-end changes (`index.html`, `styles.css`, `app.js`) go live about a minute after the push.
- Worker changes (`worker/src/index.js`): `cd worker && npm run deploy`
- Database changes: add SQL to `schema.sql`, then `cd worker && npx wrangler d1 execute naomiland --remote --command "YOUR SQL"`

## Change a password

```bash
cd worker
npx wrangler secret put NAOMI_PASS
```

## Run locally

```bash
cd worker
printf 'NAOMI_PASS=test\nADMIN_PASS=test\nSESSION_SECRET=dev\n' > .dev.vars
npm run db:init:local
npm run dev
```

Open `index.html` with Live Server. On localhost it talks to the local Worker automatically.
