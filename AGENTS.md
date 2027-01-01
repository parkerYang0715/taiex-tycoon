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
- Exactly one device records the initial battle (the host, or the
  single designated rescue seat if the host is silent / 20s locked);
  everyone else waits on the picking screen and shows the recorded
  battle. No device shows a playable board before server confirmation.
  The init record is the compact `recordInitBattle` (month-1 fields
  only, server expands defaults) and is idempotent: a retry after a
  lost response confirms via `alreadyRecorded` / a poll and shows
  the recorded battle instead of resending a stale-base record.
  Other battle records strip default-valued fields on the wire.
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
- Host disconnect never stalls settlement: `canAdvanceMonth()`
  checks `isHost` first (a connected TV spectator host advances),
  else the server-elected replacement driver once the host is
  silent past 8s; the server record allowance mirrors it (host,
  or host-stale + `electDriver` caller) for settle/win/next-month
  transitions. Closing the host tab is not a clean Leave.
- A driver marks its board speculative BEFORE mutating it
  (`speculativeRestorePending`, driverWork/driverInteractWork,
  after waiting out any in-flight save); while set,
  `screenMatchesRoom()` is false (no submit/drive/settle) and
  only the forced save publishing that board may record. A
  refused, thrown/lost, or writer-gate-blocked save keeps the
  flag and force-polls the server copy back on screen, even at
  the same version, so a queued move never applies twice.
  Forced saves wait for an in-flight record instead of returning
  early; polls never restore over a speculative save in flight.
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
