CREATE UNIQUE INDEX room_players_room_seat ON room_players (room_code, seat);
--> statement-breakpoint
CREATE UNIQUE INDEX room_spectators_room ON room_spectators (room_code);
