ALTER TABLE rooms ADD COLUMN startup_lease_token TEXT;
--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN startup_lease_expires_at INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE room_turn_moves ADD COLUMN outcome TEXT;
