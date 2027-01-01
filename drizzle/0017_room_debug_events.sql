CREATE TABLE room_debug_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_code TEXT NOT NULL,
  seat INTEGER,
  is_host INTEGER NOT NULL DEFAULT 0,
  is_spectator INTEGER NOT NULL DEFAULT 0,
  event TEXT NOT NULL,
  phase TEXT,
  state_version INTEGER,
  error_code TEXT,
  duration_ms INTEGER,
  player_count INTEGER,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX room_debug_events_room_created_idx
  ON room_debug_events (room_code, created_at);
