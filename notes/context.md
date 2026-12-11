# naomiland: context

> This file is committed to a PUBLIC repo and served by GitHub Pages.
> Never put passwords or anything personal here. Personal content belongs on the site, behind the login.

## What this is

A private website from Semaj to his girlfriend Naomi. Only she (and Semaj) are meant
to see it. It's shared as a link and isn't meant to be public or found by search engines.

**Why it exists:** a steady, visible way for Semaj to show up for Naomi every day. It
replaces a shared document they had talked about using.

What Semaj has promised through the site:
- a daily letter
- regular updates to the process document
- a log of his availability for their weekly FaceTime

## The three features

| Tab | What it does | Who edits |
|---|---|---|
| **letters** | Daily blog post from Semaj. Naomi can comment; Semaj can reply. | Semaj writes; both comment |
| **my process & promises** | One long document: the doubts, goals, standards and promises. Markdown, with `[ ]` / `[x]` checkboxes for promises. | Semaj |
| **facetime** | Weekly grid. Each person taps hours they're free; shared hours show a heart; either can lock one in. | Both |

## Look and feel

Light and vintage: cream paper background, pixel fonts, retro window frames
(`*.txt`, `*.doc`, `*.cal` titlebars). Semaj asked Naomi to say if she doesn't like the theme.

## Logins

| User | Username | Role | Password lives in |
|---|---|---|---|
| Naomi | `naomi8` | reader (comments, availability) | Cloudflare secret `NAOMI_PASS` |
| Semaj | `semaj` | admin (edits everything) | Cloudflare secret `ADMIN_PASS` |

Logins last 60 days per device (signed token, `SESSION_SECRET`).

## How it's built

Same approach as Semaj's MGT 3745 final project:

- **Frontend:** static `index.html`, `app.js` and `styles.css` served by GitHub Pages from `main` / root.
  URL: https://semajjohnson.github.io/naomiland/
- **API:** Cloudflare Worker `naomiland-api` (`worker/src/index.js`)
  URL: https://naomiland-api.semajjohnson.workers.dev
- **Database:** Cloudflare D1 `naomiland` (id `d6768d22-8d93-4911-ba9a-cf52e696ce67`)
  Tables: `posts`, `comments`, `doc` (one row), `availability`, `facetime`. See `schema.sql`.
- **Privacy:** the code on GitHub is public, but letters, comments, the doc and
  availability live only in D1, behind the login. `robots.txt` and a noindex meta tag
  keep search engines out.

## Day-to-day editing

Almost everything is done on the site itself while logged in as `semaj`:
write or edit letters, edit the process doc, mark availability.

Code changes: edit the files, then:
- frontend: `git add -A && git commit -m "..." && git push` (Pages updates in about a minute)
- worker: `cd worker && npm run deploy`

## Working in the Codespace

- Wrangler login: the normal browser login fails here because it redirects to localhost.
  Use `npx wrangler login --device` and enter the code at dash.cloudflare.com.
- Run SQL against the live database:
  `cd worker && npx wrangler d1 execute naomiland --remote --command "select ..."`
- In letters and the doc, a line starting with `- ` becomes a bullet point, so sign letters with `— Semaj`.
