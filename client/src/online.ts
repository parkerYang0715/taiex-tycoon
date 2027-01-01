/* Online multiplayer layer for Dominate TW Stock.
 *
 * The original game engine (game/engine.js) runs on every device.
 * This layer adds:
 *  - main-menu online mode: create room (player host or TV spectator
 *    host) / join by 4-digit code as player or spectator
 *  - lobby + first-come role picking with lock / random-lock
 *  - SIMULTANEOUS monthly turns: every player acts at once on their
 *    own device under a 2-minute month clock. Actions (trade /
 *    special / done) are submitted as typed turn moves (fixed
 *    fields only); the elected driver
 *    device (host while fresh, else lowest-seat fresh player)
 *    applies them to the shared state in server timestamp order —
 *    chip-pool impact follows action order — and records one
 *    versioned battle per batch. Everyone polls and applies.
 *  - live feed queue: every visible operation — others' trades,
 *    specials and timeout auto-buys, plus my own trade result and
 *    special — plays one at a time in arrival order, each a full
 *    3-second slot (trade card / special animation+result / own
 *    trade popup), never overlapping or stacking. Guru trades and
 *    intel stay secret all month (financials frozen at month start
 *    on other devices), so they never enter anyone else's queue;
 *    guru specials are public and queue like everyone else's.
 *  - month ends when everyone is done or the clock expires, but
 *    settlement (the settler running it, and every device showing
 *    the settle/win screen) waits until the local queue has played
 *    the last operation out — then settlement follows at once. An
 *    all-done watchdog (applyGate) force-settles if that chain ever
 *    wedges: missing pendingSettle flag, a blocked queue slot, a
 *    lost done submission, or a silent host (stand-in settler is
 *    elected at the same 8s staleness as the driver).
 *    (unfinished auto-buy dividend ETF, 10% cash). Offline/left
 *    seats are CPU-driven (medium, high-risk sizing) by the driver.
 *  - interaction cards at settlement every three months from month 3
 *    year (4+ players; 2 draws at 4-6, 3 at 7+): talisman
 *    (next-month bad odds/losses halved, or force-sell NT$100k)
 *    and expo (drag one player along, both -20% assets, two
 *    illness-free months). Holders choose simultaneously on their
 *    own devices under a 60s server clock; the driver applies
 *    typed interact moves, auto-resolves offline/idle holders,
 *    and every draw/resolution plays a 4.5s animation. The next
 *    month cannot start until every draw is chosen.
 *  - 25-room cap (7 devices per battle: 6 players + 1 main screen)
 *    + phase timeouts enforced server-side: lobby 15 min, role
 *    picking 2 min (unlocked auto-random-lock), battle 2 hours;
 *    lobby/picking never count toward the battle. At battle T-10s
 *    the elected settler force-settles. Watchdog releases on top:
 *    everyone leaving dissolves the room at once, every heartbeat
 *    silent 2 minutes (everyone closed the game) releases it, and
 *    10 minutes with no human touch/key on any device releases it
 *    (this layer reports the last-touch age on each poll; polling
 *    itself never counts; the bar warns in the final minute and
 *    any tap keeps the room). Same-device / vs-CPU keep
 *    sequential turns with no timeout.
 */
import { api, type ApiResponse } from "./api";
import type { GameBridge, GamePlayer, GameState, OnlineEvent } from "./game/engine";

type RoomView = ApiResponse<typeof api, "getRoom">;
type RoomPlayer = RoomView["players"][number];

interface SeatInfo {
  code: string;
  deviceTag: string;
  returnCode: string;
  name: string;
  mySeat: number | null;
  isHost: boolean;
  isSpectator: boolean;
}

/* The device tag lives in memory only; after a refresh the player rejoins
   with the same room code + name + their personal return code
   (shown only on their device) — the name alone never transfers
   a seat, since names are public to the room. lastSeatInfo keeps the most recent seat in
   memory so a device bounced to the menu mid-room (room 1952
   playtest) can return with one tap instead of the return code;
   it is cleared on an intentional leave/close. */
let enteredName = "";
let lastSeatInfo: SeatInfo | null = null;

let game: GameBridge;
let seatInfo: SeatInfo | null = null;
let room: RoomView | null = null;
/* Which room battle is on this screen. appliedVersion is the
   room battle version this screen is showing (or the version
   this device just sent for the room); -1 means the screen is
   not showing the room battle yet. roomVersion is only the
   newest room version this device has heard of. The two must
   never be conflated: marking a rejected send as shown once
   told the room "this screen already has that battle", so the
   room stopped sending it and this device kept playing its own
   mismatched month 1 (different news/prices, trades and done
   counts never shared, and its next send overwrote the room
   battle). A month 1 generated on this device that the room
   has not accepted yet is tracked separately in
   localInitBaseVersion (the picking version it may be sent
   against, and only while the room is still picking). */
let appliedVersion = -1;
let roomVersion = -1;
let localInitBaseVersion: number | null = null;
let lastSentSig = "";
let sending = false;
let onlineModeSelected = false;
let selectedRole: string | null = null;
let seenEventIds = new Set<string>();
/* Unified 3-second animation queue (see header). Items are feed
   events in the order they reached this device — the driver
   applies moves in server timestamp order and events keep that
   order inside each battle, so close-together actions replay
   in the order they actually happened. ownTrade marks my trade
   result popup; ownSpecialPending marks my special placeholder,
   enqueued at tap time (so it starts at once when idle) with its
   result filled in when the driver's event returns. */
type QueuedEvent = OnlineEvent & {
  ownTrade?: boolean;
  ownSpecialPending?: boolean;
};
const ANIM_MS = 3000; /* every queued operation plays a full 3s */
let eventQueue: QueuedEvent[] = [];
let eventPlaying = false;
let currentEvent: QueuedEvent | null = null;
let currentEventStartedAt = 0;
let currentEventTimer = 0;
let ownSpecialItem: QueuedEvent | null = null;
let ownSpecialResult: string | null = null;
/* Settle/win screen that arrived while the queue was still
   playing: shown the moment the last operation finishes. */
let deferredScreen: "settle" | "win" | null = null;
let settling = false;
let driverApplying = false;
/* All-done watchdog: when every player has pressed done, settlement
   must follow as soon as the animation queue drains. If the flag /
   queue / settler chain wedges (all-done battle without
   pendingSettle, a slot blocked behind an open confirm, a done
   submission lost in flight, host silent), force it after a grace
   period instead of waiting for the month clock. */
const ALL_DONE_FORCE_MS = 4_000;
let allDoneSince = 0;
let allDoneMonth = -1;
let allDoneQueueSlots = 0;
let lastWatchdogPollAt = 0;
let doneResubmitAt = 0;
let driverViewReady = false; /* this device holds the unredacted driver copy */
interface PendingMove {
  id: number | null;
  kind: string;
  actionId?: string;
  submittedAt: number;
}
let pendingMove: PendingMove | null = null;
/* One follow-up submission tapped while the previous action is
   still in flight (rapid second trade, or Done right after a
   trade/special): queued here and sent the moment the pending
   result returns, instead of being silently dropped. */
/* Fixed typed fields of one turn move — the same shape the
   server stores column by column. Fixed fields only. */
interface TurnMoveFields {
  tradeSide?: "buy" | "sell" | "short" | "cover";
  stockCode?: string;
  tradeAmountNtd?: number;
  closeAll?: boolean;
  specialActionId?: string;
  interactTargetSeat?: number;
}
let queuedSubmit: {
  kind: "trade" | "done";
  fields: TurnMoveFields;
} | null = null;
/* Host started a new month (init / next-month): that one push is
   the host's. In-month state is recorded only by the elected
   driver after applying queued moves. */
let hostMonthStartPending = false;
/* This device mutated its local board (driver applying queued
   moves, settler, month start) and the save has not landed yet.
   Set BEFORE the mutation, cleared only by a successful save or
   by showing the server copy again. While it is set the local
   board is speculative: screenMatchesRoom() is false (no submit /
   drive / settle), because at the same version the version check
   alone would call this screen caught up and the next driver
   pass would apply the same queued move a second time. The one
   exception is the forced save that publishes the speculative
   board itself (see sendBattleUpdateOnce). */
let speculativeRestorePending = false;
/* A save publishing the speculative board is in flight: polls
   must not restore the server copy over it mid-save (the save
   then lands on a screen that no longer shows it, at the new
   version, and the stale board would look caught up). Cleared
   before the failure-path restore poll. */
let speculativeSaveInFlight = false;
let lastSendErrorAt = 0; /* throttle init-record failure toasts */
let lastSendFailAt = 0; /* backoff after a failed record: the 700ms
   tick must not hammer a failing init record (and a poll storm
   behind every rejection) while the room waits to start */
/* A special confirmed while this device has not caught up with
   the room battle yet (init record still landing): queued here
   and executed automatically once the shared battle is on
   screen, instead of leaving the confirm card stuck open with
   every tap bouncing off the catching-up toast. */
let pendingSpecialIntent: { actionId: string; month: number } | null = null;
let serverOffsetMs = 0;
let notice = "";
const REMIND_MS = 60_000; /* warn everyone in the last minute */
const FINAL_MS = 10_000; /* force-settle in the last ten seconds */
const STALE_MS = 8_000; /* host silent this long -> settler election */
let lastPollAt = 0;
let finalSettleDone = false;
let finalSendDone = false;
let settleLeaveArmed = false;
let returnCodeRevealUntil = 0; /* return code shown by default on a
   player's own phone (room 1952: masked + small meant nobody noted
   it); the spectator/TV screen is public, so there it stays masked
   until its owner taps reveal. */
let pollFailStreak = 0; /* one bad poll response must never bounce a
   player to the menu: require two in a row before exiting */
let pollFailError: string | null = null; /* first failure's reason:
   the confirming poll only sees a gone room, so an idle-watchdog
   release would otherwise lose its explanation */
let lastHumanTouchAt = Date.now(); /* last pointer/key/wheel input
   on this device, reported as an age on each poll for the room's
   10-minute idle watchdog; automatic polling never refreshes it */
let armTag = ""; /* two-tap confirm for leave/close/back buttons */
let armTimer = 0;
let settleLeaveTimer = 0;
let busyAction = ""; /* in-flight online request: buttons disabled + spinner */
let lobbySig = ""; /* skip lobby re-render when nothing but the clock changed */
let flowLogOpen = false; /* room flow-mark viewer in the lobby */
let flowLogText = ""; /* last fetched marks, one line each */
let barTag = "";
let eventBaselinePending = false; /* first applied state after entering
   a seatInfo: mark its feed events seen, never replay them (spectator
   joining mid-game / return after refresh gets no stale popups) */

const $ = (id: string) => document.getElementById(id);
const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
const L = (zh: string, en: string) => (game.isEN() ? en : zh);

/* A request that never returns (flaky 4G, a hung connection) must
   never leave a button stuck on 處理中… with every control disabled:
   every online call races a timeout, and join/create retry. The
   retry is safe because the device tag is generated here and
   reused across attempts — if the first attempt actually landed
   but its response was lost, the server hands back the same seat /
   room instead of a duplicate or a name_taken dead end. */
