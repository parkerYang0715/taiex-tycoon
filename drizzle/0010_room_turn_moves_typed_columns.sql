CREATE TABLE room_turn_moves (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_code TEXT NOT NULL,
  seat INTEGER NOT NULL,
  month INTEGER NOT NULL,
  kind TEXT NOT NULL,
  trade_side TEXT,
  stock_code TEXT,
  trade_amount_ntd INTEGER,
  close_all INTEGER NOT NULL DEFAULT 0,
  special_action_id TEXT,
  submission_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  applied_at INTEGER
);
--> statement-breakpoint
INSERT INTO room_turn_moves (
  id, room_code, seat, month, kind,
  trade_side, stock_code, trade_amount_ntd, close_all,
  special_action_id, submission_key, created_at, applied_at
)
SELECT
  id, room_code, seat, month, kind,
  json_extract(payload_json, '$.side'),
  json_extract(payload_json, '$.code'),
  json_extract(payload_json, '$.amount'),
  COALESCE(json_extract(payload_json, '$.all'), 0),
  json_extract(payload_json, '$.actionId'),
  client_id, created_at, applied_at
FROM room_intents;
--> statement-breakpoint
DROP TABLE room_intents;
--> statement-breakpoint
CREATE UNIQUE INDEX room_turn_moves_submission_idx ON room_turn_moves (room_code, submission_key);
--> statement-breakpoint
CREATE INDEX room_turn_moves_room_idx ON room_turn_moves (room_code, applied_at, id);
