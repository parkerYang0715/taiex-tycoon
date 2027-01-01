ALTER TABLE rooms RENAME COLUMN host_caller_key TO host_device_tag
--> statement-breakpoint
ALTER TABLE room_players RENAME COLUMN seat_key TO seat_device_tag
--> statement-breakpoint
DROP INDEX room_players_seat_key_idx
--> statement-breakpoint
CREATE UNIQUE INDEX room_players_seat_device_tag_idx ON room_players (seat_device_tag)
--> statement-breakpoint
ALTER TABLE room_spectators RENAME COLUMN screen_key TO screen_device_tag
--> statement-breakpoint
DROP INDEX room_spectators_screen_key_idx
--> statement-breakpoint
CREATE UNIQUE INDEX room_spectators_screen_device_tag_idx ON room_spectators (screen_device_tag)
--> statement-breakpoint
ALTER TABLE room_turn_moves RENAME COLUMN move_receipt_key TO move_receipt_tag
--> statement-breakpoint
DROP INDEX room_turn_moves_receipt_idx
--> statement-breakpoint
CREATE UNIQUE INDEX room_turn_moves_receipt_idx ON room_turn_moves (room_code, move_receipt_tag)
--> statement-breakpoint
ALTER TABLE room_battle_events RENAME COLUMN event_key TO event_tag
