# Building this web artifact

This directory is a web artifact — a TypeScript space: a React client in
`client/`, server actions in `server/src/actions.ts`, the schema in
`server/src/schema.ts`, and Drizzle SQL migrations in `drizzle/` (see
`space.json` for its runtime and slug).

Build, audit, and ship it only through the web-artifact tools your builder
instructions describe. Do not hand-edit the built bundle under
`~/workspace/ts-spaces/<slug>/.space-build/`, and do not `bun run build`:
neither publishes the artifact.

If you are not the builder subagent (for example, the main assistant landed
here), do not build from this directory. List the existing artifacts and
request a change by describing the edit — that spawns a builder to do the
work.

## This artifact's data

This artifact's data lives in `~/workspace/ts-spaces/<slug>/app.db`, managed by
the app. If you are the main agent, follow your own Artifacts instructions for
reading and changing a web artifact's records. Do not run sqlite or scripts
against `~/workspace/ts-spaces/<slug>/app.db`.

## Permanent rule: keep the public link publishable

This space is shared through a public link. Every edit keeps the
shape that publishes cleanly:

- The client keeps everything in memory only (device tags and
  names included); rooms live on the server and dissolve at their
  phase deadlines. Same-device / vs-CPU play stays on the device
  and restarts on refresh, same as the offline version.
- Codes (room code, return code) appear in readonly inputs the
  player selects and long-presses.
- System font stacks only, zero off-origin traffic, and no
  URL-shaped strings in client code at all.
- Online play is server-authoritative: once every seat is locked the
  server generates month 1, applies queued player operations, settles
  the month, and publishes each new battle version. Every device
  waits on the picking screen and shows the published battle. No
  device generates or records the shared board. Same-device / vs-CPU
  play still runs the engine on the device.
- Every SQL statement binds at most 90 parameters (the public
  database caps a statement at 100; the sandbox allows far
  more, so an over-cap statement passes every sandbox test and
  only fails on the public link as a 409 outcome-unknown).
  Multi-row battle inserts chunk in `battleVersionStatements`
  with columns-per-row derived from the row objects, never
  hand-counted (player rows are 62 columns, so one row per
  statement; a hand count once put events at 93 parameters);
  any new multi-row insert or id-list delete chunks the same
  way. A record batch that throws returns a definite refusal,
  never a throw. `CODE-REVIEW.md` records the review findings,
  the measured statement/parameter counts, and the one-shot
  public-link verification protocol.
- Watchdog releases in every phase, on top of the phase deadlines:
  everyone tapping Leave dissolves at once; every device heartbeat
  silent for 2 minutes (everyone closed the game) releases; and
  10 minutes with no human touch/key on any device releases
  (`rooms.last_human_activity_at`, refreshed only by human actions
  and the last-touch age devices report on their poll — polling,
  heartbeats and driver battle records never refresh it). The bar
  warns in the final idle minute; any tap keeps the room.
- The room flow marks (`room_flow_marks`) stay structured: fixed
  event names, seat, phase, version, short error codes and timing
  only — never names, device tags, return codes or free text.
  Marks dissolve with their room like every other room row, a
  code with no live room writes no mark, and only devices seated
  in that room read them back with `listRoomFlowMarks` (no
  outside read path).
- Server queues stay structured: turn moves live in
  `room_turn_moves` as fixed typed columns (kind / trade side /
  stock code / NT$ amount / close-all / special action id), and
  the shared battle is split across the typed `room_battle*`
  tables. Action names and field names describe the game move
  they carry.
- Host disconnect never stalls the next month: `canAdvanceMonth()`
  checks `isHost` first (a connected TV spectator host advances),
  else the server-elected replacement once the host is silent past
  8s; `advanceMonth` on the server mirrors that check, then starts
  the next month and publishes it. Closing the host tab is not a
  clean Leave.
- Online devices never mutate the shared board. They submit typed
  moves and show the battle version the server published.
- Published battle versions are immutable: a record never
  deletes or overwrites a battle version. New versions allocate
  above `MAX(state_version)` for the room (at least
  `room.version + 1`), so any number of unclaimed orphans cannot
  block saves; the claim still switches `rooms.version` from
  the base version (exactly one winner), a lost claim leaves an
  orphan, and the superseded sweep cleans older versions after
  a successful claim.
- Docs and comments describe the current design in plain game
  terms; they do not catalogue removed features or name browser
  facilities the client does not use.

Before reporting any edit done, rebuild and check the artifact
status: the public link must show no publish-blocked warning. If
the warning appears, find what the edit introduced and remove it
before reporting. Note the gate result can lag or flip between
rebuilds of identical code — re-check after the final build,
twice, spaced minutes apart, and tell the user to sync promptly
while it is clear.
- Server startup is explicit: `rooms.startup_status`
  (idle/preparing/failed) in `startRoomBattle()`, one
  database-backed lease per room (`startup_lease_token` +
  `startup_lease_expires_at`, 45s): concurrent polls see
  preparing without consuming an attempt, `startup_attempts`
  counts only completed failures (cap 5; an expired lease is
  counted when reclaimed), and the month-1 publish claim
  requires the live lease token so an attempt that lost its
  lease cannot publish. `getRoom` reports
  it, the picking screen says the server is preparing the board
  (never waiting-for-host sync), failed shows host back-to-lobby /
  leave guidance, and the purge returns a failed picking room to
  the lobby (locks cleared) at its grace deadline instead of
  rolling grace forever.
- Move acceptance and month closure are atomic both ways:
  `submitTurnMove` inserts only while the room's current battle
  still accepts moves for that month (settlement winning the
  race returns `month_over`, never a move id), and a record
  that closes the month (pendingSettle / settle / win / next
  month / final) cannot claim while accepted moves for that
  month are unapplied and not in its applied ids — this guard
  lives in `publishServerBattle()`'s claim batch (NOT EXISTS
  unapplied moves for the closing month excluding applied ids),
  returns `moves_pending`, and `tickRoomBattle()` reloads the
  queue and retries (depth-capped). A move that produces a
  winner stops execution of later queued moves, but every
  already-accepted move behind it gets a terminal
  `outcome = 'game_ended'` (rejected feed event) stamped in the
  same batch as the winning board — never executed, never
  silently deleted, and the guard counts it as included.
- Final settlement counts as done only when the board on screen
  is the server-confirmed final board (`finalSettleConfirmed()`);
  `settling` serializes attempts and the done flags are set
  only after confirmation, so a failed final publish whose
  recovery poll restores the pre-final board settles again.
- A save acknowledgement never rolls versions back: it confirms
  only if it is still the active send, for the board still on
  screen, at a version no older than the newest seen;
  otherwise the client fetches the authoritative board.
