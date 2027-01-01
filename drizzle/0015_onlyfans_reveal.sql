ALTER TABLE room_battle ADD COLUMN onlyfans_reveals_present integer NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE room_battle_onlyfans_reveals (
  room_code text NOT NULL,
  state_version integer NOT NULL,
  reveal_index integer NOT NULL,
  seat integer NOT NULL,
  month integer NOT NULL,
  reveal_html text NOT NULL,
  PRIMARY KEY (room_code, state_version, reveal_index)
);
