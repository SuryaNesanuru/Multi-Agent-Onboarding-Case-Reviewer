PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY,
  profile TEXT NOT NULL CHECK(json_valid(profile))
) STRICT;

CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY,
  case_id TEXT NOT NULL REFERENCES cases(id),
  profile TEXT NOT NULL CHECK(json_valid(profile)),
  mode TEXT NOT NULL CHECK(mode IN ('approval', 'exceptions')),
  started_at TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('running', 'pending', 'decided')),
  reports TEXT NOT NULL CHECK(json_valid(reports)),
  fallback TEXT CHECK(fallback IS NULL OR json_valid(fallback))
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS active_case ON runs(case_id) WHERE state = 'running';

CREATE TABLE IF NOT EXISTS trace (
  seq INTEGER PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES runs(id),
  at TEXT NOT NULL,
  actor TEXT NOT NULL,
  event TEXT NOT NULL,
  message TEXT NOT NULL,
  attempt INTEGER
) STRICT;
CREATE INDEX IF NOT EXISTS run_trace ON trace(run_id, seq);

CREATE TABLE IF NOT EXISTS actions (
  run_id TEXT PRIMARY KEY REFERENCES runs(id),
  at TEXT NOT NULL,
  actor TEXT NOT NULL CHECK(actor IN ('reviewer','policy')),
  decision TEXT NOT NULL CHECK(decision IN ('approve','reject')),
  reason TEXT NOT NULL
) STRICT;
