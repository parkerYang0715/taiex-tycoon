ALTER TABLE rooms ADD COLUMN last_human_activity_at INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
UPDATE rooms SET last_human_activity_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000;
