ALTER TABLE room_players ADD COLUMN reclaim_code TEXT;
--> statement-breakpoint
ALTER TABLE room_spectators ADD COLUMN reclaim_code TEXT;
