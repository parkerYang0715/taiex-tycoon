// Online rooms for Dominate TW Stock.
//
// Capacity & lifetime (per spec): at most 25 concurrent online rooms,
// each battle at most 7 devices (6 players + 1 main/spectator screen).
// Phase timeouts, none counting toward the next phase: lobby 15 min
// (host never starts -> release), role picking 2 min (unlocked
// players auto-random-lock; once everyone is locked the server
// generates month 1, and the grace window rolls forward while
// anyone still polls so a starting battle never dissolves on the
// picking clock), battle 2 hours from game start. In the battle's last
// minute clients warn, and at T-10s the server force-settles
// (highest net worth wins). Deadlines are enforced lazily at the top of every
// action (purgeExpired), so an expired room frees its slot and code
// immediately on next touch. Two watchdog releases sit on top, in
// every phase: everyone explicitly leaving dissolves the room at
// once (leaveRoom), every device heartbeat silent for 2 minutes
// (everyone closed the game without leaving) releases it, and
// 10 minutes with no human touch/key operation on any device
// (everyone idle — polling, heartbeats and driver battle records
// never count; clients report their last-touch age on each poll
// and human actions refresh the clock server-side) releases it.
// Same-device / vs-CPU play has no timeout at all; all of this is
// online-only.
//
// Simultaneous turns: each month every player acts at once on
// their own device (2-minute month clock, stamped server-side at
// month start). Moves are submitted in fixed typed fields; the
// server applies them to the shared battle in timestamp order —
// chip-pool impact follows action order — and publishes one typed
// battle version per batch with a live feed of trades/specials for
// every device. The battle fields live in the split
// room_battle* tables (see battle.ts), one named typed column
// per field. Month settles when
// all players are done or the clock expires (unfinished auto-buy
// the dividend ETF, 10% cash); offline/left seats are CPU-driven
// on the server. Guru trades and intel stay secret from other
// devices all month (financials frozen at month start in their
// battle copies); guru specials public.
//
// Seats: each device holds a device tag in memory only (a seat
// tag for players, a screen tag for the spectator/TV). After a
// refresh, a player returns to their seat instantly with the same
// room code + name + their personal return code (shown only on
// their device at join time). The name alone never transfers a
// seat or screen — names are public to the room, so anyone with
// the room code could otherwise seize an offline player's seat.
// Device tag and return code both rotate on return. The host may also send role picking back to the lobby
// (locks cleared) so a late friend can still join, and a new
// player may join during picking until everyone has locked.
// Seat/host are always resolved from the device tag, never from
// client arguments. The shared battle is versioned, only the
// host / elected driver / settler may record it, and secrets are
// redacted per reader: planned moves, news truth and other
// players' guru intel never reach a non-settler device during play.
// Rooms are ephemeral: every phase deadline above dissolves the
// room and frees its slot.

import { defineAction, z, type ActionsModule, type Ctx, type SpaceDb } from "@hatch/space-sdk";
import { and, asc, desc, eq, inArray, lt, sql, type SQL } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";
import {
  battleRowDeleteStatements, battleSchema, battleVersionStatements,
  deleteBattleRows, initBattleSchema,
  deleteBattleVersion, deleteOlderBattleVersions,
  deleteOrphanBattleRows, guruSeatsOf, loadBattle,
  loadBattlePlayerDone, loadBattleSummary, redactBattle, ROLE_IDS,
  sanitizeBattle, sanitizeDisplayText, type Battle,
} from "./battle";
import {
  advanceServerMonth, startServerMonth1, tickServerBattle,
} from "./sim";

const MAX_ROOMS = 25;

/** Run a statement list as one batch (dissolve paths spread the
 *  battle-table deletes into the list). */
async function runStatements(
  db: SpaceDb<typeof schema>,
  statements: BatchItem<"sqlite">[],
): Promise<void> {
  const [first, ...rest] = statements;
  if (first) await db.batch([first, ...rest]);
}
const LOBBY_TTL_MS = 15 * 60 * 1000;
const PICKING_TTL_MS = 2 * 60 * 1000;
const PICKING_GRACE_MS = 60 * 1000; /* server-start window after auto-lock */
const STARTUP_MAX_ATTEMPTS = 5; /* completed month-1 failures before failed */
const STARTUP_LEASE_MS = 45_000; /* one startup attempt per room; expiry = worker gone */
const BATTLE_TTL_MS = 2 * 60 * 60 * 1000;
const FINAL_REVEAL_MS = 20_000; /* settler gets secrets/unfrozen battle */
const STALE_MS = 8_000; /* host considered gone for final-settle election */
const MAX_PLAYERS = 6;
const MAX_SPECTATORS = 1; /* main/TV screen */
const MAX_DEVICES = 7; /* per battle: 6 players + 1 spectator device */
const OFFLINE_MS = 25_000;
const MONTH_TTL_MS = 2 * 60 * 1000; /* simultaneous month clock */
const INTERACT_TTL_MS = 60 * 1000; /* interaction-card choice clock at settlement */
const DRIVER_STALE_MS = 8_000; /* host silent this long -> driver election */
const IDLE_RELEASE_MS = 10 * 60 * 1000; /* no human touch anywhere -> release */
const ALL_GONE_MS = 120_000; /* every heartbeat silent this long -> release */
/** Personal seat return code, shown only to its owner. */
function newReturnCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join("");
}
/** Display names are stored exactly as the battle record will
 *  carry them. Battle names pass through sanitizeDisplayText, so
 *  a roster name like "<script>" used to sanitize to a different
 *  string on record and every init record was refused bad_state
 *  until the room dissolved. Angle brackets never survive into a
 *  seat name; the record-side comparison sanitizes the roster
 *  name the same way for rooms seated before this. */
function cleanDisplayName(name: string): string {
  const cleaned = name.replace(/[<>]/g, "").trim().slice(0, 12);
  return cleaned || "玩家";
}
function returnCodeMatches(expected: string | null, given: string | undefined): boolean {
  if (!expected || !given) return false;
  return expected === given.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

type Room = typeof schema.rooms.$inferSelect;
type Player = typeof schema.roomPlayers.$inferSelect;

/** Picking timeout: every unlocked player is random-locked on the
 * spot (same caps as manual random: unique at <=4 players, max 2
 * per role at 5+; unused roles first). */
async function autoLockUnlocked(ctx: Ctx, code: string, now: number): Promise<void> {
  const db = ctx.db<typeof schema>();
  const players = await playersOf(ctx, code);
  const cap = players.length <= 4 ? 1 : 2;
  const counts = new Map<string, number>();
  for (const p of players) {
    if (p.locked === 1 && p.roleId) counts.set(p.roleId, (counts.get(p.roleId) ?? 0) + 1);
  }
  for (const p of players) {
    if (p.locked === 1) continue;
    /* A manual lock can land while this auto-lock runs (purge is
       triggered from unlocked getRoom polls): the assignment is a
       single conditional UPDATE that only lands while the role is
       still under cap and this player is still unlocked, so the
       cap can never be exceeded and a manual lock is never
       overwritten. On a lost race, try the next role. */
    for (let attempt = 0; attempt < ROLE_IDS.length; attempt++) {
      const unused = ROLE_IDS.filter((r) => !counts.get(r));
      const pool = unused.length
        ? unused
        : ROLE_IDS.filter((r) => (counts.get(r) ?? 0) < cap);
      if (!pool.length) break;
      const roleId = pool[Math.floor(Math.random() * pool.length)] ?? pool[0]!;
      const landed = await db
        .update(schema.roomPlayers)
        .set({ roleId, locked: 1, lockedAt: now })
        .where(and(
          eq(schema.roomPlayers.id, p.id),
          eq(schema.roomPlayers.locked, 0),
          sql`(SELECT COUNT(*) FROM room_players WHERE room_code = ${code} AND locked = 1 AND role_id = ${roleId}) < ${cap}`,
        ))
        .returning({ id: schema.roomPlayers.id });
      if (landed[0]) {
        counts.set(roleId, (counts.get(roleId) ?? 0) + 1);
        break;
      }
      counts.set(roleId, cap); /* someone else took it meanwhile */
    }
  }
}

/* Human-activity clock (rooms.last_human_activity_at): refreshed
   only by a person doing something — a human action (join / lock /
   submit / start / reset) or the last-touch age a device reports
   on its getRoom poll. Polls, heartbeats and driver battle
   records are automatic and never refresh it, so a room where
   everyone is idle releases after IDLE_RELEASE_MS even though
   every device is still polling. The conditional update only
   lands when the stored clock is at least 4s behind, so a room
   full of tapping players pays at most one small write per 4s. */
async function refreshHumanActivity(
  ctx: Ctx, code: string, at: number,
): Promise<void> {
  await ctx.db<typeof schema>()
    .update(schema.rooms)
    .set({ lastHumanActivityAt: at })
    .where(and(
      eq(schema.rooms.code, code),
      sql`${schema.rooms.lastHumanActivityAt} <= ${at - 4000}`,
    ));
}

/* Release claims: the room row is deleted only while the release
   reason still holds, so a touch / heartbeat / phase change that
   lands between the purge scan and the claim saves the room. */
function expiredClaim(now: number): SQL {
  return lt(schema.rooms.expiresAt, now);
}
function idleClaim(now: number): SQL {
  return sql`${schema.rooms.lastHumanActivityAt} <= ${now - IDLE_RELEASE_MS}`;
}
function allGoneClaim(now: number): SQL {
  const freshAfter = now - ALL_GONE_MS;
  return sql`NOT EXISTS (SELECT 1 FROM room_players WHERE room_code = ${schema.rooms.code} AND left_at IS NULL AND last_seen_at > ${freshAfter}) AND NOT EXISTS (SELECT 1 FROM room_spectators WHERE room_code = ${schema.rooms.code} AND last_seen_at > ${freshAfter})`;
}

/** Dissolve one room and every row it owns, claimed atomically by
 *  the release condition. Children are deleted by captured id,
 *  never by room code: the code may be reused by a brand-new room
 *  the moment this one frees, and its rows must not be swept.
 *  Returns false when the claim lost (the room was saved by a
 *  touch / heartbeat / phase change in between). */
async function dissolveRoom(
  ctx: Ctx, room: Room, claim: SQL,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const childPlayers = await db
    .select({ id: schema.roomPlayers.id })
    .from(schema.roomPlayers)
    .where(eq(schema.roomPlayers.roomCode, room.code));
  const childSpectators = await db
    .select({ id: schema.roomSpectators.id })
    .from(schema.roomSpectators)
    .where(eq(schema.roomSpectators.roomCode, room.code));
  const childFlowMarks = await db
    .select({ id: schema.roomFlowMarks.id })
    .from(schema.roomFlowMarks)
    .where(eq(schema.roomFlowMarks.roomCode, room.code));
  const childTurnMoves = await db
    .select({ id: schema.roomTurnMoves.id })
    .from(schema.roomTurnMoves)
    .where(eq(schema.roomTurnMoves.roomCode, room.code));
  /* Battle versions present for this room, captured before the
     release claim so cleanup deletes exactly those versions and
     never a recycled code's fresh battle. */
  const battleVersions = await db
    .select({ stateVersion: schema.roomBattle.stateVersion })
    .from(schema.roomBattle)
    .where(eq(schema.roomBattle.roomCode, room.code));
  const deleted = await db
    .delete(schema.rooms)
    .where(and(eq(schema.rooms.code, room.code), claim))
    .returning({ code: schema.rooms.code });
  if (!deleted[0]) return false;
  for (const row of battleVersions) {
    await deleteBattleVersion(ctx, room.code, row.stateVersion);
  }
  /* Chunked for the public database's per-statement parameter
     cap (a long-stuck room can hold many flow marks / moves). */
  for (let i = 0; i < childTurnMoves.length; i += 90) {
    await db.delete(schema.roomTurnMoves)
      .where(inArray(
        schema.roomTurnMoves.id,
        childTurnMoves.slice(i, i + 90).map((r) => r.id),
      ));
  }
  if (childPlayers.length) {
    await db.delete(schema.roomPlayers)
      .where(inArray(schema.roomPlayers.id, childPlayers.map((r) => r.id)));
  }
  if (childSpectators.length) {
    await db.delete(schema.roomSpectators)
      .where(inArray(schema.roomSpectators.id, childSpectators.map((r) => r.id)));
  }
  /* Flow marks dissolve with their room, like every other
     room row: nothing about a finished room is kept. */
  for (let i = 0; i < childFlowMarks.length; i += 90) {
    await db.delete(schema.roomFlowMarks)
      .where(inArray(
        schema.roomFlowMarks.id,
        childFlowMarks.slice(i, i + 90).map((r) => r.id),
      ));
  }
  return true;
}

/* Coalesce + throttle purges: every action used to pay an
   expired-rooms SELECT, so six devices polling every second
   plus the init record all queued behind purge scans and the
   record timed out (409 outcome unknown) before landing.
   Concurrent callers share the in-flight purge, and a purge
   that just ran covers the next few seconds — expiry is lazy
   by design, so a release landing up to 3s late is invisible
   next to the 15-minute / 2-minute / 2-hour deadlines and the
   10-minute idle watchdog. A human action passes its room code
   so its own touch refreshes that room's activity clock before
   any purge can judge it idle (the refresh runs even when the
   purge itself is throttled or coalesced). */
let purgeInFlight: Promise<void> | null = null;
let lastPurgeAt = 0;
async function purgeExpired(
  ctx: Ctx, now: number, humanCode?: string,
): Promise<void> {
  if (humanCode) await refreshHumanActivity(ctx, humanCode, now);
  if (purgeInFlight) {
    await purgeInFlight.catch(() => undefined);
    return;
  }
  if (now - lastPurgeAt < 3_000) return;
  lastPurgeAt = now;
  const run = purgeExpiredInner(ctx, now);
  purgeInFlight = run.then(() => undefined, () => undefined);
  try {
    await run;
  } finally {
    purgeInFlight = null;
  }
}

async function purgeExpiredInner(ctx: Ctx, now: number): Promise<void> {
  const db = ctx.db<typeof schema>();
  /* At most 25 rooms exist, so one scan judges every release
     reason at once: phase deadline passed, 10 minutes without a
     human touch, or every heartbeat silent for 2 minutes
     (everyone closed the game without leaving). Presence is the
     newest heartbeat among non-left players and the spectator
     screen; a room with no member rows at all (should not exist —
     creation seats the first member atomically) counts from its
     creation time. */
  const rooms = await db.select().from(schema.rooms);
  if (!rooms.length) return;
  const [playerPresence, spectatorPresence] = await Promise.all([
    db.select({
      roomCode: schema.roomPlayers.roomCode,
      lastSeenAt: schema.roomPlayers.lastSeenAt,
      leftAt: schema.roomPlayers.leftAt,
    }).from(schema.roomPlayers),
    db.select({
      roomCode: schema.roomSpectators.roomCode,
      lastSeenAt: schema.roomSpectators.lastSeenAt,
    }).from(schema.roomSpectators),
  ]);
  const lastPresenceByCode = new Map<string, number>();
  for (const p of playerPresence) {
    if (p.leftAt != null) continue;
    const prev = lastPresenceByCode.get(p.roomCode) ?? 0;
    if (p.lastSeenAt > prev) lastPresenceByCode.set(p.roomCode, p.lastSeenAt);
  }
  for (const sp of spectatorPresence) {
    const prev = lastPresenceByCode.get(sp.roomCode) ?? 0;
    if (sp.lastSeenAt > prev) lastPresenceByCode.set(sp.roomCode, sp.lastSeenAt);
  }
  let releasedAny = false;
  for (const room of rooms) {
    const expired = room.expiresAt < now;
    const idle = now - room.lastHumanActivityAt >= IDLE_RELEASE_MS;
    const lastPresence = lastPresenceByCode.get(room.code) ?? room.createdAt;
    const allGone = now - lastPresence > ALL_GONE_MS;
    if (!expired && !idle && !allGone) continue;
    if (expired && !idle && !allGone &&
        room.phase === "picking" && room.graceUsed === 0) {
      /* Picking timeout is not a release: auto-lock the undecided,
         then give the host device 60s to initialize the battle
         (its first record resets the deadline to battle start +2h).
         Many devices poll at once when the deadline passes, so the
         transition is claimed atomically: only the claim winner
         auto-locks, everyone else sees the grace window. An idle
         or all-gone picking room skips this and releases below —
         nobody is there to start the battle. */
      const claimed = await db
        .update(schema.rooms)
        .set({ expiresAt: now + PICKING_GRACE_MS, graceUsed: 1 })
        .where(and(
          eq(schema.rooms.code, room.code),
          eq(schema.rooms.phase, "picking"),
          eq(schema.rooms.graceUsed, 0),
          lt(schema.rooms.expiresAt, now),
        ))
        .returning({ code: schema.rooms.code });
      if (claimed[0]) {
        await autoLockUnlocked(ctx, room.code, now);
        await startRoomBattle(ctx, room.code);
      }
      continue;
    }
    if (expired && !idle && !allGone &&
        room.phase === "picking" && room.graceUsed === 1 &&
        room.startupStatus === "failed") {
      /* Startup gave up (attempt cap hit): do not roll the grace
         window forward forever behind an endless "starting…".
         Send the room back to the lobby with locks cleared, the
         same state the host's Back to Lobby button produces, so
         picking can simply start again. Claimed atomically so
         only one purge clears the roster. */
      const back = await db
        .update(schema.rooms)
        .set({
          phase: "lobby",
          version: room.version + 1,
          expiresAt: now + LOBBY_TTL_MS,
          graceUsed: 0,
          startupStatus: "idle",
          startupAttempts: 0,
          startupLeaseToken: null,
          startupLeaseExpiresAt: 0,
        })
        .where(and(
          eq(schema.rooms.code, room.code),
          eq(schema.rooms.phase, "picking"),
          eq(schema.rooms.startupStatus, "failed"),
          lt(schema.rooms.expiresAt, now),
        ))
        .returning({ code: schema.rooms.code });
      if (back[0]) {
        await db
          .update(schema.roomPlayers)
          .set({ roleId: null, locked: 0, lockedAt: null })
          .where(eq(schema.roomPlayers.roomCode, room.code));
        await db.delete(schema.roomTurnMoves)
          .where(eq(schema.roomTurnMoves.roomCode, room.code));
        await deleteBattleRows(ctx, room.code);
      }
      continue;
    }
    if (expired && !idle && !allGone &&
        room.phase === "picking" && room.graceUsed === 1) {
      /* Everyone already locked: the picking countdown must never
         dissolve the room out from under a battle that is starting
         (host device backgrounded/throttled, its init record still
         in flight, or a guest about to rescue-init). While at
         least one locked player is still polling, roll the init
         window forward instead of releasing; once everyone has
         been silent for two minutes the room releases as usual
         (the all-gone watchdog reaches the same end). A landed
         init record flips the phase to playing with the 2-hour
         battle clock, so this only bridges the gap. */
      const players = await playersOf(ctx, room.code);
      const allLocked = players.length >= 2 &&
        players.every((p) => p.locked === 1);
      const someoneFresh = players.some(
        (p) => p.leftAt == null && now - p.lastSeenAt <= 120_000);
      if (allLocked && someoneFresh) {
        await db
          .update(schema.rooms)
          .set({ expiresAt: now + PICKING_GRACE_MS })
          .where(and(
            eq(schema.rooms.code, room.code),
            eq(schema.rooms.phase, "picking"),
            eq(schema.rooms.graceUsed, 1),
            lt(schema.rooms.expiresAt, now),
          ));
        continue;
      }
    }
    /* Release under whichever reasons still hold at claim time:
       a touch that refreshed the activity clock, or a heartbeat
       that came back, saves the room from that reason. */
    const reasons: SQL[] = [];
    if (expired) reasons.push(expiredClaim(now));
    if (idle) reasons.push(idleClaim(now));
    if (allGone) reasons.push(allGoneClaim(now));
    const claim = reasons.length === 1
      ? reasons[0]!
      : sql`(${sql.join(reasons, sql` OR `)})`;
    if (await dissolveRoom(ctx, room, claim)) releasedAny = true;
  }
  /* Orphan sweep: a join that raced a room release can leave a
     player/spectator row pointing at a room that no longer exists.
     Such rows are never legitimate (rooms are created before their
     first member, atomically) and would block seat/spectator reuse
     if the code is recycled, so clear them on sight. */
  if (releasedAny) {
    await db.delete(schema.roomPlayers).where(and(
      lt(schema.roomPlayers.lastSeenAt, now),
      sql`room_code NOT IN (SELECT code FROM rooms)`,
    ));
    await db.delete(schema.roomSpectators).where(and(
      lt(schema.roomSpectators.lastSeenAt, now),
      sql`room_code NOT IN (SELECT code FROM rooms)`,
    ));
    await db.delete(schema.roomTurnMoves).where(
      sql`room_code NOT IN (SELECT code FROM rooms)`,
    );
    await db.delete(schema.roomFlowMarks).where(
      sql`room_code NOT IN (SELECT code FROM rooms)`,
    );
    await deleteOrphanBattleRows(ctx);
  }
}

/** Compact seats to 0..n-1 preserving order. Seat must equal the
 * player's index in the battle, so a lobby/picking leave (or a
 * rematch dropping left players) must not leave a seat gap: the
 * gapped seat would never be "current" and the missing seat would
 * stall turns. Two-phase via a +100 offset to dodge the
 * (room_code, seat) unique index mid-compaction. Clients pick up
 * their new seat on the next poll. */
async function reseatPlayers(ctx: Ctx, code: string): Promise<void> {
  const db = ctx.db<typeof schema>();
  const players = await playersOf(ctx, code);
  if (players.every((p, i) => p.seat === i)) return;
  for (const p of players) {
    await db.update(schema.roomPlayers)
      .set({ seat: p.seat + 100 })
      .where(eq(schema.roomPlayers.id, p.id));
  }
  for (const [i, p] of players.entries()) {
    await db.update(schema.roomPlayers)
      .set({ seat: i })
      .where(eq(schema.roomPlayers.id, p.id));
  }
}

async function loadRoom(ctx: Ctx, code: string): Promise<Room | null> {
  const rows = await ctx
    .db<typeof schema>()
    .select()
    .from(schema.rooms)
    .where(eq(schema.rooms.code, code))
    .limit(1);
  return rows[0] ?? null;
}

async function playersOf(ctx: Ctx, code: string): Promise<Player[]> {
  return ctx
    .db<typeof schema>()
    .select()
    .from(schema.roomPlayers)
    .where(eq(schema.roomPlayers.roomCode, code))
    .orderBy(asc(schema.roomPlayers.seat));
}

function meOf(players: Player[], deviceTag: string): Player | null {
  return players.find((p) => p.seatDeviceTag === deviceTag) ?? null;
}

/* Clients generate their device tag and reuse it across join /
   create retries, so a request that landed but whose response was
   lost returns the same seat / room instead of a duplicate. A
   client device tag is only shown for a brand-new seat when no other
   row anywhere already holds it. */
async function deviceTagInUse(ctx: Ctx, deviceTag: string): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const [p, s, r] = await Promise.all([
    db.select({ id: schema.roomPlayers.id }).from(schema.roomPlayers)
      .where(eq(schema.roomPlayers.seatDeviceTag, deviceTag)).limit(1),
    db.select({ id: schema.roomSpectators.id }).from(schema.roomSpectators)
      .where(eq(schema.roomSpectators.screenDeviceTag, deviceTag)).limit(1),
    db.select({ code: schema.rooms.code }).from(schema.rooms)
      .where(eq(schema.rooms.hostDeviceTag, deviceTag)).limit(1),
  ]);
  return p.length > 0 || s.length > 0 || r.length > 0;
}
const deviceTagSchema = z.string().trim().regex(/^[A-Za-z0-9-]{16,64}$/);

