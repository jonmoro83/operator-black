-- The coach's message for the day (asked 2026-12-07). One row per person per day: the
-- key is what stops two open tabs from paying for the same day twice.
CREATE TABLE IF NOT EXISTS coach_daily (
  user        TEXT NOT NULL,
  day         TEXT NOT NULL,             -- the person's own date, YYYY-MM-DD
  created_at  INTEGER NOT NULL,
  text        TEXT NOT NULL,
  model       TEXT NOT NULL DEFAULT '',
  tokens_in   INTEGER NOT NULL DEFAULT 0,
  tokens_out  INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user, day)
);