function newDeviceTag(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 14)}`;
  }
}
function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) =>
      window.setTimeout(() => reject(new Error("timeout")), ms)),
  ]);
}
async function callRetry<T>(
  fn: () => Promise<T>,
  btn: HTMLElement | null,
  attempts = 3,
  timeoutMs = 10_000,
): Promise<T> {
  let lastErr: unknown = null;
  for (let i = 1; i <= attempts; i++) {
    try {
      return await withTimeout(fn(), timeoutMs);
    } catch (e) {
      lastErr = e;
      if (i < attempts) {
        if (btn?.isConnected) {
          btn.innerHTML = `<span class="ol-spinner" aria-hidden="true"></span>${L(
            `連線慢，重試中…（${i + 1}/${attempts}）`,
            `Slow connection, retrying… (${i + 1}/${attempts})`,
          )}`;
        }
        await new Promise((r) => window.setTimeout(r, 700 * i));
      }
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("connection failed");
}
/* Room flow marks: key connection / picking / battle-start moments
   are marked in the room as fixed typed fields (event, seat
   resolved server-side from the device tag, phase, version,
   short error code, timing) so a failed start can be checked
   from what each device actually saw. Fire-and-forget, throttled
   per event+error, never blocks or breaks play. */
type FlowEventName =
  | "room_created" | "room_create_failed" | "joined" | "join_failed"
  | "spectator_joined" | "spectator_join_failed" | "return_failed"
  | "picking_started" | "picking_start_failed" | "role_locked"
  | "role_lock_failed" | "all_locked_seen" | "init_generated"
  | "init_waiting" | "init_send_failed" | "init_rejected"
  | "init_recorded" | "init_confirmed" | "battle_shown"
  | "poll_failed" | "room_exited";
const flowSentAt = new Map<string, number>();
function flowErrorCode(e: unknown): string {
  /* Status + platform code + first validation issue path, so a
     failed init mark says WHERE it failed (s400_battle_players_0_…)
     instead of a bare message fragment. Short structured code
     only — never names or free text. */
  const err = e as {
    status?: unknown; code?: unknown; issues?: unknown;
  } | null;
  const parts: string[] = [];
  if (typeof err?.status === "number") parts.push(`s${err.status}`);
  if (typeof err?.code === "string" && err.code) parts.push(err.code);
  const issues = Array.isArray(err?.issues) ? err.issues : [];
  const first = issues[0] as { path?: unknown } | undefined;
  if (first && Array.isArray(first.path) && first.path.length) {
    parts.push(first.path.map(String).join("_"));
  }
  const msg = e instanceof Error ? e.message : String(e ?? "");
  const known = msg.match(
    /action_outcome_unknown|response validation|timeout|network|fetch/i);
  if (known) parts.push(known[0]);
  if (!parts.length) parts.push(msg);
  const code = parts.join("_").toLowerCase()
    .replace(/[^a-z0-9_:-]+/g, "_")
    .replace(/_+/g, "_").replace(/^_+|_+$/g, "").slice(0, 48);
  return code || "unknown";
}
function markFlow(
  event: FlowEventName,
  opts: {
    code?: string;
    deviceTag?: string;
    errorCode?: string | null;
    durationMs?: number | null;
    throttleMs?: number;
    delayMs?: number;
  } = {},
): void {
  const code = opts.code ?? seatInfo?.code;
  if (!code || !/^\d{4}$/.test(code)) return;
  const key = `${code}|${event}|${opts.errorCode ?? ""}`;
  const now = Date.now();
  if (now - (flowSentAt.get(key) ?? 0) < (opts.throttleMs ?? 10_000)) return;
  flowSentAt.set(key, now);
  const send = () => void withTimeout(api.markRoomFlow({
    code,
    deviceTag: opts.deviceTag ?? seatInfo?.deviceTag,
    event,
    phase: room?.phase === "lobby" || room?.phase === "picking" ||
        room?.phase === "playing" || room?.phase === "finished"
      ? room.phase
      : null,
    version: roomVersion >= 0 ? roomVersion : null,
    errorCode: opts.errorCode ?? null,
    durationMs: opts.durationMs ?? null,
    playerCount: room?.players.length ?? null,
  }), 5_000).catch(() => undefined);
  /* Marks near the start must not compete with the init record
     itself for the room database: the diagnostic write waited
     behind the thing it diagnoses. */
  if (opts.delayMs) window.setTimeout(send, opts.delayMs);
  else send();
}

/* Pending device tags, kept until the server gives a definitive
   answer so a manual re-tap after a timeout reuses the same seat. */
let pendingCreate: { tag: string; deviceTag: string } | null = null;
let pendingJoin: { tag: string; deviceTag: string } | null = null;
let pollInFlight = false;
/* Wedge recovery: a poll/record started just before the tab was
   backgrounded can hang far past its timeout because timers are
   throttled while hidden — the in-flight flag then blocks every
   later poll, stranding a guest on the role-pick screen with the
   countdown running. Sequence + start time let a fresh attempt
   supersede a wedged one; the stale response is ignored. */
let pollSeq = 0;
let pollStartedAt = 0;
let sendSeq = 0;
let sendStartedAt = 0;
/* When this device first saw everyone locked (rescue-init clock)
   and a forced battle refetch when the room is playing but the
   poll omitted/redacted the battle this device still needs. */
let allLockedSince = 0;
let forceBattleFetch = false;
let forceBattleFetchTries = 0;

/* Select a code (return) in its readonly input so
   the player can long-press and use the OS menu. */
function selectCode(btn: HTMLElement | null): void {
  const input = btn?.parentElement?.querySelector<HTMLInputElement>("input.code-input");
  if (input) {
    input.focus();
    input.select();
  }
  if (btn) {
    const orig = btn.textContent;
    btn.textContent = L("已選取，長按複製", "Selected — long-press to copy");
    window.setTimeout(() => { if (btn.isConnected) btn.textContent = orig; }, 2200);
  }
}
function wireCodeInputs(root: ParentNode): void {
  root.querySelectorAll<HTMLInputElement>("input.code-input").forEach((input) =>
    input.addEventListener("click", () => input.select()),
  );
}

/* Broadcast result HTML is rendered with innerHTML by the engine;
   strip everything except b/i/br and class-only spans. The server
   applies the same allowlist before storing state. */
function sanitizeDisplayText(html: string): string {
  return html.replace(/<\/?([a-zA-Z][a-zA-Z0-9]*)\b[^>]*>/g, (tag, name) => {
    const tagName = String(name).toLowerCase();
    if (tagName === "b" || tagName === "i" || tagName === "br") {
      return tag.startsWith("</") ? `</${tagName}>` : `<${tagName}>`;
    }
    if (tagName === "span") {
      if (tag.startsWith("</")) return "</span>";
      const cls = /class="([a-zA-Z0-9 _-]+)"/.exec(tag);
      return cls ? `<span class="${cls[1]}">` : "<span>";
    }
    return "";
  });
}

function doneCount(g: GameState): number {
  return g.players.filter((p) => p.done).length;
}
function monthRemainingMs(g: GameState): number | null {
  if (typeof g.monthDeadline !== "number") return null;
  return g.monthDeadline - (Date.now() + serverOffsetMs);
}
function fmtClock(ms: number): string {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
}
/* Who settles the month: the host device, or — once the host has
   been silent past the same 8s staleness that elects a stand-in
   driver — the lowest-seat fresh player. (This used to require the
   host fully offline at 25s while the driver already flipped at
   8s, leaving an all-done month with nobody allowed to settle.)
   The server mirrors this election for secrets and push rights. */
function canSettle(): boolean {
  if (!seatInfo) return false;
  if (seatInfo.isHost) return true;
  if (!room || seatInfo.isSpectator || seatInfo.mySeat == null) return false;
  const elapsed = Date.now() - lastPollAt;
  if (room.hostLastSeenAgoMs + elapsed <= STALE_MS) return false;
  const fresh = room.players
    .filter((p) => !p.left && p.lastSeenAgoMs + elapsed <= STALE_MS)
    .map((p) => p.seat);
  return fresh.length > 0 && Math.min(...fresh) === seatInfo.mySeat;
}
/* True only when the local battle is the room one: shown
   from (or recorded as) the newest room version this device knows.
   A mismatched local month 1, a stale copy behind a newer record,
   and a reclaim that has not shown yet are all not caught up — such a
   device must show the server battle before it may record, drive
   queued moves, settle, or submit its own actions. */
function screenMatchesRoom(): boolean {
  return game.G?.mode === "online" &&
    !speculativeRestorePending &&
    localInitBaseVersion == null &&
    appliedVersion >= 0 &&
    appliedVersion === roomVersion;
}
/* Who may advance from settlement into the next month: the host
   first — a TV spectator host is both spectator and host, and
   while it stays connected no player takes over, so it must be
   able to advance — or, once the host has been silent past the
   8s driver-election staleness (tab closed, not a clean Leave,
   which transfers ownership), the server-elected replacement
   driver. The server mirrors this for record rights; without it
   every remaining player sat on "Waiting for host…" even though
   a replacement driver was already elected. */
function canAdvanceMonth(): boolean {
  if (!seatInfo) return false;
  if (seatInfo.isHost) return true;
  if (seatInfo.isSpectator) return false;
  if (!room || !room.isDriver) return false;
  const elapsed = Date.now() - lastPollAt;
  return room.hostLastSeenAgoMs + elapsed > STALE_MS;
}
/* Board mutation is allowed only from a caught-up server board
   with no record/driver/settle work in flight. Busy work leaves
   queued moves queued for the next poll — never mutate first and
   hope the save serializes behind another record. */
function canMutateBattle(): boolean {
  return !sending && !driverApplying && !settling && screenMatchesRoom();
}
function allPlayersDone(g: GameState | null | undefined): boolean {
  return !!g && Array.isArray(g.players) && g.players.length >= 2 &&
    !g.winner && g.players.every((p) => p.done);
}

/* ---------- typed battle conversion ----------

   The shared battle crosses the wire and is kept only as
   named typed fields (players, stocks, events, settlement cards,
   and so on). Device-local UI choices, timers, animation flags
   and transient driver state never leave this device. */

type Battle = NonNullable<RoomView["battle"]>;
type BattlePosition = Battle["players"][number]["positions"][number];
type BattleEvent = Battle["events"][number];

function visibleScreen(): Battle["screen"] {
  if (!$("winAnim")?.classList.contains("hidden")) return "win";
  if (!$("screen-win")?.classList.contains("hidden")) return "win";
  if (!$("screen-settle")?.classList.contains("hidden")) return "settle";
  return "game";
}

function positionsToBattle(
  holdings: GamePlayer["holdings"],
  shorts: GamePlayer["shorts"],
): BattlePosition[] {
  return [
    ...Object.entries(holdings ?? {}).map(([stockCode, pos]) => ({
      side: "long" as const,
      stockCode: stockCode as BattlePosition["stockCode"],
      shares: pos.shares,
      avgPrice: pos.avg,
    })),
    ...Object.entries(shorts ?? {}).map(([stockCode, pos]) => ({
      side: "short" as const,
      stockCode: stockCode as BattlePosition["stockCode"],
      shares: pos.shares,
      avgPrice: pos.avg,
    })),
  ].filter((pos) => pos.shares > 0);
}

function positionsFromBattle(positions: BattlePosition[]): {
  holdings: GamePlayer["holdings"];
  shorts: GamePlayer["shorts"];
} {
  const holdings: GamePlayer["holdings"] = {};
  const shorts: GamePlayer["shorts"] = {};
  for (const pos of positions) {
    const book = pos.side === "long" ? holdings : shorts;
    book[pos.stockCode] = { shares: pos.shares, avg: pos.avgPrice };
  }
  return { holdings, shorts };
}

function eventToBattle(ev: OnlineEvent): BattleEvent {
  return {
    eventTag: ev.id,
    occurredAt: ev.ts,
    type: ev.type as BattleEvent["type"],
    seat: ev.seat,
    moveId: ev.moveId ?? null,
    ok: ev.ok ?? null,
    side: (ev.side ?? null) as BattleEvent["side"],
    stockCode: (ev.code && game.G?.stocks?.some((st) => st.code === ev.code)
      ? ev.code : null) as BattleEvent["stockCode"],
    stockName: ev.stockName ?? null,
    stockNameEn: ev.stockNameEn ?? null,
    amountNtd: ev.amount ?? null,
    actualNtd: ev.actual ?? null,
    shares: ev.shares ?? null,
    execPrice: ev.execPrice ?? null,
    impactPct: ev.impact ?? null,
    profitNtd: ev.profit ?? null,
    cashNtd: ev.cash ?? null,
    buysLeft: ev.buysLeft ?? null,
    sellsLeft: ev.sellsLeft ?? null,
    reasonText: ev.reason ?? null,
    actionId: ev.actionId && /^[a-z0-9-]{1,32}$/.test(ev.actionId) ? ev.actionId : null,
    actionName: ev.actionName ?? null,
    actionNameEn: ev.actionNameEn ?? null,
    resultText: ev.resultText ?? null,
    bought: ev.bought ?? null,
    cpu: ev.cpu ?? null,
    moveKind: (ev.kind ?? null) as BattleEvent["moveKind"],
    targetSeat: ev.targetSeat ?? null,
  };
}

function eventFromBattle(ev: BattleEvent): OnlineEvent {
  return {
    id: ev.eventTag,
    ts: ev.occurredAt,
    type: ev.type,
    seat: ev.seat,
    moveId: ev.moveId ?? undefined,
    ok: ev.ok ?? undefined,
    side: ev.side ?? undefined,
    code: ev.stockCode ?? undefined,
    stockName: ev.stockName ?? undefined,
    stockNameEn: ev.stockNameEn ?? undefined,
    amount: ev.amountNtd ?? undefined,
    actual: ev.actualNtd ?? undefined,
    shares: ev.shares ?? undefined,
    execPrice: ev.execPrice ?? undefined,
    impact: ev.impactPct ?? undefined,
    profit: ev.profitNtd ?? undefined,
    cash: ev.cashNtd ?? undefined,
    buysLeft: ev.buysLeft ?? undefined,
    sellsLeft: ev.sellsLeft ?? undefined,
    reason: ev.reasonText ?? undefined,
    actionId: ev.actionId ?? undefined,
    actionName: ev.actionName ?? undefined,
    actionNameEn: ev.actionNameEn ?? undefined,
    resultText: ev.resultText ?? undefined,
    bought: ev.bought ?? undefined,
    cpu: ev.cpu ?? undefined,
    kind: ev.moveKind ?? undefined,
    targetSeat: ev.targetSeat,
  };
}

/* Every guru seat must carry a frozen month-start book in the
   recorded battle; without one, other devices cannot be shown
   the guru's frozen financials. A local battle restored from a
   record that lacked it (cached older client) synthesizes the
   entry from the month-start cash baseline with no positions —
   never from live cash, which would leak the guru's trades. */
function guruFrozenToBattle(g: GameState): Battle["guruFrozen"] {
  const frozen = (g.guruFrozen ?? []).map((f) => ({
    seat: f.seat,
    cashNtd: f.cash,
    positions: positionsToBattle(f.holdings, f.shorts),
  }));
  g.players.forEach((p, seat) => {
    if (p.roleId === "guru" && !frozen.some((f) => f.seat === seat)) {
      frozen.push({
        seat,
        cashNtd: p.monthStart?.cash ?? 0,
        positions: [],
      });
    }
  });
  return frozen;
}

function serializeBattle(): Battle | null {
  const g = game.G;
  if (!g || !g.news || !Array.isArray(g.stocks) || g.stocks.length === 0) return null;
  /* A settle/win screen held back until the animation queue drains
     still records as itself, so this device never records a
     game-screen battle over the settlement. */
  const screen = g.winner ? "win" : deferredScreen ?? visibleScreen();
  return {
    screen,
    month: g.month,
    turnSeat: g.turnIdx,
    winnerSeat: g.winner ? g.players.indexOf(g.winner) : null,
    winMonth: g.winMonth ?? (g.winner ? g.month : null),
    pendingSettle: !!g.pendingSettle,
    timeoutFinal: !!g.timeoutFinal,
    finalSettled: !!g.finalSettled,
    settledMonth: g.settledForMonth ?? null,
    newsId: g.news.id,
    pendingNewsId: g.pendingNews?.id ?? null,
    newsTrue: g.newsTrue ?? null,
    newsCounted: !!g.newsCounted,
    newsTrueCount: g.newsStats?.trueCount ?? 0,
    newsTotal: g.newsStats?.total ?? 0,
    usedClassicIds: Object.entries(g.usedClassic ?? {})
      .filter(([, used]) => used)
      .map(([id]) => id as Battle["usedClassicIds"][number]),
    marketTrendPct: g.marketTrend ?? 0,
    marketBasePct: g.marketBase ?? 0,
    marketMovePct: g.marketMove ?? null,
    marketLastMovePct: g.marketLastMove ?? null,
    restMovePct: g.restMove ?? null,
    restLastMovePct: g.restLastMove ?? null,
    tsmcWeight: g.tsmcWeight ?? 0.5,
    tsmcLastMovePct: g.tsmcLastMove ?? null,
    monthDeadlineAt: g.monthDeadline ?? null,
    tradeMessage: g.tradeMsg ?? "",
    tradeMessageSeat: g.tradeMsgSeat ?? null,
    plannedMoves: g.moves
      ? Object.entries(g.moves).map(([stockCode, movePct]) => ({
          stockCode: stockCode as Battle["stocks"][number]["stockCode"],
          movePct,
        }))
      : null,
    moveAdjustments: Object.entries(g.onlineMoveAdj ?? {}).map(
      ([stockCode, adjustmentPct]) => ({
        stockCode: stockCode as Battle["stocks"][number]["stockCode"],
        adjustmentPct,
      }),
    ),
    orderSeats: [...(g.order ?? g.players.map((_, seat) => seat))],
    players: g.players.map((p, seat) => ({
      seat,
      name: p.name,
      color: p.color,
      roleId: p.roleId as Battle["players"][number]["roleId"],
      isCpu: !!p.isCPU,
      cashNtd: p.cash,
      buys: p.buys,
      sells: p.sells,
      traded: !!p.traded,
      specialUsed: !!p.specialUsed,
      specialResultText: p.specialResult ?? null,
      done: !!p.done,
      salaryUpNtd: p.salaryUp ?? 0,
      shopIncomeNtd: p.shopIncome ?? 0,
      heat: p.heat ?? 0,
      suspendedMonths: p.suspended ?? 0,
      dadAsks: p.dadAsks ?? 0,
      branches: p.branches ?? 0,
      stores: p.stores ?? 0,
      jobHops: p.jobHops ?? 0,
      courses: p.courses ?? 0,
      luckMonths: p.luck ?? 0,
      babies: p.babies ?? 0,
      babyDueMonths: (p.pending ?? [])
        .filter((ev) => ev.kind === "baby")
        .map((ev) => ev.month),
      intel: p.intel
        ? {
            stockCode: p.intel.code as Battle["stocks"][number]["stockCode"],
            direction: p.intel.dir as "漲" | "跌" | "盤整",
          }
        : null,
      tenderCooldownMonths: p.tenderCd ?? 0,
      career: (p.career ?? "tw") as Battle["players"][number]["career"],
      foreignMonths: p.foreignMonths ?? 0,
      leetcodeCooldownMonths: p.leetcodeCd ?? 0,
      twBaseSalaryWan: p.twBaseSalary ?? 0,
      leetcodeTries: p.leetcodeTries ?? 0,
      contestCooldownMonths: p.contestCd ?? 0,
      contestChampion: !!p.contestChamp,
      blackCooldownMonths: p.blackCd ?? 0,
      defendCooldownMonths: p.defendCd ?? 0,
      blackHit: p.blackHit
        ? {
            stockCode: p.blackHit.code as Battle["stocks"][number]["stockCode"],
            month: p.blackHit.month,
            byName: p.blackHit.by,
          }
        : null,
      onlyfansBanned: !!p.onlyfansBanned,
      onlyfansUses: p.onlyfansUses ?? 0,
      onlyfansActive: !!p.onlyfansActive,
      onlyfansResumeMonth: p.onlyfansResumeMonth ?? 0,
      dateUses: p.dateUses ?? 0,
      subscriptionUses: p.subUses ?? 0,
      lastSexMonth: p.lastSexMonth ?? null,
      married: !!p.married,
      spouseAllowanceNtd: p.spouseAllowance ?? 0,
      civilPromotions: p.civilPromotions ?? 0,
      talismanMonth: p.talismanMonth ?? 0,
      expoShieldUntilMonth: p.expoShieldUntil ?? 0,
      corruptThisMonth: !!p.corruptThisMonth,
      stats: {
        trades: p.stats?.trades ?? 0,
        specials: p.stats?.specials ?? 0,
        corrupt: p.stats?.corrupt ?? 0,
        shorts: p.stats?.shorts ?? 0,
      },
      monthStart: p.monthStart
        ? {
            cashNtd: p.monthStart.cash,
            holdValueNtd: p.monthStart.hold,
            shortValueNtd: p.monthStart.short,
            netWorthNtd: p.monthStart.nw,
          }
        : null,
      bankruptCount: p.bankruptCount ?? 0,
      positions: positionsToBattle(p.holdings, p.shorts),
    })),
    stocks: g.stocks.map((s) => ({
      stockCode: s.code as Battle["stocks"][number]["stockCode"],
      price: s.price,
      trendPct: s.trend ?? 0,
      lastMovePct: s.lastMove ?? null,
      floatShares: Number.isFinite(s.floatShares) ? s.floatShares : null,
      monthStartPrice: s.monthStartPrice ?? s.price,
      firstBuyPrice: s.firstBuyPrice ?? null,
      firstSellPrice: s.firstSellPrice ?? null,
      maxBuyPrice: s.maxBuyPrice ?? null,
      minSellPrice: s.minSellPrice ?? null,
      historyPrices: [...(s.history ?? [])].slice(-64),
    })),
    logLines: (g.log ?? []).slice(-40).map((text) =>
      text.startsWith("\u0004")
        ? { guruSecret: true, text: text.slice(1) }
        : { guruSecret: false, text }),
    events: (g.onlineEvents ?? []).slice(-40).map(eventToBattle),
    guruFrozen: guruFrozenToBattle(g),
    netWorthHistory: (g.history ?? []).slice(-40).map((h) => ({
      month: h.month,
      valuesNtd: [...h.values],
    })),
    settle: g.settleDisplay
      ? {
          moves: g.settleDisplay.moveRows.map((r) => ({
            stockCode: r.s.code as Battle["stocks"][number]["stockCode"],
            movePct: r.mv,
            previousPrice: r.old,
          })),
          cards: g.settleDisplay.playerCards.map((c) => ({
            seat: g.players.indexOf(c.p),
            lines: c.lines.map(([labelText, amountNtd]) => ({ labelText, amountNtd })),
          })),
        }
      : null,
    interact: g.interact
      ? {
          month: g.interact.month,
          deadlineAt: g.interact.deadlineAt ?? null,
          draws: g.interact.draws.map((d) => ({
            seat: d.seat,
            card: d.card as "talisman" | "expo" | "expo-travel",
            resolved: !!d.resolved,
            targetSeat: d.targetSeat ?? null,
          })),
        }
      : null,
    onlyfansReveals: (g.onlyfansReveals ?? [])
      .filter((r) => r.month === g.month)
      .map((r) => ({ seat: r.seat, month: r.month, text: r.text })),
    bankruptcies: (g.settleBankrupt ?? []).map((b, i) => ({
      seat: b.seat ?? Math.max(0, g.players.findIndex((p) => p.name === b.name)) ?? i,
      name: b.name,
      color: b.color,
      roleId: b.roleId as Battle["players"][number]["roleId"],
      isCpu: !!b.isCPU,
      netWorthNtd: b.eq,
      longValueNtd: b.longVal,
      shortValueNtd: b.shortVal,
      cashBeforeNtd: b.cashBefore,
    })),
  };
}

function battleSignature(battle: Battle): string {
  return JSON.stringify(battle);
}

/* Wire shrink for battle records: strip every field still at its
   server default (the schema refills it) and round long float
   reprs. A month-1 record was ~11KB of mostly zeros; under six
   polling devices on the public link it kept failing fast and
   never landed, while the sandbox took it. Secret fields whose
   null means "preserve the stored secret" (plannedMoves,
   newsTrue, pendingNewsId, market/rest moves, onlyfansReveals)
   are never stripped. */
const roundTo = (v: number, dp: number) => {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
};
function pruneDefaults(
  obj: Record<string, unknown>,
  defaults: Record<string, unknown>,
): void {
  for (const [key, def] of Object.entries(defaults)) {
    if (JSON.stringify(obj[key]) === JSON.stringify(def)) delete obj[key];
  }
}
function wireBattle(battle: Battle): Battle {
  const wire = JSON.parse(JSON.stringify(battle)) as Battle;
  wire.marketTrendPct = roundTo(wire.marketTrendPct, 3);
  wire.marketBasePct = roundTo(wire.marketBasePct, 3);
  if (wire.marketMovePct != null) wire.marketMovePct = roundTo(wire.marketMovePct, 3);
  if (wire.restMovePct != null) wire.restMovePct = roundTo(wire.restMovePct, 3);
  if (wire.marketLastMovePct != null) {
    wire.marketLastMovePct = roundTo(wire.marketLastMovePct, 3);
  }
  if (wire.restLastMovePct != null) {
    wire.restLastMovePct = roundTo(wire.restLastMovePct, 3);
  }
  if (wire.tsmcLastMovePct != null) {
    wire.tsmcLastMovePct = roundTo(wire.tsmcLastMovePct, 3);
  }
  wire.tsmcWeight = roundTo(wire.tsmcWeight, 4);
  wire.plannedMoves?.forEach((m) => { m.movePct = roundTo(m.movePct, 2); });
  wire.moveAdjustments.forEach((m) => {
    m.adjustmentPct = roundTo(m.adjustmentPct, 2);
  });
  for (const p of wire.players) {
    p.cashNtd = roundTo(p.cashNtd, 2);
    p.salaryUpNtd = roundTo(p.salaryUpNtd, 2);
    p.shopIncomeNtd = roundTo(p.shopIncomeNtd, 2);
    p.spouseAllowanceNtd = roundTo(p.spouseAllowanceNtd, 2);
    p.twBaseSalaryWan = roundTo(p.twBaseSalaryWan, 3);
    if (p.monthStart) {
      p.monthStart.cashNtd = roundTo(p.monthStart.cashNtd, 2);
      p.monthStart.holdValueNtd = roundTo(p.monthStart.holdValueNtd, 2);
      p.monthStart.shortValueNtd = roundTo(p.monthStart.shortValueNtd, 2);
      p.monthStart.netWorthNtd = roundTo(p.monthStart.netWorthNtd, 2);
    }
    p.positions.forEach((pos) => {
      pos.shares = roundTo(pos.shares, 6);
      pos.avgPrice = roundTo(pos.avgPrice, 4);
    });
    pruneDefaults(p as unknown as Record<string, unknown>, {
      buys: 0, sells: 0, traded: false, specialUsed: false,
      specialResultText: null, done: false, salaryUpNtd: 0,
      shopIncomeNtd: 0, heat: 0, suspendedMonths: 0, dadAsks: 0,
      branches: 0, stores: 0, jobHops: 0, courses: 0, luckMonths: 0,
      babies: 0, babyDueMonths: [], intel: null,
      tenderCooldownMonths: 0, career: "tw", foreignMonths: 0,
      leetcodeCooldownMonths: 0, twBaseSalaryWan: 0, leetcodeTries: 0,
      contestCooldownMonths: 0, contestChampion: false,
      blackCooldownMonths: 0, defendCooldownMonths: 0, blackHit: null,
      onlyfansBanned: false, onlyfansUses: 0, onlyfansActive: false,
      onlyfansResumeMonth: 0, dateUses: 0, subscriptionUses: 0,
      lastSexMonth: null, married: false, spouseAllowanceNtd: 0,
      civilPromotions: 0, talismanMonth: 0, expoShieldUntilMonth: 0,
      corruptThisMonth: false,
      stats: { trades: 0, specials: 0, corrupt: 0, shorts: 0 },
      monthStart: null, bankruptCount: 0, positions: [],
    });
  }
  for (const s of wire.stocks) {
    s.trendPct = roundTo(s.trendPct, 3);
    if (s.lastMovePct != null) s.lastMovePct = roundTo(s.lastMovePct, 2);
    if (s.floatShares != null) s.floatShares = Math.round(s.floatShares);
    pruneDefaults(s as unknown as Record<string, unknown>, {
      trendPct: 0, lastMovePct: null, floatShares: null,
      firstBuyPrice: null, firstSellPrice: null,
      maxBuyPrice: null, minSellPrice: null, historyPrices: [],
    });
  }
  wire.guruFrozen.forEach((f) => {
    f.cashNtd = roundTo(f.cashNtd, 2);
    f.positions.forEach((pos) => {
      pos.shares = roundTo(pos.shares, 6);
      pos.avgPrice = roundTo(pos.avgPrice, 4);
    });
  });
  wire.netWorthHistory.forEach((h) => {
    h.valuesNtd = h.valuesNtd.map((v) => Math.round(v));
  });
  pruneDefaults(wire as unknown as Record<string, unknown>, {
    turnSeat: 0, winnerSeat: null, winMonth: null,
    pendingSettle: false, timeoutFinal: false, finalSettled: false,
    settledMonth: null, newsCounted: false, newsTrueCount: 0,
    newsTotal: 0, usedClassicIds: [], marketTrendPct: 0,
    marketBasePct: 0, marketLastMovePct: null, restLastMovePct: null,
    tsmcWeight: 0.5, tsmcLastMovePct: null, monthDeadlineAt: null,
    tradeMessage: "", tradeMessageSeat: null, moveAdjustments: [],
    orderSeats: [], logLines: [], events: [], guruFrozen: [],
    netWorthHistory: [], settle: null, interact: null,
    bankruptcies: [],
  });
  return wire;
}

/* Compact month-1 payload for recordInitBattle: only the fields
   that differ from a fresh game (see initBattleSchema server
   side, which expands it back into the full battle). */
function compactInitBattle(battle: Battle) {
  return {
    newsId: battle.newsId,
    pendingNewsId: battle.pendingNewsId,
    newsTrue: battle.newsTrue,
    marketTrendPct: roundTo(battle.marketTrendPct, 3),
    marketBasePct: roundTo(battle.marketBasePct, 3),
    marketMovePct: battle.marketMovePct == null
      ? null : roundTo(battle.marketMovePct, 3),
    restMovePct: battle.restMovePct == null
      ? null : roundTo(battle.restMovePct, 3),
    tsmcWeight: roundTo(battle.tsmcWeight, 4),
    plannedMoves: battle.plannedMoves?.map((m) => ({
      stockCode: m.stockCode, movePct: roundTo(m.movePct, 2),
    })) ?? null,
    orderSeats: [...battle.orderSeats],
    players: battle.players.map((p) => ({
      seat: p.seat,
      name: p.name,
      color: p.color,
      roleId: p.roleId,
      cashNtd: Math.round(p.cashNtd),
      intel: p.intel,
      monthStart: p.monthStart
        ? {
            cashNtd: Math.round(p.monthStart.cashNtd),
            holdValueNtd: Math.round(p.monthStart.holdValueNtd),
            shortValueNtd: Math.round(p.monthStart.shortValueNtd),
            netWorthNtd: Math.round(p.monthStart.netWorthNtd),
          }
        : null,
    })),
    stocks: battle.stocks.map((s) => ({
      stockCode: s.stockCode,
      price: s.price,
      trendPct: roundTo(s.trendPct, 3),
      lastMovePct: s.lastMovePct == null ? null : roundTo(s.lastMovePct, 2),
      floatShares: s.floatShares == null ? null : Math.round(s.floatShares),
      historyPrices: s.historyPrices.slice(-16),
    })),
    guruFrozen: battle.guruFrozen.map((f) => ({
      seat: f.seat, cashNtd: Math.round(f.cashNtd),
    })),
    netWorthHistory: battle.netWorthHistory.slice(-2).map((h) => ({
      month: h.month, valuesNtd: h.valuesNtd.map((v) => Math.round(v)),
    })),
    logLines: battle.logLines.slice(-8),
  };
}

function restoreBattle(
  battle: Battle,
  settings: { goal: number; etfRate: number; margin: boolean },
): GameState {
  const players: GamePlayer[] = battle.players.map((bp) => {
    const p = game.newPlayer(bp.name, bp.seat);
    const { holdings, shorts } = positionsFromBattle(bp.positions);
    Object.assign(p, {
      color: bp.color,
      roleId: bp.roleId,
      isCPU: bp.isCpu,
      cash: bp.cashNtd,
      holdings,
      shorts,
      buys: bp.buys,
      sells: bp.sells,
      traded: bp.traded,
      specialUsed: bp.specialUsed,
      specialResult: bp.specialResultText,
      done: bp.done,
      salaryUp: bp.salaryUpNtd,
      shopIncome: bp.shopIncomeNtd,
      heat: bp.heat,
      suspended: bp.suspendedMonths,
      dadAsks: bp.dadAsks,
      branches: bp.branches,
      stores: bp.stores,
      jobHops: bp.jobHops,
      courses: bp.courses,
      luck: bp.luckMonths,
      babies: bp.babies,
      pending: bp.babyDueMonths.map((month) => ({ month, kind: "baby" })),
      intel: bp.intel ? { code: bp.intel.stockCode, dir: bp.intel.direction } : null,
      tenderCd: bp.tenderCooldownMonths,
      career: bp.career,
      foreignMonths: bp.foreignMonths,
      leetcodeCd: bp.leetcodeCooldownMonths,
      twBaseSalary: bp.twBaseSalaryWan,
      leetcodeTries: bp.leetcodeTries,
      contestCd: bp.contestCooldownMonths,
      contestChamp: bp.contestChampion,
      blackCd: bp.blackCooldownMonths,
      defendCd: bp.defendCooldownMonths,
      blackHit: bp.blackHit
        ? { code: bp.blackHit.stockCode, month: bp.blackHit.month, by: bp.blackHit.byName }
        : null,
      onlyfansBanned: bp.onlyfansBanned,
      onlyfansUses: bp.onlyfansUses,
      onlyfansActive: bp.onlyfansActive,
      onlyfansResumeMonth: bp.onlyfansResumeMonth,
      dateUses: bp.dateUses,
      subUses: bp.subscriptionUses,
      lastSexMonth: bp.lastSexMonth,
      married: bp.married,
      spouseAllowance: bp.spouseAllowanceNtd,
      civilPromotions: bp.civilPromotions,
      talismanMonth: bp.talismanMonth,
      expoShieldUntil: bp.expoShieldUntilMonth,
      corruptThisMonth: bp.corruptThisMonth,
      stats: { ...bp.stats },
      monthStart: bp.monthStart
        ? {
            cash: bp.monthStart.cashNtd,
            hold: bp.monthStart.holdValueNtd,
            short: bp.monthStart.shortValueNtd,
            nw: bp.monthStart.netWorthNtd,
          }
        : null,
      bankruptCount: bp.bankruptCount,
    });
    return p;
  });
  const stocks = battle.stocks.map((bs) => ({
    ...game.stockDefByCode(bs.stockCode),
    price: bs.price,
    trend: bs.trendPct,
    lastMove: bs.lastMovePct,
    floatShares: bs.floatShares ?? Infinity,
    monthStartPrice: bs.monthStartPrice,
    firstBuyPrice: bs.firstBuyPrice,
    firstSellPrice: bs.firstSellPrice,
    maxBuyPrice: bs.maxBuyPrice,
    minSellPrice: bs.minSellPrice,
    history: [...bs.historyPrices],
  }));
  const news = game.newsById(battle.newsId);
  return {
    mode: "online",
    cpuLevel: "normal",
    cpuRoleMode: "random",
    goal: settings.goal,
    etfRate: settings.etfRate,
    margin: settings.margin,
    players,
    stocks,
    month: battle.month,
    turnIdx: battle.turnSeat,
    order: [...battle.orderSeats],
    winner: battle.winnerSeat != null ? (players[battle.winnerSeat] ?? null) : null,
    winMonth: battle.winMonth,
    selectedCode: "2330",
    amt: 500000,
    tab: "news",
    confirmAction: null,
    news,
    lastNewsTitle: news.t,
    pendingNews: battle.pendingNewsId ? game.newsById(battle.pendingNewsId) : null,
    newsTrue: battle.newsTrue,
    newsCounted: battle.newsCounted,
    newsStats: { trueCount: battle.newsTrueCount, total: battle.newsTotal },
    usedClassic: Object.fromEntries(battle.usedClassicIds.map((id) => [id, true])),
    moves: battle.plannedMoves
      ? Object.fromEntries(battle.plannedMoves.map((m) => [m.stockCode, m.movePct]))
      : null,
    onlineMoveAdj: Object.fromEntries(
      battle.moveAdjustments.map((m) => [m.stockCode, m.adjustmentPct]),
    ),
    marketTrend: battle.marketTrendPct,
    marketBase: battle.marketBasePct,
    marketMove: battle.marketMovePct,
    marketLastMove: battle.marketLastMovePct,
    restMove: battle.restMovePct,
    restLastMove: battle.restLastMovePct,
    tsmcWeight: battle.tsmcWeight,
    tsmcLastMove: battle.tsmcLastMovePct,
    monthDeadline: battle.monthDeadlineAt,
    tradeMsg: battle.tradeMessage,
    tradeMsgSeat: battle.tradeMessageSeat,
    log: battle.logLines.map((line) =>
      line.guruSecret ? `\u0004${line.text}` : line.text),
    onlineEvents: battle.events.map(eventFromBattle),
    /* Synthesize a missing frozen entry (month-start cash, no
       positions) so the guru's financials stay frozen on this
       screen and the next record this device writes is complete. */
    guruFrozen: [
      ...battle.guruFrozen.map((f) => ({
        seat: f.seat,
        cash: f.cashNtd,
        ...positionsFromBattle(f.positions),
      })),
      ...battle.players
        .filter((bp) => bp.roleId === "guru" &&
          !battle.guruFrozen.some((f) => f.seat === bp.seat))
        .map((bp) => ({
          seat: bp.seat,
          cash: bp.monthStart?.cashNtd ?? 0,
          holdings: {},
          shorts: {},
        })),
    ],
    history: battle.netWorthHistory.map((h) => ({
      month: h.month,
      values: [...h.valuesNtd],
    })),
    settleDisplay: battle.settle
      ? {
          moveRows: battle.settle.moves.map((m) => ({
            s: stocks.find((s) => s.code === m.stockCode) ?? stocks[0]!,
            mv: m.movePct,
            old: m.previousPrice,
          })),
          playerCards: battle.settle.cards.map((c) => ({
            p: players[c.seat]!,
            lines: c.lines.map((line) => [line.labelText, line.amountNtd] as [string, number | null]),
          })),
        }
      : null,
    interact: battle.interact
      ? {
          month: battle.interact.month,
          deadlineAt: battle.interact.deadlineAt,
          draws: battle.interact.draws.map((d) => ({ ...d })),
        }
      : null,
    interactDrawShown: false,
    onlyfansReveals: battle.onlyfansReveals
      ? battle.onlyfansReveals.map((r) => ({ ...r }))
      : [],
    onlyfansRevealShownMonth: 0,
    settleBankrupt: battle.bankruptcies.map((b) => ({
      seat: b.seat,
      name: b.name,
      color: b.color,
      roleId: b.roleId,
      isCPU: b.isCpu,
      eq: b.netWorthNtd,
      longVal: b.longValueNtd,
      shortVal: b.shortValueNtd,
      cashBefore: b.cashBeforeNtd,
    })),
    pendingSettle: battle.pendingSettle,
    timeoutFinal: battle.timeoutFinal,
    finalSettled: battle.finalSettled,
    settledForMonth: battle.settledMonth,
    drawIdx: 0,
    drawState: "done",
    drawGeneration: 1,
    cpuGeneration: 1,
    cpuRunning: false,
    cpuFast: false,
    cpuStatus: [],
    cpuWake: null,
    onlineTakeoverSeat: null,
    privacyMaskTag: null,
    privacyStage: null,
    lastHumanIdx: null,
    animating: false,
  };
}

/* ---------- record / apply ---------- */

async function sendBattleUpdate(force = false, appliedMoveIds?: number[]): Promise<boolean> {
  /* Busy: never queue a second record behind the in-flight one.
     The 700ms tick skips; a mutated board's publish (below) is
     the only forced path, and it restores on failure. A record
     wedged past 12s (background-tab throttling) is superseded. */
  if (sending && Date.now() - sendStartedAt < 12_000) return false;
  return sendBattleUpdateOnce(force, appliedMoveIds);
}

/* Publish a board this device just mutated (driver moves,
   settlement, month start). This wrapper — never the 700ms
   timer — is the only path allowed to record a speculative
   board, and it carries the applied move ids. Any failure
   (busy, refused, lost response, writer gate) restores the
   server board before anything mutates again, even at the
   same version; if that recovery poll also fails, the flag
   stays set, polls keep asking for the full battle
   (knownBattleVersion -1), and the timer cannot publish. */
let mutatedPublishInFlight = false;
async function publishMutatedBattle(
  appliedMoveIds?: number[],
): Promise<boolean> {
  speculativeRestorePending = true;
  mutatedPublishInFlight = true;
  let ok = false;
  try {
    ok = await sendBattleUpdate(true, appliedMoveIds);
  } finally {
    mutatedPublishInFlight = false;
  }
  if (!ok) {
    forceBattleFetch = true;
    await pollRoom(true);
  }
  return ok;
}

async function sendBattleUpdateOnce(force = false, appliedMoveIds?: number[]): Promise<boolean> {
  if (!seatInfo || !room) return false;
  /* A record wedged by background-tab timer throttling must not
     block every retry forever (host in month 1, guest stranded). */
  if (sending && Date.now() - sendStartedAt < 12_000) return false;
  /* Settlement screen held behind the animation queue: this
     device must not record anything until it shows. */
  if (deferredScreen) return false;
  if (room.phase !== "playing" && room.phase !== "finished" && room.phase !== "picking") return false;
  const g = game.G;
  if (!g || g.mode !== "online") return false;
  /* Room-battle gate: only a battle shown from the current server
     version — or a locally generated month 1 while the room is
     still picking and no room battle exists — may record.
     Anything else is mismatched local state (the losing side of a
     host/guest init race, a reclaim that has not shown yet, a
     foreground tab behind a newer record): sending it would
     overwrite the shared battle and revert other players' trades
     and done flags, so show the server battle instead. */
  const isLocalInit = localInitBaseVersion != null;
  /* Init retry backoff: hammering a record that just timed out
     queues more work in front of the attempt that could land.
     Short (1.5s): the compact init record either lands or fails
     fast, and every extra second is the whole room staring at
     the picking screen. */
  if (isLocalInit && Date.now() - lastSendFailAt < 1_500) return false;
  if (isLocalInit && room.phase === "picking" &&
      (g.players.length !== room.players.length ||
        room.players.some((rp, i) =>
          g.players[i]?.name !== rp.name ||
          g.players[i]?.roleId !== rp.roleId))) {
    /* Roster grew/changed after this device generated month 1
       (a friend joined during picking): this copy can never
       record. Wait — the poll rebuilds month 1 from the live
       roster once everyone has locked. */
    return false;
  }
  if (isLocalInit && room.phase !== "picking") {
    if (!forceBattleFetch) {
      forceBattleFetch = true;
      void pollRoom(true);
    }
    return false;
  }
  /* Speculative board (driver applied queued moves locally, save
     not landed): screenMatchesRoom() is false, but the forced
     save that publishes exactly that board must go through while
     its base is still the room version. The 700ms timer never
     publishes it (it would land without the applied-move ids)
     and never triggers a restore poll mid-save either. */
  const speculativePublish = mutatedPublishInFlight &&
    speculativeRestorePending &&
    localInitBaseVersion == null &&
    appliedVersion >= 0 && appliedVersion === roomVersion;
  if (!isLocalInit && !screenMatchesRoom() && !speculativePublish) {
    if (speculativeRestorePending && !force) return false;
    if (room.phase !== "picking" && !forceBattleFetch) {
      forceBattleFetch = true;
      void pollRoom(true);
    }
    return false;
  }
  const baseBattleVersion = isLocalInit
    ? (localInitBaseVersion ?? -1)
    : appliedVersion;
  if (baseBattleVersion < 0) return false;
  let battle: Battle | null;
  try {
    battle = serializeBattle();
  } catch (e) {
    lastSendFailAt = Date.now();
    if (room.phase === "picking" &&
        Date.now() - lastSendErrorAt > 10_000) {
      lastSendErrorAt = Date.now();
      const detail = e instanceof Error ? e.message.slice(0, 80) : "";
      feedToast(L(`⚠️ 開局失敗，自動重試中…${detail ? `（${detail}）` : ""}`,
                  `⚠️ Battle start failed — retrying…${detail ? ` (${detail})` : ""}`),
        "feed-sell");
    }
    return false;
  }
  if (!battle) return false;
  const sig = battleSignature(battle);
  if (!force && sig === lastSentSig) return true;
  const writer =
    g.finalSettled === true ||
    room.isDriver ||
    hostMonthStartPending ||
    (g.pendingSettle && canSettle()) ||
    (battle.screen === "settle" && canSettle()) ||
    (seatInfo.isHost && battle.screen !== "game") ||
    (room.phase === "picking" && canInitOnline(room));
  if (!writer) {
    /* Writer gate refused after this device already mutated its
       board (driver election moved on): discard the speculative
       board and show the server copy, even at the same version,
       or the queued move applies twice on the next driver pass. */
    if (speculativeRestorePending) {
      forceBattleFetch = true;
      await pollRoom(true);
    }
    return false;
  }
  const seq = ++sendSeq;
  const sendCode = seatInfo.code;
  const sendTag = seatInfo.deviceTag;
  const wasInit = room.phase === "picking" && isLocalInit;
  sending = true;
  speculativeSaveInFlight = speculativeRestorePending;
  sendStartedAt = Date.now();
  try {
    /* Init records go through the compact, idempotent
       recordInitBattle (month-1 fields only, alreadyRecorded
       confirm on retry); every other record sends the
       default-stripped wire battle. Init timeout is shorter:
       a wedged attempt must surface and confirm/retry while
       the room is still in its picking grace window. */
    const res = wasInit
      ? await withTimeout(api.recordInitBattle({
          code: sendCode,
          deviceTag: sendTag,
          baseBattleVersion,
          battle: compactInitBattle(battle),
        }), 6_000).then((r) => ({ ...r, interactDeadlineAt: null }))
      : await withTimeout(api.updateRoomBattle({
          code: sendCode,
          deviceTag: sendTag,
          baseBattleVersion,
          battle: wireBattle(battle),
          ...(appliedMoveIds?.length ? { appliedMoveIds } : {}),
        }), 10_000).then((r) => ({
          ...r, recorded: r.ok, alreadyRecorded: false,
        }));
    /* The seat changed while this record was in flight (leave /
       reclaim): its result belongs to the old seat, never show it
       into the new one. */
    if (!seatInfo || seatInfo.code !== sendCode ||
        seatInfo.deviceTag !== sendTag) return false;
    if (res.ok && res.alreadyRecorded) {
      /* An earlier attempt (or the rescue seat) already landed
         the battle: this local month 1 is NOT confirmed. Fetch
         and show the recorded battle; applyRoomBattle clears
         the local-init tracking when it lands on screen. */
      forceBattleFetch = true;
      await pollRoom(true);
      return appliedVersion >= 0 && localInitBaseVersion == null;
    }
    if (res.ok) {
      /* Delayed acknowledgement: a poll may have shown a newer
         board while this save was in flight, or a newer send may
         have superseded this one (wedged-record retry). Stamping
         this response's version then rolls appliedVersion /
         roomVersion backward and treats an older board as
         current. Only the active send for the board still on
         screen, at a version no older than the newest seen, may
         confirm; anything else fetches the authoritative board. */
      if (seq !== sendSeq || game.G !== g || res.version < roomVersion) {
        speculativeSaveInFlight = false;
        forceBattleFetch = true;
        await pollRoom(true);
        return false;
      }
      if (wasInit) {
        markFlow("init_confirmed", {
          durationMs: Date.now() - sendStartedAt, throttleMs: 60_000,
        });
      }
      appliedVersion = res.version;
      roomVersion = res.version;
      localInitBaseVersion = null;
      speculativeRestorePending = false;
      lastSentSig = sig;
      hostMonthStartPending = false;
      /* Server-stamped clocks: the sender's own copy carries no
         month/interaction deadline until the server stamps it, and
         its next poll omits the battle it just recorded — take the
         stamps from the record result so the month clock and the
         interaction deadline run on this device too. */
      if (game.G && res.monthDeadlineAt != null) {
        game.G.monthDeadline = res.monthDeadlineAt;
      }
      if (game.G?.interact && res.interactDeadlineAt != null) {
        game.G.interact.deadlineAt = res.interactDeadlineAt;
      }
      if (room) {
        const wasPicking = room.phase === "picking";
        room = {
          ...room, version: res.version,
          phase: battle.screen === "win" ? "finished" : "playing",
          /* Battle clock started server-side on the init record;
             mirror it locally so the bar flips from picking to the
             2-hour battle at once. */
          expiresAt: wasPicking ? Date.now() + serverOffsetMs + 2 * 60 * 60 * 1000 : room.expiresAt,
        };
      }
      /* A poll that was in flight while this record landed may
         have bounced this device back to the picking screen;
         a landed record means the battle is live, so put the
         game screen back instead of stranding the host there. */
      if (!$("screen-online")?.classList.contains("hidden")) {
        hideLobby();
        game.showScreen(
          battle.screen === "settle" ? "screen-settle"
            : battle.screen === "win" ? "screen-win" : "screen-game");
        if (battle.screen === "game") game.renderGame();
      }
      updateBar();
      flushPendingSpecial();
      return true;
    } else {
      lastSendFailAt = Date.now();
      if (wasInit) {
        markFlow("init_send_failed", {
          errorCode: flowErrorCode(res.error ?? "rejected"),
          durationMs: Date.now() - sendStartedAt,
        });
      }
      /* Rejected: the server battle is room and this local
         copy is not. Record only that a newer room version exists
         (roomVersion) — never claim to have applied it — then fetch
         and show it. The losing side of a host/guest init race
         lands here and converges on the winning month 1 instead of
         playing its own mismatched one. Queued moves stay unapplied
         server-side and the driver re-applies them after showing. */
      if (res.version > roomVersion) roomVersion = res.version;
      /* The local board may carry mutations this save did not
         land (driver applied a queued move, then the record was
         refused at the same version). Discard it: the forced
         poll below must show the server copy even when the
         version is unchanged, or the move applies twice. */
      if (!wasInit) speculativeRestorePending = true;
      if (room?.phase === "picking" &&
          Date.now() - lastSendErrorAt > 10_000) {
        lastSendErrorAt = Date.now();
        feedToast(L(
          `⚠️ 開局被拒（${res.error ?? "unknown"}），自動重試中…`,
          `⚠️ Battle start was rejected (${res.error ?? "unknown"}) — retrying…`),
          "feed-sell");
      }
      speculativeSaveInFlight = false;
      forceBattleFetch = true;
      await pollRoom(true);
    }
  } catch (e) {
    /* Transient or a rejected payload: the record tick and every
       poll retry (with backoff), but say so — with the actual
       error — instead of silently sitting on the picking screen
       until the room dissolves. */
    lastSendFailAt = Date.now();
    if (wasInit) {
      /* Confirm before retrying: a lost/timed-out response does
         not mean the record failed — it may have landed. Poll
         once for the recorded battle; only a room still picking
         with no battle shown counts as a failed send. */
      forceBattleFetch = true;
      await pollRoom(true);
      if (!seatInfo || seatInfo.code !== sendCode ||
          seatInfo.deviceTag !== sendTag) return false;
      if (appliedVersion >= 0 && localInitBaseVersion == null) {
        markFlow("init_confirmed", {
          durationMs: Date.now() - sendStartedAt, throttleMs: 60_000,
        });
        return true;
      }
      markFlow("init_send_failed", {
        errorCode: flowErrorCode(e),
        durationMs: Date.now() - sendStartedAt,
      });
    } else {
      /* Same discard as a refused save: the response may have
         been lost after landing (poll then shows the newer
         version) or the save never landed (poll must restore
         the server copy at the same version). Either way the
         speculative local board never drives another move. */
      speculativeRestorePending = true;
      speculativeSaveInFlight = false;
      forceBattleFetch = true;
      await pollRoom(true);
      if (!seatInfo || seatInfo.code !== sendCode ||
          seatInfo.deviceTag !== sendTag) return false;
    }
    if (room?.phase === "picking" &&
        Date.now() - lastSendErrorAt > 10_000) {
      lastSendErrorAt = Date.now();
      const detail = e instanceof Error ? e.message.slice(0, 80) : "";
      feedToast(L(`⚠️ 開局失敗，自動重試中…${detail ? `（${detail}）` : ""}`,
                  `⚠️ Battle start failed — retrying…${detail ? ` (${detail})` : ""}`),
        "feed-sell");
    }
  } finally {
    if (seq === sendSeq) {
      sending = false;
      speculativeSaveInFlight = false;
    }
  }
  return false;
}

function applyRoomBattle(view: RoomView): void {
  if (!view.battle) return;
  if (appliedVersion < 0) {
    markFlow("battle_shown", { throttleMs: 60_000 });
  }
  const prev = game.G;
  const settings = view.settings ?? {
    goal: prev?.goal ?? 12_000_000,
    etfRate: prev?.etfRate ?? 0.005,
    margin: prev?.margin ?? true,
  };
  const g = restoreBattle(view.battle, settings);
  /* Defense in depth: this device keeps only its own seat's guru
     intel in local state (server redacts per seat; host generated
     it). The driver holds unredacted guru financials to apply
     actions, but its UI renders the frozen view like everyone. */
  g.players.forEach((p, i) => {
    if (i !== seatInfo?.mySeat) p.intel = null;
  });
  /* Preserve this device's UI choices across showing. Secrets are
     preserved only when the previous local battle is the very same
     server version (this device generated and recorded that month,
     or already shown it): a mismatched local month 1 carries its
     own planned moves / news truth, and grafting those onto the
     room battle would settle the wrong market. */
  const prevIsSameBattle =
    !speculativeRestorePending &&
    localInitBaseVersion == null && appliedVersion === view.version;
  if (prev && prev.month === g.month) {
    g.interactDrawShown = !!prev.interactDrawShown;
    g.onlyfansRevealShownMonth = prev.onlyfansRevealShownMonth ?? 0;
    g.selectedCode = prev.selectedCode;
    g.amt = prev.amt;
    g.tab = prev.tab;
    if (prevIsSameBattle) {
      /* A redacted copy carries no reveals; keep any this device
         legitimately holds (it applied the opening press). */
      if (!(g.onlyfansReveals?.length) && prev.onlyfansReveals?.length) {
        g.onlyfansReveals = prev.onlyfansReveals;
      }
      if (!g.moves && prev.moves) {
        g.moves = prev.moves;
        g.newsTrue = prev.newsTrue;
        g.pendingNews = prev.pendingNews;
      }
      if (g.marketMove == null && prev.marketMove != null) g.marketMove = prev.marketMove;
      if (g.restMove == null && prev.restMove != null) g.restMove = prev.restMove;
      if (g.marketLastMove == null && prev.marketLastMove != null) {
        g.marketLastMove = prev.marketLastMove;
      }
      if (g.restLastMove == null && prev.restLastMove != null) {
        g.restLastMove = prev.restLastMove;
      }
      if (g.tsmcLastMove == null && prev.tsmcLastMove != null) {
        g.tsmcLastMove = prev.tsmcLastMove;
      }
    }
  }
  game.G = g;
  appliedVersion = view.version;
  roomVersion = view.version;
  localInitBaseVersion = null;
  speculativeRestorePending = false;
  driverViewReady = view.isDriver;
  const battle = serializeBattle();
  if (battle) lastSentSig = battleSignature(battle);

  /* Feed events first: the last operations of the month may ride
     in on this very battle, and they must enter the queue before
     we decide whether settlement may show yet. */
  processEvents(g);
  if (view.battle.screen === "settle" || view.battle.screen === "win") {
    if (queueBusy()) {
      /* Last operations still playing their 3s slots: hold the
         settlement behind the queue; onQueueDrained shows it the
         moment the final animation finishes. */
      deferredScreen = view.battle.screen;
      game.showScreen("screen-game");
      game.renderGame();
    } else {
      deferredScreen = null;
      showSettleOrWin(view.battle.screen);
    }
  } else {
    deferredScreen = null;
    game.showScreen("screen-game");
    game.renderGame();
  }
  updateBar();
  updateQueueBadge();
}

/* Show the month settlement (or win) screen from current state. */
function showSettleOrWin(screen: "settle" | "win"): void {
  const g = game.G;
  if (!g) return;
  if (screen === "settle") {
    game.showScreen("screen-settle");
    if (g.settleDisplay) {
      game.renderSettleScreen(g.settleDisplay.moveRows, g.settleDisplay.playerCards);
    }
    game.renderTicker();
    /* Interaction-card draw reveal: 4.5s on every device. */
    /* OnlyFans reveal first, then the interaction-card draw. */
    game.playOnlyfansRevealAnim(() => {
      if (g.interact && g.interact.month === g.month) game.playInteractDrawAnim();
    });
  } else if ($("screen-win")?.classList.contains("hidden") &&
      $("winAnim")?.classList.contains("hidden")) {
    game.showScreen("screen-game");
    game.renderGame();
    game.playWinAnim();
  }
}

/* ---------- live feed: others' trades / specials ---------- */

function feedToast(html: string, cls = ""): void {
  let box = $("feedToasts");
  if (!box) {
    box = document.createElement("div");
    box.id = "feedToasts";
    box.className = "feed-toasts";
    box.setAttribute("aria-live", "polite");
    document.body.appendChild(box);
  }
  const el = document.createElement("div");
  el.className = `feed-toast ${cls}`;
  el.innerHTML = html;
  box.appendChild(el);
  while (box.children.length > 4) box.firstElementChild?.remove();
  window.setTimeout(() => el.classList.add("out"), 5200);
  window.setTimeout(() => el.remove(), 5800);
}

const SIDE_LABEL: Record<string, [string, string]> = {
  buy: ["買進", "bought"], sell: ["賣出", "sold"],
  short: ["放空", "shorted"], cover: ["回補", "covered"],
};

/* Card shown for one queued trade/timeout slot: prominent but
   non-blocking (pointer-events off), so the viewer can keep
   acting on their own device while it plays its 3 seconds. */
function tradeCardHtml(ev: OnlineEvent, g: GameState): string | null {
  const p = g.players[ev.seat];
  if (!p || !ev.side) return null;
  const [zh, en] = SIDE_LABEL[ev.side] ?? [ev.side, ev.side];
  const stock = game.isEN()
    ? `${ev.stockNameEn ?? ev.code ?? ""} ${ev.code ?? ""}`
    : `${ev.code ?? ""} ${ev.stockName ?? ""}`;
  const shares = ev.shares != null ? ev.shares.toLocaleString() : "?";
  const amt = ev.actual != null ? game.fmt(ev.actual) : "";
  const profit = ev.profit != null
    ? ` <span class="${ev.profit >= 0 ? "up" : "down"}">${ev.profit >= 0 ? "+" : ""}${game.fmt(ev.profit)}</span>`
    : "";
  const icon = ev.side === "buy" || ev.side === "cover" ? "📈" : "📉";
  return `${icon} ${ev.cpu ? "🤖 " : ""}<b style="color:${esc(p.color)}">${esc(p.name)}</b> ` +
    (game.isEN()
      ? `${en} <b>${esc(stock)}</b> ${shares} sh · ${amt}${profit}`
      : `${zh} <b>${esc(stock)}</b> ${shares} 股・${amt}${profit}`);
}

function timeoutCardHtml(ev: OnlineEvent, g: GameState): string | null {
  const p = g.players[ev.seat];
  if (!p) return null;
  const mine = seatInfo != null && ev.seat === seatInfo.mySeat;
  if (mine) {
    return ev.amount
      ? L(`⏰ 你逾時了，自動買高股息 ETF ${game.fmt(ev.amount)}`,
          `⏰ You timed out — auto-bought dividend ETF ${game.fmt(ev.amount)}`)
      : L("⏰ 你逾時了，本月行動結束", "⏰ You timed out — month action ended");
  }
  return L(`⏰ <b style="color:${esc(p.color)}">${esc(p.name)}</b> 逾時${ev.amount ? `，自動買高股息 ETF ${game.fmt(ev.amount)}` : ""}`,
           `⏰ <b style="color:${esc(p.color)}">${esc(p.name)}</b> timed out${ev.amount ? ` — auto-bought dividend ETF ${game.fmt(ev.amount)}` : ""}`);
}

function showOwnTradePopup(ev: OnlineEvent): void {
  const box = $("tradePopup");
  const body = $("tradePopupBody");
  if (!box || !body) return;
  const [zh, en] = SIDE_LABEL[ev.side ?? ""] ?? ["交易", "Trade"];
  const stock = game.isEN()
    ? `${ev.stockNameEn ?? ev.code ?? ""} ${ev.code ?? ""}`
    : `${ev.code ?? ""} ${ev.stockName ?? ""}`;
  let html: string;
  if (!ev.ok) {
    html = `<div class="tp-title">${L("交易未成交", "Trade not filled")}</div>` +
      `<div class="tp-row">${sanitizeDisplayText(game.tr(ev.reason ?? L("條件不符", "Conditions not met")))}</div>`;
  } else {
    const rows: string[] = [];
    rows.push(`<div class="tp-row"><span>${L("成交股數", "Shares")}</span><b>${(ev.shares ?? 0).toLocaleString()} ${L("股", "sh")}</b></div>`);
    rows.push(`<div class="tp-row"><span>${L("成交金額", "Amount")}</span><b>${game.fmt(ev.actual ?? 0)}</b></div>`);
    if (ev.execPrice != null) {
      rows.push(`<div class="tp-row"><span>${L("成交價", "Price")}</span><b>${ev.execPrice.toFixed(2)}</b></div>`);
    }
    if (ev.impact) {
      rows.push(`<div class="tp-row"><span>${L("籌碼衝擊", "Chip impact")}</span><b class="${ev.impact > 0 ? "up" : "down"}">${ev.impact > 0 ? "+" : ""}${ev.impact.toFixed(2)}%</b></div>`);
    }
    if (ev.profit != null) {
      rows.push(`<div class="tp-row"><span>${L("損益", "P&L")}</span><b class="${ev.profit >= 0 ? "up" : "down"}">${ev.profit >= 0 ? "+" : ""}${game.fmt(ev.profit)}</b></div>`);
    }
    if (ev.cash != null) {
      rows.push(`<div class="tp-row"><span>${L("剩餘現金", "Cash left")}</span><b>${game.fmt(ev.cash)}</b></div>`);
    }
    const left = ev.buysLeft ?? ev.sellsLeft;
    if (left != null) {
      rows.push(`<div class="tp-row"><span>${L("本月還可", "Left this month")}</span><b>${left} ${L("次", "more")}</b></div>`);
    }
    html = `<div class="tp-title">${L(`${zh}成交`, `${en} — filled`)}</div>` +
      `<div class="tp-stock">${esc(stock)}</div>` + rows.join("");
  }
  body.innerHTML = html;
  box.classList.remove("hidden");
  game.sfx(ev.ok ? "cash" : "bad");
}

/* ---------- the 3-second animation queue ---------- */

function queueBusy(): boolean {
  return eventPlaying || eventQueue.length > 0;
}

function enqueueEvent(ev: QueuedEvent): void {
  eventQueue.push(ev);
  updateQueueBadge();
  playNextEventAnim();
}

/* Pill above the action animation: how many operations are still
   queued behind the one playing, and that settlement follows the
   last one. Hidden when nothing is queued. */
function updateQueueBadge(): void {
  let badge = $("queueBadge");
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "queueBadge";
    badge.className = "queue-badge hidden";
    badge.setAttribute("aria-live", "polite");
    document.body.appendChild(badge);
  }
  const waiting = eventQueue.length;
  const settlingSoon = !!deferredScreen || !!game.G?.pendingSettle;
  if (!seatInfo || (!eventPlaying && waiting === 0)) {
    badge.classList.add("hidden");
    return;
  }
  badge.classList.remove("hidden");
  badge.textContent = waiting > 0
    ? L(`🎬 操作動畫排隊中・還有 ${waiting} 個${settlingSoon ? "，播完進結算" : ""}`,
        `🎬 Action queue · ${waiting} more${settlingSoon ? ", settlement after the last" : ""}`)
    : settlingSoon
      ? L("🎬 最後一個操作，播完進結算", "🎬 Last action — settlement next")
      : L("🎬 操作動畫播放中", "🎬 Playing action");
}

function clearEventQueue(): void {
  eventQueue = [];
  eventPlaying = false;
  currentEvent = null;
  ownSpecialItem = null;
  deferredScreen = null;
  window.clearTimeout(currentEventTimer);
  $("queueCard")?.classList.add("hidden");
  $("queueBadge")?.classList.add("hidden");
  $("actionAnim")?.classList.add("hidden");
  $("tradePopup")?.classList.add("hidden");
}

/* One queued slot finished: play the next, or — queue drained —
   release whatever settlement was waiting behind it. */
function finishCurrentEvent(): void {
  window.clearTimeout(currentEventTimer);
  if (currentEvent && currentEvent === ownSpecialItem) {
    ownSpecialItem = null;
    ownSpecialResult = null;
  }
  currentEvent = null;
  eventPlaying = false;
  $("queueCard")?.classList.add("hidden");
  playNextEventAnim();
  updateQueueBadge();
  if (!queueBusy()) onQueueDrained();
}

function onQueueDrained(): void {
  updateQueueBadge();
  if (deferredScreen) {
    const screen = deferredScreen;
    deferredScreen = null;
    showSettleOrWin(screen);
    updateBar();
  } else if (game.G?.winner && visibleScreen() === "game" &&
      $("winAnim")?.classList.contains("hidden")) {
    /* Immediate win reached on this (driver) device mid-queue:
       the win animation also waits for the last operation. */
    showSettleOrWin("win");
    updateBar();
  }
  /* Settler device: everyone done and the last animation just
     finished — enter this month's settlement now. */
  void maybeSettle();
  void pollRoom();
}

function processEvents(g: GameState): void {
  const events = Array.isArray(g.onlineEvents) ? g.onlineEvents : [];
  if (eventBaselinePending) {
    eventBaselinePending = false;
    for (const ev of events) seenEventIds.add(ev.id);
    if (pendingMove) {
      pendingMove = null;
      flushQueuedSubmit();
    }
    return;
  }
  for (const ev of events) {
    if (seenEventIds.has(ev.id)) continue;
    seenEventIds.add(ev.id);
    const mine = seatInfo != null && ev.seat === seatInfo.mySeat;
    const isPending = pendingMove != null && ev.moveId != null &&
      pendingMove.id === ev.moveId;
    if (isPending) {
      const kind = pendingMove?.kind;
      pendingMove = null;
      if (ev.type === "interact") {
        enqueueEvent({ ...ev });
      }
      if (ev.type === "trade" || (ev.type === "rejected" && kind === "trade")) {
        /* My trade result takes its place in the queue like
           everyone else's operation: 3s popup, then the next. */
        enqueueEvent({ ...ev, type: "trade", ownTrade: true });
      }
      if (ev.type === "special" || (ev.type === "rejected" && kind === "special")) {
        if (ev.type === "special" && game.G) game.G.tab = "news"; /* auto-done: land on standings, top-right shows ✓ 已完成 */
        ownSpecialResult = ev.type === "special"
          ? sanitizeDisplayText(ev.resultText ?? "")
          : `<b>${L("特殊行動未執行", "Special not executed")}</b><br>${sanitizeDisplayText(game.tr(ev.reason ?? ""))}`;
        /* Fill the placeholder enqueued at tap time; if it somehow
           is not queued any more, queue the result as a fresh slot. */
        if (ownSpecialItem && ownSpecialItem.resultText == null) {
          ownSpecialItem.resultText = ownSpecialResult;
        } else if (!ownSpecialItem && ev.type === "special") {
          enqueueEvent({ ...ev });
        }
      }
      game.renderGame();
      flushQueuedSubmit();
      continue;
    }
    if (mine) {
      /* CPU/timeout acted for me while I was away: queue it so I
         see what happened, in order with everyone else's actions.
         My own special arriving after its placeholder already
         resolved needs no second showing. */
      if (ev.type === "timeout" || ev.type === "interact") {
        enqueueEvent({ ...ev });
      } else if (ev.cpu && ev.type === "trade" && ev.ok) {
        enqueueEvent({ ...ev });
      } else if (ev.cpu && ev.type === "special") {
        enqueueEvent({ ...ev });
      } else if (ev.type === "special" && ownSpecialItem &&
          ownSpecialItem.resultText == null) {
        ownSpecialItem.resultText = sanitizeDisplayText(ev.resultText ?? "");
        if (game.G) game.G.tab = "news"; /* auto-done: standings + waiting state */
      }
      continue;
    }
    /* Other players (and the spectator screen): trades, specials
       and timeout auto-buys all queue for a 3s slot in arrival
       order. Guru trades never reach this device (server-redacted),
       so they can never enter the queue; guru specials are public. */
    if (ev.type === "trade" && ev.ok) {
      enqueueEvent({ ...ev });
    } else if (ev.type === "special") {
      enqueueEvent({ ...ev });
    } else if (ev.type === "timeout" || ev.type === "interact") {
      enqueueEvent({ ...ev });
    }
  }
  playNextEventAnim();
  updateQueueBadge();
}

/* Play the head of the queue for its full 3 seconds. Specials use
   the full-screen animation (animation + result = 3s); trades and
   timeouts use a non-blocking card; my own trade result uses its
   popup, auto-closing at 3s (tap OK to move on sooner). A special
   or my popup never interrupts my own open trade confirmation —
   the card slots ahead of it still play, the blocking slot waits
   (the 400ms gate tick retries). */
function playNextEventAnim(): void {
  if (eventPlaying || !seatInfo) return;
  const ev = eventQueue[0];
  if (!ev) return;
  const g = game.G;
  const p = g?.players[ev.seat];
  if (!g || !p) {
    eventQueue.shift();
    playNextEventAnim();
    return;
  }
  const blocking = ev.type === "special" || ev.type === "interact" || !!ev.ownTrade;
  if (blocking && !$("tradeConfirm")?.classList.contains("hidden")) return;
  if (blocking && !$("tradePopup")?.classList.contains("hidden")) return;
  eventQueue.shift();
  eventPlaying = true;
  currentEvent = ev;
  currentEventStartedAt = Date.now();
  updateQueueBadge();
  if (ev.type === "interact") {
    /* Interaction-card resolution: full 4.5-second animation. */
    game.playInteractEventAnim(ev, () => finishCurrentEvent());
    return;
  }
  if (ev.type === "special") {
    game.playActionAnim(
      p,
      { id: ev.actionId ?? "", name: ev.actionName ?? "", enName: ev.actionNameEn ?? "" },
      () => ev.resultText != null
        ? sanitizeDisplayText(ev.resultText)
        : ev.ownSpecialPending ? ownSpecialResult : "",
      () => finishCurrentEvent(),
      { totalMs: ANIM_MS },
    );
    return;
  }
  if (ev.ownTrade) {
    showOwnTradePopup(ev);
    currentEventTimer = window.setTimeout(() => {
      $("tradePopup")?.classList.add("hidden");
      finishCurrentEvent();
    }, ANIM_MS);
    return;
  }
  const html = ev.type === "timeout" ? timeoutCardHtml(ev, g) : tradeCardHtml(ev, g);
  if (!html) {
    finishCurrentEvent();
    return;
  }
  let card = $("queueCard");
  if (!card) {
    card = document.createElement("div");
    card.id = "queueCard";
    card.className = "queue-card hidden";
    card.setAttribute("aria-live", "polite");
    document.body.appendChild(card);
  }
  const buySide = ev.side === "buy" || ev.side === "cover";
  card.className = `queue-card ${ev.type === "timeout" ? "queue-timeout" : buySide ? "queue-buy" : "queue-sell"}`;
  card.innerHTML = `<div class="queue-card-text">${html}</div>` +
    `<div class="queue-progress"><i></i></div>`;
  const bar = card.querySelector<HTMLElement>(".queue-progress i");
  if (bar) {
    bar.style.animation = "none";
    void bar.offsetWidth; /* restart the 3s progress bar */
    bar.style.animation = "";
    bar.style.animationDuration = `${ANIM_MS}ms`;
  }
  if (ev.type === "trade") game.sfx("trade");
  currentEventTimer = window.setTimeout(() => finishCurrentEvent(), ANIM_MS);
}

/* ---------- submitting my own actions ---------- */

/* My special never reached the driver: its queued slot shows the
   failure instead of waiting forever for a result. */
function failOwnSpecial(html: string): void {
  ownSpecialResult = html;
  if (ownSpecialItem && ownSpecialItem.resultText == null) {
    ownSpecialItem.resultText = html;
  }
}

function flushQueuedSubmit(): void {
  if (!queuedSubmit || pendingMove || !seatInfo) return;
  const next = queuedSubmit;
  queuedSubmit = null;
  void submitTurnMove(next.kind, next.fields);
}

/* Actions are priced and counted against the shared battle, so a
   device that has not shown it yet (mismatched local month 1,
   reclaim still catching up, foreground tab behind a newer record)
   must line up first instead of acting on its own copy — its
   trade would be applied to different prices and its done flag
   would not match what everyone else sees. */
function requireRoomBattleOnScreen(): boolean {
  if (screenMatchesRoom()) return true;
  feedToast(L("⏳ 正在跟上房間進度，稍等一下再操作。",
              "⏳ Catching up with the room — act again in a moment."));
  if (localInitBaseVersion != null) void sendBattleUpdate(true);
  forceBattleFetch = true;
  void pollRoom(true);
  return false;
}

async function submitTurnMove(
  kind: "trade" | "special" | "done" | "interact",
  fields: TurnMoveFields,
): Promise<boolean> {
  const g = game.G;
  if (!seatInfo || !g) {
    if (kind === "special") {
      failOwnSpecial(`<b>${L("特殊行動未送出", "Special not sent")}</b>`);
    }
    return false;
  }
  if (pendingMove) {
    if (kind === "interact") return false;
    /* Rapid follow-up tap: queue one trade/done behind the
       in-flight action rather than dropping it silently. A
       repeated Done tap is a no-op — Done cannot be taken back. */
    if (kind === "special") return false;
    if (pendingMove.kind === kind && kind === "done") {
      return false;
    }
    if (!queuedSubmit) {
      queuedSubmit = { kind, fields };
      feedToast(L("⏳ 上一筆處理中，這筆已排隊送出",
                  "⏳ Previous action in flight — this one is queued to send"));
    }
    return true;
  }
  const moveReceiptTag = newDeviceTag().replace(/[^A-Za-z0-9-]/g, "-");
  pendingMove = {
    id: null, kind,
    actionId: fields.specialActionId,
    submittedAt: Date.now(),
  };
  game.renderGame();
  try {
    const res = await callRetry(() => api.submitTurnMove({
      code: seatInfo?.code ?? "", deviceTag: seatInfo?.deviceTag ?? "",
      month: g.month, kind, moveReceiptTag, ...fields,
    }), null, 2, 6_000);
    if (!res.ok) {
      pendingMove = null;
      if (kind === "special") {
        failOwnSpecial(`<b>${L("特殊行動未送出", "Special not sent")}</b><br>` +
          L("本月可能已結束或你已完成，請看最新狀態。", "The month may have ended or you are already done — check the latest state."));
      } else if (kind !== "done") {
        feedToast(L("⚠️ 行動未送出（本月可能已結束），已更新到最新狀態。",
                    "⚠️ Action not sent (month may have ended) — updated to the latest state."), "feed-sell");
      }
      game.renderGame();
      flushQueuedSubmit();
      void pollRoom(true);
      return false;
    }
    if (pendingMove) pendingMove.id = res.moveId;
    void pollRoom();
    return true;
  } catch {
    pendingMove = null;
    if (kind === "special") {
      failOwnSpecial(`<b>${L("連線失敗", "Connection failed")}</b><br>` +
        L("特殊行動沒有送出，請再試一次。", "The special was not sent — please try again."));
    } else {
      feedToast(L("⚠️ 連線失敗，行動沒有送出，請再試一次。",
                  "⚠️ Connection failed — action not sent, please try again."), "feed-sell");
    }
    game.renderGame();
    flushQueuedSubmit();
    return false;
  }
}

function submitTrade(side: string, amount: number, opts: { code?: string; all?: boolean }): void {
  if (side !== "buy" && side !== "sell" && side !== "short" && side !== "cover") return;
  if (!requireRoomBattleOnScreen()) return;
  void submitTurnMove("trade", {
    tradeSide: side, stockCode: opts.code ?? game.G?.selectedCode,
    tradeAmountNtd: Math.round(amount), closeAll: !!opts.all,
  });
}

function flushPendingSpecial(): void {
  if (!pendingSpecialIntent || !screenMatchesRoom()) return;
  const intent = pendingSpecialIntent;
  pendingSpecialIntent = null;
  if (game.G?.month !== intent.month) return;
  submitSpecial(intent.actionId);
}

function submitSpecial(actionId: string): void {
  const g = game.G;
  const me = game.panelPlayer();
  if (!g || !me || pendingMove || ownSpecialItem) return;
  const act = game.actionsFor(me).find((a) => a.id === actionId);
  if (!act) return;
  if (!screenMatchesRoom()) {
    /* Battle not on this screen yet (init record landing): close
       the confirm card, queue the confirmed special, and run it
       the moment the shared battle arrives — never leave the
       player tapping a confirm that cannot execute. */
    pendingSpecialIntent = { actionId, month: g.month };
    g.confirmAction = null;
    game.renderGame();
    feedToast(L("⏳ 開局同步中，特殊行動已排隊，同步完成自動執行。",
                "⏳ Battle syncing — special queued, it will run automatically."));
    if (localInitBaseVersion != null) void sendBattleUpdate(true);
    forceBattleFetch = true;
    void pollRoom(true);
    return;
  }
  ownSpecialResult = null;
  /* My special joins the same 3s queue as everyone else's
     operations, at tap time: it starts immediately when the
     queue is idle, otherwise it plays after the operations
     already queued ahead of it. The result is filled into this
     placeholder when the driver's event returns. */
  const item: QueuedEvent = {
    id: `own-special-${Date.now()}`,
    ts: Date.now(),
    type: "special",
    seat: seatInfo?.mySeat ?? g.players.indexOf(me),
    actionId: act.id,
    actionName: act.name,
    actionNameEn: act.enName ?? act.name,
    ownSpecialPending: true,
  };
  ownSpecialItem = item;
  enqueueEvent(item);
  void submitTurnMove("special", { specialActionId: actionId });
}

/* Done is one-way: once pressed (or auto-done by a special) the
   month is locked — no cancel path exists on this device, and the
   server + driver refuse stale cancel moves from old clients. */
function submitDone(): void {
  const me = game.panelPlayer();
  if (me?.done && screenMatchesRoom()) {
    game.renderGame();
    return;
  }
  if (!requireRoomBattleOnScreen()) return;
  void submitTurnMove("done", {});
}

/* Interaction-card choice from the settlement panel: target seat
   for a talisman sale / expo invitation, null keeps the talisman. */
function submitInteract(targetSeat: number | null): void {
  if (!requireRoomBattleOnScreen()) return;
  void submitTurnMove("interact",
    targetSeat == null ? {} : { interactTargetSeat: targetSeat });
}

/* ---------- driver: apply queued moves in timestamp order ---------- */

/* Driver during the interaction-card phase: apply holders'
   choices in server order, CPU-resolve offline/left holders at
   once, and auto-resolve anyone still choosing at the 60s
   deadline (talisman kept, expo invites the richest other). */
async function driverInteractWork(view: RoomView): Promise<void> {
  let g = game.G;
  if (!seatInfo || !g || !g.interact || driverApplying) return;
  /* Never apply queued choices to a mismatched local battle: show
     the room version first (pollRoom does), then drive. A
     speculative board awaiting restore is mismatched too. */
  if (!canMutateBattle() || appliedVersion !== view.version) return;
  const boardMonth = g.month;
  const moves = view.pendingMoves.filter(
    (i) => i.month === boardMonth && i.kind === "interact");
  const deadlinePassed = g.interact.deadlineAt != null &&
    Date.now() + serverOffsetMs > g.interact.deadlineAt;
  const offlineHolders = g.interact.draws
    .filter((d) => !d.resolved && !moves.some((i) => i.seat === d.seat))
    .filter((d) => {
      const rp = view.players.find((x) => x.seat === d.seat);
      return rp != null && (rp.left || !rp.online);
    })
    .map((d) => d.seat);
  if (!moves.length && !offlineHolders.length && !deadlinePassed) return;
  driverApplying = true;
  try {
    speculativeRestorePending = true;
    const appliedIds: number[] = [];
    const newEvents: OnlineEvent[] = [];
    for (const move of moves) {
      const evs = game.applyOnlineMove(move.seat, "interact", {
        interactTargetSeat: move.interactTargetSeat ?? null,
      });
      for (const ev of evs) {
        ev.moveId = move.id;
        newEvents.push(ev);
      }
      appliedIds.push(move.id);
      if (g.winner) break;
    }
    if (!g.winner) {
      for (const seat of offlineHolders) {
        const ev = game.cpuResolveInteract(seat);
        if (ev) newEvents.push(ev);
        if (g.winner) break;
      }
    }
    if (!g.winner && deadlinePassed && g.interact) {
      for (const d of g.interact.draws.filter((x) => !x.resolved)) {
        const target = game.autoInteractTarget(d.seat, false);
        if (target === undefined) continue;
        const ev = game.resolveInteract(d.seat, target);
        if (ev) newEvents.push(ev);
        if (g.winner) break;
      }
    }
    if (!newEvents.length && !appliedIds.length) return;
    const now = Date.now() + serverOffsetMs;
    newEvents.forEach((ev, i) => {
      ev.id = `ev-${now}-${i}-${Math.random().toString(36).slice(2, 8)}`;
      ev.ts = now;
    });
    g.onlineEvents = [...(g.onlineEvents ?? []), ...newEvents].slice(-40);
    if (g.settleDisplay) {
      game.renderSettleScreen(g.settleDisplay.moveRows, g.settleDisplay.playerCards);
    }
    const ok = await publishMutatedBattle(appliedIds);
    if (ok) {
      processEvents(g);
      updateBar();
    }
  } finally {
    driverApplying = false;
  }
}

async function driverWork(view: RoomView): Promise<void> {
  let g = game.G;
  if (!seatInfo || !g || g.mode !== "online" || driverApplying) return;
  if (!view.isDriver || view.phase !== "playing") return;
  /* The driver applies queued moves to the shared battle only.
     If this device has not shown the current server version
     (mismatched local month 1 / reclaim / stale foreground tab),
     applying moves here and sending would revert everyone
     else's trades and done flags — show first, then drive; the
     moves stay queued server-side meanwhile. A speculative
     board awaiting restore is not the shared battle either. */
  if (!canMutateBattle() || appliedVersion !== view.version) return;
  const rem = remainingMs();
  if (rem != null && rem <= 20_000) return; /* final settlement imminent */
  if (visibleScreen() === "settle" && game.interactPending()) {
    await driverInteractWork(view);
    return;
  }
  if (visibleScreen() !== "game" || g.pendingSettle || g.winner) return;
  const monthRem = monthRemainingMs(g);
  const expired = monthRem != null && monthRem <= 0;
  const board = g;
  const moves = view.pendingMoves.filter((i) => i.month === board.month);
  const offlineSeats = view.players.filter((rp) => {
    const p = board.players[rp.seat];
    return p && !p.done && (rp.left || !rp.online) &&
      !moves.some((i) => i.seat === rp.seat);
  }).map((rp) => rp.seat);
  if (!moves.length && !expired && !offlineSeats.length) {
    /* All-done state reached without pendingSettle (e.g. an
       optimistic interval push landed the last done flag, or a
       stale-push revert dropped the flag) and no moves remain:
       flip it here, or nobody ever settles until the clock ends. */
    if (allPlayersDone(g) && !g.pendingSettle) {
      driverApplying = true;
      try {
        speculativeRestorePending = true;
        g.pendingSettle = true;
        game.renderGame();
        if (await publishMutatedBattle()) void maybeSettle();
      } finally {
        driverApplying = false;
      }
    }
    return;
  }
  if (!driverViewReady && view.battle == null) return; /* wait for full copy */
  driverApplying = true;
  try {
    speculativeRestorePending = true;
    const appliedIds: number[] = [];
    const newEvents: OnlineEvent[] = [];
    for (const move of moves) {
      const evs = game.applyOnlineMove(move.seat, move.kind, {
        tradeSide: move.tradeSide ?? undefined,
        stockCode: move.stockCode ?? undefined,
        tradeAmountNtd: move.tradeAmountNtd ?? undefined,
        closeAll: move.closeAll,
        specialActionId: move.specialActionId ?? undefined,
        interactTargetSeat: move.interactTargetSeat ?? null,
      });
      for (const ev of evs) {
        ev.moveId = move.id;
        newEvents.push(ev);
      }
      appliedIds.push(move.id);
      if (g.winner) break;
    }
    if (!g.winner && expired) {
      for (let seat = 0; seat < g.players.length; seat++) {
        newEvents.push(...game.applyOnlineTimeout(seat));
        if (g.winner) break;
      }
    } else if (!g.winner) {
      for (const seat of offlineSeats) {
        newEvents.push(...game.cpuDriveOnline(seat));
        if (g.winner) break;
      }
    }
    if (!newEvents.length && !appliedIds.length) return;
    const now = Date.now() + serverOffsetMs;
    newEvents.forEach((ev, i) => {
      ev.id = `ev-${now}-${i}-${Math.random().toString(36).slice(2, 8)}`;
      ev.ts = now;
    });
    g.onlineEvents = [...(g.onlineEvents ?? []), ...newEvents].slice(-40);
    if (!g.winner && g.players.every((p) => p.done)) g.pendingSettle = true;
    game.renderGame();
    const ok = await publishMutatedBattle(appliedIds);
    if (ok) {
      processEvents(g);
      updateBar();
      void maybeSettle();
    }
  } finally {
    driverApplying = false;
  }
}

/* ---------- polling / takeover / settle ---------- */

async function pollRoom(forceApply = false): Promise<void> {
  if (!seatInfo) return;
  /* While this device's init record is in flight, its own 1s
     polls only compete with that record for the room database.
     The record result (or its timeout + retry) drives the next
     step; polling resumes right after. */
  if (!forceApply && sending && localInitBaseVersion != null &&
      Date.now() - sendStartedAt < 8_000) return;
  /* Supersede a wedged poll: one started before the tab was
     backgrounded can outlive its timeout by minutes under timer
     throttling, and its in-flight flag would otherwise block
     every later poll — the guest stuck on role-pick. A forced poll
     (foreground refreshRoom, record rejection, reclaim) always
     supersedes and fetches the full battle so a mismatched local
     copy lines up against the room one at once. */
  if (pollInFlight && !forceApply &&
      Date.now() - pollStartedAt < 9_000) return;
  if (forceApply) forceBattleFetch = true;
  const seq = ++pollSeq;
  const pollCode = seatInfo.code;
  const pollTag = seatInfo.deviceTag;
  pollInFlight = true;
  pollStartedAt = Date.now();
  let view: RoomView;
  try {
    /* knownBattleVersion lets the server omit the unchanged battle
       from the poll response (the bulk of polling load at many
       simultaneous rooms). It may only name a battle this device
       actually shown or recorded (appliedVersion): naming a
       version it merely heard of once made the server omit the
       room battle forever while this device played a
       mismatched local month 1. A device with no room
       battle (appliedVersion -1, local init unrecorded, reclaim)
       always asks for the full battle. Timeout + in-flight guard:
       a hung poll must not stack up behind the 1s interval or
       freeze sync — the next tick simply tries again. */
    view = await withTimeout(api.getRoom({
      code: pollCode, deviceTag: pollTag,
      knownBattleVersion:
        forceBattleFetch || localInitBaseVersion != null ||
        speculativeRestorePending
          ? -1
          : appliedVersion,
      driverViewReady,
      humanTouchAgoMs: Math.min(
        3_600_000, Math.max(0, Date.now() - lastHumanTouchAt)),
    }), 8_000);
  } catch (e) {
    markFlow("poll_failed", {
      code: pollCode, deviceTag: pollTag,
      errorCode: flowErrorCode(e), throttleMs: 30_000,
    });
    if (seq === pollSeq) pollInFlight = false;
    return;
  }
  if (seq !== pollSeq) return; /* a newer poll superseded this one */
  /* The seat changed while this poll was in flight (leave / reclaim
     into another seat): its view belongs to the old seat. */
  if (!seatInfo || seatInfo.code !== pollCode ||
      seatInfo.deviceTag !== pollTag) return;
  pollInFlight = false;
  if (view.battle) {
    forceBattleFetch = false;
    forceBattleFetchTries = 0;
  }
  if (!view.ok) {
    const g = game.G;
    if (g && g.mode === "online" && (g.winner || (g as Record<string, unknown>).finalSettled) &&
        visibleScreen() !== "game") {
      /* Room released after the final settlement: keep the result
         on screen instead of kicking everyone back to the menu. */
      seatInfo = null;
      room = null;
      lastSeatInfo = null;
      document.body.classList.remove("guru-secret", "not-my-turn", "in-online-game");
      $("onlineBar")?.classList.add("hidden");
      $("timeoutBanner")?.classList.add("hidden");
      const rematch = $("rematchBtn");
      if (rematch) rematch.style.display = "none";
      return;
    }
    /* A single not_member / expired response must not bounce a
       player out of a live room (room 1952: guest mysteriously
       exited while the host was still in). Confirm with a second
       poll before exiting; a transient bad response self-heals. */
    if (pollFailStreak === 0) pollFailError = view.error;
    pollFailStreak++;
    if (pollFailStreak < 2) {
      window.setTimeout(() => void pollRoom(true), 1200);
      return;
    }
    const code = seatInfo.code;
    const failError = pollFailError ?? view.error;
    pollFailError = null;
    exitToMenu(
      failError === "not_member"
        ? L(`你被移出房間 ${code} 了。按下方「回到房間 ${code}」可直接回座位；若回不去：填你的拿回碼按「拿回座位」拿回（只用名字拿不回座位）。`,
            `You were removed from room ${code}. Tap "Return to room ${code}" below to go straight back; if that fails, Return to Seat with your return code (name alone never transfers a seat).`)
        : failError === "idle_released"
          ? L(`房間 ${code} 已自動釋放：10 分鐘沒有任何人觸控操作。想再玩就重新開房，把新房號告訴朋友。`,
              `Room ${code} was auto-released: nobody touched any device for 10 minutes. Create a new room to play again.`)
          : L(`房間 ${code} 已解散（大廳 15 分鐘／對戰 2 小時到、所有人都離開，或房主關閉）。若朋友還在房裡，按下方「回到房間 ${code}」試試。`,
              `Room ${code} was released (lobby 15 min / battle 2 hours up, everyone left, or host closed it). If friends are still in, try "Return to room ${code}" below.`),
      true,
    );
    return;
  }
  pollFailStreak = 0;
  pollFailError = null;
  serverOffsetMs = view.serverNow - Date.now();
  lastPollAt = Date.now();
  /* Room version only ever moves forward (record / back-to-lobby /
     rematch all bump it). A response older than the newest version
     this device has seen predates that record — applying it
     bounced the host from month 1 back to the picking screen while
     its countdown kept running. Ignore it; the next poll is fresh. */
  if (view.version < roomVersion) return;
  roomVersion = view.version;
  const prevPhase = room?.phase;
  room = view;
  seatInfo.mySeat = view.mySeat;
  seatInfo.isHost = view.isHost;
  seatInfo.isSpectator = view.isSpectator;

  if (view.phase === "picking" && view.players.length >= 2 &&
      view.players.every((p) => p.locked)) {
    if (!allLockedSince) {
      allLockedSince = Date.now();
      /* One mark per device at all-locked; the recorder's
         init_generated / init_confirmed and everyone else's
         battle_shown show who waited and who recorded. */
      markFlow("all_locked_seen", { throttleMs: 60_000, delayMs: 3_000 });
    }
  } else {
    allLockedSince = 0;
  }
  if (view.phase === "lobby" || view.phase === "picking") {
    eventBaselinePending = false;
    if (prevPhase === "playing" || prevPhase === "finished" ||
        (game.G?.mode === "online" && localInitBaseVersion == null &&
          appliedVersion >= 0)) {
      /* Back to lobby / rematch: the previous battle is over. Drop
         it and its tracking so the next month 1 is generated (or
         shown) fresh — never carried into the new picking. */
      game.G = null;
      appliedVersion = -1;
      speculativeRestorePending = false;
      localInitBaseVersion = null;
      finalSettleDone = false;
      finalSendDone = false;
      seenEventIds.clear();
      clearEventQueue();
      pendingMove = null;
      queuedSubmit = null;
      driverViewReady = false;
      lastSentSig = "";
    }
    /* Everyone locked: the battle is starting, but no device
       shows a playable board until the server confirms the one
       recorded battle. The designated recorder retries its
       record below; everyone else waits on this screen and
       shows the recorded battle when it lands. */
    showLobby();
    renderLobby();
    if (view.phase === "picking" && view.players.length >= 2 &&
        view.players.every((p) => p.locked)) {
      if ((!game.G || game.G.mode !== "online") && canInitOnline(view)) {
        /* No room battle exists while picking, so the
           elected initializer (host, or rescue guest when the host
           record has not landed) generates month 1. Whoever's
           record lands first wins; the other side shows it. */
        initOnlineGame(view);
      } else if (game.G && game.G.mode === "online" &&
          localInitBaseVersion != null && canInitOnline(view) &&
          (game.G.players.length !== view.players.length ||
            view.players.some((p, i) =>
              game.G!.players[i]?.name !== p.name ||
              game.G!.players[i]?.roleId !== p.roleId))) {
        /* Roster changed after this device initialized (a locked
           player left): the screen can never record
           (bad_state), so rebuild month 1 from the live roster
           instead of retrying a doomed record until dissolution. */
        initOnlineGame(view);
      } else if (game.G && game.G.mode === "online" &&
          localInitBaseVersion != null && canInitOnline(view)) {
        /* Init push may have failed (transient): retry the same
           generated month 1 instead of waiting for dissolution. If
           the other side's init landed meanwhile, the record is
           rejected and this device shows the winning battle. */
        void sendBattleUpdate(true);
      }
    }
  } else if (view.phase === "playing" || view.phase === "finished") {
    /* The shared battle is live server-side. This device is caught up
       only if its local battle was shown from (or recorded as)
       exactly this version; anything else — mismatched local month 1
       from a lost init race, a reclaim that has not shown yet, a
       foreground tab behind a newer record — must show the server
       battle, even when the version numbers happen to match. */
    const screenReady = screenMatchesRoom();
    if (speculativeSaveInFlight) {
      /* This device is publishing its speculative board right
         now: restoring the server copy over it mid-save would
         leave the stale board on screen at the new version,
         looking caught up. The save result (or its failure
         restore poll) converges the screen; skip this poll. */
    } else if (view.battle) {
      /* Reveal windows change redaction without a version bump:
         final-settle (T-20s) and pendingSettle settler secrets, or a
         newly elected driver receiving the unredacted copy. */
      const revealUpgrade =
        (view.expiresAt != null &&
          view.expiresAt - (Date.now() + serverOffsetMs) <= 20_000 &&
          finalSettler() && !game.G?.moves) ||
        (!!game.G?.pendingSettle && canSettle() && !game.G?.moves) ||
        (view.isDriver && !driverViewReady);
      if (!screenReady || revealUpgrade) {
        hideLobby();
        applyRoomBattle(view);
      } else if (!$("screen-online")?.classList.contains("hidden")) {
        /* Battle is live and this device already holds it (it
           recorded the init), but a racing poll left the picking
           screen up — restore the game screen directly. */
        hideLobby();
        game.showScreen(view.phase === "finished" ? "screen-win" : "screen-game");
        if (view.phase === "playing") game.renderGame();
      }
    } else if (!screenReady) {
      /* Battle omitted/redacted but this device does not hold it:
         refetch explicitly (knownBattleVersion -1) and show when
         it lands. The 1s poll keeps asking until it does — never
         sit on a mismatched local copy or the role-pick screen. */
      forceBattleFetch = true;
      if (forceBattleFetchTries < 10) {
        forceBattleFetchTries++;
        window.setTimeout(() => void pollRoom(true), 300);
      }
    } else if (!$("screen-online")?.classList.contains("hidden")) {
      hideLobby();
      game.showScreen(view.phase === "finished" ? "screen-win" : "screen-game");
      if (view.phase === "playing") game.renderGame();
    }
  }
  updateBar();
  updateTimeoutBanner();
  flushPendingSpecial();
  void maybeFinalSettle();
  void maybeSettle();
  void driverWork(view);
}

async function maybeSettle(): Promise<void> {
  const g = game.G;
  if (!seatInfo || !g || g.mode !== "online") return;
  if (!canMutateBattle()) return; /* show the shared battle first */
  let watchdogFlip = false;
  if (!g.pendingSettle) {
    /* Watchdog path: everyone done for a while but the flag never
       landed — settle anyway (queue drain still respected below). */
    if (!(allPlayersDone(g) && allDoneSince &&
        Date.now() - allDoneSince > ALL_DONE_FORCE_MS)) return;
    watchdogFlip = true;
  }
  /* Everyone is done, but operations are still playing their 3s
     slots on this device: settlement enters only after the last
     one finishes (onQueueDrained calls back here). Other devices
     hold the settle screen behind their own queues the same way. */
  if (queueBusy() || deferredScreen) return;
  if (!canSettle()) return;
  if (!g.moves) return; /* waiting for secret reveal via poll */
  settling = true;
  speculativeRestorePending = true;
  try {
    if (watchdogFlip) g.pendingSettle = true;
    game.settleMonth();
    /* OnlyFans reveal first, then the interaction-card draw. */
    game.playOnlyfansRevealAnim(() => {
      if (g.interact && g.interact.month === g.month) game.playInteractDrawAnim();
    });
    await publishMutatedBattle();
  } finally {
    settling = false;
  }
}

/* ---------- game init (host device) ---------- */

function precomputeGuruIntel(): void {
  const g = game.G;
  if (!g || !g.moves) return;
  const stocks = g.stocks as Array<{ code: string; sector: string }>;
  for (const p of g.players) {
    if (p.roleId === "guru" && !p.intel) {
      const cands = stocks.filter((s) => s.sector !== "etf");
      const cand = cands[Math.floor(Math.random() * cands.length)];
      if (!cand) continue;
      const mv = g.moves[cand.code];
      if (mv != null) {
        p.intel = { code: cand.code, dir: mv > 3 ? "漲" : mv < -3 ? "跌" : "盤整" };
      }
    }
  }
}

function initOnlineGame(view: RoomView): void {
  if (!view.settings) return;
  const players = [...view.players]
    .sort((a, b) => a.seat - b.seat)
    .map((rp) => {
      const p = game.newPlayer(rp.name, rp.seat);
      p.roleId = rp.roleId;
      return p;
    });
  game.G = {
    players,
    mode: "online",
    cpuLevel: "normal",
    cpuRoleMode: "random",
    goal: view.settings.goal,
    etfRate: view.settings.etfRate,
    margin: view.settings.margin,
    month: 1,
    stocks: null,
    news: null,
    newsTrue: true,
    moves: {},
    turnIdx: 0,
    log: [],
    selectedCode: "2330",
    amt: 500000,
    tab: "news",
    confirmAction: null,
    drawIdx: 0,
    drawState: "done",
    drawGeneration: 1,
    cpuGeneration: 1,
    cpuRunning: false,
    cpuFast: false,
    cpuStatus: [],
    cpuWake: null,
    usedClassic: {},
    pendingNews: null,
    newsStats: { trueCount: 0, total: 0 },
    newsCounted: false,
    marketTrend: 0,
    marketMove: 0,
    marketLastMove: null,
    restMove: 0,
    restLastMove: null,
    tsmcWeight: 0.5,
    tsmcLastMove: null,
    order: players.map((_, i) => i),
    lastNewsTitle: "",
    winner: null,
    onlineEvents: [],
    monthDeadline: null,
    onlineMoveAdj: {},
    onlineTakeoverSeat: null,
    pendingSettle: false,
  } as unknown as GameState;
  /* Stay on the picking screen until the server confirms the
     recorded battle: showing a playable local board before
     confirmation let every device trade on its own random
     prices while the recording was failing. */
  showLobby();
  eventBaselinePending = false;
  seenEventIds.clear();
  clearEventQueue();
  pendingMove = null;
  queuedSubmit = null;
  driverViewReady = true;
  /* Locally generated month 1: not the room battle until its send
     lands. It may record only against this picking version while
     the room is still picking; if the other side's init lands
     first, this copy is discarded and the winning battle shown. */
  appliedVersion = -1;
  roomVersion = view.version;
  localInitBaseVersion = view.version;
  lastSentSig = "";
  markFlow("init_generated", { throttleMs: 60_000, delayMs: 3_000 });
  try {
    game.initGame(); /* startMonth -> __onlineAfterMonth pushes */
  } catch {
    /* A render hiccup inside init must not skip the record:
       month 1 state exists by then, so push it; the poll retry
       keeps pushing until the server takes it. The picking
       screen stays up until the record is confirmed. */
    void sendBattleUpdate(true);
  }
  /* initGame may have flipped to the game screen; back to the
     picking/starting screen until confirmation lands. */
  showLobby();
  lobbySig = "";
  renderLobby();
  updateBar();
}

/* ---------- DOM: menu panel, lobby, bar ---------- */

function settingsFromMenu(): { goal: 12000000 | 20000000; etfRate: number; margin: boolean } {
  const goal = Number(($("goalSel") as HTMLSelectElement | null)?.value ?? 12000000);
  return {
    goal: goal === 20000000 ? 20000000 : 12000000,
    etfRate: Number(($("etfSel") as HTMLSelectElement | null)?.value ?? 0.1),
    margin: ($("marginSel") as HTMLSelectElement | null)?.value !== "0",
  };
}

function setError(msg: string, scroll = true): void {
  const el = $("onlineError");
  if (!el) return;
  el.textContent = msg;
  /* The error box sits below the join row; on a phone the join
     button is near the bottom of the screen, so without scrolling
     a failed join looked like nothing happened at all. */
  if (msg && scroll) {
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

/* Loading feedback for every online request: the clicked button shows
   a spinner and all online action buttons disable until it returns,
   so a slow network never looks like a dead click (or double-fires). */
async function withBusy<T>(tag: string, btn: HTMLElement | null, fn: () => Promise<T>): Promise<T | undefined> {
  if (busyAction) return undefined;
  busyAction = tag;
  const original = btn?.innerHTML;
  if (btn) {
    btn.innerHTML = `<span class="ol-spinner" aria-hidden="true"></span>${L("處理中…", "Working…")}`;
    (btn as HTMLButtonElement).disabled = true;
    btn.setAttribute("aria-busy", "true");
  }
  document.querySelectorAll<HTMLButtonElement>(
    "#olCreateBtn,#olCreateTvBtn,#olJoinBtn,#olSpectateBtn,#olReturnSeatBtn,#olReturnScreenBtn,#olLockBtn,#olRandomBtn,#olStartBtn,#olBackBtn,#olCloseBtn,#olLeaveBtn,#olReturnBtn",
  ).forEach((b) => { if (b !== btn) b.disabled = true; });
  try {
    return await fn();
  } finally {
    busyAction = "";
    if (btn && btn.isConnected && original != null) {
      btn.innerHTML = original;
      (btn as HTMLButtonElement).disabled = false;
      btn.removeAttribute("aria-busy");
    }
    /* Re-enable every button withBusy disabled — on the setup menu
       there is no lobby re-render, so a failed join used to leave
       Create/Join disabled forever. In a room, renderLobby below
       immediately re-applies the true per-button state. */
    document.querySelectorAll<HTMLButtonElement>(
      "#olCreateBtn,#olCreateTvBtn,#olJoinBtn,#olSpectateBtn,#olReturnSeatBtn,#olReturnScreenBtn,#olLockBtn,#olRandomBtn,#olStartBtn,#olBackBtn,#olCloseBtn,#olLeaveBtn,#olReturnBtn",
    ).forEach((b) => { b.disabled = false; });
    lobbySig = ""; /* re-render lobby buttons in their true state */
    if (room && (room.phase === "lobby" || room.phase === "picking")) renderLobby();
  }
}

function enterRoom(s: SeatInfo): void {
  seatInfo = s;
  lastSeatInfo = s;
  enteredName = s.name;
  pollFailStreak = 0;
  armTag = "";
  /* Players see their return code right away so they can note it;
     the public TV/spectator screen keeps it masked. */
  returnCodeRevealUntil = s.isSpectator ? 0 : Date.now() + 2 * 60 * 60 * 1000;
  finalSettleDone = false;
  finalSendDone = false;
  /* Entering (join / reclaim / return) always shows the server
     battle: drop any local copy from a previous seat or visit so
     reclaim can never generate or keep a mismatched month 1. The
     first poll fetches the full room battle. */
  game.G = null;
  appliedVersion = -1;
  roomVersion = -1;
  localInitBaseVersion = null;
  hostMonthStartPending = false;
  lastSentSig = "";
  allLockedSince = 0;
  forceBattleFetch = true;
  forceBattleFetchTries = 0;
  seenEventIds.clear();
  clearEventQueue();
  pendingMove = null;
  queuedSubmit = null;
  pendingSpecialIntent = null;
  driverViewReady = false;
  eventBaselinePending = true;
  document.body.classList.toggle("spectator-mode", s.isSpectator);
  updateReturnBox();
  void pollRoom(true);
}

/* keepRecovery: involuntary exit (bounced out / room released) —
   keep the seat in memory, prefill room + name, and offer the
   one-tap return. Intentional leave/close clears all of it. */
function exitToMenu(msg = "", keepRecovery = false): void {
  seatInfo = null;
  room = null;
  lobbySig = "";
  flowLogOpen = false;
  flowLogText = "";
  barTag = "";
  pollFailStreak = 0;
  armTag = "";
  if (!keepRecovery) lastSeatInfo = null;
  const codeEl = $("onlineCode") as HTMLInputElement | null;
  if (codeEl) codeEl.value = keepRecovery && lastSeatInfo ? lastSeatInfo.code : "";
  const nameEl = $("onlineName") as HTMLInputElement | null;
  if (nameEl && keepRecovery && lastSeatInfo) nameEl.value = lastSeatInfo.name;
  const returnEl = $("onlineReturnCode") as HTMLInputElement | null;
  if (returnEl) returnEl.value = "";
  if (keepRecovery) onlineModeSelected = true;
  finalSettleDone = false;
  finalSendDone = false;
  $("timeoutBanner")?.classList.add("hidden");
  pendingMove = null;
  queuedSubmit = null;
  clearEventQueue();
  driverViewReady = false;
  appliedVersion = -1;
  roomVersion = -1;
  localInitBaseVersion = null;
  hostMonthStartPending = false;
  lastSentSig = "";
  game.G = null;
  document.body.classList.remove("spectator-mode", "guru-secret", "not-my-turn", "in-online-game");
  $("turnBanner")?.classList.add("hidden");
  hideLobby();
  const bar = $("onlineBar");
  if (bar) bar.classList.add("hidden");
  game.showScreen("screen-setup");
  game.renderSetup();
  game.renderGallery();
  game.renderTicker();
  applyOnlineModeVisibility();
  updateReturnBox();
  if (msg) setError(msg);
  if (keepRecovery && lastSeatInfo) {
    $("olReturnBox")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

/* One-tap return banner on the online menu, shown while a seat is
   remembered in memory (bounced out without leaving on purpose). */
function updateReturnBox(): void {
  const box = $("olReturnBox");
  if (!box) return;
  const show = !!lastSeatInfo && !seatInfo;
  box.classList.toggle("hidden", !show);
  if (show && lastSeatInfo) {
    const label = $("olReturnLabel");
    if (label) {
      label.textContent = L(
        `你剛才在房間 ${lastSeatInfo.code}（${lastSeatInfo.name}）`,
        `You were just in room ${lastSeatInfo.code} (${lastSeatInfo.name})`,
      );
    }
    const btn = $("olReturnBtn");
    if (btn) btn.textContent = L(`回到房間 ${lastSeatInfo.code}`, `Return to room ${lastSeatInfo.code}`);
  }
}

async function returnToRoom(): Promise<void> {
  const last = lastSeatInfo;
  if (!last) return;
  setError("");
  try {
    if (last.isSpectator) {
      const res = await callRetry(
        () => api.joinSpectator({ code: last.code, name: last.name, deviceTag: last.deviceTag }), null);
      if (!res.ok || !res.deviceTag) throw new Error(res.error ?? "join failed");
      enterRoom({ ...last, deviceTag: res.deviceTag, returnCode: res.returnCode ?? last.returnCode });
    } else {
      const res = await callRetry(
        () => api.joinRoom({ code: last.code, name: last.name, deviceTag: last.deviceTag }), null);
      if (!res.ok || !res.deviceTag) throw new Error(res.error ?? "join failed");
      enterRoom({
        ...last, deviceTag: res.deviceTag, returnCode: res.returnCode ?? last.returnCode,
        mySeat: res.seat, isHost: res.isHost,
      });
    }
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    setError(detail === "already_started" || detail === "name_taken"
      ? L(`還回不去房間 ${last.code}：座位可能還顯示在線，或對戰已開始。填拿回碼按「拿回座位」可立即回來（只用名字拿不回座位）。`,
          `Cannot return to room ${last.code} yet: your seat may still look online, or the battle has started. Enter your return code and tap Return to Seat for an instant return (name alone never transfers a seat).`)
      : detail === "not_found"
        ? L(`房間 ${last.code} 已不存在（已解散）。請朋友重新開房。`,
            `Room ${last.code} no longer exists (released). Ask a friend to open a new room.`)
        : L(`回到房間失敗：${detail}。再按一次「回到房間 ${last.code}」重試。`,
            `Return failed: ${detail}. Tap Return again to retry.`));
    promptReturnCode();
  }
}

/* Two-tap confirm for destructive room buttons: one stray tap on
   離開/解散/返回大廳 must not end the seatInfo (room 1952 guest
   "mysteriously exited"). First tap arms + relabels, second acts. */
function armConfirm(tag: string): boolean {
  if (armTag === tag) {
    armTag = "";
    window.clearTimeout(armTimer);
    return true;
  }
  armTag = tag;
  window.clearTimeout(armTimer);
  armTimer = window.setTimeout(() => {
    armTag = "";
    lobbySig = "";
    barTag = "";
    updateBar();
    if (room && (room.phase === "lobby" || room.phase === "picking")) renderLobby();
  }, 3500);
  lobbySig = "";
  barTag = "";
  updateBar();
  if (room && (room.phase === "lobby" || room.phase === "picking")) renderLobby();
  return false;
}

async function leaveRoom(): Promise<void> {
  if (seatInfo) {
    try {
      await withTimeout(api.leaveRoom({ code: seatInfo.code, deviceTag: seatInfo.deviceTag }), 8_000);
    } catch { /* already gone */ }
  }
  exitToMenu();
}

function showLobby(): void {
  $("screen-setup")?.classList.add("hidden");
  $("screen-game")?.classList.add("hidden");
  $("screen-settle")?.classList.add("hidden");
  $("screen-win")?.classList.add("hidden");
  $("screen-online")?.classList.remove("hidden");
}
function hideLobby(): void {
  $("screen-online")?.classList.add("hidden");
}

function remainingText(): string {
  if (!room?.expiresAt) return "";
  /* Everyone locked: the battle is starting and the server rolls
     the init window forward while anyone polls — show that, not a
     countdown to dissolution. */
  if (room.phase === "picking" && room.graceUsed &&
      room.players.length >= 2 && room.players.every((p) => p.locked)) {
    return L("開局中…", "starting…");
  }
  const ms = room.expiresAt - (Date.now() + serverOffsetMs);
  if (ms <= 0) {
    return room.phase === "picking"
      ? L("開局中…", "starting…")
      : room.phase === "playing"
        ? L("結算中…", "settling…")
        : L("即將解散", "releasing…");
  }
  /* Ceil everywhere (bar, lobby, banner) so all countdowns agree. */
  const totalSec = Math.ceil(ms / 1000);
  const hh = Math.floor(totalSec / 3600);
  const mm = Math.floor((totalSec % 3600) / 60);
  const ss = totalSec % 60;
  return hh > 0
    ? `${hh}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}`
    : `${mm}:${String(ss).padStart(2, "0")}`;
}

function remainingMs(): number | null {
  if (!room?.expiresAt) return null;
  return room.expiresAt - (Date.now() + serverOffsetMs);
}

/* Who force-settles at T-10s: the host device while it is fresh;
   if the host has been silent >8s, the lowest-seat fresh player.
   Mirrors the server election that gates secrets/push rights. */
function finalSettler(): boolean {
  if (!seatInfo || !room) return false;
  if (seatInfo.isHost) return true;
  if (seatInfo.isSpectator || seatInfo.mySeat == null) return false;
  const elapsed = Date.now() - lastPollAt;
  if (room.hostLastSeenAgoMs + elapsed <= STALE_MS) return false;
  const fresh = room.players
    .filter((p) => !p.left && p.lastSeenAgoMs + elapsed <= STALE_MS)
    .map((p) => p.seat);
  return fresh.length > 0 && Math.min(...fresh) === seatInfo.mySeat;
}

/* Who initializes the battle once everyone locked: exactly ONE
   device — the host. Everyone else waits and shows the recorded
   battle; when every device generated and recorded its own
   month 1, the records queued behind each other, timed out, and
   each phone played a different random board. Rescue init is
   also a single designated device (lowest-seat fresh non-host),
   only when the host went silent (>8s) or everyone has been
   locked 20s with no battle recorded. The server enforces the
   same election; a racing host record loses on version and
   that device shows the winning battle. */
function canInitOnline(view: RoomView): boolean {
  if (!seatInfo) return false;
  if (seatInfo.isHost) return true;
  if (!view.graceUsed || seatInfo.isSpectator || seatInfo.mySeat == null) return false;
  const elapsed = Date.now() - lastPollAt;
  const hostStale = view.hostLastSeenAgoMs + elapsed > STALE_MS;
  const lockedVeryLong = allLockedSince > 0 &&
    Date.now() - allLockedSince >= 20_000;
  if (!hostStale && !lockedVeryLong) return false;
  const freshNonHost = view.players
    .filter((pl) => !pl.left && !pl.isHost &&
      pl.lastSeenAgoMs + elapsed <= STALE_MS)
    .map((pl) => pl.seat);
  return freshNonHost.length > 0 &&
    Math.min(...freshNonHost) === seatInfo.mySeat;
}

function updateTimeoutBanner(): void {
  const banner = $("timeoutBanner");
  if (!banner) return;
  const rem = seatInfo && room ? remainingMs() : null;
  if (rem == null || rem > REMIND_MS) {
    banner.classList.add("hidden");
    return;
  }
  const sec = Math.max(0, Math.ceil(rem / 1000));
  const phase = room?.phase;
  const inGame = phase === "playing" && !!game.G && !game.G.winner;
  banner.classList.remove("hidden");
  banner.classList.toggle("final", rem <= FINAL_MS);
  banner.textContent =
    phase === "picking" && room?.graceUsed
      ? L("⚠ 全員已鎖定，開局中…",
          "⚠ Everyone locked — starting…")
      : phase === "picking"
      ? L(`⚠ 選角剩 ${sec} 秒，未鎖定者將自動隨機鎖定`,
          `⚠ Picking ends in ${sec}s — unlocked players auto-random-lock`)
      : rem <= FINAL_MS
        ? inGame
          ? L("⏰ 時間到！直接結算中…淨資產最高者獲勝", "⏰ Time's up! Settling now — highest net worth wins")
          : L(`⏰ 房間將在 ${sec} 秒後解散`, `⏰ Room releases in ${sec}s`)
        : inGame
          ? L(`⚠ 提醒：對戰剩 ${sec} 秒，最後 10 秒直接結算（淨資產最高者獲勝）`,
              `⚠ ${sec}s left — final settlement at 10s (highest net worth wins)`)
          : phase === "lobby"
            ? L(`⚠ 提醒：大廳剩 ${sec} 秒，房主未開始對戰房間將解散`,
                `⚠ Lobby closes in ${sec}s unless the host starts`)
            : L(`⚠ 提醒：房間將在 ${sec} 秒後解散`, `⚠ Room releases in ${sec}s`);
}

/* T-10s force settlement. Game screen: settle the current month
   (prices + income), then highest net worth wins even below goal.
   Settle screen: declare the winner directly. Lobby/picking has
   nothing to settle; the room simply releases. */
/* The final result counts as done only once the board on screen
   is the server-confirmed final board: a version increase alone
   proves nothing (it may be someone else's record, or the
   recovery poll restoring the pre-final board at a newer
   version), and a speculative board is by definition unconfirmed. */
function finalSettleConfirmed(): boolean {
  const cur = game.G;
  return !!cur &&
    (cur as Record<string, unknown>).finalSettled === true &&
    appliedVersion >= 0 && appliedVersion === roomVersion &&
    !speculativeRestorePending;
}

async function maybeFinalSettle(): Promise<void> {
  if (!seatInfo || !room) return;
  const rem = remainingMs();
  if (rem == null || rem > FINAL_MS) return;
  const g = game.G;
  if (room.phase !== "playing" || !g || g.mode !== "online") return;
  /* settling is the concurrency lock: one final attempt at a
     time, whether settling fresh or retrying the publish. */
  if (settling) return;
  if (!canMutateBattle() && !(g as Record<string, unknown>).finalSettled) return;
  if ((g as Record<string, unknown>).finalSettled) {
    if (finalSettleConfirmed()) {
      finalSettleDone = true;
      finalSendDone = true;
      return;
    }
    /* Settled locally but unconfirmed; retry the push until the
       server takes it. A failed push whose recovery poll shows
       the pre-final board clears finalSettled, and the fresh
       settle below runs again — finalSettleDone is never set
       before confirmation, so it cannot block that retry. */
    if (!finalSendDone && finalSettler() && !sending && !driverApplying) {
      settling = true;
      try {
        await publishMutatedBattle();
      } finally {
        settling = false;
      }
      if (finalSettleConfirmed()) {
        finalSettleDone = true;
        finalSendDone = true;
      }
    }
    return;
  }
  if (g.winner || finalSettleDone) return;
  if (!finalSettler()) return;
  const screen = visibleScreen();
  if (screen === "game" && !g.moves) return; /* wait for T-20s reveal */
  /* Battle clock beats the animation queue: the room is about to
     release, so queued slots are dropped and settlement is now. */
  clearEventQueue();
  settling = true;
  speculativeRestorePending = true;
  try {
    (g as Record<string, unknown>).cpuGeneration =
      (((g as Record<string, unknown>).cpuGeneration as number) || 0) + 1;
    if (screen === "game") game.settleMonth();
    const sorted = [...g.players].sort((a, b) => game.netWorth(b) - game.netWorth(a));
    g.winner = sorted[0] ?? null;
    (g as Record<string, unknown>).timeoutFinal = true;
    (g as Record<string, unknown>).finalSettled = true;
    g.pendingSettle = false;
    game.playWinAnim();
    await publishMutatedBattle();
    /* Done flags only after confirmation (see above): if the
       publish failed and recovery restored the pre-final board,
       the next tick settles again instead of leaving the match
       without a winner. */
    if (finalSettleConfirmed()) {
      finalSettleDone = true;
      finalSendDone = true;
    }
  } finally {
    settling = false;
  }
  void pollRoom();
}
function returnCodeShown(): boolean {
  return Date.now() < returnCodeRevealUntil;
}
function returnCodeHtml(): string {
  if (!seatInfo?.returnCode) return "";
  return returnCodeShown()
    ? `<input class="code-input" readonly value="${esc(seatInfo.returnCode)}" size="${seatInfo.returnCode.length}" aria-label="${L("拿回碼", "Return code")}"> <button type="button" class="ghost-btn return-code-reveal" data-return-code-select>${L("選取", "Select")}</button> <button type="button" class="ghost-btn return-code-reveal" data-return-code-reveal>${L("隱藏", "Hide")}</button>`
    : `<b aria-label="${L("已遮罩", "masked")}">••••••••</b> <button type="button" class="ghost-btn return-code-reveal" data-return-code-reveal>${L("顯示", "Show")}</button>`;
}
function wireReturnCodeReveal(root: ParentNode): void {
  root.querySelectorAll("[data-return-code-reveal]").forEach((b) =>
    b.addEventListener("click", () => {
      /* Toggle, no auto-hide timer: copying the code down must not
         race a 10-second mask. It stays masked by default because
         the TV screen is public. */
      returnCodeRevealUntil = returnCodeShown() ? 0 : Date.now() + 10 * 60 * 1000;
      lobbySig = "";
      updateBar();
      if (room && (room.phase === "lobby" || room.phase === "picking")) renderLobby();
    }),
  );
  root.querySelectorAll("[data-return-code-select]").forEach((b) =>
    b.addEventListener("click", () => selectCode(b as HTMLElement)),
  );
  wireCodeInputs(root);
}

/* Phase as displayed: once this device is in the battle (host just
   initialized locally, or a caught up state is on screen) the bar must
   say 對戰 even if the last poll still said picking — the marked
   "搶角色中・選角 1:28" stuck label after battle start. */
function displayPhase(): string {
  if (!room) return "";
  const g = game.G;
  /* A locally generated month 1 the server has not confirmed is
     still "picking/starting", never "playing": the bar must not
     claim simultaneous action on an unconfirmed board. */
  if (g && g.mode === "online" && localInitBaseVersion == null &&
      appliedVersion >= 0 &&
      (room.phase === "picking" || room.phase === "lobby")) {
    return visibleScreen() === "win" ? "finished" : "playing";
  }
  return room.phase ?? "";
}

function updateBar(): void {
  const bar = $("onlineBar");
  if (!bar) return;
  if (!seatInfo || !room) {
    bar.classList.add("hidden");
    barTag = "";
    return;
  }
  bar.classList.remove("hidden");
  const g = game.G;
  const phase = displayPhase();
  const me = g && seatInfo.mySeat != null ? g.players[seatInfo.mySeat] : null;
  const turnTxt =
    phase === "playing" && g
      ? g.pendingSettle
        ? L("月底結算中…", "Settling…")
        : seatInfo.isSpectator
          ? L(`同時行動中・已完成 ${doneCount(g)}/${g.players.length}`,
              `Simultaneous · done ${doneCount(g)}/${g.players.length}`)
          : me?.done
            ? L(`你已完成・已完成 ${doneCount(g)}/${g.players.length}`,
                `You're done · done ${doneCount(g)}/${g.players.length}`)
            : L(`同時行動中・已完成 ${doneCount(g)}/${g.players.length}`,
                `Act now · done ${doneCount(g)}/${g.players.length}`)
      : phase === "lobby"
        ? L("大廳等待中", "In lobby")
        : phase === "picking"
          ? room.players.length >= 2 && room.players.every((p) => p.locked)
            ? L("⏳ 全員鎖定・開局同步中…", "⏳ All locked · starting…")
            : L("搶角色中", "Picking roles")
          : phase === "finished"
            ? L("對戰結束", "Battle finished")
            : "";
  const rem = remainingText();
  const monthRem = g && phase === "playing" && !g.pendingSettle && !g.winner
    ? monthRemainingMs(g) : null;
  const urgent = room.expiresAt != null && room.expiresAt - (Date.now() + serverOffsetMs) < 10 * 60 * 1000;
  /* Rebuild only when the structure changes; per-second clock text is
     updated in place so the Leave / reveal buttons are never swapped
     out from under a tap. */
  const key = [seatInfo.code, phase, seatInfo.isHost, seatInfo.isSpectator,
    returnCodeShown(), armTag, game.isEN()].join("|");
  if (key !== barTag) {
    barTag = key;
    bar.innerHTML = `
    <span class="ob-code">${L("房號", "Room")} <b>${esc(seatInfo.code)}</b></span>
    <span class="ob-turn"></span>
    <span class="ob-turn-timer"></span>
    <span class="ob-spec"></span>
    ${seatInfo.returnCode ? `<span class="ob-return-code" title="${L("這局進行中重新整理後：同房號＋同名字＋這組碼回到座位", "After a refresh during this game: same room + name + this code returns to your seat")}">${L("拿回碼", "Return")} ${returnCodeHtml()}</span>` : ""}
    <span class="ob-time" title="${L("大廳 15 分鐘・選角 2 分鐘・對戰 2 小時（最後 10 秒直接結算）；10 分鐘沒人觸控或全員離開也會自動釋放", "Lobby 15 min · picking 2 min · battle 2 hours (final settlement at 10s); also auto-releases after 10 min with no touch, or when everyone leaves")}"></span>
    <span class="ob-idle" role="alert" style="display:none"></span>
    ${seatInfo.isSpectator ? `<span class="ob-badge">${L("觀戰", "Spectating")}</span>` : ""}
    ${seatInfo.isHost ? `<span class="ob-badge">${L("房主", "Host")}</span>` : ""}
    <button type="button" class="ghost-btn ob-leave" id="onlineLeaveBtn">${armTag === "barleave" ? L("確定離開？再按一次", "Leave? Tap again") : L("← 離開", "← Leave")}</button>`;
    $("onlineLeaveBtn")?.addEventListener("click", (e) => {
      if (!armConfirm("barleave")) return;
      void withBusy("leave", e.currentTarget as HTMLElement, () => leaveRoom());
    });
    wireReturnCodeReveal(bar);
  }
  const turnEl = bar.querySelector(".ob-turn");
  if (turnEl) turnEl.textContent = turnTxt;
  const timerEl = bar.querySelector(".ob-turn-timer") as HTMLElement | null;
  if (timerEl) {
    const show = monthRem != null;
    timerEl.style.display = show ? "" : "none";
    timerEl.textContent = show && monthRem != null
      ? `⏳ ${L("本月", "Month")} ${fmtClock(monthRem)}` : "";
    timerEl.classList.toggle("urgent", show && monthRem != null && monthRem <= 15_000);
  }
  const specEl = bar.querySelector(".ob-spec");
  if (specEl) specEl.textContent = `👁 ${room.spectatorCount}`;
  const timeEl = bar.querySelector(".ob-time");
  if (timeEl) {
    timeEl.textContent = phase === "playing" && room.phase !== "playing" && room.phase !== "finished"
      ? `⏱ ${L("對戰開始中…", "Battle starting…")}`
      : `⏱ ${phase === "lobby" ? L("大廳", "Lobby") : phase === "picking" ? L("選角", "Picking") : L("對戰", "Battle")} ${rem}`;
    timeEl.classList.toggle("urgent", urgent);
  }
  /* Idle watchdog warning: nobody has touched any device for
     ~9 minutes. Any tap/key on any device refreshes the room
     clock on its next poll and clears this. */
  const idleEl = bar.querySelector(".ob-idle") as HTMLElement | null;
  if (idleEl) {
    const idleRem = room.idleReleaseAt != null
      ? room.idleReleaseAt - (Date.now() + serverOffsetMs)
      : null;
    const show = idleRem != null && idleRem > 0 && idleRem <= 60_000;
    idleEl.style.display = show ? "" : "none";
    if (show && idleRem != null) {
      idleEl.textContent = L(
        `⚠ ${fmtClock(idleRem)} 後因閒置釋放房間，點一下畫面保留`,
        `⚠ Room releases for idleness in ${fmtClock(idleRem)} — tap anywhere to keep it`);
    }
  }
}

