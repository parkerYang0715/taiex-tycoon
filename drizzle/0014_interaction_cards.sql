ALTER TABLE room_battle_players ADD COLUMN talisman_month INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE room_battle_players ADD COLUMN expo_shield_until_month INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE room_battle ADD COLUMN interact_month INTEGER;
--> statement-breakpoint
ALTER TABLE room_battle ADD COLUMN interact_deadline_at INTEGER;
--> statement-breakpoint
CREATE TABLE room_battle_interact_draws (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  draw_index INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  card TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  target_seat INTEGER,
  PRIMARY KEY (room_code, state_version, draw_index)
);
--> statement-breakpoint
ALTER TABLE room_battle_events ADD COLUMN target_seat INTEGER;
--> statement-breakpoint
ALTER TABLE room_turn_moves ADD COLUMN interact_target_seat INTEGER;
