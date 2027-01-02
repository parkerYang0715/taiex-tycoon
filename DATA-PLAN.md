# Data Plan

## Modes
- Same-device 2–8 players and 1v1 vs CPU: local only, restart on refresh.
- Online: 4-digit room code, max 6 players + 1 spectator screen per room,
  max 25 rooms at once. Same-device / vs-CPU run the engine on the
  device. Online rooms run that same engine on the server: the server
  generates each month, applies player operations, and every device
  shows the published board.
- No external data: prices, news, roles, and balance numbers are built in.

## Online flow
- Deadlines: lobby 15 min, role picking 2 min (unlocked players auto-lock;
  +60 s host init grace), battle 2 h. Expired rooms dissolve and free slots.
- Simultaneous monthly turns on a 2-minute server-stamped clock. Moves
  (trade / special / done / interaction card) are typed rows in a queue;
  the server applies them in server-time order and publishes a new
  battle version; everyone polls and shows it.
- Visible actions play back as a 3-second animation queue, in arrival order.
  Done is irreversible; a successful special action auto-completes the month.
- Timeout: unfinished players auto-buy the high-dividend ETF with 10% of
  cash. Offline seats are played by a mid-skill, high-risk CPU until the
  player reconnects and reclaims the seat.
- Watchdog release in every phase: everyone leaves → dissolve at once;
  all heartbeats silent 2 min → release; no human touch/key for 10 min →
  release after a 1-minute warning any device can cancel by tapping.

## Room data
- Room settings are fixed columns (goal, dividend rate, margin on/off).
  The shared battle is split across `room_battle` and child tables
  (players, positions, stocks, history, events, settlement, interaction
  draws, reveals). `rooms.version` points at the one complete version;
  new versions are written first, then switched atomically.
- Every SQL statement binds at most 90 parameters (public database cap is
  100); multi-row inserts chunk by derived columns-per-row.
- Move queue `room_turn_moves`: one typed row per action with a dedupe tag
  so retries never double-queue. Moves die with the room/month. A move
  accepted behind a winning move is never executed or deleted: it gets a
  terminal `game_ended` outcome in the same batch as the winning board.
- Month-1 startup holds one database lease per room (45s): concurrent
  polls see `preparing` without consuming an attempt, only completed
  failures count toward the cap of 5, an expired lease is reclaimed
  (counting the dead attempt), and a lost lease cannot publish.
- Identity: device tag lives in device memory only; the server derives seat
  and host from it. Reclaiming a seat needs room code + original name +
  return code; tags rotate on reclaim and expire with the room.
- Secrets (planned moves, news truth, guru intel) are filtered server-side
  per reader. The spectator screen sees public information only; the guru's
  trades stay hidden until settlement.
- Rooms are short-lived and leave no history. Local modes never reach the
  server.

## Game rules snapshot
- 7 roles, 4 special actions each; promotions and job hops capped at 3.
- 8 stocks (7 equities + high-dividend ETF); goals NT$12M / NT$20M.
- News ~75% true with trend continuation; margin/short caps, chip-pool
  impact 6% single / 10% monthly; bankruptcy resets to NT$100k.
- Players at or below NT$1.5M net worth are protected from illness and
  accident events.
- Interaction cards every 3 months from month 3 (4–6 players: 2 drawn;
  7+: 3 drawn): talisman, adult expo (-20%), travel expo (-15%).

## Verification
- Engine headless tests and balance simulations: win rates roughly
  20–31% per role, average game ~12 months (NT$12M) / ~15 months (NT$20M).
- Server scenarios cover join races, seat reclaim, role-lock limits,
  secrecy, move dedupe, divergent-battle rejection, and watchdog release.
- Public-link start is verified by one controlled 4–6 player test only;
  see `CODE-REVIEW.md` for the protocol. Connection design:
  `CONNECTION-ARCHITECTURE.md`.