type Spectator = typeof schema.roomSpectators.$inferSelect;

/** Who applies queued moves to the shared battle: the host device
 * while it is fresh (player or TV), else the lowest-seat fresh
 * player. Deterministic from last-seen times so every device and
 * the server agree; only the driver receives pending moves and
 * the unredacted guru financials needed to apply them. */
function electDriver(
  room: Room, players: Player[], spectators: Spectator[], now: number,
): { deviceTag: string; seat: number | null } {
  const hostPlayer = players.find((pl) => pl.seatDeviceTag === room.hostDeviceTag);
  const hostSpectator = spectators.find((sp) => sp.screenDeviceTag === room.hostDeviceTag);
  const hostLastSeen = hostPlayer?.lastSeenAt ?? hostSpectator?.lastSeenAt ?? 0;
  if (now - hostLastSeen <= DRIVER_STALE_MS || !players.length) {
    return { deviceTag: room.hostDeviceTag, seat: hostPlayer?.seat ?? null };
  }
  const fresh = players
    .filter((pl) => pl.leftAt == null && now - pl.lastSeenAt <= DRIVER_STALE_MS)
    .sort((a, b) => a.seat - b.seat);
  if (fresh[0]) return { deviceTag: fresh[0].seatDeviceTag, seat: fresh[0].seat };
  return { deviceTag: room.hostDeviceTag, seat: hostPlayer?.seat ?? null };
}

const playerView = z.object({
  seat: z.number(),
  name: z.string(),
  roleId: z.string().nullable(),
  locked: z.boolean(),
  isHost: z.boolean(),
  online: z.boolean(),
  left: z.boolean(),
  lastSeenAgoMs: z.number(),
});

function toPlayerView(p: Player, now: number, hostDeviceTag = ""): z.infer<typeof playerView> {
  return {
    seat: p.seat,
    name: p.name,
    roleId: p.roleId,
    locked: p.locked === 1,
    /* Host is whoever holds the room's host device tag — never the flag
       alone (a TV-host room's first joiner must not look like host). */
    isHost: hostDeviceTag !== "" && p.seatDeviceTag === hostDeviceTag,
    online: p.leftAt == null && now - p.lastSeenAt <= OFFLINE_MS,
    left: p.leftAt != null,
    lastSeenAgoMs: Math.max(0, now - p.lastSeenAt),
  };
}

/* Room flow marks (room_flow_marks): key connection / picking /
   battle-start moments marked by devices, plus server-side
   init outcomes. Fixed typed fields only — event name, seat,
   phase, version, short error code, timing. Never names, device
   tags, return codes or free text, so the marks can be read back
   to check a failed start without carrying anything private. */
const FLOW_EVENTS = [
  "room_created", "room_create_failed", "joined", "join_failed",
  "spectator_joined", "spectator_join_failed", "return_failed",
  "picking_started", "picking_start_failed", "role_locked",
  "role_lock_failed", "all_locked_seen", "init_generated",
  "init_waiting", "init_send_failed", "init_rejected",
  "init_recorded", "init_confirmed", "battle_shown",
  "poll_failed", "room_exited",
] as const;
type FlowEvent = (typeof FLOW_EVENTS)[number];
const FLOW_MARK_RETENTION_MS = 24 * 60 * 60 * 1000;

function flowMarkStatement(
  ctx: Ctx,
  row: {
    code: string;
    seat: number | null;
    isHost: boolean;
    isSpectator: boolean;
    event: FlowEvent;
    phase: Room["phase"] | null;
    version: number | null;
    errorCode: string | null;
    durationMs: number | null;
    playerCount: number | null;
    now: number;
  },
): BatchItem<"sqlite"> {
  return ctx.db<typeof schema>().insert(schema.roomFlowMarks).values({
    roomCode: row.code,
    seat: row.seat,
    isHost: row.isHost ? 1 : 0,
    isSpectator: row.isSpectator ? 1 : 0,
    event: row.event,
    phase: row.phase,
    stateVersion: row.version,
    errorCode: row.errorCode,
    durationMs: row.durationMs,
    playerCount: row.playerCount,
    createdAt: row.now,
  });
}

/** Fire-and-forget flow mark for paths that must not fail or
 *  slow down because of marking (init rejections). The retention
 *  prune rides along at most every 10 minutes per isolate: a
 *  delete scan on every mark competed with the init record it
 *  was meant to diagnose. */
let lastFlowPruneAt = 0;
async function writeFlowMark(
  ctx: Ctx,
  row: Parameters<typeof flowMarkStatement>[1],
): Promise<void> {
  try {
    const db = ctx.db<typeof schema>();
    const statements: BatchItem<"sqlite">[] = [flowMarkStatement(ctx, row)];
    if (row.now - lastFlowPruneAt > 10 * 60 * 1000) {
      lastFlowPruneAt = row.now;
      statements.push(
        db.delete(schema.roomFlowMarks)
          .where(lt(schema.roomFlowMarks.createdAt, row.now - FLOW_MARK_RETENTION_MS)),
      );
    }
    const [first, ...rest] = statements;
    if (first) await db.batch([first, ...rest]);
  } catch { /* marking never blocks the game */ }
}

const settingsSchema = z.object({
  goal: z.union([z.literal(12000000), z.literal(20000000)]),
  etfRate: z.number().min(0).max(1),
  margin: z.boolean(),
});

/* Record one typed battle version (shared by updateRoomBattle and
   the compact recordInitBattle): optimistic version claim, writer
   election, continuity check, one batch for rows + version switch.
   Every return carries the same all-present fields so response
   validation can never be the reason a landed record reads as
   failed on the sender. */