function playerRow(p: RoomPlayer): string {
  const role = p.roleId ? game.roleById(p.roleId) : null;
  return `<div class="ol-player">
    <span class="ol-dot ${p.online ? "on" : "off"}" aria-hidden="true"></span>
    <span class="ol-name">${esc(p.name)}${p.isHost ? ` <span class="chip">${L("房主", "Host")}</span>` : ""}${seatInfo && p.seat === seatInfo.mySeat ? ` <span class="chip">${L("你", "You")}</span>` : ""}</span>
    <span class="ol-role">${role ? `${esc(game.isEN() ? role.en : role.name)} ${p.locked ? "🔒" : ""}` : p.locked ? "🔒" : L("未鎖定", "not locked")}</span>
    <span class="ol-online">${p.left ? L("已離開（電腦接管）", "left (CPU)") : p.online ? L("在線", "online") : L("離線", "offline")}</span>
  </div>`;
}

function renderLobby(): void {
  const el = $("screen-online");
  if (!el || !seatInfo || !room) return;
  /* Rebuilding the lobby DOM every 1.5s poll ate clicks (press on the
     old button, release on the new one) and reset focus. When only
     the clock moved, update the countdown text in place instead. */
  const sig = JSON.stringify([
    room.phase, room.graceUsed, room.spectatorCount, room.settings,
    seatInfo.mySeat, seatInfo.isHost, seatInfo.isSpectator, returnCodeShown(),
    selectedRole, notice, busyAction, armTag, game.isEN(),
    localInitBaseVersion != null, flowLogOpen, flowLogText,
    room.players.map((pl) => [pl.seat, pl.name, pl.roleId, pl.locked, pl.isHost, pl.online, pl.left]),
  ]);
  if (sig === lobbySig && el.innerHTML) {
    el.querySelectorAll("[data-countdown]").forEach((n) => {
      n.textContent = remainingText();
    });
    return;
  }
  lobbySig = sig;
  const picking = room.phase === "picking";
  const me = room.players.find((p) => p.seat === seatInfo?.mySeat);
  const cap = room.players.length <= 4 ? 1 : 2;
  const counts = new Map<string, number>();
  for (const p of room.players) {
    if (p.locked && p.roleId) counts.set(p.roleId, (counts.get(p.roleId) ?? 0) + 1);
  }
  const roleGrid = picking && !seatInfo.isSpectator && !(me?.locked)
    ? `<div class="ol-roles" role="group" aria-label="${L("選擇角色", "Pick a role")}">
        ${game.ROLES.map((r) => {
          const c = counts.get(r.id) ?? 0;
          const full = c >= cap;
          const holder = room!.players.find((p) => p.locked && p.roleId === r.id);
          return `<button type="button" class="ol-role-card ${selectedRole === r.id ? "sel" : ""}" data-ol-role="${r.id}" ${full ? "disabled" : ""} aria-pressed="${selectedRole === r.id}">
            <span class="ol-role-imgwrap" aria-hidden="true"><span class="ol-role-char">${esc(r.char ?? "")}</span><img src="${r.img}" alt=""></span>
            <span class="ol-role-name">${esc(game.isEN() ? r.en : r.name)}</span>
            <span class="ol-role-meta">${L("起始", "Start")} ${(() => {
              /* Rich kid starts at NT$2.75M in the NT$12M game,
                 NT$3M in NT$20M — match the cash initGame deals,
                 not the catalogue's raw start. */
              const start = r.id === "rich" &&
                (room!.settings?.goal ?? 12000000) <= 12000000
                ? 2750000 : r.start;
              return game.isEN()
                ? `NT$${Math.round(start / 1000)}k`
                : `${start / 10000} 萬`;
            })()}</span>
            ${full ? `<span class="ol-role-taken">${holder ? esc(holder.name) : ""} ${L("已搶走", "taken")}</span>` : c ? `<span class="ol-role-taken">${c}/${cap}</span>` : ""}
          </button>`;
        }).join("")}
      </div>
      <div class="ol-actions">
        <button type="button" class="big-btn" id="olLockBtn" ${selectedRole && !busyAction ? "" : "disabled"}>${L("鎖定角色", "Lock Role")}</button>
        <button type="button" class="ghost-btn" id="olRandomBtn" ${busyAction ? "disabled" : ""}>${L("隨機（馬上鎖定）", "Random (locks now)")}</button>
      </div>
      <p class="opt-note">${L("先搶先贏：按「鎖定」才算搶到；隨機馬上鎖定不能反悔。選角限時 2 分鐘，未鎖定自動隨機鎖定。", "First come, first served: Lock claims it; Random locks instantly. Picking is capped at 2 min — unlocked players auto-random-lock.")}</p>`
    : "";
  const myLocked = picking && me?.locked && me.roleId
    ? `<p class="ol-locked">🔒 ${L("你已鎖定", "You locked")} <b>${esc(game.isEN() ? game.roleById(me.roleId).en : game.roleById(me.roleId).name)}</b>${room.players.every((p) => p.locked) ? L("，全員到齊！", " — everyone ready!") : L("，等其他人鎖定…", " — waiting for others…")}</p>`
    : "";
  const starting = picking && room.players.length >= 2 &&
      room.players.every((p) => p.locked)
    ? `<p class="ol-locked" role="status">⏳ ${localInitBaseVersion != null
        ? L("開局同步中：正在同步盤面，確認後自動進入遊戲…",
            "Starting: syncing the board with the room — the game opens automatically once confirmed…")
        : L("開局同步中：等房主同步盤面，確認後所有人自動進入同一局…",
            "Starting: waiting for the host to sync the board — everyone enters the same game once confirmed…")}</p>`
    : "";
  el.innerHTML = `
    <div class="panel ol-panel">
      <div class="ol-head">
        <div>
          <div class="ol-code-label">${L("房號（告訴朋友輸入這個）", "Room code — share this")}</div>
          <div class="ol-code">${esc(seatInfo.code)}</div>
          ${seatInfo.returnCode ? `<div class="ol-return-code">🔑 ${L("你的拿回碼", "Your return code")} ${returnCodeHtml()}<div class="ol-return-code-note">${L("這局進行中若跳出／重新整理，同房號＋原名＋這組碼可立即回到座位（房間結束就失效）。只用名字不行，先記下這組碼。", "If you bounce out or refresh during this game, room + original name + this code returns to your seat instantly (it expires with the room). Name alone is not enough, so note the code down.")}</div></div>` : ""}
        </div>
        <div class="ol-meta">
          <div>⏱ ${picking ? L("選角剩", "Picking") : L("大廳剩", "Lobby")} <span data-countdown>${remainingText()}</span> <span class="dim">${room.graceUsed ? L("，全員已鎖定，開局中", "— everyone locked, starting") : picking ? L("，未鎖定自動隨機", "— unlocked auto-random") : L("，未開始將解散", "— releases if not started")}</span></div>
          <div>👁 ${L("觀戰", "Spectators")} ${room.spectatorCount}</div>
          <div>${room.settings ? `${L("目標", "Goal")} ${room.settings.goal === 20000000 ? "2,000 萬 / NT$20M" : "1,200 萬 / NT$12M"}` : ""}</div>
        </div>
      </div>
      <h2>${picking ? L("搶角色（先搶先贏）", "Pick Roles — First Come") : L("大廳", "Lobby")}</h2>
      <div class="ol-players">${room.players.map(playerRow).join("") || `<p class="dim">${L("還沒有玩家加入…", "No players yet…")}</p>`}</div>
      ${roleGrid}
      ${myLocked}
      ${starting}
      <div class="ol-actions">
        <button type="button" class="ghost-btn" id="olFlowLogBtn">${flowLogOpen ? L("隱藏流程紀錄", "Hide Flow Log") : L("流程紀錄（連線／選角／開局）", "Flow Log (join / picking / start)")}</button>
      </div>
      ${flowLogOpen ? `<pre class="ol-flow-log">${esc(flowLogText || L("讀取中…", "Loading…"))}</pre>` : ""}
      ${notice ? `<p class="ol-notice" role="status">${esc(notice)}</p>` : ""}
      <div class="ol-actions">
        ${!picking && seatInfo.isHost
          ? `<button type="button" class="big-btn" id="olStartBtn" ${room.players.length >= 2 && !busyAction ? "" : "disabled"}>${L("開始對戰", "Start Battle")}${room.players.length < 2 ? L("（至少 2 人）", " (need 2+)") : ""}</button>`
          : !picking
            ? `<span class="dim">${L("等房主按「開始對戰」…", "Waiting for host to start…")}</span>`
            : seatInfo.isHost
              ? `<button type="button" class="big-btn" id="olBackBtn" ${busyAction ? "disabled" : ""}>${armTag === "back" ? L("確定返回大廳？鎖定會清除，再按一次", "Back to lobby? Locks clear — tap again") : L("← 返回大廳（可再加人）", "← Back to Lobby (add players)")}</button>`
              : `<span class="dim">${L("選角中：對戰開始前朋友都還能加入（全員鎖定後加入會重開選角時間）。", "Picking: friends can join any time before the battle starts (joining after everyone locked reopens the picking clock).")}</span>`}
        ${seatInfo.isHost ? `<button type="button" class="ghost-btn" id="olCloseBtn" ${busyAction ? "disabled" : ""}>${armTag === "close" ? L("確定解散？再按一次", "Close room? Tap again") : L("解散房間", "Close Room")}</button>` : ""}
        <button type="button" class="ghost-btn" id="olLeaveBtn" ${busyAction ? "disabled" : ""}>${armTag === "leave" ? L("確定離開？再按一次", "Leave? Tap again") : L("← 離開房間", "← Leave Room")}</button>
      </div>
    </div>`;
  el.querySelectorAll<HTMLImageElement>(".ol-role-imgwrap img").forEach((img) => {
    if (img.complete && img.naturalWidth > 0) img.classList.add("loaded");
    else img.addEventListener("load", () => img.classList.add("loaded"), { once: true });
  });
  el.querySelectorAll("[data-ol-role]").forEach((b) =>
    b.addEventListener("click", () => {
      selectedRole = (b as HTMLElement).dataset.olRole ?? null;
      renderLobby();
    }),
  );
  $("olFlowLogBtn")?.addEventListener("click", () => {
    flowLogOpen = !flowLogOpen;
    if (flowLogOpen && seatInfo) {
      flowLogText = "";
      const { code, deviceTag } = seatInfo;
      void withTimeout(
        api.listRoomFlowMarks({ code, deviceTag, limit: 60 }), 8_000,
      ).then((res) => {
        flowLogText = res.ok
          ? res.events.map((ev) => {
              const t = new Date(ev.createdAt).toLocaleTimeString(
                "zh-TW", { hour12: false });
              const who = ev.isSpectator ? "TV"
                : ev.seat != null ? `#${ev.seat + 1}${ev.isHost ? "房主" : ""}` : "-";
              return `${t} ${who} ${ev.event}` +
                `${ev.phase ? ` ${ev.phase}` : ""}` +
                `${ev.version != null ? ` v${ev.version}` : ""}` +
                `${ev.errorCode ? ` !${ev.errorCode}` : ""}` +
                `${ev.durationMs != null ? ` ${ev.durationMs}ms` : ""}`;
            }).join("\n") || L("（尚無紀錄）", "(no marks yet)")
          : L(`讀不到紀錄（${res.error ?? "unknown"}）`,
              `Could not read the log (${res.error ?? "unknown"})`);
      }).catch(() => {
        flowLogText = L("讀不到紀錄（連線失敗）", "Could not read the log (connection failed)");
      }).finally(() => {
        lobbySig = "";
        if (room && (room.phase === "lobby" || room.phase === "picking")) renderLobby();
      });
    }
    lobbySig = "";
    renderLobby();
  });
  $("olLockBtn")?.addEventListener("click", (e) => {
    if (selectedRole) void withBusy("lock", e.currentTarget as HTMLElement, () => lockRole(selectedRole!));
  });
  $("olRandomBtn")?.addEventListener("click", (e) =>
    void withBusy("lock", e.currentTarget as HTMLElement, () => lockRole("random")));
  $("olStartBtn")?.addEventListener("click", (e) => {
    if (!seatInfo) return;
    void withBusy("start", e.currentTarget as HTMLElement, async () => {
      const res = await withTimeout(api.startPicking({ code: seatInfo!.code, deviceTag: seatInfo!.deviceTag }), 12_000);
      markFlow(res.ok ? "picking_started" : "picking_start_failed", {
        errorCode: res.ok ? null : flowErrorCode(res.error ?? "start_failed"),
        throttleMs: 0,
      });
      if (!res.ok) notice = L("無法開始：至少需要 2 位玩家。", "Cannot start: need at least 2 players.");
      await pollRoom();
    });
  });
  $("olBackBtn")?.addEventListener("click", (e) => {
    if (!seatInfo || !armConfirm("back")) return;
    void withBusy("back", e.currentTarget as HTMLElement, async () => {
      try {
        const res = await withTimeout(api.backToLobby({ code: seatInfo!.code, deviceTag: seatInfo!.deviceTag }), 12_000);
        notice = res.ok
          ? L("已返回大廳，朋友可以加入了。人齊後再按「開始對戰」。", "Back in the lobby — friends can join. Start again when everyone is in.")
          : L("返回大廳失敗（對戰可能已開始）。", "Could not go back (the battle may have started).");
      } catch {
        notice = L("連線失敗，再試一次。", "Connection failed, try again.");
      }
      selectedRole = null;
      await pollRoom();
    });
  });
  $("olCloseBtn")?.addEventListener("click", (e) => {
    if (!seatInfo || !armConfirm("close")) return;
    void withBusy("close", e.currentTarget as HTMLElement, async () => {
      try {
        await withTimeout(api.closeRoom({ code: seatInfo!.code, deviceTag: seatInfo!.deviceTag }), 12_000);
      } catch { /* gone */ }
      exitToMenu(L("房間已解散。", "Room closed."));
    });
  });
  $("olLeaveBtn")?.addEventListener("click", (e) => {
    if (!armConfirm("leave")) return;
    void withBusy("leave", e.currentTarget as HTMLElement, () => leaveRoom());
  });
  wireReturnCodeReveal(el);
}

