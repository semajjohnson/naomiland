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