type RecordBattleResult = {
  ok: boolean;
  error: string | null;
  version: number;
  monthDeadlineAt: number | null;
  interactDeadlineAt: number | null;
};
async function recordBattle(
  ctx: Ctx,
  args: {
    code: string;
    deviceTag: string;
    baseBattleVersion: number;
    battle: Battle;
    appliedMoveIds?: number[];
  },
): Promise<RecordBattleResult> {
  const now = Date.now();
  /* Parallel loads + one battle load below: this record used
     to pay ~10 sequential round trips, and with six devices
     polling it timed out at ~2.7s (409 outcome unknown) on
     every retry, so the battle never landed server-side.
     The expiry purge only runs past this room's deadline:
     during the 60s init window it was a pure scan in front
     of the one record everyone is waiting on. */
  let [room, players] = await Promise.all([
    loadRoom(ctx, args.code),
    playersOf(ctx, args.code),
  ]);
  if (!room || room.expiresAt < now) {
    await purgeExpired(ctx, now);
    [room, players] = await Promise.all([
      loadRoom(ctx, args.code),
      playersOf(ctx, args.code),
    ]);
  }
  if (!room) return { ok: false, error: "expired_or_not_found", version: 0, monthDeadlineAt: null, interactDeadlineAt: null };
  const me = meOf(players, args.deviceTag);
  const iAmHost = args.deviceTag === room.hostDeviceTag;
  if (!me && !iAmHost) return { ok: false, error: "not_member", version: room.version, monthDeadlineAt: null, interactDeadlineAt: null };
  /* Left players handed their character to the CPU; their old
     seat tag must not drive it again. */
  if (me && me.leftAt != null) {
    return { ok: false, error: "not_member", version: room.version, monthDeadlineAt: null, interactDeadlineAt: null };
  }
  /* Init refusals join the room flow marks (picking only; in-month
     refusals are routine driver-election noise). */
  const rejectInit = async (error: string) => {
    if (room.phase === "picking") {
      await writeFlowMark(ctx, {
        code: args.code, seat: me?.seat ?? null, isHost: iAmHost,
        isSpectator: !me, event: "init_rejected", phase: room.phase,
        version: room.version, errorCode: error, durationMs: null,
        playerCount: players.length, now,
      });
    }
    return {
      ok: false, error, version: room.version,
      monthDeadlineAt: null, interactDeadlineAt: null,
    };
  };
  if (args.baseBattleVersion !== room.version) {
    return rejectInit("stale");
  }
  const incoming = sanitizeBattle(args.battle);
  if (!incoming ||
      incoming.players.length !== players.length ||
      incoming.players.some((bp, i) => {
        /* Compare against the roster name as sanitizeBattle
           carries it, so a seat name with markup characters can
           never wedge every record on bad_state. */
        const rosterName =
          sanitizeDisplayText(players[i]?.name ?? "").slice(0, 24) ||
          `Player ${i + 1}`;
        return bp.name !== rosterName ||
          bp.roleId !== players[i]?.roleId ||
          bp.isCpu;
      })) {
    return rejectInit("bad_state");
  }
  /* The current battle is loaded once and doubles as the
     summary (screen/month/pendingSettle/deadline); the old
     path loaded the summary row, then the whole battle
     (which re-loaded the summary) as separate round trips. */
  const roomBattle = room.phase === "playing" || room.phase === "finished"
    ? await loadBattle(ctx, args.code, room.version)
    : null;
  const summary = roomBattle
    ? {
        pendingSettle: roomBattle.pendingSettle ? 1 : 0,
        screen: roomBattle.screen,
        month: roomBattle.month,
        monthDeadlineAt: roomBattle.monthDeadlineAt,
      }
    : room.phase === "playing" || room.phase === "finished"
      ? await loadBattleSummary(ctx, args.code, room.version)
      : null;
  const hostPlayer = players.find((pl) => pl.seatDeviceTag === room.hostDeviceTag);
  /* Spectators only matter when the host is the TV screen;
     a player host's freshness is already in the roster. */
  const spectators = hostPlayer
    ? []
    : await ctx
      .db<typeof schema>()
      .select()
      .from(schema.roomSpectators)
      .where(eq(schema.roomSpectators.roomCode, args.code));
  const hostSpectator = spectators.find((sp) => sp.screenDeviceTag === room.hostDeviceTag);
  const hostLastSeen = hostPlayer?.lastSeenAt ?? hostSpectator?.lastSeenAt ?? 0;
  const hostOffline = now - hostLastSeen > OFFLINE_MS;
  /* Final settlement (last 20s): host, or the elected settler when
     the host device has gone silent, may record the result. */
  const finalWindow = room.expiresAt - now <= FINAL_REVEAL_MS;
  const hostStale = now - hostLastSeen > STALE_MS;
  const freshSeats = players
    .filter((pl) => pl.leftAt == null && now - pl.lastSeenAt <= STALE_MS)
    .map((pl) => pl.seat);
  const settlerSeat = !hostStale
    ? (hostPlayer?.seat ?? null)
    : freshSeats.length
      ? Math.min(...freshSeats)
      : null;
  const iAmSettler = iAmHost || (me != null && settlerSeat === me.seat);
  let allowed = false;
  if (room.phase === "picking") {
    /* Exactly ONE device records the initial battle: the host.
       Everyone else waits for the recorded battle and shows
       that — when every device generated and recorded its own
       month 1, the records queued behind each other, timed
       out, and each phone played a different random board.
       Rescue init is also a single designated device (the
       lowest-seat fresh non-host player), and only when the
       host device went silent (>8s) or everyone has been
       locked 20s with no battle recorded (host present but
       its record wedged). A racing host record loses on
       version and that device shows the winning battle. */
    const freshNonHostSeats = players
      .filter((pl) => pl.leftAt == null &&
        now - pl.lastSeenAt <= STALE_MS &&
        pl.seatDeviceTag !== room.hostDeviceTag)
      .map((pl) => pl.seat);
    const allLockedAt = Math.max(
      0, ...players.map((pl) => pl.lockedAt ?? 0));
    const initFallback =
      room.graceUsed === 1 && me != null &&
      freshNonHostSeats.length > 0 &&
      Math.min(...freshNonHostSeats) === me.seat &&
      (hostStale ||
        (allLockedAt > 0 && now - allLockedAt >= 20_000));
    allowed = (iAmHost || initFallback) && players.length >= 2 &&
      players.every((pl) => pl.locked === 1);
  } else if (room.phase === "playing" || room.phase === "finished") {
    if (finalWindow && iAmSettler) allowed = true;
    else if (summary?.pendingSettle === 1) {
      /* Host, or the elected stand-in settler once the host has
         been silent past the driver-election staleness (8s) —
         otherwise an all-done month could sit unsettled while
         the host device is merely backgrounded. */
      allowed = iAmHost || hostOffline ||
        (hostStale && me != null && settlerSeat === me.seat);
    } else if (
      (iAmHost ||
        (hostStale &&
          electDriver(room, players, spectators, now).deviceTag ===
            args.deviceTag)) &&
      (summary?.screen === "settle" ||
        summary?.screen === "win" ||
        (summary != null && incoming.month > summary.month))
    ) {
      /* Host month-start / settle-screen transitions — or the
         server-elected replacement driver once the host has been
         silent past 8s (closed tab, not a clean Leave), so the
         room never stalls on "Waiting for host…" at settlement.
         A blanket host allowance let a stale/frozen host battle
         overwrite the current player's trades (room 3499). */
      allowed = true;
    } else if (iAmHost && !me && summary?.screen !== "game") allowed = true;
    else {
      /* Simultaneous turns: only the elected driver records
         in-month battle versions (it applied the queued moves
         in timestamp order). Everyone else submits moves. */
      const driver = electDriver(room, players, spectators, now);
      allowed = args.deviceTag === driver.deviceTag;
    }
  }
  if (!allowed) return rejectInit("not_your_turn");

  /* Preserve secrets the writer never received: a driver who
     only holds the redacted copy records null secrets, so
     keep the room's planned moves / news truth / other
     players' intel. A writer with fresh secrets (host
     starting a month, settler) overwrites. Each secret is
     preserved independently, same-month only, so a fresh
     month never inherits last month's index move. */
  /* Continuity: a record must descend from the room battle.
     Same month keeps the same headline and month-start prices
     (trades/specials/settlement never change those); a new
     month starts from the settlement's exact prices, cash and
     positions. A mismatched local battle — the losing side of a
     host/guest init race, a reclaim that generated its own
     month 1 — fails this even if its base version is current,
     so it can never overwrite the shared battle and revert
     other players' trades or done flags. The sender shows
     the room battle instead. */
  if (roomBattle) {
    const near = (a: number, b: number) => Math.abs(a - b) <= 0.01;
    const sameMonth = incoming.month === roomBattle.month;
    const nextMonth = incoming.month === roomBattle.month + 1 &&
      roomBattle.screen === "settle" && incoming.screen === "game";
    let continuous = sameMonth || nextMonth;
    if (continuous && sameMonth) {
      continuous = incoming.newsId === roomBattle.newsId &&
        !(roomBattle.screen === "settle" && incoming.screen === "game") &&
        !(roomBattle.screen === "win" && incoming.screen !== "win") &&
        incoming.stocks.every((st, i) =>
          near(st.monthStartPrice, roomBattle.stocks[i]?.monthStartPrice ?? -1));
    }
    if (continuous && nextMonth) {
      const positionsKey = (positions: typeof incoming.players[number]["positions"]) =>
        positions
          .map((pos) => `${pos.side}:${pos.stockCode}:${pos.shares.toFixed(6)}:${pos.avgPrice.toFixed(4)}`)
          .sort()
          .join("|");
      continuous =
        incoming.stocks.every((st, i) =>
          near(st.price, roomBattle.stocks[i]?.price ?? -1) &&
          near(st.monthStartPrice, roomBattle.stocks[i]?.price ?? -1)) &&
        incoming.players.every((bp, i) => {
          const sp = roomBattle.players[i];
          return sp != null && near(bp.cashNtd, sp.cashNtd) &&
            positionsKey(bp.positions) === positionsKey(sp.positions);
        });
    }
    if (!continuous) {
      return { ok: false, error: "mismatched", version: room.version, monthDeadlineAt: null, interactDeadlineAt: null };
    }
  }
  if (roomBattle && incoming.month === roomBattle.month) {
    if (incoming.plannedMoves == null) incoming.plannedMoves = roomBattle.plannedMoves;
    if (incoming.newsTrue == null) incoming.newsTrue = roomBattle.newsTrue;
    if (incoming.pendingNewsId == null) {
      incoming.pendingNewsId = roomBattle.pendingNewsId;
    }
    if (incoming.marketMovePct == null) {
      incoming.marketMovePct = roomBattle.marketMovePct;
    }
    if (incoming.restMovePct == null) incoming.restMovePct = roomBattle.restMovePct;
    if (incoming.onlyfansReveals == null) {
      incoming.onlyfansReveals = roomBattle.onlyfansReveals;
    }
  }
  if (roomBattle) {
    incoming.players = incoming.players.map((bp, i) => {
      const roomIntel = roomBattle.players[i]?.intel;
      return bp.intel == null && roomIntel != null && i !== (me?.seat ?? -1)
        ? { ...bp, intel: roomIntel }
        : bp;
    });
  }
  /* Repair a missing guru frozen book on record so the stored
     battle is always complete for every reader: same month
     keeps the room's frozen book; a fresh month (or a battle
     that never had one, e.g. recorded by a cached older
     client) falls back to the guru's month-start cash with
     no positions, which preserves trade secrecy. */
  for (const guruSeat of guruSeatsOf(incoming)) {
    if (incoming.guruFrozen.some((f) => f.seat === guruSeat)) continue;
    const roomFrozen = roomBattle && incoming.month === roomBattle.month
      ? roomBattle.guruFrozen.find((f) => f.seat === guruSeat)
      : undefined;
    incoming.guruFrozen.push(roomFrozen ?? {
      seat: guruSeat,
      cashNtd: incoming.players[guruSeat]?.monthStart?.cashNtd ?? 0,
      positions: [],
    });
  }
  const phase =
    incoming.screen === "win"
      ? "finished"
      : room.phase === "picking"
        ? "playing"
        : room.phase;
  /* The 2-hour battle clock starts when the battle does;
     lobby and picking time never count toward it. */
  const expiresAt =
    room.phase === "picking" ? now + BATTLE_TTL_MS : room.expiresAt;
  /* Month clock: stamped server-side when a month starts
     (battle init or host next-month record) so every device
     counts the same 2 minutes; in-month driver records can
     never extend it. */
  const monthStarted = incoming.screen === "game" && !incoming.pendingSettle &&
    incoming.winnerSeat == null &&
    (room.phase === "picking" ||
      (summary != null && incoming.month > summary.month));
  if (monthStarted) {
    incoming.monthDeadlineAt = now + MONTH_TTL_MS;
  } else if (incoming.screen === "game" && summary?.monthDeadlineAt != null) {
    incoming.monthDeadlineAt = summary.monthDeadlineAt;
  } else if (incoming.screen === "game" && !incoming.pendingSettle &&
      incoming.winnerSeat == null && incoming.monthDeadlineAt == null) {
    incoming.monthDeadlineAt = now + MONTH_TTL_MS;
  }
  /* Interaction-card clock: stamped server-side when the
     phase first records at settlement; driver records
     during the phase can never extend it. The next month
     cannot start while a draw is still unchosen (the driver
     auto-resolves offline/idle holders at the deadline). */
  if (incoming.interact) {
    if (roomBattle?.interact?.month === incoming.interact.month &&
        roomBattle.interact.deadlineAt != null) {
      incoming.interact.deadlineAt = roomBattle.interact.deadlineAt;
    } else if (incoming.interact.deadlineAt == null) {
      incoming.interact.deadlineAt = now + INTERACT_TTL_MS;
    }
  }
  if (roomBattle?.interact && incoming.month > roomBattle.month &&
      roomBattle.interact.draws.some((d) => !d.resolved)) {
    return { ok: false, error: "interact_pending", version: room.version, monthDeadlineAt: null, interactDeadlineAt: null };
  }
  /* All-done normalization: a battle where every player is
     done must carry pendingSettle, or no device ever settles
     the month. Skipped while unapplied moves for the month
     remain (a queued trade/done must still land; the driver
     flips the flag after applying the last move). */
  const db = ctx.db<typeof schema>();
  if (
    incoming.screen === "game" && !incoming.pendingSettle &&
    incoming.winnerSeat == null &&
    incoming.players.every((bp) => bp.done)
  ) {
    const pending = await db
      .select({ id: schema.roomTurnMoves.id })
      .from(schema.roomTurnMoves)
      .where(and(
        eq(schema.roomTurnMoves.roomCode, args.code),
        eq(schema.roomTurnMoves.month, incoming.month),
        sql`${schema.roomTurnMoves.appliedAt} IS NULL`,
      ));
    const applied = new Set(args.appliedMoveIds ?? []);
    if (pending.every((r) => applied.has(r.id))) {
      incoming.pendingSettle = true;
    }
  }
  /* ONE batch round trip for the whole record: the next
     battle version's rows (invisible while rooms.version
     still names the old version), the version switch, applied
     moves and the writer's heartbeat. This used to be three
     sequential batches plus a re-read plus a 20-table delete
     sweep on EVERY record — under six polling devices the
     init record alone took ~2.7s and timed out (409) on
     every retry, so no battle ever landed. The move updates
     are guarded on the new version existing, so a lost claim
     can never mark moves applied. */
  /* Published battle versions are immutable: a record never
     deletes or overwrites rows at a version another retry may
     have claimed. Allocate above the highest stored version for
     the room, so any number of unclaimed orphan snapshots (a
     record whose claim lost, a crashed writer) can never block
     saves — clearing an orphan raced a concurrent claim and
     could leave two different boards under one version number,
     and a fixed retry window above base+1 wedged once five
     orphans piled up. The claim below still switches
     rooms.version from the base version, so exactly one record
     wins; a lost claim leaves its rows as an orphan, removed
     later by the superseded-version sweep after a successful
     claim. */
  /* Month closure is atomic with move acceptance: a record that
     closes the month (pendingSettle, settle/win screen, next
     month, final settlement) must include every accepted move
     for that month. A move accepted after the driver read the
     queue but before this record commits would otherwise be
     deleted unapplied by next-month cleanup while its sender
     holds a move id. Refuse here (driver refetches the queue,
     applies it, retries) and guard the claim below the same
     way, so a move landing between this check and the batch
     also blocks closure instead of disappearing. */
  const closesMonth = roomBattle != null && (
    (incoming.pendingSettle && !roomBattle.pendingSettle) ||
    (roomBattle.screen === "game" && incoming.screen !== "game") ||
    incoming.month > roomBattle.month ||
    (incoming.finalSettled && !roomBattle.finalSettled) ||
    (incoming.winnerSeat != null && roomBattle.winnerSeat == null));
  if (closesMonth && roomBattle) {
    const applied = new Set(args.appliedMoveIds ?? []);
    const unapplied = await db
      .select({ id: schema.roomTurnMoves.id })
      .from(schema.roomTurnMoves)
      .where(and(
        eq(schema.roomTurnMoves.roomCode, args.code),
        eq(schema.roomTurnMoves.month, roomBattle.month),
        sql`${schema.roomTurnMoves.appliedAt} IS NULL`,
      ));
    if (unapplied.some((r) => !applied.has(r.id))) {
      return { ok: false, error: "moves_pending", version: room.version, monthDeadlineAt: null, interactDeadlineAt: null };
    }
  }
  const maxStored = await db
    .select({
      maxVersion: sql<number>`COALESCE(MAX(${schema.roomBattle.stateVersion}), 0)`,
    })
    .from(schema.roomBattle)
    .where(eq(schema.roomBattle.roomCode, args.code));
  let newVersion = Math.max(
    room.version + 1, (maxStored[0]?.maxVersion ?? 0) + 1);
  const buildRecord = (version: number) => {
  const battleStatements = battleVersionStatements(
    ctx, args.code, version, incoming);
  const claimIndex = battleStatements.length;
  const statements: BatchItem<"sqlite">[] = [
    ...battleStatements,
    /* The claim also requires the roster to still be exactly the
       players this battle was built for. Battle records are not
       serialized with joins (locking them wedged init retries),
       so a friend joining during picking could land between the
       roster check above and this batch: without the count
       guard the phase flipped to playing with the joiner seated
       outside the battle, and every later record then failed
       the roster check — a wedged game. With it, the claim
       simply loses, the initializer rebuilds month 1 from the
       grown roster, and a joiner who lands after the claim
       sees phase playing on its post-insert re-check and
       removes itself. */
    db.update(schema.rooms)
      .set({ version, phase, expiresAt })
      .where(and(
        eq(schema.rooms.code, args.code),
        eq(schema.rooms.version, args.baseBattleVersion),
        sql`(SELECT COUNT(*) FROM room_players WHERE room_code = ${args.code}) = ${players.length}`,
        ...(closesMonth && roomBattle
          ? [sql`NOT EXISTS (SELECT 1 FROM room_turn_moves
              WHERE room_code = ${args.code}
                AND month = ${roomBattle.month}
                AND applied_at IS NULL
                ${args.appliedMoveIds?.length
                  ? sql`AND id NOT IN (${sql.join(
                      args.appliedMoveIds.map((id) => sql`${id}`), sql`, `)})`
                  : sql``})`]
          : []),
      ))
      .returning({ version: schema.rooms.version }),
  ];
  if (args.appliedMoveIds?.length) {
    statements.push(db.run(sql`
      UPDATE room_turn_moves SET applied_at = ${now}, outcome = 'applied'
      WHERE room_code = ${args.code} AND applied_at IS NULL
        AND id IN (${sql.join(
          args.appliedMoveIds.map((id) => sql`${id}`), sql`, `)})
        AND EXISTS (SELECT 1 FROM rooms
                    WHERE code = ${args.code} AND version = ${version})
    `));
  }
  if (monthStarted) {
    /* Queued actions from the previous month never carry over. */
    statements.push(db.run(sql`
      DELETE FROM room_turn_moves
      WHERE room_code = ${args.code} AND applied_at IS NULL
        AND month < ${incoming.month}
        AND EXISTS (SELECT 1 FROM rooms
                    WHERE code = ${args.code} AND version = ${version})
    `));
  }
  if (me) {
    statements.push(db.update(schema.roomPlayers)
      .set({ lastSeenAt: now })
      .where(eq(schema.roomPlayers.id, me.id)));
  }
  if (room.phase === "picking") {
    /* The init_recorded flow mark rides the same batch,
       guarded on the claim landing — a separate mark write
       after the record was one more round trip before the
       host could show month 1. */
    statements.push(db.run(sql`
      INSERT INTO room_flow_marks
        (room_code, seat, is_host, is_spectator, event, phase,
         state_version, error_code, duration_ms, player_count, created_at)
      SELECT ${args.code}, ${me?.seat ?? null}, ${iAmHost ? 1 : 0},
             ${me ? 0 : 1}, 'init_recorded', ${phase},
             ${version}, NULL, NULL, ${players.length}, ${now}
      WHERE EXISTS (SELECT 1 FROM rooms
                    WHERE code = ${args.code} AND version = ${version})
    `));
  }
  return { statements, claimIndex };
  };
  const runRecord = async (version: number): Promise<boolean> => {
    const { statements, claimIndex } = buildRecord(version);
    const [first, ...rest] = statements;
    if (!first) return false;
    const results = await db.batch([first, ...rest]) as unknown[];
    const claimed = results[claimIndex] as { version: number }[] | undefined;
    return !!claimed?.length;
  };
  let claimed = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      claimed = await runRecord(newVersion);
      break;
    } catch {
      /* The batch threw. Three cases: a concurrent record
         already claimed a version (report stale, never delete
         its rows); an orphan snapshot landed at our allocated
         version between the MAX read and this batch (its
         summary row exists while the room is still on the base
         version — leave it untouched and allocate the next
         version); or the write itself was refused (report
         record_failed). Never rethrow: a thrown record reads on
         the sender as outcome-unknown (409), so it retries blind
         and the room sits in picking; a definite refusal lets it
         confirm by polling and retry with backoff, and the flow
         mark names the server-side failure instead of a
         platform code. */
      const check = await loadRoom(ctx, args.code).catch(() => null);
      if (!check || check.version !== args.baseBattleVersion) {
        return { ok: false, error: "stale", version: check?.version ?? room.version, monthDeadlineAt: null, interactDeadlineAt: null };
      }
      const orphan = await loadBattleSummary(ctx, args.code, newVersion)
        .catch(() => null);
      if (!orphan) return rejectInit("record_failed");
      /* Orphan snapshot at this version: immutable — allocate
         the next version instead of clearing it. */
      newVersion++;
      if (attempt === 4) return rejectInit("record_failed");
    }
  }
  if (!claimed) {
    /* The version switch matched no room row: a concurrent
       record moved first. Our rows at newVersion stay as an
       unclaimed orphan — never deleted here, because a racing
       retry may have claimed that version between any check
       and a delete. The superseded sweep removes orphans once
       a newer version is current. */
    const check = await loadRoom(ctx, args.code).catch(() => null);
    return { ok: false, error: "stale", version: check?.version ?? room.version, monthDeadlineAt: null, interactDeadlineAt: null };
  }
  /* Superseded-version sweep every 4th record instead of every
     record, and whenever this record allocated past orphans:
     readers only ever see rooms.version, so keeping a few old
     versions briefly is harmless and the 20-table delete stays
     off the hot path. */
  if (newVersion % 4 === 0 || newVersion > room.version + 1) {
    /* Housekeeping only: the record has landed, so a sweep
       failure must never turn it into an outcome-unknown. */
    await deleteOlderBattleVersions(ctx, args.code, newVersion)
      .catch(() => undefined);
  }
  ctx.invalidateQueries();
  return {
    ok: true, error: null, version: newVersion,
    monthDeadlineAt: incoming.monthDeadlineAt,
    interactDeadlineAt: incoming.interact?.deadlineAt ?? null,
  };
}
void recordBattle;

function roomSettings(room: Room): { goal: number; etfRate: number; margin: boolean } {
  return {
    goal: room.goalNtd,
    etfRate: room.dividendRate,
    margin: room.marginEnabled === 1,
  };
}