async function lockRole(roleId: string): Promise<void> {
  if (!seatInfo) return;
  try {
    const res = await withTimeout(api.lockRole({
      code: seatInfo.code,
      deviceTag: seatInfo.deviceTag,
      roleId: roleId as never,
    }), 12_000);
    markFlow(res.ok ? "role_locked" : "role_lock_failed", {
      errorCode: res.ok ? null : flowErrorCode(res.error ?? "lock_failed"),
      throttleMs: 0,
    });
    if (!res.ok) {
      notice =
        res.error === "role_taken"
          ? L("慢了一步，這個角色被搶走了，選別的！", "Too slow — that role was just taken. Pick another!")
          : L("鎖定失敗，再試一次。", "Lock failed, try again.");
    } else {
      notice = "";
      selectedRole = null;
    }
  } catch (e) {
    markFlow("role_lock_failed", {
      errorCode: flowErrorCode(e), throttleMs: 0,
    });
    notice = L("連線失敗，再試一次。", "Connection failed, try again.");
  }
  await pollRoom();
}

/* ---------- gate: who may touch what ---------- */

function applyGate(): void {
  if (!seatInfo) return;
  updateBar();
  updateTimeoutBanner();
  document.querySelectorAll("[data-countdown]").forEach((n) => {
    n.textContent = remainingText();
  });
  void maybeFinalSettle();
  /* A pending move with no result for 25s (driver vanished before
     election, month rolled over) must not lock the panel forever. */
  if (pendingMove && Date.now() - pendingMove.submittedAt > 25_000) {
    const kind = pendingMove.kind;
    pendingMove = null;
    if (kind === "special") {
      failOwnSpecial(`<b>${L("結果未回傳", "No result returned")}</b><br>` +
        L("請看最新狀態確認是否已執行。", "Check the latest state to see if it ran."));
    } else {
      feedToast(L("⚠️ 行動結果未回傳，已更新到最新狀態。",
                  "⚠️ No result returned — updated to the latest state."), "feed-sell");
    }
    game.renderGame();
    flushQueuedSubmit();
    void pollRoom(true);
  }
  /* Queue watchdog: my trade popup closed early by its OK button
     (engine handler) ends its slot at once and the next operation
     plays; a special slot whose overlay vanished without its
     callback, or any slot stuck far past 3s, is released so the
     queue — and settlement behind it — can never wedge. */
  if (eventPlaying && currentEvent) {
    const elapsed = Date.now() - currentEventStartedAt;
    if (currentEvent.ownTrade && elapsed > 400 &&
        $("tradePopup")?.classList.contains("hidden")) {
      finishCurrentEvent();
    } else if (currentEvent.type === "special" && elapsed > 400 &&
        $("actionAnim")?.classList.contains("hidden")) {
      finishCurrentEvent();
    } else if (currentEvent.type === "interact" && elapsed > 400 &&
        $("interactAnim")?.classList.contains("hidden")) {
      finishCurrentEvent();
    } else if (!currentEvent.ownTrade && currentEvent.type !== "special" &&
        currentEvent.type !== "interact" &&
        elapsed > ANIM_MS + 500) {
      finishCurrentEvent(); /* card timer throttled in background */
    } else if (elapsed > 20_000) {
      finishCurrentEvent();
    }
  }
  playNextEventAnim();
  updateQueueBadge();
  /* All-done watchdog: everyone pressed done -> settlement right
     after the queue drains, never a silent stall. Normal path
     (driver flips pendingSettle, settler settles on drain) takes
     ~1 poll + queue time; this only fires when that chain wedges:
     flag missing, queue slot blocked (open trade confirm, lost
     timer), settler silent, or my done submission lost in flight. */
  {
    const g = game.G;
    if (g && g.mode === "online" && visibleScreen() === "game" &&
        allPlayersDone(g)) {
      const slots = eventQueue.length + (eventPlaying ? 1 : 0);
      if (allDoneMonth !== g.month || !allDoneSince) {
        allDoneMonth = g.month;
        allDoneSince = Date.now();
        allDoneQueueSlots = slots;
      } else if (slots > allDoneQueueSlots) {
        /* Late operations joined the queue: restart the grace so
           their 3s slots still play out before any forcing. */
        allDoneQueueSlots = slots;
        allDoneSince = Date.now();
      }
      const waited = Date.now() - allDoneSince;
      if (waited > ALL_DONE_FORCE_MS) {
        const driverHasPending = !!room?.isDriver &&
          room.pendingMoves.some((m) => m.month === g.month);
        if (!g.pendingSettle && !driverHasPending && canMutateBattle()) {
          speculativeRestorePending = true;
          g.pendingSettle = true;
          game.renderGame();
          void publishMutatedBattle();
        }
        if (queueBusy() &&
            waited > ALL_DONE_FORCE_MS + allDoneQueueSlots * ANIM_MS + 6_000) {
          /* Queue wedged far past its slots (blocked confirm /
             lost callback): drop it and settle now. */
          clearEventQueue();
        }
        void maybeSettle();
        if ((!canSettle() || !g.moves) &&
            Date.now() - lastWatchdogPollAt > 2_000) {
          /* Settler election / secret reveal refresh. */
          lastWatchdogPollAt = Date.now();
          void pollRoom(true);
        }
      }
    } else {
      allDoneSince = 0;
      allDoneMonth = -1;
      allDoneQueueSlots = 0;
    }
    /* Lost done submission: a queued done stuck behind a pending
       move whose result never returned, or a done move in flight
       far too long — flush / resubmit (server dedupes by state:
       an already-applied done just answers already_done). */
    if (queuedSubmit && pendingMove &&
        Date.now() - pendingMove.submittedAt > 6_000) {
      pendingMove = null;
      flushQueuedSubmit();
      void pollRoom(true);
    } else if (pendingMove?.kind === "done" &&
        Date.now() - pendingMove.submittedAt > 8_000 &&
        Date.now() - doneResubmitAt > 8_000) {
      doneResubmitAt = Date.now();
      pendingMove = null;
      void submitTurnMove("done", {});
    }
  }
  if (game.G?.winner && !queueBusy() && visibleScreen() === "game" &&
      $("winAnim")?.classList.contains("hidden")) {
    showSettleOrWin("win");
  }
  const g = game.G;
  /* Only a server-confirmed battle counts as in-game: an
     unconfirmed local month 1 must never show the act-now pill. */
  const inGame = g && g.mode === "online" && visibleScreen() === "game" &&
    screenMatchesRoom();
  document.body.classList.toggle("spectator-mode", seatInfo.isSpectator);
  document.body.classList.remove("guru-secret", "not-my-turn");
  $("guruSecretBanner")?.classList.add("hidden");

  const restart = $("restartBtn");
  if (restart) restart.style.display = "none";

  /* Simultaneous-turn banner: everyone acts at once; the pill shows
     the shared month clock and how many players are done. */
  const turnBanner = $("turnBanner");
  document.body.classList.toggle("in-online-game", !!inGame);
  if (turnBanner) {
    if (!inGame || !g || g.winner) {
      turnBanner.classList.add("hidden");
    } else {
      turnBanner.classList.remove("hidden");
      const me = seatInfo.mySeat != null ? g.players[seatInfo.mySeat] : null;
      const monthRem = monthRemainingMs(g);
      const clock = monthRem != null ? `・${fmtClock(monthRem)}` : "";
      const clockEn = monthRem != null ? ` · ${fmtClock(monthRem)}` : "";
      const kind = g.pendingSettle ? "waiting"
        : seatInfo.isSpectator ? "spectator"
        : me?.done ? "waiting" : "mine";
      const text = g.pendingSettle
        ? queueBusy()
          ? L(`🎬 全員完成・操作動畫播放中（剩 ${eventQueue.length + (eventPlaying ? 1 : 0)} 個），播完進結算`,
              `🎬 All done · playing queued actions (${eventQueue.length + (eventPlaying ? 1 : 0)} left), settlement after the last`)
          : L("🌙 月底結算中…", "🌙 Settling the month…")
        : seatInfo.isSpectator
          ? L(`👁 同時行動中${clock}・已完成 ${doneCount(g)}/${g.players.length}`,
              `👁 Simultaneous${clockEn} · done ${doneCount(g)}/${g.players.length}`)
          : me?.done
            ? L(`✓ 你已完成${clock}・已完成 ${doneCount(g)}/${g.players.length}，看其他人即時動態`,
                `✓ You're done${clockEn} · done ${doneCount(g)}/${g.players.length} — watch others live`)
            : pendingMove
              ? L(`⏳ 行動送出中${clock}・已完成 ${doneCount(g)}/${g.players.length}`,
                  `⏳ Action sent${clockEn} · done ${doneCount(g)}/${g.players.length}`)
              : L(`🟢 同時行動中，現在就操作！${clock}・已完成 ${doneCount(g)}/${g.players.length}`,
                  `🟢 Act now — everyone at once!${clockEn} · done ${doneCount(g)}/${g.players.length}`);
      if (turnBanner.textContent !== text) turnBanner.textContent = text;
      turnBanner.className = `turn-banner bottom-safe-offset-4 ${kind}`;
    }
  }
  if (inGame && seatInfo.isSpectator) {
    const panel = $("actionPanel");
    panel?.querySelectorAll("button, input, select").forEach((el) => {
      (el as HTMLButtonElement).disabled = true;
    });
  }
  const nextBtn = $("nextMonthBtn") as HTMLButtonElement | null;
  if (nextBtn && g && g.mode === "online" && visibleScreen() === "settle") {
    const winner = !!g.winner;
    if (!winner && game.interactPending()) {
      nextBtn.disabled = true;
      nextBtn.textContent = L("🎴 互動卡選擇中…", "🎴 Interaction cards…");
    } else {
      /* Host (TV host included), or the elected replacement
         driver once the host is stale (closed tab): either may
         advance the month. */
      const canAdvance = canAdvanceMonth();
      nextBtn.disabled = !(canAdvance || winner);
      if (!canAdvance && !winner) {
        nextBtn.textContent = L("等房主進下個月…", "Waiting for host…");
      } else if (!winner && g) {
        nextBtn.textContent = L(`第 ${g.month + 1} 個月 →`, `Month ${g.month + 1} →`);
      }
    }
  }
  const settleLeave = $("settleLeaveBtn") as HTMLButtonElement | null;
  if (settleLeave && g && g.mode === "online" && !settleLeaveArmed) {
    settleLeave.textContent = seatInfo.isSpectator
      ? L("離開觀戰", "Leave Spectating")
      : L("離開遊戲（角色由電腦接管）", "Leave Game (CPU takes over)");
  }
  const rematch = $("rematchBtn") as HTMLButtonElement | null;
  if (rematch && g && g.mode === "online") {
    rematch.style.display = seatInfo.isHost ? "" : "none";
    if (seatInfo.isHost) rematch.textContent = L("再玩一局（重新搶角色）", "Rematch (re-pick roles)");
  }
}

