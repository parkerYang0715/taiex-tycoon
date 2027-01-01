ALTER TABLE rooms ADD COLUMN startup_status TEXT NOT NULL DEFAULT 'idle';
--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN startup_attempts INTEGER NOT NULL DEFAULT 0;
