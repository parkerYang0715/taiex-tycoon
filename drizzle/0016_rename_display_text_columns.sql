ALTER TABLE room_battle_players RENAME COLUMN special_result_html TO special_result_text;
--> statement-breakpoint
ALTER TABLE room_battle_events RENAME COLUMN result_html TO result_text;
--> statement-breakpoint
ALTER TABLE room_battle_onlyfans_reveals RENAME COLUMN reveal_html TO reveal_text;