/* Publish a server-generated battle as the next immutable version.
   The claim still switches rooms.version from the base version, so
   exactly one writer wins. Month closure carries the same
   unapplied-moves guard the old recordBattle had: a move the
   server accepted after the simulation read the queue must never
   be deleted unapplied by settlement / month advance, so a
   closing publish refuses with moves_pending (the caller reloads
   the queue, applies it, and retries) and the claim UPDATE itself
   re-checks inside the publishing batch. Moves the simulation
   terminalized as game_ended (accepted behind a winning move,
   never executed) count as included in the closure and get their
   outcome stamped in this same batch, guarded on the claim.
   A month-1 publish additionally requires the caller's startup
   lease to still be the room's live lease, in the claim itself:
   an attempt that lost its lease (expired and reclaimed, or
   cleared by a return to the lobby / a picking joiner) can never
   publish its board over the current attempt. */
async function publishServerBattle(
  ctx: Ctx,
  args: {
    code: string;
    baseVersion: number;
    battle: Battle;
    appliedMoveIds?: number[];
    gameEndedMoveIds?: number[];
    startupLeaseToken?: string;
    monthStarted: boolean;
  },
): Promise<{ ok: boolean; error: string | null; version: number }> {
  const now = Date.now();
  const room = await loadRoom(ctx, args.code);
  if (!room || room.version !== args.baseVersion) {
    return { ok: false, error: "stale", version: room?.version ?? 0 };
  }
  if (room.phase === "picking" &&
      (room.startupLeaseToken == null ||
       room.startupLeaseToken !== args.startupLeaseToken ||
       room.startupLeaseExpiresAt <= now)) {
    return { ok: false, error: "stale", version: room.version };
  }
  const terminalMoveIds = [
    ...(args.appliedMoveIds ?? []),
    ...(args.gameEndedMoveIds ?? []),
  ];
  const players = await playersOf(ctx, args.code);
  const incoming = sanitizeBattle(args.battle);
  if (!incoming || incoming.players.length !== players.length) {
    return { ok: false, error: "bad_state", version: room.version };
  }
  const summary = room.phase === "playing" || room.phase === "finished"
    ? await loadBattleSummary(ctx, args.code, room.version)
    : null;
  const roomBattle = summary
    ? await loadBattle(ctx, args.code, room.version, summary)
    : null;
  const phase = incoming.screen === "win"
    ? "finished"
    : room.phase === "picking"
      ? "playing"
      : room.phase;
  const expiresAt = room.phase === "picking" ? now + BATTLE_TTL_MS : room.expiresAt;
  if (args.monthStarted) {
    incoming.monthDeadlineAt = now + MONTH_TTL_MS;
  } else if (incoming.screen === "game" && summary?.monthDeadlineAt != null) {
    incoming.monthDeadlineAt = summary.monthDeadlineAt;
  }
  if (incoming.interact) {
    if (roomBattle?.interact?.month === incoming.interact.month &&
        roomBattle.interact.deadlineAt != null) {
      incoming.interact.deadlineAt = roomBattle.interact.deadlineAt;
    } else if (incoming.interact.deadlineAt == null) {
      incoming.interact.deadlineAt = now + INTERACT_TTL_MS;
    }
  }
  const db = ctx.db<typeof schema>();
  /* Month closure is atomic with move acceptance (mirrors
     recordBattle): a publish that closes the month —
     pendingSettle, settle/win screen, next month, final
     settlement — must include every accepted move for that
     month. The pre-check refuses early without writing orphan
     rows; the claim below re-checks in the same batch, so a
     move landing between this check and the batch also blocks
     closure instead of disappearing. */
  const closesMonth = roomBattle != null && (
    (incoming.pendingSettle && !roomBattle.pendingSettle) ||
    (roomBattle.screen === "game" && incoming.screen !== "game") ||
    incoming.month > roomBattle.month ||
    (incoming.finalSettled && !roomBattle.finalSettled) ||
    (incoming.winnerSeat != null && roomBattle.winnerSeat == null));
  const unappliedBlocking = async (): Promise<boolean> => {
    if (!closesMonth || !roomBattle) return false;
    const applied = new Set(terminalMoveIds);
    const unapplied = await db
      .select({ id: schema.roomTurnMoves.id })
      .from(schema.roomTurnMoves)
      .where(and(
        eq(schema.roomTurnMoves.roomCode, args.code),
        eq(schema.roomTurnMoves.month, roomBattle.month),
        sql`${schema.roomTurnMoves.appliedAt} IS NULL`,
      ));
    return unapplied.some((r) => !applied.has(r.id));
  };
  if (await unappliedBlocking()) {
    return { ok: false, error: "moves_pending", version: room.version };
  }
  const maxStored = await db
    .select({
      maxVersion: sql<number>`COALESCE(MAX(${schema.roomBattle.stateVersion}), 0)`,
    })
    .from(schema.roomBattle)
    .where(eq(schema.roomBattle.roomCode, args.code));
  let newVersion = Math.max(
    room.version + 1, (maxStored[0]?.maxVersion ?? 0) + 1);
  const runPublish = async (version: number): Promise<boolean> => {
    const battleStatements = battleVersionStatements(
      ctx, args.code, version, incoming);
    const claimIndex = battleStatements.length;
    const statements: BatchItem<"sqlite">[] = [
      ...battleStatements,
      db.update(schema.rooms)
        .set({
          version, phase, expiresAt,
          /* A landed month 1 ends startup: back to idle so a
             later rematch starts its failure count fresh, and
             the lease is released with the claim. */
          ...(room.phase === "picking"
            ? {
                startupStatus: "idle" as const, startupAttempts: 0,
                startupLeaseToken: null, startupLeaseExpiresAt: 0,
              }
            : {}),
        })
        .where(and(
          eq(schema.rooms.code, args.code),
          eq(schema.rooms.version, args.baseVersion),
          sql`(SELECT COUNT(*) FROM room_players WHERE room_code = ${args.code}) = ${players.length}`,
          ...(room.phase === "picking"
            ? [sql`${schema.rooms.startupLeaseToken} = ${args.startupLeaseToken ?? ""}
                  AND ${schema.rooms.startupLeaseExpiresAt} > ${now}`]
            : []),
          ...(closesMonth && roomBattle
            ? [sql`NOT EXISTS (SELECT 1 FROM room_turn_moves
                WHERE room_code = ${args.code}
                  AND month = ${roomBattle.month}
                  AND applied_at IS NULL
                  ${terminalMoveIds.length
                    ? sql`AND id NOT IN (${sql.join(
                        terminalMoveIds.map((id) => sql`${id}`), sql`, `)})`
                    : sql``})`]
            : []),
        ))
        .returning({ version: schema.rooms.version }),
    ];
    /* Terminal outcomes ride the publishing batch, guarded on
       the claim landing: applied moves executed on this board,
       game_ended moves were accepted behind the winner and were
       not executed. Chunked so each statement stays under the
       public database's bound-parameter cap. */
    const outcomeStatements = (
      ids: number[] | undefined, outcome: "applied" | "game_ended",
    ): void => {
      if (!ids?.length) return;
      for (let i = 0; i < ids.length; i += 80) {
        statements.push(db.run(sql`
          UPDATE room_turn_moves
          SET applied_at = ${now}, outcome = ${outcome}
          WHERE room_code = ${args.code} AND applied_at IS NULL
            AND id IN (${sql.join(
              ids.slice(i, i + 80).map((id) => sql`${id}`), sql`, `)})
            AND EXISTS (SELECT 1 FROM rooms
                        WHERE code = ${args.code} AND version = ${version})
        `));
      }
    };
    outcomeStatements(args.appliedMoveIds, "applied");
    outcomeStatements(args.gameEndedMoveIds, "game_ended");
    if (args.monthStarted) {
      statements.push(db.run(sql`
        DELETE FROM room_turn_moves
        WHERE room_code = ${args.code} AND applied_at IS NULL
          AND month < ${incoming.month}
          AND EXISTS (SELECT 1 FROM rooms
                      WHERE code = ${args.code} AND version = ${version})
      `));
    }
    if (room.phase === "picking") {
      statements.push(db.run(sql`
        INSERT INTO room_flow_marks
          (room_code, seat, is_host, is_spectator, event, phase,
           state_version, error_code, duration_ms, player_count, created_at)
        SELECT ${args.code}, NULL, 0, 0, 'init_recorded', ${phase},
               ${version}, NULL, NULL, ${players.length}, ${now}
        WHERE EXISTS (SELECT 1 FROM rooms
                      WHERE code = ${args.code} AND version = ${version})
      `));
    }
    const [first, ...rest] = statements;
    if (!first) return false;
    const results = await db.batch([first, ...rest]) as unknown[];
    const claimed = results[claimIndex] as { version: number }[] | undefined;
    return !!claimed?.length;
  };
  let claimed = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      claimed = await runPublish(newVersion);
      break;
    } catch {
      const check = await loadRoom(ctx, args.code).catch(() => null);
      if (!check || check.version !== args.baseVersion) {
        return { ok: false, error: "stale", version: check?.version ?? room.version };
      }
      const orphan = await loadBattleSummary(ctx, args.code, newVersion)
        .catch(() => null);
      if (!orphan) return { ok: false, error: "record_failed", version: room.version };
      newVersion++;
      if (attempt === 4) return { ok: false, error: "record_failed", version: room.version };
    }
  }
  if (!claimed) {
    const check = await loadRoom(ctx, args.code).catch(() => null);
    /* The claim matched no room row. If the version is still the
       base and a closing publish was blocked by an accepted move
       that landed after the pre-check, that is moves_pending —
       the caller reloads the queue and retries — not a lost
       race against another writer. */
    if (check && check.version === args.baseVersion &&
        await unappliedBlocking().catch(() => false)) {
      return { ok: false, error: "moves_pending", version: check.version };
    }
    return { ok: false, error: "stale", version: check?.version ?? room.version };
  }
  if (newVersion % 4 === 0 || newVersion > room.version + 1) {
    await deleteOlderBattleVersions(ctx, args.code, newVersion)
      .catch(() => undefined);
  }
  ctx.invalidateQueries();
  return { ok: true, error: null, version: newVersion };
}

/* Server month-1 startup, with an explicit status players can
   see (getRoom.startupStatus): idle until everyone locks,
   preparing while an attempt runs, failed once the failure cap
   is hit. A failed room stops retrying — the host can send it
   back to the lobby (or anyone can leave), and the purge does
   the same at the grace deadline — instead of every device
   watching an endless "starting…" sync.

   One database-backed lease per room: exactly one attempt runs
   at a time. Concurrent callers (six polls through separate
   action instances while the opening write is still in flight)
   fail the lease claim, see preparing, and consume nothing —
   claiming used to burn an attempt per poll, so the sixth poll
   reported failed before any write had completed. Only an
   attempt that actually fails counts, recorded by the lease
   holder itself; a lease that expires with its worker gone is
   counted as that attempt's failure when it is reclaimed, and
   the old holder can no longer publish (the publish claim
   requires the live lease token). */
async function startRoomBattle(ctx: Ctx, code: string): Promise<void> {
  const room = await loadRoom(ctx, code);
  if (!room || room.phase !== "picking") return;
  if (room.startupStatus === "failed") return;
  const players = await playersOf(ctx, code);
  if (players.length < 2 || players.some((p) => p.locked !== 1 || !p.roleId)) {
    return;
  }
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  const leaseToken = crypto.randomUUID();
  /* Claim the lease atomically. The claim lands only while no
     live lease exists and a further attempt is allowed:
     startupAttempts counts completed failures, and reclaiming
     an expired lease first counts the dead attempt, so the
     guard is failures + (expired lease ? 1 : 0) < cap. */
  const claimed = await db
    .update(schema.rooms)
    .set({
      startupStatus: "preparing",
      startupAttempts: sql`${schema.rooms.startupAttempts} +
        CASE WHEN ${schema.rooms.startupLeaseToken} IS NOT NULL
             THEN 1 ELSE 0 END`,
      startupLeaseToken: leaseToken,
      startupLeaseExpiresAt: now + STARTUP_LEASE_MS,
    })
    .where(and(
      eq(schema.rooms.code, code),
      eq(schema.rooms.phase, "picking"),
      sql`${schema.rooms.startupStatus} != 'failed'`,
      sql`(${schema.rooms.startupLeaseToken} IS NULL
           OR ${schema.rooms.startupLeaseExpiresAt} <= ${now})`,
      sql`${schema.rooms.startupAttempts} +
          CASE WHEN ${schema.rooms.startupLeaseToken} IS NOT NULL
               THEN 1 ELSE 0 END < ${STARTUP_MAX_ATTEMPTS}`,
    ))
    .returning({ code: schema.rooms.code });
  if (!claimed[0]) {
    /* Another attempt holds the lease (the common case: just
       report preparing), or no attempt is left. Surface failed
       only when the failure cap is genuinely reached: the last
       attempt's lease expired unrecorded, or the recorded
       failures already hit the cap with no lease held. A live
       lease matches neither update. */
    const deadLast = await db
      .update(schema.rooms)
      .set({
        startupStatus: "failed",
        startupAttempts: sql`${schema.rooms.startupAttempts} + 1`,
        startupLeaseToken: null,
        startupLeaseExpiresAt: 0,
      })
      .where(and(
        eq(schema.rooms.code, code),
        eq(schema.rooms.phase, "picking"),
        sql`${schema.rooms.startupLeaseToken} IS NOT NULL`,
        sql`${schema.rooms.startupLeaseExpiresAt} <= ${now}`,
        sql`${schema.rooms.startupAttempts} + 1 >= ${STARTUP_MAX_ATTEMPTS}`,
      ))
      .returning({ code: schema.rooms.code });
    if (!deadLast[0]) {
      await db
        .update(schema.rooms)
        .set({ startupStatus: "failed" })
        .where(and(
          eq(schema.rooms.code, code),
          eq(schema.rooms.phase, "picking"),
          sql`${schema.rooms.startupLeaseToken} IS NULL`,
          sql`${schema.rooms.startupAttempts} >= ${STARTUP_MAX_ATTEMPTS}`,
        ));
    }
    return;
  }
  let publishError: string | null = null;
  try {
    const battle = await startServerMonth1({
      players: players.map((p) => ({
        seat: p.seat, name: p.name, roleId: p.roleId,
      })),
      settings: roomSettings(room),
    });
    if (!battle) {
      publishError = "record_failed";
    } else {
      const result = await publishServerBattle(ctx, {
        code, baseVersion: room.version, battle, monthStarted: true,
        startupLeaseToken: leaseToken,
      });
      if (result.ok) return; /* publish reset startup + lease */
      publishError = result.error;
    }
  } catch {
    publishError = "record_failed";
  }
  /* This attempt did not publish. If the room moved on (battle
     started, back to lobby), that is not a startup failure.
     A stale publish while still picking means the roster
     changed under the attempt (a joiner/leave) or the lease was
     lost: release the lease without counting, token-guarded so
     a lost lease (already counted at reclaim) is untouched,
     and the next poll retries from the current roster. Any
     other failure is a completed failure: count it, release
     the lease, and flip to failed at the cap. Both updates are
     token-guarded, so an attempt that lost its lease can
     neither count twice nor disturb the current holder. */
  const live = await loadRoom(ctx, code).catch(() => null);
  if (!live || live.phase !== "picking") return;
  if (publishError === "stale") {
    await db
      .update(schema.rooms)
      .set({ startupLeaseToken: null, startupLeaseExpiresAt: 0 })
      .where(and(
        eq(schema.rooms.code, code),
        eq(schema.rooms.phase, "picking"),
        eq(schema.rooms.startupLeaseToken, leaseToken),
      ));
    return;
  }
  const failed = await db
    .update(schema.rooms)
    .set({
      startupAttempts: sql`${schema.rooms.startupAttempts} + 1`,
      startupStatus: sql`CASE WHEN ${schema.rooms.startupAttempts} + 1
                              >= ${STARTUP_MAX_ATTEMPTS}
                              THEN 'failed' ELSE 'preparing' END`,
      startupLeaseToken: null,
      startupLeaseExpiresAt: 0,
    })
    .where(and(
      eq(schema.rooms.code, code),
      eq(schema.rooms.phase, "picking"),
      eq(schema.rooms.startupLeaseToken, leaseToken),
    ))
    .returning({ status: schema.rooms.startupStatus });
  if (failed[0]?.status === "failed") ctx.invalidateQueries();
}

async function tickRoomBattle(
  ctx: Ctx, code: string, depth = 0,
): Promise<void> {
  const now = Date.now();
  const room = await loadRoom(ctx, code);
  if (!room || room.phase !== "playing") return;
  const summary = await loadBattleSummary(ctx, code, room.version);
  if (!summary) return;
  const db = ctx.db<typeof schema>();
  const pending = await db.select().from(schema.roomTurnMoves)
    .where(and(
      eq(schema.roomTurnMoves.roomCode, code),
      sql`${schema.roomTurnMoves.appliedAt} IS NULL`,
    ))
    .orderBy(asc(schema.roomTurnMoves.id))
    .limit(50);
  const players = await playersOf(ctx, code);
  const someoneAway = players.some((p) =>
    p.leftAt != null || now - p.lastSeenAt > OFFLINE_MS);
  const monthExpired = summary.screen === "game" &&
    summary.monthDeadlineAt != null && now > summary.monthDeadlineAt;
  const interactDue = summary.screen === "settle" &&
    summary.interactMonth != null;
  const finalDue = room.expiresAt - now <= 10_000;
  if (!pending.length && !someoneAway && !monthExpired &&
      !summary.pendingSettle && !interactDue && !finalDue) {
    return;
  }
  const battle = await loadBattle(ctx, code, room.version, summary);
  if (!battle) return;
  const result = await tickServerBattle({
    battle,
    settings: roomSettings(room),
    moves: pending.map((r) => ({
      id: r.id, seat: r.seat, month: r.month, kind: r.kind,
      tradeSide: r.tradeSide, stockCode: r.stockCode,
      tradeAmountNtd: r.tradeAmountNtd, closeAll: r.closeAll === 1,
      specialActionId: r.specialActionId,
      interactTargetSeat: r.interactTargetSeat,
    })),
    players: players.map((p) => ({
      seat: p.seat,
      left: p.leftAt != null,
      online: p.leftAt == null && now - p.lastSeenAt <= OFFLINE_MS,
    })),
    now,
    monthDeadlineAt: summary.monthDeadlineAt,
    battleExpiresAt: room.expiresAt,
  });
  if (!result?.changed) return;
  const monthStarted = result.battle.screen === "game" &&
    result.battle.month > battle.month;
  const published = await publishServerBattle(ctx, {
    code,
    baseVersion: room.version,
    battle: result.battle,
    appliedMoveIds: result.appliedMoveIds,
    gameEndedMoveIds: result.gameEndedMoveIds,
    monthStarted,
  });
  /* A move accepted after this tick read the queue blocked the
     month closure: reload the queue (the retry re-reads room,
     battle and pending moves) and apply it before settling.
     Depth-capped so a stream of late moves cannot recurse
     forever inside one poll — the next poll ticks again. */
  if (!published.ok && published.error === "moves_pending" && depth < 3) {
    await tickRoomBattle(ctx, code, depth + 1);
  }
}

