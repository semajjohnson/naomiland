-- naomiland D1 schema

CREATE TABLE IF NOT EXISTS posts (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_date  TEXT NOT NULL,            -- YYYY-MM-DD
  title      TEXT NOT NULL,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author     TEXT NOT NULL,            -- 'naomi' or 'semaj'
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id);

-- The long "our goals & promises" document. Single row, id = 1.
CREATE TABLE IF NOT EXISTS doc (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  body       TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO doc (id, body) VALUES (1, '# My Process & Promises

Write the first version from the Edit button.');

-- One row per (week, person, hour-slot) that person is free.
-- slot = "<day 0-6, Mon=0>-<hour 0-23>", e.g. "2-19" = Wednesday 7 PM
CREATE TABLE IF NOT EXISTS availability (
  week_start TEXT NOT NULL,            -- Monday, YYYY-MM-DD
  who        TEXT NOT NULL,            -- 'naomi' or 'semaj'
  slot       TEXT NOT NULL,
  PRIMARY KEY (week_start, who, slot)
);

-- The FaceTime that is locked in for a week.
CREATE TABLE IF NOT EXISTS facetime (
  week_start TEXT PRIMARY KEY,
  slot       TEXT NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  set_by     TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- Feedback box ----------
-- Notes Naomi sends Semaj. read_at is set when Semaj marks it read.
CREATE TABLE IF NOT EXISTS feedback (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  body        TEXT NOT NULL,
  allow_reply INTEGER NOT NULL DEFAULT 0,  -- 1 = Naomi lets Semaj reply
  request_id  INTEGER,                     -- set if it answers a feedback request
  read_at     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS feedback_replies (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  feedback_id INTEGER NOT NULL REFERENCES feedback(id) ON DELETE CASCADE,
  author      TEXT NOT NULL,               -- 'naomi' or 'semaj'
  body        TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_feedback_replies ON feedback_replies(feedback_id);

-- Semaj asking Naomi for feedback.
CREATE TABLE IF NOT EXISTS feedback_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  prompt      TEXT NOT NULL,
  answered_at TEXT,
  seen_at      TEXT,                       -- pop-up shown to Naomi (shown once, any device)
  dismissed_at TEXT,                       -- Naomi cleared the notification
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Existing databases (created before 2026-12-16) need these once:
--   ALTER TABLE feedback_requests ADD COLUMN seen_at TEXT;
--   ALTER TABLE feedback_requests ADD COLUMN dismissed_at TEXT;

-- Naomi's "semaj rating": 0-5 glasses of milk. Single row, id = 1.
-- shared = 0 means only Naomi can see it (enforced by the API).
CREATE TABLE IF NOT EXISTS rating (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  glasses    INTEGER NOT NULL DEFAULT 0 CHECK (glasses BETWEEN 0 AND 5),
  shared     INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT
);
INSERT OR IGNORE INTO rating (id, glasses, shared) VALUES (1, 0, 0);