/* ---------- menu injection ---------- */

function applyOnlineModeVisibility(): void {
  const panel = $("onlinePanel");
  if (!panel) return;
  panel.classList.toggle("hidden", !onlineModeSelected);
  const startBtn = $("startBtn");
  if (startBtn) startBtn.style.display = onlineModeSelected ? "none" : "";
  if (onlineModeSelected) {
    $("multiSetup")?.classList.add("hidden");
    $("cpuSetup")?.classList.add("hidden");
  }
  $("modeOnlineBtn")?.setAttribute("aria-pressed", String(onlineModeSelected));
  if (onlineModeSelected) {
    $("modeMultiBtn")?.setAttribute("aria-pressed", "false");
    $("modeCpuBtn")?.setAttribute("aria-pressed", "false");
  }
}

function nameValue(): string {
  const raw = ($("onlineName") as HTMLInputElement | null)?.value.trim() ?? "";
  if (raw.length > 12) {
    setError(L("名字最多 12 字，已自動截斷。", "Names are capped at 12 characters — truncated."), false);
  }
  return raw.slice(0, 12) || L("玩家", "Player");
}

async function createRoom(asSpectator: boolean, btn: HTMLElement | null = null): Promise<void> {
  setError("");
  const name = asSpectator
    ? (($("onlineName") as HTMLInputElement | null)?.value.trim() || L("電視大畫面", "TV Screen")).slice(0, 12)
    : nameValue();
  enteredName = name;
  const key = `${asSpectator ? "tv" : "play"}|${name}`;
  if (!pendingCreate || pendingCreate.tag !== key) {
    pendingCreate = { tag: key, deviceTag: newDeviceTag() };
  }
  const clientDeviceTag = pendingCreate.deviceTag;
  try {
    const res = await callRetry(
      () => api.createRoom({
        name,
        settings: settingsFromMenu(),
        asSpectator,
        clientDeviceTag,
      }),
      btn,
    );
    pendingCreate = null; /* definitive answer */
    if (!res.ok || !res.code || !res.deviceTag) {
      markFlow("room_create_failed", {
        code: res.code ?? "0000", deviceTag: clientDeviceTag,
        errorCode: flowErrorCode(res.error ?? "create_failed"),
        throttleMs: 0,
      });
      setError(
        res.error === "room_full"
          ? L("房間已滿（最多 25 組連線對戰），請稍後再試。", "Rooms full (max 25 online battles). Try again later.")
          : L("開房失敗，再試一次。", "Failed to create room. Try again."),
      );
      return;
    }
    enterRoom({
      code: res.code, deviceTag: res.deviceTag, returnCode: res.returnCode ?? "", name,
      mySeat: res.seat, isHost: true, isSpectator: res.isSpectator,
    });
    markFlow("room_created", { throttleMs: 0 });
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    markFlow("room_create_failed", {
      code: "0000", deviceTag: clientDeviceTag, errorCode: flowErrorCode(e),
      throttleMs: 0,
    });
    setError(detail === "timeout"
      ? L("連線逾時，房間可能已開好——再按一次「開啟股市」會回到同一間房，不會重複開房。",
          "Connection timed out — the room may already exist. Tap Create again to return to the same room.")
      : L(`開房失敗：${detail}。再按一次「開啟股市」重試。`,
          `Create failed: ${detail}. Tap Create again to retry.`));
  }
}