async function ensureRoomSim(ctx: Ctx, code: string): Promise<void> {
  const room = await loadRoom(ctx, code);
  if (!room) return;
  if (room.phase === "picking") {
    const players = await playersOf(ctx, code);
    if (players.length >= 2 && players.every((p) => p.locked === 1)) {
      await startRoomBattle(ctx, code);
    }
    return;
  }
  if (room.phase === "playing") await tickRoomBattle(ctx, code);
}

export const Actions = {
  createRoom: defineAction({
    description:
      "Creates an online room with a 4-digit code (max 25 rooms at once; lobby releases after 15 minutes if not started, and any room releases after 10 minutes with no human touch or 2 minutes with every device silent) and seats the caller as host.",
    request: z.object({
      name: z.string().trim().min(1).max(12),
      settings: settingsSchema,
      asSpectator: z.boolean().default(false),
      clientDeviceTag: deviceTagSchema.optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      code: z.string().nullable(),
      deviceTag: z.string().nullable(),
      seat: z.number().nullable(),
      isSpectator: z.boolean(),
      returnCode: z.string().nullable(),
      expiresAt: z.number().nullable(),
      serverNow: z.number(),
    }),
    async handler(ctx, args) {
      args = { ...args, name: cleanDisplayName(args.name) };
      const now = Date.now();
      await purgeExpired(ctx, now);
      const db = ctx.db<typeof schema>();
      /* Idempotent retry: this device already opened a room and the
         response was lost — hand the same room back. */
      if (args.clientDeviceTag) {
        const mine = await db.select().from(schema.rooms)
          .where(eq(schema.rooms.hostDeviceTag, args.clientDeviceTag)).limit(1);
        if (mine[0]) {
          const room = mine[0];
          /* The host tapped create again: a human touch on the
             room they already hold. */
          await refreshHumanActivity(ctx, room.code, now);
          const players = await playersOf(ctx, room.code);
          const me = meOf(players, args.clientDeviceTag);
          const specs = me ? [] : await db.select().from(schema.roomSpectators)
            .where(eq(schema.roomSpectators.screenDeviceTag, args.clientDeviceTag)).limit(1);
          return {
            ok: true, error: null, code: room.code, deviceTag: args.clientDeviceTag,
            seat: me ? me.seat : null,
            isSpectator: !me,
            returnCode: me ? me.seatReturnCode : (specs[0]?.screenReturnCode ?? null),
            expiresAt: room.expiresAt, serverNow: now,
          };
        }
      }
      const existing = await db.select({ code: schema.rooms.code }).from(schema.rooms);
      if (existing.length >= MAX_ROOMS) {
        return {
          ok: false, error: "room_full", code: null, deviceTag: null,
          seat: null, isSpectator: false, returnCode: null, expiresAt: null, serverNow: now,
        };
      }
      const taken = new Set(existing.map((r) => r.code));
      const deviceTag = args.clientDeviceTag && !(await deviceTagInUse(ctx, args.clientDeviceTag))
        ? args.clientDeviceTag
        : crypto.randomUUID();
      const returnCode = newReturnCode();
      const expiresAt = now + LOBBY_TTL_MS;
      /* Two ways to open a room: player 1 on their own phone (host
         plays), or a shared TV/computer as host-spectator (big public
         screen, does not play; start button lives on the TV).
         Room + first member insert atomically; on a code/seat
         conflict (recycled code with a not-yet-swept orphan row)
         retry with a fresh code instead of throwing or leaving an
         orphan room eating one of the 25 slots. */
      let code = "";
      for (let attempt = 0; attempt < 5 && !code; attempt++) {
        let candidate = "";
        for (let i = 0; i < 200 && !candidate; i++) {
          const c = String(1000 + Math.floor(Math.random() * 9000));
          if (!taken.has(c)) candidate = c;
        }
        if (!candidate) break;
        taken.add(candidate);
        try {
          await db.batch([
            db.insert(schema.rooms).values({
              code: candidate,
              phase: "lobby",
              goalNtd: args.settings.goal,
              dividendRate: args.settings.etfRate,
              marginEnabled: args.settings.margin ? 1 : 0,
              hostDeviceTag: deviceTag,
              version: 0,
              createdAt: now,
              expiresAt,
              lastHumanActivityAt: now,
            }),
            args.asSpectator
              ? db.insert(schema.roomSpectators).values({
                  roomCode: candidate, name: args.name, screenDeviceTag: deviceTag, lastSeenAt: now, screenReturnCode: returnCode,
                })
              : db.insert(schema.roomPlayers).values({
                  roomCode: candidate,
                  seat: 0,
                  name: args.name,
                  seatDeviceTag: deviceTag,
                  roleId: null,
                  locked: 0,
                  isHost: 1,
                  lastSeenAt: now,
                  seatReturnCode: returnCode,
                }),
          ]);
          code = candidate;
        } catch {
          /* conflict: try another code */
        }
      }
      if (!code) {
        return {
          ok: false, error: "room_full", code: null, deviceTag: null,
          seat: null, isSpectator: false, returnCode: null, expiresAt: null, serverNow: now,
        };
      }
      ctx.invalidateQueries();
      return {
        ok: true, error: null, code, deviceTag,
        seat: args.asSpectator ? null : 0,
        isSpectator: args.asSpectator, returnCode, expiresAt, serverNow: now,
      };
    },
  }),

  joinRoom: defineAction({
    description:
      "Joins a lobby or role picking (any time before the battle is recorded, even after everyone has locked) by 4-digit room code with a display name (auto-suffixed on a collision so duplicate default names never turn a friend away), reconnects with the same device tag, or returns to a seat after a refresh with the same name plus the personal return code (name alone never transfers a seat).",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      name: z.string().trim().min(1).max(12),
      deviceTag: deviceTagSchema.optional(),
      returnCode: z.string().trim().max(16).optional(),
      /* True when the player tapped Return to Seat: a name that is
         already seated must guide them to the return code instead
         of silently seating a duplicate under a suffixed name. */
      returning: z.boolean().optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      /* The name actually seated (auto-suffixed on a collision). */
      name: z.string().nullable(),
      deviceTag: z.string().nullable(),
      seat: z.number().nullable(),
      isHost: z.boolean(),
      returnCode: z.string().nullable(),
      phase: z.string().nullable(),
      expiresAt: z.number().nullable(),
      serverNow: z.number(),
    }),
    async handler(ctx, args) {
      args = { ...args, name: cleanDisplayName(args.name) };
      const now = Date.now();
      await purgeExpired(ctx, now, args.code);
      const room = await loadRoom(ctx, args.code);
      if (!room) {
        return {
          ok: false, error: "not_found", name: null, deviceTag: null, seat: null,
          isHost: false, returnCode: null, phase: null, expiresAt: null, serverNow: now,
        };
      }
      const db = ctx.db<typeof schema>();
      const players = await playersOf(ctx, args.code);
      const existing = args.deviceTag ? meOf(players, args.deviceTag) : null;
      if (existing && existing.leftAt != null) {
        return {
          ok: false, error: "already_started", name: null, deviceTag: null, seat: null,
          isHost: false, returnCode: null, phase: room.phase, expiresAt: room.expiresAt, serverNow: now,
        };
      }
      if (existing) {
        await db
          .update(schema.roomPlayers)
          .set({ lastSeenAt: now })
          .where(eq(schema.roomPlayers.id, existing.id));
        ctx.invalidateQueries();
        return {
          ok: true, error: null, name: existing.name, deviceTag: existing.seatDeviceTag, seat: existing.seat,
          isHost: existing.seatDeviceTag === room.hostDeviceTag, returnCode: existing.seatReturnCode, phase: room.phase,
          expiresAt: room.expiresAt, serverNow: now,
        };
      }
      /* Refresh return: same room + same name + the personal
         return code issued to that seat, in every phase. The name
         alone never transfers a seat: display names are public to
         the room, so name-only recovery would let anyone with the
         room code seize an offline player's seat (and, in picking,
         lock a role as them). Seat tag and return code rotate on
         return; host rights follow the code. */
      const returningSeat = players.find(
        (pl) =>
          pl.leftAt == null &&
          pl.name.toLowerCase() === args.name.toLowerCase() &&
          returnCodeMatches(pl.seatReturnCode, args.returnCode),
      );
      if (returningSeat) {
        /* Show the client's retry device tag as the rotated seat tag so a
           lost response can be retried into the same seat. */
        const deviceTag = args.deviceTag && !(await deviceTagInUse(ctx, args.deviceTag))
          ? args.deviceTag
          : crypto.randomUUID();
        const returnCode = newReturnCode();
        /* Conditional rotation: two devices racing the same return
           code — only the first lands, the second's old seat tag/code
           no longer match and it falls through to rejection. */
        const rotated = await db
          .update(schema.roomPlayers)
          .set({ seatDeviceTag: deviceTag, seatReturnCode: returnCode, lastSeenAt: now })
          .where(and(
            eq(schema.roomPlayers.id, returningSeat.id),
            eq(schema.roomPlayers.seatDeviceTag, returningSeat.seatDeviceTag),
          ))
          .returning({ id: schema.roomPlayers.id });
        if (rotated[0]) {
          if (returningSeat.seatDeviceTag === room.hostDeviceTag) {
            await db
              .update(schema.rooms)
              .set({ hostDeviceTag: deviceTag })
              .where(and(
                eq(schema.rooms.code, args.code),
                eq(schema.rooms.hostDeviceTag, returningSeat.seatDeviceTag),
              ));
          }
          ctx.invalidateQueries();
          return {
            ok: true, error: null, name: returningSeat.name, deviceTag, seat: returningSeat.seat,
            isHost: returningSeat.seatDeviceTag === room.hostDeviceTag, returnCode, phase: room.phase,
            expiresAt: room.expiresAt, serverNow: now,
          };
        }
      }
      /* Joining stays open through the whole of role picking —
         even after everyone has locked, as long as no battle has
         been recorded yet (phase is still picking). Room 4177:
         the host device sat in a local month 1 whose init record
         kept failing, everyone else was locked, and late friends
         were turned away with already_started while the battle
         had not actually started. A join that lands first grows
         the roster (the initializer rebuilds month 1 from it once
         the joiner locks); an init record that lands first flips
         the phase to playing and the join is refused as started.
         Records are deliberately not room-locked (locking them
         wedged init retries), so the two sides guard each other
         instead: the record claim requires the roster count it
         was built for, and the join re-checks the phase after
         inserting and removes itself if the battle claimed
         first. Exactly one wins either way. */
      if (room.phase !== "lobby" && room.phase !== "picking") {
        return {
          ok: false, error: "already_started", name: null, deviceTag: null, seat: null,
          isHost: false, returnCode: null, phase: room.phase, expiresAt: room.expiresAt, serverNow: now,
        };
      }
      const wasAllLocked = room.phase === "picking" &&
        players.length >= 2 && players.every((pl) => pl.locked === 1);
      /* Name collision: seat the joiner under a suffixed name
         instead of turning them away. The common case is several
         friends who never typed a name — every one of them
         arrives as the default, the first gets in and the rest
         were refused. Only a Return-to-Seat attempt (or a join
         carrying a return code that did not match) keeps the
         name_taken guidance, so a returning player is walked to
         their code rather than duplicated. */
      let joinedName = args.name;
      const nameInUse = (candidate: string, list: Player[]) =>
        list.some((pl) => pl.leftAt == null &&
          pl.name.toLowerCase() === candidate.toLowerCase());
      if (nameInUse(joinedName, players)) {
        if (args.returning || args.returnCode) {
          return {
            ok: false, error: "name_taken", name: null, deviceTag: null, seat: null,
            isHost: false, returnCode: null, phase: room.phase, expiresAt: room.expiresAt, serverNow: now,
          };
        }
        for (let n = 2; n <= 99; n++) {
          const suffix = String(n);
          const candidate = args.name.slice(0, 12 - suffix.length) + suffix;
          if (!nameInUse(candidate, players)) { joinedName = candidate; break; }
        }
      }
      let roster = players;
      const spectatorCount = (await db.select({ id: schema.roomSpectators.id })
        .from(schema.roomSpectators)
        .where(eq(schema.roomSpectators.roomCode, args.code))).length;
      if (roster.length >= MAX_PLAYERS ||
          roster.filter((pl) => pl.leftAt == null).length + spectatorCount >= MAX_DEVICES) {
        /* A lobby seat whose device has been silent for two
           minutes is a ghost (tab closed without leaving): free
           the longest-silent non-host seat so a present friend
           can take it instead of facing a full room of ghosts.
           Picking seats are never evicted — a locked ghost is a
           battle character. */
        const ghost = room.phase === "lobby"
          ? roster
              .filter((pl) => pl.seatDeviceTag !== room.hostDeviceTag &&
                now - pl.lastSeenAt > 120_000)
              .sort((a, b) => a.lastSeenAt - b.lastSeenAt)[0]
          : undefined;
        if (!ghost) {
          return {
            ok: false, error: "room_full_players", name: null, deviceTag: null, seat: null,
            isHost: false, returnCode: null, phase: room.phase, expiresAt: room.expiresAt, serverNow: now,
          };
        }
        await db.delete(schema.roomPlayers)
          .where(eq(schema.roomPlayers.id, ghost.id));
        await reseatPlayers(ctx, args.code);
        roster = await playersOf(ctx, args.code);
        if (nameInUse(joinedName, roster) && !args.returning && !args.returnCode) {
          for (let n = 2; n <= 99; n++) {
            const suffix = String(n);
            const candidate = args.name.slice(0, 12 - suffix.length) + suffix;
            if (!nameInUse(candidate, roster)) { joinedName = candidate; break; }
          }
        }
      }
      const deviceTag = args.deviceTag && !(await deviceTagInUse(ctx, args.deviceTag))
        ? args.deviceTag
        : crypto.randomUUID();
      const returnCode = newReturnCode();
      let seat = 0;
      let insertedId: number | null = null;
      for (let attempt = 0; ; attempt++) {
        const current = attempt === 0 ? roster : await playersOf(ctx, args.code);
        if (nameInUse(joinedName, current)) {
          if (args.returning || args.returnCode) {
            return {
              ok: false, error: "name_taken", name: null, deviceTag: null, seat: null,
              isHost: false, returnCode: null, phase: room.phase, expiresAt: room.expiresAt, serverNow: now,
            };
          }
          for (let n = 2; n <= 99; n++) {
            const suffix = String(n);
            const candidate = args.name.slice(0, 12 - suffix.length) + suffix;
            if (!nameInUse(candidate, current)) { joinedName = candidate; break; }
          }
        }
        const usedSeats = new Set(current.map((pl) => pl.seat));
        seat = 0;
        while (usedSeats.has(seat)) seat++;
        try {
          const inserted = await db.insert(schema.roomPlayers).values({
            roomCode: args.code,
            seat,
            name: joinedName,
            seatDeviceTag: deviceTag,
            roleId: null,
            locked: 0,
            isHost: 0,
            lastSeenAt: now,
            seatReturnCode: returnCode,
          }).returning({ id: schema.roomPlayers.id });
          insertedId = inserted[0]?.id ?? null;
          break;
        } catch (e) {
          /* (room_code, seat) unique index: a simultaneous join took
             the seat (or the name) first — recheck and retry. */
          if (attempt >= 3) throw e;
        }
      }
      /* The init record is not serialized with joins: if it
         claimed the battle between the phase check above and
         this insert, the seat just taken sits outside the
         recorded battle and every later record would fail the
         roster check. Remove the seat and report the game as
         started. (The record's claim carries the mirror guard:
         it cannot flip the phase while this seat exists.) */
      const liveRoom = await loadRoom(ctx, args.code);
      if (!liveRoom || (liveRoom.phase !== "lobby" && liveRoom.phase !== "picking")) {
        if (insertedId != null) {
          await db.delete(schema.roomPlayers)
            .where(eq(schema.roomPlayers.id, insertedId));
        }
        return {
          ok: false,
          error: liveRoom ? "already_started" : "not_found",
          name: null, deviceTag: null, seat: null,
          isHost: false, returnCode: null,
          phase: liveRoom?.phase ?? null,
          expiresAt: liveRoom?.expiresAt ?? null, serverNow: now,
        };
      }
      /* A picking-phase joiner still needs time to choose. When
         everyone else had already locked, the room was in its
         init grace window: reopen a full picking window (grace
         cleared) so the joiner can lock and the battle then
         initializes from the grown roster, instead of the room
         dissolving under an unlocked joiner. Otherwise keep at
         least 60s on the picking clock. */
      let expiresAt = room.expiresAt;
      if (room.phase === "picking") {
        expiresAt = wasAllLocked
          ? now + PICKING_TTL_MS
          : Math.max(expiresAt, now + 60_000);
        await db
          .update(schema.rooms)
          .set(wasAllLocked
            ? { expiresAt, graceUsed: 0, startupStatus: "idle" as const, startupAttempts: 0, startupLeaseToken: null, startupLeaseExpiresAt: 0 }
            : { expiresAt })
          .where(and(
            eq(schema.rooms.code, args.code),
            eq(schema.rooms.phase, "picking"),
          ));
      }
      ctx.invalidateQueries();
      return {
        ok: true, error: null, name: joinedName, deviceTag, seat,
        isHost: false, returnCode, phase: room.phase,
        expiresAt, serverNow: now,
      };
    },
  }),

  joinSpectator: defineAction({
    description:
      "Joins a room as a spectator (e.g. a TV): public info only, no player seat, does not count toward the 25-room limit; allowed in any phase.",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      name: z.string().trim().min(1).max(12).default("觀戰"),
      deviceTag: deviceTagSchema.optional(),
      returnCode: z.string().trim().max(16).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      deviceTag: z.string().nullable(),
      returnCode: z.string().nullable(),
      phase: z.string().nullable(),
      expiresAt: z.number().nullable(),
      serverNow: z.number(),
    }),
    async handler(ctx, args) {
      args = { ...args, name: cleanDisplayName(args.name) };
      const now = Date.now();
      await purgeExpired(ctx, now, args.code);
      const room = await loadRoom(ctx, args.code);
      if (!room) {
        return {
          ok: false, error: "not_found", deviceTag: null, returnCode: null, phase: null,
          expiresAt: null, serverNow: now,
        };
      }
      const db = ctx.db<typeof schema>();
      if (args.deviceTag) {
        const existing = await db
          .select()
          .from(schema.roomSpectators)
          .where(eq(schema.roomSpectators.screenDeviceTag, args.deviceTag))
          .limit(1);
        if (existing[0] && existing[0].roomCode === args.code) {
          await db
            .update(schema.roomSpectators)
            .set({ lastSeenAt: now })
            .where(eq(schema.roomSpectators.id, existing[0].id));
          ctx.invalidateQueries();
          return {
            ok: true, error: null, deviceTag: existing[0].screenDeviceTag,
            returnCode: existing[0].screenReturnCode,
            phase: room.phase, expiresAt: room.expiresAt, serverNow: now,
          };
        }
      }
      /* At most 1 spectator (main/TV) device per room, host-spectator
         included. The slot is held until that device leaves or the
         room releases; the same device reconnects with its screen tag. */
      const spectators = await db
        .select()
        .from(schema.roomSpectators)
        .where(eq(schema.roomSpectators.roomCode, args.code));
      if (spectators.length >= MAX_SPECTATORS) {
        /* Refresh return: same name + the personal return code
           issued to that spectator screen. Name alone never
           transfers the screen (names are public to the room). */
        const stale = spectators.find(
          (sp) =>
            sp.name.toLowerCase() === args.name.toLowerCase() &&
            returnCodeMatches(sp.screenReturnCode, args.returnCode),
        );
        if (!stale) {
          return {
            ok: false, error: "spectator_full", deviceTag: null, returnCode: null, phase: room.phase,
            expiresAt: room.expiresAt, serverNow: now,
          };
        }
        /* Show the client's retry device tag as the rotated seat tag so a
           lost response can be retried into the same seat. */
        const deviceTag = args.deviceTag && !(await deviceTagInUse(ctx, args.deviceTag))
          ? args.deviceTag
          : crypto.randomUUID();
        const returnCode = newReturnCode();
        const rotated = await db
          .update(schema.roomSpectators)
          .set({ screenDeviceTag: deviceTag, screenReturnCode: returnCode, name: args.name, lastSeenAt: now })
          .where(and(
            eq(schema.roomSpectators.id, stale.id),
            eq(schema.roomSpectators.screenDeviceTag, stale.screenDeviceTag),
          ))
          .returning({ id: schema.roomSpectators.id });
        if (!rotated[0]) {
          return {
            ok: false, error: "spectator_full", deviceTag: null, returnCode: null, phase: room.phase,
            expiresAt: room.expiresAt, serverNow: now,
          };
        }
        if (stale.screenDeviceTag === room.hostDeviceTag) {
          await db
            .update(schema.rooms)
            .set({ hostDeviceTag: deviceTag })
            .where(and(
              eq(schema.rooms.code, args.code),
              eq(schema.rooms.hostDeviceTag, stale.screenDeviceTag),
            ));
        }
        ctx.invalidateQueries();
        return {
          ok: true, error: null, deviceTag, returnCode, phase: room.phase,
          expiresAt: room.expiresAt, serverNow: now,
        };
      }
      const deviceTag = args.deviceTag && !(await deviceTagInUse(ctx, args.deviceTag))
        ? args.deviceTag
        : crypto.randomUUID();
      const returnCode = newReturnCode();
      const playerCount = (await playersOf(ctx, args.code))
        .filter((pl) => pl.leftAt == null).length;
      if (playerCount + spectators.length >= MAX_DEVICES) {
        return {
          ok: false, error: "spectator_full", deviceTag: null, returnCode: null, phase: room.phase,
          expiresAt: room.expiresAt, serverNow: now,
        };
      }
      try {
        await db.insert(schema.roomSpectators).values({
          roomCode: args.code, name: args.name, screenDeviceTag: deviceTag, lastSeenAt: now, screenReturnCode: returnCode,
        });
      } catch {
        /* room_code unique index: another spectator grabbed the slot. */
        return {
          ok: false, error: "spectator_full", deviceTag: null, returnCode: null, phase: room.phase,
          expiresAt: room.expiresAt, serverNow: now,
        };
      }
      ctx.invalidateQueries();
      return {
        ok: true, error: null, deviceTag, returnCode, phase: room.phase,
        expiresAt: room.expiresAt, serverNow: now,
      };
    },
  }),

  getRoom: defineAction({
    description:
      "Returns the room, its players with online status, and the typed battle redacted for the caller's seat; also acts as the heartbeat that keeps the caller marked online, and reports how long ago a human last touched this device so the room's 10-minute idle watchdog can release a room where everyone is idle (polling itself never counts as activity).",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      deviceTag: z.string().min(1).max(64),
      /* Battle version the caller already applied; when unchanged
         the battle is omitted from the response. */
      knownBattleVersion: z.number().int().min(-1).optional(),
      /* Caller already holds the unredacted driver copy of
         knownBattleVersion, so it may be omitted like any other. */
      driverViewReady: z.boolean().optional(),
      /* Milliseconds since a human last touched / typed on this
         device (relative, so device clock skew cannot fake it).
         Only a touch inside the idle window refreshes the room. */
      humanTouchAgoMs: z.number().int().min(0).max(3_600_000).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      phase: z.string().nullable(),
      version: z.number(),
      settings: settingsSchema.nullable(),
      players: z.array(playerView),
      mySeat: z.number().nullable(),
      isHost: z.boolean(),
      isSpectator: z.boolean(),
      spectatorCount: z.number(),
      hostOnline: z.boolean(),
      hostLastSeenAgoMs: z.number(),
      battle: battleSchema.nullable(),
      expiresAt: z.number().nullable(),
      /* When the idle watchdog releases this room if nobody
         touches any device before then (last human activity +
         10 minutes); clients warn in the final minute. */
      idleReleaseAt: z.number().nullable(),
      graceUsed: z.boolean(),
      /* Server month-1 startup: idle before everyone locks,
         preparing while the server generates the board, failed
         after the attempt cap (host back-to-lobby / leave, or
         the purge returns the room to the lobby). */
      startupStatus: z.enum(["idle", "preparing", "failed"]),
      serverNow: z.number(),
      offlineMs: z.number(),
      isDriver: z.boolean(),
      driverSeat: z.number().nullable(),
      /* Queued turn moves for the driver only, each in fixed
         typed fields only: trade fields for
         trades, specialActionId for specials. */
      pendingMoves: z.array(z.object({
        id: z.number(), seat: z.number(), month: z.number(),
        kind: z.enum(["trade", "special", "done", "undone", "interact"]),
        tradeSide: z.enum(["buy", "sell", "short", "cover"]).nullable(),
        stockCode: z.string().nullable(),
        tradeAmountNtd: z.number().nullable(),
        closeAll: z.boolean(),
        specialActionId: z.string().nullable(),
        interactTargetSeat: z.number().nullable(),
        createdAt: z.number(),
      })),
    }),
    async handler(ctx, args) {
      const now = Date.now();
      /* Room, roster and spectators load in parallel: sequential
         round trips on every 1s poll from up to 7 devices starved
         the init record until it timed out. The expiry purge only
         runs when this room is actually past its deadline (or
         gone): purging on every poll paid an expired-rooms scan
         per device per second, competing with the battle record.
         Other rooms release on their own polls/actions. */
      const db0 = ctx.db<typeof schema>();
      const loadView = () => Promise.all([
        loadRoom(ctx, args.code),
        playersOf(ctx, args.code),
        db0.select().from(schema.roomSpectators)
          .where(eq(schema.roomSpectators.roomCode, args.code)),
      ]);
      let [room, players, spectators] = await loadView();
      if (!room || room.expiresAt < now) {
        await purgeExpired(ctx, now);
        [room, players, spectators] = await loadView();
      }
      const empty = {
        ok: false, phase: null, version: 0, settings: null, players: [],
        mySeat: null, isHost: false, isSpectator: false, spectatorCount: 0,
        hostOnline: false, hostLastSeenAgoMs: 0,
        battle: null, expiresAt: null, idleReleaseAt: null, graceUsed: false,
        startupStatus: "idle" as const,
        serverNow: now, offlineMs: OFFLINE_MS,
        isDriver: false, driverSeat: null, pendingMoves: [],
      };
      if (!room) return { ...empty, error: "expired_or_not_found" };
      const db = db0;
      const spectatorCount = spectators.filter(
        (sp) => now - sp.lastSeenAt <= OFFLINE_MS,
      ).length;
      const me = meOf(players, args.deviceTag);
      const spectator = me
        ? null
        : (spectators.find((sp) => sp.screenDeviceTag === args.deviceTag) ?? null);
      if (!me && !spectator) return { ...empty, error: "not_member" };
      /* A player who intentionally left handed their character to
         the CPU: their old seat tag no longer reads the room
         (in particular not their own guru intel). */
      if (me && me.leftAt != null) return { ...empty, error: "not_member" };
      /* The server starts the battle when everyone is locked and
         keeps applying queued operations on each poll, so every
         device sees the same board without a driver device. */
      await withRoomLock(args.code, () => ensureRoomSim(ctx, args.code));
      [room, players, spectators] = await loadView();
      if (!room) return { ...empty, error: "expired_or_not_found" };
      /* Idle watchdog: this device's last human touch (reported
         as an age, so clock skew cannot fake freshness) refreshes
         the room clock; the poll itself does not. If nobody on
         any device has touched anything for 10 minutes, release
         the room now and say why, instead of letting an idle room
         hold one of the 25 slots until its phase deadline. The
         claim re-checks the clock, so a touch landing on another
         device at the same moment saves the room. */
      let lastHumanActivityAt = room.lastHumanActivityAt;
      if (args.humanTouchAgoMs != null &&
          args.humanTouchAgoMs < IDLE_RELEASE_MS) {
        const candidate = now - args.humanTouchAgoMs;
        if (candidate - lastHumanActivityAt >= 4000) {
          await refreshHumanActivity(ctx, args.code, candidate);
          lastHumanActivityAt = candidate;
        }
      }
      if (now - lastHumanActivityAt >= IDLE_RELEASE_MS) {
        const dissolved = await dissolveRoom(ctx, room, idleClaim(now));
        if (dissolved) return { ...empty, error: "idle_released" };
        const live = await loadRoom(ctx, args.code);
        if (!live) return { ...empty, error: "expired_or_not_found" };
        room = live;
        lastHumanActivityAt = live.lastHumanActivityAt;
      }
      /* Heartbeat write throttle: at 15 rooms x 7 devices polling
         every 1s, an UPDATE per poll is pure last-seen churn
         competing with battle records. Writing at most every 4s
         keeps lastSeen inside the 8s stale / 25s offline
         thresholds (worst age ~5s with the 1s poll). */
      if (me) {
        if (now - me.lastSeenAt >= 4000) {
          await db
            .update(schema.roomPlayers)
            .set({ lastSeenAt: now })
            .where(eq(schema.roomPlayers.id, me.id));
          me.lastSeenAt = now;
        }
      } else if (spectator && now - spectator.lastSeenAt >= 4000) {
        await db
          .update(schema.roomSpectators)
          .set({ lastSeenAt: now })
          .where(eq(schema.roomSpectators.id, spectator.id));
        spectator.lastSeenAt = now;
      }
      const hostPlayer = players.find((p) => p.seatDeviceTag === room.hostDeviceTag);
      const hostSpectator = spectators.find((sp) => sp.screenDeviceTag === room.hostDeviceTag);
      const hostLastSeen = hostPlayer?.lastSeenAt ?? hostSpectator?.lastSeenAt ?? 0;
      const hostOffline = now - hostLastSeen > OFFLINE_MS;
      const iAmHost = args.deviceTag === room.hostDeviceTag;
      const summary = room.phase === "playing" || room.phase === "finished"
        ? await loadBattleSummary(ctx, args.code, room.version)
        : null;
      const pendingSettle = summary?.pendingSettle === 1;
      /* Secrets: host player always (their device generated the
         month); host-spectator (TV) only at pendingSettle so it can
         settle, never displayed during play; a stand-in settler only
         when the host device is offline. Plain spectators: never. */
      /* Even a playing host does not receive secrets during play
         (their device generated the month locally; on reconnect the
         pendingSettle reveal below restores what settling needs). */
      /* Final-settle election (T-20s reveal window): the host settles
         while fresh; if the host device has been silent >8s, the
         lowest-seat fresh player settles instead. Only that settler
         (or the host) receives secrets and the unfrozen battle. */
      const finalWindow = room.expiresAt - now <= FINAL_REVEAL_MS;
      const hostStale = now - hostLastSeen > STALE_MS;
      const freshSeats = players
        .filter((p) => p.leftAt == null && now - p.lastSeenAt <= STALE_MS)
        .map((p) => p.seat);
      const settlerSeat = !hostStale
        ? (hostPlayer?.seat ?? null)
        : freshSeats.length
          ? Math.min(...freshSeats)
          : null;
      const iAmSettler = iAmHost || (me != null && settlerSeat === me.seat);
      const includeSecrets =
        (pendingSettle &&
          (iAmHost || hostOffline ||
            (hostStale && me != null && settlerSeat === me.seat)) &&
          (!!me || iAmHost)) ||
        (finalWindow && iAmSettler && (!!me || iAmHost));
      /* Driver election for simultaneous turns. Only the driver
         receives queued moves and unredacted guru financials
         (needed to apply actions); planned-move secrets still only
         go to the settler/host as above. */
      const driver = electDriver(room, players, spectators, now);
      const isDriver = args.deviceTag === driver.deviceTag && room.phase === "playing";
      const fullGuru = isDriver || includeSecrets;
      const pendingMoves = isDriver
        ? (await db.select().from(schema.roomTurnMoves)
            .where(and(
              eq(schema.roomTurnMoves.roomCode, args.code),
              sql`${schema.roomTurnMoves.appliedAt} IS NULL`,
            ))
            .orderBy(asc(schema.roomTurnMoves.id))
            .limit(50))
            .map((r) => ({
              id: r.id, seat: r.seat, month: r.month, kind: r.kind,
              tradeSide: r.tradeSide, stockCode: r.stockCode,
              tradeAmountNtd: r.tradeAmountNtd, closeAll: r.closeAll === 1,
              specialActionId: r.specialActionId,
              interactTargetSeat: r.interactTargetSeat, createdAt: r.createdAt,
            }))
        : [];
      const settings: z.infer<typeof settingsSchema> | null =
        room.goalNtd === 12000000 || room.goalNtd === 20000000
          ? {
              goal: room.goalNtd,
              etfRate: room.dividendRate,
              margin: room.marginEnabled === 1,
            }
          : null;
      /* Polling load: when the caller already applied this battle
         version, omit the battle entirely (players/phase/countdown
         still refresh). Never omit when redaction can change
         without a version bump: the final-settle reveal window,
         pendingSettle where a stand-in settler gains secrets once
         the host goes offline, or a newly elected driver who only
         holds the redacted copy. */
      let battle: Battle | null = null;
      const omitBattle =
        args.knownBattleVersion != null &&
        args.knownBattleVersion === room.version &&
        summary != null &&
        !pendingSettle &&
        !(room.expiresAt - now <= FINAL_REVEAL_MS) &&
        !(isDriver && !args.driverViewReady);
      if (summary && !omitBattle) {
        const roomBattle = await loadBattle(ctx, args.code, room.version, summary);
        if (roomBattle) {
          /* Guru secrecy is enforced inside redactBattle: a battle
             recorded without the guru's frozen month-start book
             (cached older client) still reaches every guest, with
             the guru's live financials replaced by the month-start
             baseline. Withholding the whole battle here stranded
             every non-driver guest on the picking screen. */
          battle = redactBattle(
            roomBattle, me ? me.seat : -1, includeSecrets, fullGuru);
        }
      }
      return {
        ok: true,
        error: null,
        phase: room.phase,
        version: room.version,
        settings,
        players: players.map((p) => toPlayerView(p, now, room.hostDeviceTag)),
        mySeat: me ? me.seat : null,
        isHost: iAmHost,
        isSpectator: !me,
        spectatorCount,
        hostOnline: !hostOffline,
        hostLastSeenAgoMs: Math.max(0, now - hostLastSeen),
        battle,
        expiresAt: room.expiresAt,
        idleReleaseAt: lastHumanActivityAt + IDLE_RELEASE_MS,
        graceUsed: room.graceUsed === 1,
        startupStatus: room.startupStatus,
        serverNow: now,
        offlineMs: OFFLINE_MS,
        isDriver,
        driverSeat: driver.seat,
        pendingMoves,
      };
    },
  }),

  startPicking: defineAction({
    description:
      "Host starts the battle: moves the lobby into first-come role picking (needs at least 2 players; picking times out in 2 minutes with auto-random-lock).",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      deviceTag: z.string().min(1).max(64),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const now = Date.now();
      await purgeExpired(ctx, now, args.code);
      const room = await loadRoom(ctx, args.code);
      if (!room) return { ok: false, error: "expired_or_not_found" };
      const players = await playersOf(ctx, args.code);
      if (args.deviceTag !== room.hostDeviceTag) return { ok: false, error: "host_only" };
      if (room.phase !== "lobby") return { ok: false, error: "bad_phase" };
      if (players.length < 2) return { ok: false, error: "need_2_players" };
      const db = ctx.db<typeof schema>();
      await reseatPlayers(ctx, args.code);
      /* No lock survives into picking: back-to-lobby clears locks
         after its phase flip, so a start pressed in that window
         (or any stale lock) must not carry a previous game's
         roles into this picking — all-locked would otherwise
         initialize a battle nobody picked for. Clearing while
         still in the lobby cannot race a lock (lockRole needs
         the picking phase). */
      await db
        .update(schema.roomPlayers)
        .set({ roleId: null, locked: 0, lockedAt: null })
        .where(eq(schema.roomPlayers.roomCode, args.code));
      const started = await db
        .update(schema.rooms)
        .set({ phase: "picking", expiresAt: now + PICKING_TTL_MS, graceUsed: 0, startupStatus: "idle", startupAttempts: 0, startupLeaseToken: null, startupLeaseExpiresAt: 0 })
        .where(and(eq(schema.rooms.code, args.code), eq(schema.rooms.phase, "lobby")))
        .returning({ code: schema.rooms.code });
      if (!started[0]) return { ok: false, error: "bad_phase" };
      ctx.invalidateQueries();
      return { ok: true, error: null };
    },
  }),

  backToLobby: defineAction({
    description:
      "Host sends role picking back to the lobby (all role locks cleared, fresh 15-minute lobby) so a late friend can still join before the battle starts.",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      deviceTag: z.string().min(1).max(64),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const now = Date.now();
      await purgeExpired(ctx, now, args.code);
      const room = await loadRoom(ctx, args.code);
      if (!room) return { ok: false, error: "expired_or_not_found" };
      if (args.deviceTag !== room.hostDeviceTag) return { ok: false, error: "host_only" };
      if (room.phase !== "picking") return { ok: false, error: "bad_phase" };
      const db = ctx.db<typeof schema>();
      /* Room 1952 playtest: host pressed start before everyone had
         joined and there was no way back. Conditional on still
         picking so a battle that just initialized is never wiped. */
      const back = await db
        .update(schema.rooms)
        .set({
          phase: "lobby",
          version: room.version + 1, expiresAt: now + LOBBY_TTL_MS, graceUsed: 0,
          startupStatus: "idle", startupAttempts: 0,
          startupLeaseToken: null, startupLeaseExpiresAt: 0,
        })
        .where(and(eq(schema.rooms.code, args.code), eq(schema.rooms.phase, "picking")))
        .returning({ code: schema.rooms.code });
      if (!back[0]) return { ok: false, error: "bad_phase" };
      await db
        .update(schema.roomPlayers)
        .set({ roleId: null, locked: 0, lockedAt: null })
        .where(eq(schema.roomPlayers.roomCode, args.code));
      await db.delete(schema.roomTurnMoves)
        .where(eq(schema.roomTurnMoves.roomCode, args.code));
      await deleteBattleRows(ctx, args.code);
      ctx.invalidateQueries();
      return { ok: true, error: null };
    },
  }),

  lockRole: defineAction({
    description:
      "Locks a role first-come-first-served (unique at 4 or fewer players, max 2 per role at 5+); 'random' locks immediately and cannot be undone.",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      deviceTag: z.string().min(1).max(64),
      roleId: z.enum([...ROLE_IDS, "random"]),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      roleId: z.string().nullable(),
      allLocked: z.boolean(),
    }),
    async handler(ctx, args) {
      const now = Date.now();
      await purgeExpired(ctx, now, args.code);
      const room = await loadRoom(ctx, args.code);
      if (!room) return { ok: false, error: "expired_or_not_found", roleId: null, allLocked: false };
      if (room.phase !== "picking") {
        return { ok: false, error: "bad_phase", roleId: null, allLocked: false };
      }
      const players = await playersOf(ctx, args.code);
      const me = meOf(players, args.deviceTag);
      if (!me) return { ok: false, error: "not_member", roleId: null, allLocked: false };
      if (me.locked === 1) {
        return {
          ok: true, error: null, roleId: me.roleId,
          allLocked: players.every((p) => p.locked === 1),
        };
      }
      const cap = players.length <= 4 ? 1 : 2;
      const counts = new Map<string, number>();
      for (const p of players) {
        if (p.locked === 1 && p.roleId) counts.set(p.roleId, (counts.get(p.roleId) ?? 0) + 1);
      }
      let roleId: (typeof ROLE_IDS)[number];
      if (args.roleId === "random") {
        const unused = ROLE_IDS.filter((r) => !counts.get(r));
        const pool = unused.length
          ? unused
          : ROLE_IDS.filter((r) => (counts.get(r) ?? 0) < cap);
        if (!pool.length) {
          return { ok: false, error: "role_taken", roleId: null, allLocked: false };
        }
        roleId = pool[Math.floor(Math.random() * pool.length)] ?? pool[0]!;
      } else {
        if ((counts.get(args.roleId) ?? 0) >= cap) {
          return { ok: false, error: "role_taken", roleId: null, allLocked: false };
        }
        roleId = args.roleId;
      }
      const db = ctx.db<typeof schema>();
      /* Atomic first-come lock: one conditional UPDATE that only
         lands while this player is unlocked and the role is under
         cap. Simultaneous grabs (including a picking-timeout
         auto-lock racing a manual lock) can never exceed the cap;
         the loser simply gets role_taken. */
      const landed = await db
        .update(schema.roomPlayers)
        .set({ roleId, locked: 1, lockedAt: now, lastSeenAt: now })
        .where(and(
          eq(schema.roomPlayers.id, me.id),
          eq(schema.roomPlayers.locked, 0),
          sql`(SELECT COUNT(*) FROM room_players WHERE room_code = ${args.code} AND locked = 1 AND role_id = ${roleId}) < ${cap}`,
        ))
        .returning({ id: schema.roomPlayers.id });
      if (!landed[0]) {
        const after = await playersOf(ctx, args.code);
        const mine = after.find((p) => p.id === me.id);
        if (mine?.locked === 1) {
          return {
            ok: true, error: null, roleId: mine.roleId,
            allLocked: after.every((p) => p.locked === 1),
          };
        }
        ctx.invalidateQueries();
        return { ok: false, error: "role_taken", roleId: null, allLocked: false };
      }
      const after = await playersOf(ctx, args.code);
      const allLocked = after.length >= 2 &&
        after.every((p) => p.locked === 1);
      if (allLocked) {
        /* Everyone is locked: the server generates month 1 and
           publishes it. The picking grace only covers a failed
           start so the next poll can retry. */
        await db.update(schema.rooms)
          .set({
            expiresAt: Math.max(room.expiresAt, now + PICKING_GRACE_MS),
            graceUsed: 1,
          })
          .where(and(
            eq(schema.rooms.code, args.code),
            eq(schema.rooms.phase, "picking"),
          ));
        await startRoomBattle(ctx, args.code);
      }
      ctx.invalidateQueries();
      return { ok: true, error: null, roleId, allLocked };
    },
  }),

  submitTurnMove: defineAction({
    description:
      "Submits one typed simultaneous-turn move for the caller's seat — a trade (side, stock code, NT$ amount), a special action id, or done (final: done can never be cancelled); the elected driver device applies queued moves in server timestamp order and broadcasts the result to every device.",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      deviceTag: z.string().min(1).max(64),
      month: z.number().int().min(1).max(99),
      kind: z.enum(["trade", "special", "done", "undone", "interact"]),
      moveReceiptTag: z.string().trim().regex(/^[A-Za-z0-9-]{8,64}$/),
      /* Fixed typed move fields; only the ones for the move kind
         are read, the rest are left null. */
      tradeSide: z.enum(["buy", "sell", "short", "cover"]).optional(),
      stockCode: z.string().trim().regex(/^[0-9A-Z]{4,6}$/).optional(),
      tradeAmountNtd: z.number().int().min(1).max(100_000_000).optional(),
      closeAll: z.boolean().optional(),
      specialActionId: z.string().trim().regex(/^[a-z0-9-]{1,32}$/).optional(),
      /* Interaction-card choice: target seat (talisman buyer /
         expo guest); omitted keeps the talisman. */
      interactTargetSeat: z.number().int().min(0).max(5).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      moveId: z.number().nullable(),
      serverNow: z.number(),
    }),
    async handler(ctx, args) {
      const now = Date.now();
      await purgeExpired(ctx, now, args.code);
      const room = await loadRoom(ctx, args.code);
      if (!room) return { ok: false, error: "expired_or_not_found", moveId: null, serverNow: now };
      const players = await playersOf(ctx, args.code);
      const me = meOf(players, args.deviceTag);
      if (!me || me.leftAt != null) {
        return { ok: false, error: "not_member", moveId: null, serverNow: now };
      }
      const db = ctx.db<typeof schema>();
      /* Idempotent retry: same moveReceiptTag returns the queued move. */
      const existing = await db.select().from(schema.roomTurnMoves)
        .where(and(
          eq(schema.roomTurnMoves.roomCode, args.code),
          eq(schema.roomTurnMoves.moveReceiptTag, args.moveReceiptTag),
        )).limit(1);
      if (existing[0]) {
        await tickRoomBattle(ctx, args.code);
        return { ok: true, error: null, moveId: existing[0].id, serverNow: now };
      }
      const summary = await loadBattleSummary(ctx, args.code, room.version);
      /* Interaction-card choices are submitted on the settlement
         screen of a draw month; every other kind belongs to the
         simultaneous month itself. */
      const interactMove = args.kind === "interact";
      if (room.phase !== "playing" || !summary ||
          summary.month !== args.month || summary.winnerSeat != null ||
          (interactMove
            ? summary.screen !== "settle" || summary.interactMonth !== args.month
            : summary.screen !== "game" || summary.pendingSettle === 1)) {
        return { ok: false, error: "month_over", moveId: null, serverNow: now };
      }
      if (!interactMove && summary.monthDeadlineAt != null &&
          now > summary.monthDeadlineAt + 3000) {
        return { ok: false, error: "month_over", moveId: null, serverNow: now };
      }
      if (interactMove && args.interactTargetSeat != null &&
          args.interactTargetSeat === me.seat) {
        return { ok: false, error: "bad_move", moveId: null, serverNow: now };
      }
      const myDone = await loadBattlePlayerDone(
        ctx, args.code, room.version, me.seat);
      /* Done is final. The undone kind stays in the enum only so
         an old client still gets a clean refusal instead of a
         schema error; it is never queued. */
      if (args.kind === "undone") {
        return { ok: false, error: "done_locked", moveId: null, serverNow: now };
      }
      if (myDone && !interactMove) {
        return { ok: false, error: "already_done", moveId: null, serverNow: now };
      }
      if (args.kind === "trade" &&
          (!args.tradeSide || !args.stockCode || !args.tradeAmountNtd)) {
        return { ok: false, error: "bad_move", moveId: null, serverNow: now };
      }
      if (args.kind === "special" && !args.specialActionId) {
        return { ok: false, error: "bad_move", moveId: null, serverNow: now };
      }
      const pending = await db.select({ id: schema.roomTurnMoves.id })
        .from(schema.roomTurnMoves)
        .where(and(
          eq(schema.roomTurnMoves.roomCode, args.code),
          eq(schema.roomTurnMoves.seat, me.seat),
          sql`${schema.roomTurnMoves.appliedAt} IS NULL`,
        ));
      if (pending.length >= 6) {
        return { ok: false, error: "too_many_pending", moveId: null, serverNow: now };
      }
      await db.update(schema.roomPlayers)
        .set({ lastSeenAt: now })
        .where(eq(schema.roomPlayers.id, me.id));
      /* Acceptance is atomic with month closure: the insert only
         lands while the room's current battle still accepts moves
         for this month. Validating against a summary read earlier
         and inserting separately let settlement start in between;
         the sender got a move id and next-month cleanup then
         deleted the unapplied trade. Settlement winning the race
         now returns month_over instead of a move id. */
      const inserted = await db.all<{ id: number }>(sql`
        INSERT INTO room_turn_moves
          (room_code, seat, month, kind, trade_side, stock_code,
           trade_amount_ntd, close_all, special_action_id,
           interact_target_seat, move_receipt_tag, created_at, applied_at)
        SELECT ${args.code}, ${me.seat}, ${args.month}, ${args.kind},
               ${args.kind === "trade" ? (args.tradeSide ?? null) : null},
               ${args.kind === "trade" ? (args.stockCode ?? null) : null},
               ${args.kind === "trade" ? (args.tradeAmountNtd ?? null) : null},
               ${args.kind === "trade" && args.closeAll ? 1 : 0},
               ${args.kind === "special" ? (args.specialActionId ?? null) : null},
               ${interactMove ? (args.interactTargetSeat ?? null) : null},
               ${args.moveReceiptTag}, ${now}, NULL
        WHERE EXISTS (
          SELECT 1 FROM rooms
          JOIN room_battle
            ON room_battle.room_code = rooms.code
           AND room_battle.state_version = rooms.version
          WHERE rooms.code = ${args.code}
            AND rooms.phase = 'playing'
            AND room_battle.month = ${args.month}
            AND room_battle.winner_seat IS NULL
            ${interactMove
              ? sql`AND room_battle.screen = 'settle'
                    AND room_battle.interact_month = ${args.month}
                    AND EXISTS (SELECT 1 FROM room_battle_interact_draws
                      WHERE room_code = rooms.code
                        AND state_version = rooms.version
                        AND seat = ${me.seat} AND resolved = 0)`
              : sql`AND room_battle.screen = 'game'
                    AND room_battle.pending_settle = 0
                    AND (room_battle.month_deadline_at IS NULL
                         OR room_battle.month_deadline_at >= ${now - 3000})`})
        RETURNING id`);
      if (!inserted.length) {
        return { ok: false, error: "month_over", moveId: null, serverNow: now };
      }
      ctx.invalidateQueries();
      await tickRoomBattle(ctx, args.code);
      return { ok: true, error: null, moveId: inserted[0]?.id ?? null, serverNow: now };
    },
  }),

  updateRoomBattle: defineAction({
    description:
      "Records the typed shared battle after the elected driver applies queued simultaneous-turn actions in timestamp order (optimistic versioning); host month transitions and final settlement also record here.",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      deviceTag: z.string().min(1).max(64),
      baseBattleVersion: z.number().int().min(0),
      battle: battleSchema,
      appliedMoveIds: z.array(z.number().int().positive()).max(50).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      version: z.number(),
      /* Server-stamped clocks on a landed record, so the
         sender's own copy (whose next poll omits the battle it
         just recorded) runs the same month/interaction deadline
         as every other device. */
      monthDeadlineAt: z.number().nullable(),
      interactDeadlineAt: z.number().nullable(),
    }),
    async handler(ctx, args) {
      /* Online boards are generated and updated on the server.
         A leftover client record is acknowledged with the live
         version so a cached older client shows the room battle. */
      const room = await loadRoom(ctx, args.code);
      if (!room) {
        return {
          ok: false, error: "expired_or_not_found", version: 0,
          monthDeadlineAt: null, interactDeadlineAt: null,
        };
      }
      const summary = room.phase === "playing" || room.phase === "finished"
        ? await loadBattleSummary(ctx, args.code, room.version)
        : null;
      return {
        ok: true, error: null, version: room.version,
        monthDeadlineAt: summary?.monthDeadlineAt ?? null,
        interactDeadlineAt: null,
      };
    },
  }),

  recordInitBattle: defineAction({
    description:
      "Records the compact month-1 battle from the designated initializer (host, or the single rescue seat) and confirms it: a retry after a lost response returns alreadyRecorded with the live version instead of failing, so the sender shows the recorded battle rather than resending forever.",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      deviceTag: z.string().min(1).max(64),
      baseBattleVersion: z.number().int().min(0),
      battle: initBattleSchema,
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      version: z.number(),
      /* recorded: this call landed the battle. alreadyRecorded:
         an earlier attempt (or the rescue seat) already landed
         it — the sender must fetch and show that battle, never
         treat its local month 1 as confirmed. */
      recorded: z.boolean(),
      alreadyRecorded: z.boolean(),
      monthDeadlineAt: z.number().nullable(),
    }),
    async handler(ctx, args) {
      const now = Date.now();
      let [room, players] = await Promise.all([
        loadRoom(ctx, args.code),
        playersOf(ctx, args.code),
      ]);
      if (!room || room.expiresAt < now) {
        await purgeExpired(ctx, now);
        [room, players] = await Promise.all([
          loadRoom(ctx, args.code),
          playersOf(ctx, args.code),
        ]);
      }
      if (!room) {
        return {
          ok: false, error: "expired_or_not_found", version: 0,
          recorded: false, alreadyRecorded: false, monthDeadlineAt: null,
        };
      }
      const me = meOf(players, args.deviceTag);
      const iAmHost = args.deviceTag === room.hostDeviceTag;
      if ((!me && !iAmHost) || (me && me.leftAt != null)) {
        return {
          ok: false, error: "not_member", version: room.version,
          recorded: false, alreadyRecorded: false, monthDeadlineAt: null,
        };
      }
      /* The server generates month 1. A leftover client init
         confirms the live battle if it already landed, or asks
         the server to start it when everyone is locked. */
      if (room.phase === "picking") {
        await startRoomBattle(ctx, args.code);
        room = (await loadRoom(ctx, args.code)) ?? room;
      }
      if (room.phase === "playing" || room.phase === "finished") {
        const summary = await loadBattleSummary(ctx, args.code, room.version);
        return {
          ok: true, error: null, version: room.version,
          recorded: false, alreadyRecorded: true,
          monthDeadlineAt: summary?.monthDeadlineAt ?? null,
        };
      }
      return {
        ok: false, error: "bad_phase", version: room.version,
        recorded: false, alreadyRecorded: false, monthDeadlineAt: null,
      };
    },
  }),

  advanceMonth: defineAction({
    description:
      "Starts the next month on the server after settlement (and after any interaction-card choices). The host may advance; if the host device has been silent past 8s, the replacement driver may advance instead.",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      deviceTag: z.string().min(1).max(64),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      version: z.number(),
    }),
    async handler(ctx, args) {
      const now = Date.now();
      await purgeExpired(ctx, now, args.code);
      const room = await loadRoom(ctx, args.code);
      if (!room) return { ok: false, error: "expired_or_not_found", version: 0 };
      if (room.phase !== "playing") {
        return { ok: false, error: "bad_phase", version: room.version };
      }
      const players = await playersOf(ctx, args.code);
      const spectators = await ctx.db<typeof schema>()
        .select().from(schema.roomSpectators)
        .where(eq(schema.roomSpectators.roomCode, args.code));
      const me = meOf(players, args.deviceTag);
      const iAmHost = args.deviceTag === room.hostDeviceTag;
      if ((!me && !iAmHost) || (me && me.leftAt != null)) {
        return { ok: false, error: "not_member", version: room.version };
      }
      const driver = electDriver(room, players, spectators, now);
      if (!iAmHost && driver.deviceTag !== args.deviceTag) {
        return { ok: false, error: "not_host", version: room.version };
      }
      await tickRoomBattle(ctx, args.code);
      const live = await loadRoom(ctx, args.code);
      if (!live || live.phase !== "playing") {
        return { ok: false, error: "bad_phase", version: live?.version ?? room.version };
      }
      const summary = await loadBattleSummary(ctx, args.code, live.version);
      const battle = summary
        ? await loadBattle(ctx, args.code, live.version, summary)
        : null;
      if (!battle || battle.screen !== "settle" || battle.winnerSeat != null) {
        return { ok: false, error: "bad_state", version: live.version };
      }
      if (battle.interact?.draws.some((d) => !d.resolved)) {
        return { ok: false, error: "interact_pending", version: live.version };
      }
      const next = await advanceServerMonth({
        battle, settings: roomSettings(live),
      });
      if (!next) {
        return { ok: false, error: "bad_state", version: live.version };
      }
      const published = await publishServerBattle(ctx, {
        code: args.code,
        baseVersion: live.version,
        battle: next,
        monthStarted: true,
      });
      if (!published.ok && published.error === "moves_pending") {
        /* An accepted move for the closing month is still queued:
           apply it first; the next advance (or poll tick) then
           starts the month with nothing deleted unapplied. */
        await tickRoomBattle(ctx, args.code);
      }
      return {
        ok: published.ok,
        error: published.ok ? null : (published.error ?? "stale"),
        version: published.version,
      };
    },
  }),

  resetRoom: defineAction({
    description:
      "Host resets a finished room back to role picking for a rematch with the same players (fresh 2-minute picking, then a fresh 2-hour battle).",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      deviceTag: z.string().min(1).max(64),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const now = Date.now();
      await purgeExpired(ctx, now, args.code);
      const room = await loadRoom(ctx, args.code);
      if (!room) return { ok: false, error: "expired_or_not_found" };
      const players = await playersOf(ctx, args.code);
      if (args.deviceTag !== room.hostDeviceTag) return { ok: false, error: "host_only" };
      /* Rematch only from a finished game: a stray/double reset
         during play must not wipe everyone's battle. Players who
         left during the game are dropped (not carried into the
         rematch as ghosts blocking picking for 2 minutes), and
         seats are compacted. */
      if (room.phase !== "finished") return { ok: false, error: "bad_phase" };
      const remaining = players.filter((p) => p.leftAt == null);
      if (remaining.length < 2) return { ok: false, error: "need_2_players" };
      const db = ctx.db<typeof schema>();
      const leftIds = players.filter((p) => p.leftAt != null).map((p) => p.id);
      if (leftIds.length) {
        await db.delete(schema.roomPlayers)
          .where(inArray(schema.roomPlayers.id, leftIds));
      }
      /* Unlock and clear BEFORE flipping to picking. The old
         order flipped first, so a poll in the window saw picking
         with everyone still locked from the finished game and
         the host device initialized the rematch instantly with
         the old roles — picking never happened. While the phase
         is still finished no lock or init can land, so clearing
         first is safe; the conditional flip stays the claim. */
      await db
        .update(schema.roomPlayers)
        .set({ roleId: null, locked: 0, lockedAt: null })
        .where(eq(schema.roomPlayers.roomCode, args.code));
      await db.delete(schema.roomTurnMoves)
        .where(eq(schema.roomTurnMoves.roomCode, args.code));
      await deleteBattleRows(ctx, args.code);
      const reset = await db
        .update(schema.rooms)
        .set({
          phase: "picking",
          version: room.version + 1, expiresAt: now + PICKING_TTL_MS, graceUsed: 0,
          startupStatus: "idle", startupAttempts: 0,
          startupLeaseToken: null, startupLeaseExpiresAt: 0,
        })
        .where(and(eq(schema.rooms.code, args.code), eq(schema.rooms.phase, "finished")))
        .returning({ code: schema.rooms.code });
      if (!reset[0]) return { ok: false, error: "bad_phase" };
      await reseatPlayers(ctx, args.code);
      ctx.invalidateQueries();
      return { ok: true, error: null };
    },
  }),

  leaveRoom: defineAction({
    description:
      "Leaves the room: in the lobby the seat is freed (host passes on); during play the character is CPU-driven and the device slot freed, host passes to the next remaining player, and when everyone has left the room dissolves immediately, freeing its slot.",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      deviceTag: z.string().min(1).max(64),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const now = Date.now();
      await purgeExpired(ctx, now);
      const room = await loadRoom(ctx, args.code);
      if (!room) return { ok: true, error: null };
      const players = await playersOf(ctx, args.code);
      const me = meOf(players, args.deviceTag);
      const db = ctx.db<typeof schema>();
      if (!me) {
        await db
          .delete(schema.roomSpectators)
          .where(eq(schema.roomSpectators.screenDeviceTag, args.deviceTag));
        if (args.deviceTag === room.hostDeviceTag) {
          /* TV host left: hand host to the first remaining player,
             or dissolve when nobody is left playing. */
          const remaining = players.filter((p) => p.leftAt == null);
          if (remaining.length) {
            await db.batch([
              db.update(schema.rooms)
                .set({ hostDeviceTag: remaining[0]!.seatDeviceTag })
                .where(eq(schema.rooms.code, args.code)),
              db.update(schema.roomPlayers)
                .set({ isHost: 1 })
                .where(eq(schema.roomPlayers.id, remaining[0]!.id)),
            ]);
          } else {
            await runStatements(db, [
              db.delete(schema.roomSpectators).where(eq(schema.roomSpectators.roomCode, args.code)),
              db.delete(schema.roomPlayers).where(eq(schema.roomPlayers.roomCode, args.code)),
              db.delete(schema.roomTurnMoves).where(eq(schema.roomTurnMoves.roomCode, args.code)),
              db.delete(schema.roomFlowMarks).where(eq(schema.roomFlowMarks.roomCode, args.code)),
              ...battleRowDeleteStatements(ctx, args.code),
              db.delete(schema.rooms).where(eq(schema.rooms.code, args.code)),
            ]);
          }
        }
        ctx.invalidateQueries();
        return { ok: true, error: null };
      }
      if (room.phase === "lobby" || room.phase === "picking") {
        await db.delete(schema.roomPlayers).where(eq(schema.roomPlayers.id, me.id));
        await reseatPlayers(ctx, args.code);
        const rest = players.filter((p) => p.id !== me.id);
        if (!rest.length) {
          /* Everyone has left: dissolve at once, spectator screen
             and queued moves included, freeing the room slot. */
          await runStatements(db, [
            db.delete(schema.roomSpectators).where(eq(schema.roomSpectators.roomCode, args.code)),
            db.delete(schema.roomTurnMoves).where(eq(schema.roomTurnMoves.roomCode, args.code)),
            db.delete(schema.roomFlowMarks).where(eq(schema.roomFlowMarks.roomCode, args.code)),
            ...battleRowDeleteStatements(ctx, args.code),
            db.delete(schema.rooms).where(eq(schema.rooms.code, args.code)),
          ]);
        } else if (args.deviceTag === room.hostDeviceTag) {
          await db.batch([
            db.update(schema.rooms)
              .set({ hostDeviceTag: rest[0]!.seatDeviceTag })
              .where(eq(schema.rooms.code, args.code)),
            db.update(schema.roomPlayers)
              .set({ isHost: 1 })
              .where(eq(schema.roomPlayers.id, rest[0]!.id)),
          ]);
        }
      } else {
        /* Playing/finished: intentional leave. The character stays
           in the game under CPU takeover (left_at marks it; the seat
           cannot be returned to), the device slot is freed, host
           passes to the next remaining player, and when everyone
           has left the room dissolves at once, freeing one of the
           25 room slots. */
        await db
          .update(schema.roomPlayers)
          .set({ leftAt: now, lastSeenAt: now - OFFLINE_MS - 1000, isHost: 0 })
          .where(eq(schema.roomPlayers.id, me.id));
        await db.delete(schema.roomTurnMoves).where(and(
          eq(schema.roomTurnMoves.roomCode, args.code),
          eq(schema.roomTurnMoves.seat, me.seat),
          sql`${schema.roomTurnMoves.appliedAt} IS NULL`,
        ));
        const remaining = players.filter((p) => p.id !== me.id && p.leftAt == null);
        if (!remaining.length) {
          await runStatements(db, [
            db.delete(schema.roomSpectators).where(eq(schema.roomSpectators.roomCode, args.code)),
            db.delete(schema.roomPlayers).where(eq(schema.roomPlayers.roomCode, args.code)),
            db.delete(schema.roomTurnMoves).where(eq(schema.roomTurnMoves.roomCode, args.code)),
            db.delete(schema.roomFlowMarks).where(eq(schema.roomFlowMarks.roomCode, args.code)),
            ...battleRowDeleteStatements(ctx, args.code),
            db.delete(schema.rooms).where(eq(schema.rooms.code, args.code)),
          ]);
        } else if (args.deviceTag === room.hostDeviceTag) {
          await db.batch([
            db.update(schema.rooms)
              .set({ hostDeviceTag: remaining[0]!.seatDeviceTag })
              .where(eq(schema.rooms.code, args.code)),
            db.update(schema.roomPlayers)
              .set({ isHost: 1 })
              .where(eq(schema.roomPlayers.id, remaining[0]!.id)),
          ]);
        }
      }
      ctx.invalidateQueries();
      return { ok: true, error: null };
    },
  }),

  closeRoom: defineAction({
    description: "Host closes and deletes the room, freeing one of the 25 room slots.",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      deviceTag: z.string().min(1).max(64),
    }),
    response: z.object({ ok: z.boolean(), error: z.string().nullable() }),
    async handler(ctx, args) {
      const now = Date.now();
      await purgeExpired(ctx, now);
      const room = await loadRoom(ctx, args.code);
      if (!room) return { ok: true, error: null };
      if (args.deviceTag !== room.hostDeviceTag) return { ok: false, error: "host_only" };
      const db = ctx.db<typeof schema>();
      await runStatements(db, [
        db.delete(schema.roomSpectators).where(eq(schema.roomSpectators.roomCode, args.code)),
        db.delete(schema.roomPlayers).where(eq(schema.roomPlayers.roomCode, args.code)),
        db.delete(schema.roomTurnMoves).where(eq(schema.roomTurnMoves.roomCode, args.code)),
        db.delete(schema.roomFlowMarks).where(eq(schema.roomFlowMarks.roomCode, args.code)),
        ...battleRowDeleteStatements(ctx, args.code),
        db.delete(schema.rooms).where(eq(schema.rooms.code, args.code)),
      ]);
      ctx.invalidateQueries();
      return { ok: true, error: null };
    },
  }),

  markRoomFlow: defineAction({
    description:
      "Marks one typed connection/picking/battle-start moment in a live room (event name, seat, phase, version, short error code, timing) so players in that room can check a failed start; marks dissolve with the room.",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      deviceTag: z.string().min(1).max(64).optional(),
      event: z.enum(FLOW_EVENTS),
      phase: z.enum(["lobby", "picking", "playing", "finished"]).nullable().optional(),
      version: z.number().int().min(-1).max(100000).nullable().optional(),
      errorCode: z.string().regex(/^[a-z0-9_:-]{1,48}$/).nullable().optional(),
      durationMs: z.number().int().min(0).max(600000).nullable().optional(),
      playerCount: z.number().int().min(0).max(7).nullable().optional(),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args) {
      const now = Date.now();
      /* Seat/host are resolved from the device tag, never taken
         from the mark; an unknown tag (join failed before a
         seat existed) marks with seat null. */
      const [room, players] = await Promise.all([
        loadRoom(ctx, args.code),
        playersOf(ctx, args.code),
      ]);
      /* Marks belong to a live room and dissolve with it; a
         code with no room (mistyped join) writes nothing. */
      if (!room) return { ok: true };
      const me = args.deviceTag ? meOf(players, args.deviceTag) : null;
      await writeFlowMark(ctx, {
        code: args.code,
        seat: me?.seat ?? null,
        isHost: !!args.deviceTag && room?.hostDeviceTag === args.deviceTag,
        isSpectator: !!args.deviceTag && !me &&
          room?.hostDeviceTag !== args.deviceTag,
        event: args.event,
        phase: args.phase ?? room?.phase ?? null,
        version: args.version ?? room?.version ?? null,
        errorCode: args.errorCode ?? null,
        durationMs: args.durationMs ?? null,
        playerCount: args.playerCount ?? (players.length || null),
        now,
      });
      return { ok: true };
    },
  }),

  listRoomFlowMarks: defineAction({
    description:
      "Returns the recent typed room flow marks for a room (join/picking/battle-start events with seats, phases, versions, error codes and timing) for checking connection or start failures; only devices seated in that room can read them, and they dissolve with the room.",
    request: z.object({
      code: z.string().trim().regex(/^\d{4}$/),
      deviceTag: z.string().min(1).max(64).optional(),
      limit: z.number().int().min(1).max(300).optional(),
    }),
    response: z.object({
      ok: z.boolean(),
      error: z.string().nullable(),
      events: z.array(z.object({
        seat: z.number().nullable(),
        isHost: z.boolean(),
        isSpectator: z.boolean(),
        event: z.string(),
        phase: z.string().nullable(),
        version: z.number().nullable(),
        errorCode: z.string().nullable(),
        durationMs: z.number().nullable(),
        playerCount: z.number().nullable(),
        createdAt: z.number(),
      })),
    }),
    async handler(ctx, args) {
      const room = await loadRoom(ctx, args.code);
      /* Only devices seated in this room (players, the spectator
         screen, the host device) may read the marks: they carry
         no names/tags/codes, and the guest stuck on the picking
         screen is exactly who needs to see where the start
         stopped. Nobody outside the room can read them. */
      let isMember = !!args.deviceTag &&
        room?.hostDeviceTag === args.deviceTag;
      if (!isMember && args.deviceTag) {
        const db = ctx.db<typeof schema>();
        const [players, spectators] = await Promise.all([
          playersOf(ctx, args.code),
          db.select({ id: schema.roomSpectators.id })
            .from(schema.roomSpectators)
            .where(and(
              eq(schema.roomSpectators.roomCode, args.code),
              eq(schema.roomSpectators.screenDeviceTag, args.deviceTag),
            )).limit(1),
        ]);
        isMember = !!meOf(players, args.deviceTag) || spectators.length > 0;
      }
      if (!isMember) {
        return { ok: false, error: "member_only", events: [] };
      }
      const rows = await ctx.db<typeof schema>()
        .select()
        .from(schema.roomFlowMarks)
        .where(eq(schema.roomFlowMarks.roomCode, args.code))
        .orderBy(desc(schema.roomFlowMarks.id))
        .limit(args.limit ?? 200);
      return {
        ok: true,
        error: null,
        events: rows.reverse().map((r) => ({
          seat: r.seat,
          isHost: r.isHost === 1,
          isSpectator: r.isSpectator === 1,
          event: r.event,
          phase: r.phase,
          version: r.stateVersion,
          errorCode: r.errorCode,
          durationMs: r.durationMs,
          playerCount: r.playerCount,
          createdAt: r.createdAt,
        })),
      };
    },
  }),
} satisfies ActionsModule;

