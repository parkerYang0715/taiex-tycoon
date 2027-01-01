DROP TABLE IF EXISTS entries;
--> statement-breakpoint
DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
CREATE TABLE rooms (
  code TEXT PRIMARY KEY,
  phase TEXT NOT NULL,
  settings_json TEXT NOT NULL,
  host_token TEXT NOT NULL DEFAULT '',
  state_json TEXT,
  public_state_json TEXT,
  version INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE room_players (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_code TEXT NOT NULL,
  seat INTEGER NOT NULL,
  name TEXT NOT NULL,
  token TEXT NOT NULL,
  role_id TEXT,
  locked INTEGER NOT NULL DEFAULT 0,
  locked_at INTEGER,
  is_host INTEGER NOT NULL DEFAULT 0,
  last_seen_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX room_players_token_idx ON room_players (token);
--> statement-breakpoint
CREATE INDEX room_players_room_idx ON room_players (room_code, seat);
--> statement-breakpoint
CREATE TABLE room_spectators (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_code TEXT NOT NULL,
  name TEXT NOT NULL,
  token TEXT NOT NULL,
  last_seen_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX room_spectators_token_idx ON room_spectators (token);
--> statement-breakpoint
CREATE INDEX room_spectators_room_idx ON room_spectators (room_code);