/* Highlight the return box and focus the code field: a returning
   player whose seat is held must be walked to the return flow,
   not left at a dead-end error. */
function promptReturnCode(): void {
  const box = $("olReturnCodeBox");
  if (box) {
    box.classList.add("ol-return-code-hot");
    box.scrollIntoView({ behavior: "smooth", block: "center" });
    window.setTimeout(() => box.classList.remove("ol-return-code-hot"), 6000);
  }
  ($("onlineReturnCode") as HTMLInputElement | null)?.focus();
}

async function joinRoom(
  asSpectator: boolean,
  returning = false,
  btn: HTMLElement | null = null,
): Promise<void> {
  setError("");
  const code = ($("onlineCode") as HTMLInputElement | null)?.value.trim() ?? "";
  if (!/^\d{4}$/.test(code)) {
    setError(L("請輸入 4 位數房號。", "Enter the 4-digit room code."));
    ($("onlineCode") as HTMLInputElement | null)?.focus();
    return;
  }
  /* returning: the Return-to-Seat tap. The server then keeps
     name_taken guidance instead of seating a suffixed duplicate;
     a plain join with a colliding name is auto-suffixed so
     duplicate default names never turn a friend away. */
  const name = nameValue();
  enteredName = name;
  /* Reuse one device tag across retries / re-taps for this
     code+name: if an earlier attempt landed but its response was
     lost, the server returns that same seat instead of name_taken. */
  const joinTag = `${code}|${name}|${asSpectator ? "tv" : "play"}`;
  if (!pendingJoin || pendingJoin.tag !== joinTag) {
    pendingJoin = { tag: joinTag, deviceTag: newDeviceTag() };
  }
  const keptTag = seatInfo && seatInfo.code === code ? seatInfo.deviceTag : pendingJoin.deviceTag;
  const returnCode =
    ($("onlineReturnCode") as HTMLInputElement | null)?.value.trim() || undefined;
  try {
    if (asSpectator) {
      const res = await callRetry(
        () => api.joinSpectator({ code, name, deviceTag: keptTag, returnCode }), btn);
      pendingJoin = null; /* definitive answer */
      if (!res.ok || !res.deviceTag) {
        markFlow("spectator_join_failed", {
          code, deviceTag: keptTag,
          errorCode: flowErrorCode(res.error ?? "join_failed"),
          throttleMs: 0,
        });
        setError(res.error === "spectator_full"
          ? L("觀戰主畫面已有一台（每局最多 7 台裝置）。若那台就是你跳出／重新整理前的畫面，用原本名字按「拿回觀戰畫面」：填拿回碼立即回來（只用名字拿不回畫面）。",
              "Spectator screen taken (7 devices max). If that was your screen, tap Return to Screen with the original name and your return code (name alone never transfers the screen).")
          : L(`找不到房號 ${code} 的房間。請確認開房和加入用的是同一個遊戲頁面，且大廳還沒超過 15 分鐘。`,
              `Room ${code} not found. Make sure host and joiner opened the exact same game page, and the lobby is under 15 minutes old.`));
        if (res.error === "spectator_full") promptReturnCode();
        return;
      }
      enterRoom({ code, deviceTag: res.deviceTag, returnCode: res.returnCode ?? "", name, mySeat: null, isHost: false, isSpectator: true });
      markFlow("spectator_joined", { throttleMs: 0 });
    } else {
      const res = await callRetry(
        () => api.joinRoom({ code, name, deviceTag: keptTag, returnCode, returning }), btn);
      pendingJoin = null; /* definitive answer */
      if (!res.ok || !res.deviceTag) {
        markFlow(returning ? "return_failed" : "join_failed", {
          code, deviceTag: keptTag,
          errorCode: flowErrorCode(res.error ?? "join_failed"),
          throttleMs: 0,
        });
        setError(
          res.error === "already_started"
            ? L("這局已經開始了，只能觀戰加入。若你是跳出／重新整理回來，用原本名字按「拿回座位」：填拿回碼立即回來；沒有拿回碼就拿不回座位（只用名字不行）。", "Game already started — join as spectator. If you bounced out/refreshed, tap Return to Seat with your original name and return code; without the code the seat cannot be returned to.")
            : res.error === "name_taken"
              ? L("這個名字在房間裡已被使用且還在線。若這就是你的座位，填拿回碼按「拿回座位」立即回來（只用名字拿不回座位）；不是你的話換一個名字。",
                  "That name is taken and still online. If it is your seat, Return to Seat with your return code for an instant return (name alone never transfers a seat); otherwise pick another name.")
              : res.error === "room_full_players"
              ? L("房間已滿（每局最多 7 台裝置：6 位玩家＋1 台主畫面）。", "Room is full (7 devices max: 6 players + 1 main screen).")
              : L(`找不到房號 ${code} 的房間。請確認開房和加入用的是同一個遊戲頁面，且大廳還沒超過 15 分鐘。`,
                  `Room ${code} not found. Make sure host and joiner opened the exact same game page, and the lobby is under 15 minutes old.`),
        );
        if (res.error === "already_started" || res.error === "name_taken") promptReturnCode();
        return;
      }
      enterRoom({
        code, deviceTag: res.deviceTag, returnCode: res.returnCode ?? "",
        name: res.name ?? name,
        mySeat: res.seat, isHost: res.isHost, isSpectator: false,
      });
      markFlow("joined", { throttleMs: 0 });
      if (res.name && res.name !== name) {
        feedToast(L(`名字「${name}」已被使用，你已改名為「${res.name}」加入。`,
                    `Name "${name}" was taken — you joined as "${res.name}".`));
      }
    }
  } catch (e) {
    /* Keep pendingJoin: a re-tap reuses the device tag and lands on the
       same seat even if the timed-out attempt actually joined. */
    const detail = e instanceof Error ? e.message : String(e);
    markFlow(asSpectator ? "spectator_join_failed"
        : returning ? "return_failed" : "join_failed", {
      code, deviceTag: keptTag, errorCode: flowErrorCode(e),
      throttleMs: 0,
    });
    setError(detail === "timeout"
      ? L("連線逾時，還沒進去——再按一次「加入股市」即可，不會重複佔座位。",
          "Connection timed out — tap Join again; you will not take a second seat.")
      : L(`加入失敗：${detail}。再按一次「加入股市」重試，不會重複佔座位。`,
          `Join failed: ${detail}. Tap Join again to retry; you will not take a second seat.`));
  }
}