/* Serialize mutating room actions per room code within this isolate:
   simultaneous joins/locks from different devices otherwise
   interleave their check-then-write sequences (duplicate names,
   double role locks). getRoom stays unlocked so heartbeats/polling
   never queue behind a write, and the battle records
   (updateRoomBattle / recordInitBattle) stay unlocked
   too: the version claim is atomic (conditional rooms update +
   primary-key battle rows, applied moves guarded on the claim),
   while locking it made every init retry queue behind the
   previous attempt that had already timed out at the platform —
   each retry then timed out in the queue and month 1 never
   landed. A racing record loses the claim and reports stale. */
const roomChains = new Map<string, Promise<unknown>>();
function withRoomLock<T>(code: string, fn: () => Promise<T>): Promise<T> {
  const prev = roomChains.get(code) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  roomChains.set(code, run.then(() => undefined, () => undefined));
  return run;
}
for (const name of [
  "createRoom", "joinRoom", "joinSpectator", "startPicking", "backToLobby", "lockRole",
  "submitTurnMove", "advanceMonth", "recordInitBattle", "resetRoom", "leaveRoom", "closeRoom",
] as const) {
  const def = Actions[name] as unknown as {
    handler: (ctx: Ctx, args: { code?: string }) => Promise<unknown>;
  };
  const original = def.handler;
  def.handler = (ctx, args) =>
    withRoomLock(name === "createRoom" ? "__create__" : (args.code ?? "__room__"),
      () => original(ctx, args));
}
