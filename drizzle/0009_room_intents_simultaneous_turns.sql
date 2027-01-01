CREATE TABLE room_intents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_code TEXT NOT NULL,
  seat INTEGER NOT NULL,
  month INTEGER NOT NULL,
  kind TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  client_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  applied_at INTEGER
);
--> statement-breakpoint
CREATE UNIQUE INDEX room_intents_client_idx ON room_intents (room_code, client_id);
--> statement-breakpoint
CREATE INDEX room_intents_room_idx ON room_intents (room_code, applied_at, id);