export function initOnline(bridge: GameBridge, roleImgs: Record<string, string>): void {
  game = bridge;
  for (const r of game.ROLES) {
    const img = roleImgs[r.id];
    if (img) r.img = img;
  }
  if (roleImgs["expo-poster"]) game.setExpoPosterImg(roleImgs["expo-poster"]);
  if (roleImgs["travel-expo"]) game.setTravelPosterImg(roleImgs["travel-expo"]);
  const eventImgs: Record<string, string> = {};
  for (const [k, v] of Object.entries(roleImgs))
    if (k.startsWith("event-")) eventImgs[k.slice(6)] = v;
  game.setEventImgs(eventImgs);
  document.querySelectorAll("img[data-role-img]").forEach((img) => {
    const mapped = roleImgs[img.getAttribute("data-role-img") ?? ""];
    if (mapped) img.setAttribute("src", mapped);
  });

  /* Third mode button + online panel in the setup screen. */
  const modeRow = document.querySelector(".mode-row");
  if (modeRow && !$("modeOnlineBtn")) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "mode-btn";
    btn.id = "modeOnlineBtn";
    btn.setAttribute("aria-pressed", "false");
    btn.innerHTML = `
      <span class="m-badge">ONLINE</span>
      <span class="m-name"><span class="zh-only">連線對戰</span><span class="en-only">Online Battle</span></span>
      <span class="m-desc"><span class="zh-only">開房號，各自用手機同時行動；電視可觀戰</span><span class="en-only">Room code, act at once on own phones; TV can spectate</span></span>`;
    modeRow.appendChild(btn);
    (modeRow as HTMLElement).style.gridTemplateColumns = "";
    btn.addEventListener("click", () => {
      onlineModeSelected = true;
      applyOnlineModeVisibility();
    });
    $("modeMultiBtn")?.addEventListener("click", () => {
      onlineModeSelected = false;
      applyOnlineModeVisibility();
    });
    $("modeCpuBtn")?.addEventListener("click", () => {
      onlineModeSelected = false;
      applyOnlineModeVisibility();
    });
  }
  const multiSetup = $("multiSetup");
  if (multiSetup && !$("onlinePanel")) {
    const panel = document.createElement("div");
    panel.id = "onlinePanel";
    panel.className = "hidden";
    panel.innerHTML = `
      <div class="ol-return-box hidden" id="olReturnBox">
        <div class="ol-return-label" id="olReturnLabel"></div>
        <button type="button" class="big-btn" id="olReturnBtn"></button>
      </div>
      <div class="name-grid" style="grid-template-columns:minmax(160px,320px);margin-top:14px">
        <div><label for="onlineName"><span class="zh-only">你的名字</span><span class="en-only">Your Name</span></label>
        <input id="onlineName" maxlength="12" value="${esc(enteredName)}" placeholder="${L("例如玩家1", "e.g. Player 1")}">
        <div class="dim" id="onlineNameHint" style="font-size:.82rem;margin-top:3px"><span class="zh-only">最多 12 字；同名會自動加序號加入</span><span class="en-only">Max 12 characters; duplicate names get a number suffix</span></div></div>
      </div>
      <div class="ol-menu-actions">
        <button type="button" class="big-btn" id="olCreateBtn"><span class="zh-only">開啟股市（我參戰）</span><span class="en-only">Open Market (I Play)</span></button>
        <button type="button" class="ghost-btn" id="olCreateTvBtn"><span class="zh-only">開啟股市（電視觀戰大畫面）</span><span class="en-only">Open Market (TV Spectator)</span></button>
      </div>
      <p class="opt-note"><span class="zh-only">開房後把 4 位數房號告訴朋友。目標／配息／融資用下方設定。最多 25 組連線對戰，每局最多 7 台裝置（6 位玩家＋1 台主畫面／觀戰）；每月全員同時行動、限時 2 分鐘：大家的交易與特殊行動會排隊依序播放，每個播滿 3 秒再播下一個，不會重疊；少年股神交易與情報保密（別人的畫面不會播）、特殊行動公開。全員完成（按完成不能反悔；特殊行動執行後自動完成）或時間到後，等最後一個操作播完就進當月結算；逾時未完成自動買高股息 ETF（現金 10%）。大廳限時 15 分鐘、選角 2 分鐘（未鎖定自動隨機）、對戰 2 小時（前 1 分鐘提醒，最後 10 秒直接結算），大廳與選角不算進對戰時間。所有人都離開、或 10 分鐘沒有任何人觸控操作，房間也會自動釋放（釋放前 1 分鐘會提醒，點一下畫面就保留）。</span><span class="en-only">Share the 4-digit code. Goal/dividend/margin from settings below. Max 25 rooms, 7 devices per battle (6 players + 1 main/spectator screen); Every month everyone acts at once, 2-minute clock: everyone's trades and specials queue up and play one at a time, a full 3 seconds each, never overlapping; guru trades/intel stay secret (never shown on others' screens), guru specials are public. When everyone is done (Done cannot be undone; a special auto-completes) or time is up, settlement follows right after the last queued action finishes; unfinished players auto-buy dividend ETF (10% cash). Lobby 15 min, picking 2 min (auto-random), battle 2 hours (warned at 1 min, final settlement at 10s) — lobby/picking don't count toward the battle. The room also auto-releases when everyone leaves or nobody touches any device for 10 minutes (warned 1 minute ahead; a tap keeps it).</span></p>
      <div class="ol-join-row">
        <div><label for="onlineCode"><span class="zh-only">房號</span><span class="en-only">Room Code</span></label>
        <input id="onlineCode" inputmode="numeric" maxlength="4" placeholder="5269" aria-label="${L("4 位數房號", "4-digit room code")}"></div>
        <button type="button" class="big-btn" id="olJoinBtn"><span class="zh-only">加入股市</span><span class="en-only">Join Battle</span></button>
        <button type="button" class="ghost-btn" id="olSpectateBtn"><span class="zh-only">觀戰</span><span class="en-only">Spectate</span></button>
      </div>
      <p class="ol-error" id="onlineError" role="alert"></p>
      <div class="ol-return-code-box" id="olReturnCodeBox">
        <div class="ol-return-code-title"><span class="zh-only">🔄 重新整理／斷線後拿回座位</span><span class="en-only">🔄 Return to your seat after refresh / disconnect</span></div>
        <p class="opt-note"><span class="zh-only">不用重開房：上面填<b>原本的名字</b>＋<b>原本的房號</b>，按「拿回座位」就回到原本位置（觀戰主畫面按「拿回觀戰畫面」）。填<b>拿回碼</b>可立即回來；<b>只用名字拿不回座位</b>，進房後先記下你的拿回碼（房間結束就失效）。</span><span class="en-only">No need to restart: enter your <b>original name</b> + <b>room code</b> above, then tap Return to Seat (or Return to Screen for the TV). With your <b>return code</b> below it is instant; <b>name alone never transfers a seat</b>, so note your code down when you join (it expires with the room).</span></p>
        <div class="ol-join-row" style="margin-top:6px">
          <div><label for="onlineReturnCode"><span class="zh-only">你的拿回碼（拿回座位必填）</span><span class="en-only">Return code (required to return)</span></label>
          <input id="onlineReturnCode" maxlength="16" placeholder="ABCD2345" autocomplete="off" aria-label="${L("拿回碼（拿回座位必填）", "Return code (required to return)")}"></div>
          <button type="button" class="big-btn" id="olReturnSeatBtn"><span class="zh-only">拿回座位</span><span class="en-only">Return to Seat</span></button>
          <button type="button" class="ghost-btn" id="olReturnScreenBtn"><span class="zh-only">拿回觀戰畫面</span><span class="en-only">Return to Screen</span></button>
        </div>
      </div>`;
    multiSetup.parentElement?.insertBefore(panel, multiSetup);
    $("olReturnBtn")?.addEventListener("click", (e) =>
      void withBusy("return", e.currentTarget as HTMLElement, () => returnToRoom()));
    $("olCreateBtn")?.addEventListener("click", (e) =>
      void withBusy("create", e.currentTarget as HTMLElement, () => createRoom(false, e.currentTarget as HTMLElement)));
    $("olCreateTvBtn")?.addEventListener("click", (e) =>
      void withBusy("create", e.currentTarget as HTMLElement, () => createRoom(true, e.currentTarget as HTMLElement)));
    $("olJoinBtn")?.addEventListener("click", (e) =>
      void withBusy("join", e.currentTarget as HTMLElement, () => joinRoom(false, false, e.currentTarget as HTMLElement)));
    $("olSpectateBtn")?.addEventListener("click", (e) =>
      void withBusy("join", e.currentTarget as HTMLElement, () => joinRoom(true, false, e.currentTarget as HTMLElement)));
    $("olReturnSeatBtn")?.addEventListener("click", (e) =>
      void withBusy("join", e.currentTarget as HTMLElement, () => joinRoom(false, true, e.currentTarget as HTMLElement)));
    $("olReturnScreenBtn")?.addEventListener("click", (e) =>
      void withBusy("join", e.currentTarget as HTMLElement, () => joinRoom(true, true, e.currentTarget as HTMLElement)));
    /* Room code is digits only; strip letters as they are typed. */
    $("onlineCode")?.addEventListener("input", (e) => {
      const el = e.target as HTMLInputElement;
      el.value = el.value.replace(/\D/g, "").slice(0, 4);
    });
    $("onlineName")?.addEventListener("input", (e) => {
      const el = e.target as HTMLInputElement;
      const hint = $("onlineNameHint");
      if (hint) {
        hint.textContent = el.value.length >= 12
          ? L("已達 12 字上限", "12-character limit reached")
          : L("最多 12 字；同名會自動加序號加入", "Max 12 characters; duplicate names get a number suffix");
      }
    });
  }

  /* Online bar + lobby section + guru secrecy banner. */
  if (!$("onlineBar")) {
    const bar = document.createElement("div");
    bar.id = "onlineBar";
    bar.className = "online-bar hidden";
    document.querySelector(".lang-bar")?.after(bar);
  }
  if (!$("timeoutBanner")) {
    const banner = document.createElement("div");
    banner.id = "timeoutBanner";
    banner.className = "timeout-banner hidden";
    banner.setAttribute("role", "alert");
    $("onlineBar")?.after(banner);
  }
  if (!$("screen-online")) {
    const section = document.createElement("section");
    section.id = "screen-online";
    section.className = "hidden";
    $("screen-setup")?.after(section);
  }
  if (!$("turnBanner")) {
    const banner = document.createElement("div");
    banner.id = "turnBanner";
    banner.className = "turn-banner bottom-safe-offset-4 hidden";
    banner.setAttribute("role", "status");
    banner.setAttribute("aria-live", "polite");
    document.body.appendChild(banner);
  }
  if (!$("guruSecretBanner")) {
    const banner = document.createElement("div");
    banner.id = "guruSecretBanner";
    banner.className = "guru-secret-banner hidden";
    banner.innerHTML = `🙈 <span class="zh-only">少年股神買賣與情報保密，特殊行動公開</span><span class="en-only">Guru trades & intel secret, special action public</span>`;
    $("orderBar")?.after(banner);
  }

  /* Rematch / back-to-menu interception in online mode. */
  document.addEventListener(
    "click",
    (e) => {
      if (!seatInfo || game.G?.mode !== "online") return;
      const target = e.target as HTMLElement;
      if (target.id === "rematchBtn" && seatInfo.isHost) {
        e.preventDefault();
        e.stopPropagation();
        void (async () => {
          const res = await withTimeout(api.resetRoom({ code: seatInfo!.code, deviceTag: seatInfo!.deviceTag }), 12_000);
          if (res.ok) game.G = null;
          void pollRoom(true);
        })();
      } else if (target.id === "backSetupBtn") {
        e.preventDefault();
        e.stopPropagation();
        void leaveRoom();
      }
    },
    true,
  );

  const w = window as unknown as Record<string, unknown>;
  /* Engine intel gate: guru intel renders only when this returns the
     guru's seat. Spectator/TV main screen returns null -> never. */
  w.__onlineMySeat = () => seatInfo?.mySeat ?? null;
  w.__onlineCanSettle = () => canSettle();
  w.__onlineLeaveGame = () => {
    if (!seatInfo) { exitToMenu(); return; }
    const btn = $("settleLeaveBtn");
    if (!settleLeaveArmed) {
      settleLeaveArmed = true;
      if (btn) {
        btn.textContent = seatInfo.isSpectator
          ? L("確定離開觀戰？再按一次", "Leave spectating? Tap again")
          : L("確定離開？角色交給電腦，再按一次", "Leave? CPU takes over — tap again");
      }
      window.clearTimeout(settleLeaveTimer);
      settleLeaveTimer = window.setTimeout(() => { settleLeaveArmed = false; }, 3500);
      return;
    }
    window.clearTimeout(settleLeaveTimer);
    settleLeaveArmed = false;
    void leaveRoom();
  };
  w.__onlineCanAdvanceMonth = () => canAdvanceMonth() && canMutateBattle();
  w.__onlineAfterMonth = () => {
    precomputeGuruIntel();
    if (canAdvanceMonth()) hostMonthStartPending = true;
    /* Month 1 init records through the idempotent init path;
       every later month start is a mutated board and publishes
       only through the wrapper (restore on failure). */
    if (localInitBaseVersion != null) void sendBattleUpdate(true);
    else void publishMutatedBattle();
  };
  /* Simultaneous-turn submission hooks used by the engine panel. */
  w.__onlinePending = () => pendingMove != null;
  w.__onlineSubmitTrade = (side: string, amount: number, opts: { code?: string; all?: boolean }) =>
    submitTrade(side, amount, opts ?? {});
  w.__onlineSubmitSpecial = (actionId: string) => submitSpecial(actionId);
  w.__onlineSubmitDone = () => submitDone();
  w.__onlineSubmitInteract = (targetSeat: number | null) =>
    submitInteract(targetSeat);

  /* After a refresh, rejoin with the same room code + name +
     personal return code to return to the seat. */

  /* Human-touch tracking for the idle watchdog: real input only.
     Passive listeners, no requests — the age rides the 1s poll. */
  const noteHumanTouch = () => { lastHumanTouchAt = Date.now(); };
  window.addEventListener("pointerdown", noteHumanTouch, { passive: true });
  window.addEventListener("keydown", noteHumanTouch, { passive: true });
  window.addEventListener("wheel", noteHumanTouch, { passive: true });

  window.setInterval(() => void pollRoom(), 1000);
  /* The 700ms tick only retries an unconfirmed month-1 init
     record. It never publishes a mutated board (that would land
     without applied move ids after a failed save + failed
     recovery poll); mutated boards publish via the wrapper. */
  window.setInterval(() => {
    if (localInitBaseVersion != null) void sendBattleUpdate();
  }, 700);
  window.setInterval(applyGate, 400);
  /* Background tabs throttle timers; on return, refreshRoom the clock and
     room state immediately instead of showing a frozen countdown. */
  const refreshRoom = () => {
    if (document.visibilityState === "hidden") return;
    /* Foreground line up, in order: first fetch and show the
       room battle (a guest returning must leave the
       role-pick screen at once if the battle started while its
       timers were throttled; a mismatched local copy is replaced,
       never recorded over the shared state), then retry a wedged
       init/month-start record only if the local battle is still
       the caught up one. */
    void (async () => {
      await pollRoom(true);
      if (localInitBaseVersion != null) await sendBattleUpdate(true);
      updateBar();
      updateTimeoutBanner();
      document.querySelectorAll("[data-countdown]").forEach((n) => {
        n.textContent = remainingText();
      });
    })();
  };
  document.addEventListener("visibilitychange", refreshRoom);
  window.addEventListener("focus", refreshRoom);
  window.addEventListener("pageshow", refreshRoom);
}
