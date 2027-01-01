/* Typed shared-battle state for online rooms.
 *
 * The driver device records named battle fields only. Every field
 * is validated here, display text is sanitized against a strict
 * allowlist, and the fields are split across the room_battle* tables in
 * schema.ts — one typed column per field, child rows grouped by
 * (room_code, state_version). rooms.version names the one complete
 * battle version readers may see: a record writes the next
 * version's rows first (invisible), then switches rooms.version in
 * the same batch that marks applied turn moves, so no reader ever
 * sees a version number pointing at partial rows. */
import { z, type Ctx, type SpaceDb } from "@hatch/space-sdk";
import { and, asc, eq, lt, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import * as schema from "./schema";

export const ROLE_IDS = [
  "engineer", "civil", "rich", "guru", "chicken",
  "influencer-busty", "influencer-dance",
] as const;
export const STOCK_CODES = [
  "2330", "2327", "6547", "2313", "7723",
  "2603", "2881", "00988",
] as const;
export const CLASSIC_IDS = [
  "tw1990", "asia1997", "dotcom2000", "sars2003", "gfc2008",
  "euro2011", "china2015", "trade2018", "covid2020", "ship2022",
  "rate2022", "ai2023", "yageo2018", "yageoCrash2018", "tsmc2800",
] as const;
/* Regular headlines are news-0..news-33 in catalogue order; classic
   headlines and the Yageo follow-up carry their catalogue ids. */
const NEWS_ID_SET = new Set<string>([
  ...Array.from({ length: 34 }, (_, i) => `news-${i}`),
  ...CLASSIC_IDS,
]);

const money = z.number().finite().min(-10_000_000_000).max(10_000_000_000);
const nonNegMoney = z.number().finite().min(0).max(10_000_000_000);
const price = z.number().finite().min(0).max(10_000_000);
const pct = z.number().finite().min(-1000).max(1000);
const count = z.number().int().min(0).max(100_000);
const seat = z.number().int().min(0).max(5);
const month = z.number().int().min(0).max(99);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
/* Short game display lines only (a result sentence, a log line):
   hard-truncated at the cap so a room row can never carry more
   than a sentence or two of text. */
const displayText = (max: number) =>
  z.string().transform((v) => v.slice(0, max));
const stockCode = z.enum(STOCK_CODES);
const roleId = z.enum(ROLE_IDS);

const positionSchema = z.object({
  side: z.enum(["long", "short"]),
  stockCode,
  shares: z.number().finite().min(0).max(1_000_000_000),
  avgPrice: price,
});

const battlePlayerSchema = z.object({
  seat,
  name: z.string().min(1).max(24),
  color,
  roleId,
  isCpu: z.boolean(),
  cashNtd: money,
  buys: count.default(0),
  sells: count.default(0),
  traded: z.boolean().default(false),
  specialUsed: z.boolean().default(false),
  specialResultText: displayText(1600).nullable().default(null),
  done: z.boolean().default(false),
  salaryUpNtd: money.default(0),
  shopIncomeNtd: money.default(0),
  heat: count.default(0),
  suspendedMonths: count.default(0),
  dadAsks: count.default(0),
  branches: count.default(0),
  stores: count.default(0),
  jobHops: count.default(0),
  courses: count.default(0),
  luckMonths: count.default(0),
  babies: count.default(0),
  babyDueMonths: z.array(month).max(4).default([]),
  intel: z.object({
    stockCode,
    direction: z.enum(["漲", "跌", "盤整"]),
  }).nullable().default(null),
  tenderCooldownMonths: count.default(0),
  career: z.enum(["tw", "foreign", "tw2"]).default("tw"),
  foreignMonths: count.default(0),
  leetcodeCooldownMonths: count.default(0),
  twBaseSalaryWan: z.number().finite().min(0).max(1000).default(0),
  leetcodeTries: count.default(0),
  contestCooldownMonths: count.default(0),
  contestChampion: z.boolean().default(false),
  blackCooldownMonths: count.default(0),
  defendCooldownMonths: count.default(0),
  blackHit: z.object({
    stockCode,
    month,
    byName: z.string().min(1).max(24),
  }).nullable().default(null),
  onlyfansBanned: z.boolean().default(false),
  onlyfansUses: count.default(0),
  onlyfansActive: z.boolean().default(false),
  onlyfansResumeMonth: month.default(0),
  dateUses: count.default(0),
  subscriptionUses: count.default(0),
  lastSexMonth: month.nullable().default(null),
  married: z.boolean().default(false),
  spouseAllowanceNtd: money.default(0),
  civilPromotions: z.number().int().min(0).max(3).default(0),
  talismanMonth: month.default(0),
  expoShieldUntilMonth: month.default(0),
  corruptThisMonth: z.boolean().default(false),
  stats: z.object({
    trades: count,
    specials: count,
    corrupt: count,
    shorts: count,
  }).default({ trades: 0, specials: 0, corrupt: 0, shorts: 0 }),
  monthStart: z.object({
    cashNtd: money,
    holdValueNtd: money,
    shortValueNtd: money,
    netWorthNtd: money,
  }).nullable().default(null),
  bankruptCount: count.default(0),
  positions: z.array(positionSchema).max(18).default([]),
});

const battleStockSchema = z.object({
  stockCode,
  price,
  trendPct: pct.default(0),
  lastMovePct: pct.nullable().default(null),
  /* Null = no chip pool (ETFs): the engine's infinite float. */
  floatShares: z.number().finite().min(0).max(1_000_000_000_000).nullable().default(null),
  monthStartPrice: price,
  firstBuyPrice: price.nullable().default(null),
  firstSellPrice: price.nullable().default(null),
  maxBuyPrice: price.nullable().default(null),
  minSellPrice: price.nullable().default(null),
  historyPrices: z.array(price).max(64).default([]),
});

const battleEventSchema = z.object({
  eventTag: z.string().regex(/^[A-Za-z0-9-]{1,64}$/),
  occurredAt: z.number().int().min(0).max(4_102_444_800_000),
  type: z.enum(["trade", "special", "done", "undone", "timeout", "rejected", "interact"]),
  seat,
  moveId: z.number().int().positive().nullable(),
  ok: z.boolean().nullable(),
  side: z.enum(["buy", "sell", "short", "cover"]).nullable(),
  stockCode: stockCode.nullable(),
  stockName: z.string().max(24).nullable(),
  stockNameEn: z.string().max(40).nullable(),
  amountNtd: money.nullable(),
  actualNtd: money.nullable(),
  shares: z.number().finite().min(0).max(1_000_000_000).nullable(),
  execPrice: price.nullable(),
  impactPct: pct.nullable(),
  profitNtd: money.nullable(),
  cashNtd: money.nullable(),
  buysLeft: count.nullable(),
  sellsLeft: count.nullable(),
  reasonText: displayText(1600).nullable(),
  actionId: z.string().regex(/^[a-z0-9-]{1,32}$/).nullable(),
  actionName: z.string().max(40).nullable(),
  actionNameEn: z.string().max(60).nullable(),
  resultText: displayText(1600).nullable(),
  bought: z.boolean().nullable(),
  cpu: z.boolean().nullable(),
  moveKind: z.enum(["trade", "special", "done", "undone", "interact"]).nullable(),
  targetSeat: seat.nullable(),
});

/* Tolerant on input: a phone still running a cached older client
   must not have its whole battle record rejected (the room then
   sits in picking with one device in a local month 1 and everyone
   else locked out). Unknown fields are stripped, fields added in
   later versions default to their zero value; only named typed
   fields below are ever stored. */
export const battleSchema = z.object({
  screen: z.enum(["game", "settle", "win"]),
  month: z.number().int().min(1).max(99),
  turnSeat: seat.default(0),
  winnerSeat: seat.nullable().default(null),
  winMonth: month.nullable().default(null),
  pendingSettle: z.boolean().default(false),
  timeoutFinal: z.boolean().default(false),
  finalSettled: z.boolean().default(false),
  settledMonth: month.nullable().default(null),
  newsId: z.string().max(32),
  /* Secret fields are nullable so a redacted reader (and a driver
     who never received them) records null; the server preserves
     the stored secret for the same month instead of losing it. */
  pendingNewsId: z.string().max(32).nullable().default(null),
  newsTrue: z.boolean().nullable().default(null),
  newsCounted: z.boolean().default(false),
  newsTrueCount: count.default(0),
  newsTotal: count.default(0),
  usedClassicIds: z.array(z.enum(CLASSIC_IDS)).max(CLASSIC_IDS.length).default([]),
  marketTrendPct: pct.default(0),
  marketBasePct: pct.default(0),
  marketMovePct: pct.nullable().default(null),
  marketLastMovePct: pct.nullable().default(null),
  restMovePct: pct.nullable().default(null),
  restLastMovePct: pct.nullable().default(null),
  tsmcWeight: z.number().finite().min(0).max(1).default(0.5),
  tsmcLastMovePct: pct.nullable().default(null),
  monthDeadlineAt: z.number().int().min(0).max(4_102_444_800_000).nullable().default(null),
  tradeMessage: displayText(800).default(""),
  tradeMessageSeat: seat.nullable().default(null),
  plannedMoves: z.array(z.object({
    stockCode,
    movePct: pct,
  })).max(STOCK_CODES.length).nullable().default(null),
  moveAdjustments: z.array(z.object({
    stockCode,
    adjustmentPct: pct,
  })).max(STOCK_CODES.length).default([]),
  orderSeats: z.array(seat).max(6).default([]),
  players: z.array(battlePlayerSchema).min(2).max(6),
  stocks: z.array(battleStockSchema).length(STOCK_CODES.length),
  logLines: z.array(z.object({
    guruSecret: z.boolean(),
    text: displayText(800),
  })).max(40).default([]),
  events: z.array(battleEventSchema).max(40).default([]),
  guruFrozen: z.array(z.object({
    seat,
    cashNtd: money,
    positions: z.array(positionSchema).max(18),
  })).max(2).default([]),
  netWorthHistory: z.array(z.object({
    month,
    valuesNtd: z.array(money).min(2).max(6),
  })).max(40).default([]),
  settle: z.object({
    moves: z.array(z.object({
      stockCode,
      movePct: pct,
      previousPrice: price,
    })).max(STOCK_CODES.length),
    cards: z.array(z.object({
      seat,
      lines: z.array(z.object({
        labelText: displayText(1600),
        amountNtd: money.nullable(),
      })).max(40),
    })).max(6),
  }).nullable().default(null),
  /* Interaction-card phase at this settlement (null outside the
     draw months / under 4 players). deadlineAt is stamped by the
     server on first record, like the month clock. */
  interact: z.object({
    month: z.number().int().min(1).max(99),
    deadlineAt: z.number().int().min(0).max(4_102_444_800_000).nullable(),
    draws: z.array(z.object({
      seat,
      card: z.enum(["talisman", "expo", "expo-travel"]),
      resolved: z.boolean(),
      targetSeat: seat.nullable(),
    })).min(1).max(3),
  }).nullable().default(null),
  /* OnlyFans reveals for this month's settlement animation.
     Nullable like plannedMoves: redacted readers record null and
     the server preserves the stored reveals for the same month. */
  onlyfansReveals: z.array(z.object({
    seat,
    month: z.number().int().min(1).max(99),
    text: displayText(1600),
  })).max(3).nullable().default(null),
  bankruptcies: z.array(z.object({
    seat,
    name: z.string().min(1).max(24),
    color,
    roleId,
    isCpu: z.boolean(),
    netWorthNtd: money,
    longValueNtd: nonNegMoney,
    shortValueNtd: nonNegMoney,
    cashBeforeNtd: money,
  })).max(6).default([]),
});
export type Battle = z.infer<typeof battleSchema>;
export type BattleSummary = typeof schema.roomBattle.$inferSelect;

/* Compact month-1 battle for the init record only. The full battle
   payload carries ~50 fields per player, almost all zero/default
   at the open, plus long float reprs — under six polling devices
   on the public link that record kept failing fast (~900ms,
   init_send_failed repeated, room stuck picking v0) while the
   same record landed in the sandbox. Init therefore sends only
   the fields that differ from a fresh month 1 (news, planned
   moves, opening prices/history, starting cash, guru intel and
   frozen book, opening log) and the server expands it through
   battleSchema defaults into the identical full battle. Every
   field is still a named typed field; nothing is packed. */
export const initBattleSchema = z.object({
  newsId: z.string().max(32),
  pendingNewsId: z.string().max(32).nullable().default(null),
  newsTrue: z.boolean().nullable().default(null),
  marketTrendPct: pct.default(0),
  marketBasePct: pct.default(0),
  marketMovePct: pct.nullable().default(null),
  restMovePct: pct.nullable().default(null),
  tsmcWeight: z.number().finite().min(0).max(1).default(0.5),
  plannedMoves: z.array(z.object({
    stockCode,
    movePct: pct,
  })).max(STOCK_CODES.length).nullable().default(null),
  orderSeats: z.array(seat).max(6).default([]),
  players: z.array(z.object({
    seat,
    name: z.string().min(1).max(24),
    color,
    roleId,
    cashNtd: money,
    intel: z.object({
      stockCode,
      direction: z.enum(["漲", "跌", "盤整"]),
    }).nullable().default(null),
    monthStart: z.object({
      cashNtd: money,
      holdValueNtd: money,
      shortValueNtd: money,
      netWorthNtd: money,
    }).nullable().default(null),
  })).min(2).max(6),
  stocks: z.array(z.object({
    stockCode,
    price,
    trendPct: pct.default(0),
    lastMovePct: pct.nullable().default(null),
    floatShares: z.number().finite().min(0).max(1_000_000_000_000).nullable().default(null),
    historyPrices: z.array(price).max(16).default([]),
  })).length(STOCK_CODES.length),
  guruFrozen: z.array(z.object({
    seat,
    cashNtd: money,
  })).max(2).default([]),
  netWorthHistory: z.array(z.object({
    month,
    valuesNtd: z.array(money).min(2).max(6),
  })).max(2).default([]),
  logLines: z.array(z.object({
    guruSecret: z.boolean(),
    text: displayText(800),
  })).max(8).default([]),
});
export type InitBattle = z.infer<typeof initBattleSchema>;

/** Expand a compact month-1 battle into the full typed battle
 *  (screen game, month 1, every other field at its fresh-game
 *  default), or null when it is not a real opening battle. */
export function expandInitBattle(input: InitBattle): Battle | null {
  try {
    const parsed = battleSchema.parse({
      screen: "game",
      month: 1,
      newsId: input.newsId,
      pendingNewsId: input.pendingNewsId,
      newsTrue: input.newsTrue,
      marketTrendPct: input.marketTrendPct,
      marketBasePct: input.marketBasePct,
      marketMovePct: input.marketMovePct,
      restMovePct: input.restMovePct,
      tsmcWeight: input.tsmcWeight,
      plannedMoves: input.plannedMoves,
      orderSeats: input.orderSeats,
      players: input.players.map((p) => ({ ...p, isCpu: false })),
      stocks: input.stocks.map((s) => ({ ...s, monthStartPrice: s.price })),
      guruFrozen: input.guruFrozen.map((f) => ({ ...f, positions: [] })),
      netWorthHistory: input.netWorthHistory,
      logLines: input.logLines,
      onlyfansReveals: [],
    });
    return sanitizeBattle(parsed);
  } catch {
    return null;
  }
}

/* Display text other devices render: strict allowlist (b/i/br and
   class-only span), applied to every text field that can carry it
   before writing and again on the way out via sanitizeBattle. */
export function sanitizeDisplayText(html: string): string {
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

/** Validate + normalize a recorded battle. Returns null when the
 *  shape is not a real battle (unknown news, missing/duplicate
 *  stocks or seats, history width mismatch). */
export function sanitizeBattle(input: Battle): Battle | null {
  if (!NEWS_ID_SET.has(input.newsId)) return null;
  if (input.pendingNewsId != null && !NEWS_ID_SET.has(input.pendingNewsId)) {
    return null;
  }
  const players = [...input.players].sort((a, b) => a.seat - b.seat);
  if (players.some((p, i) => p.seat !== i)) return null;
  const stockOrder = new Map(STOCK_CODES.map((c, i) => [c, i]));
  const stocks = [...input.stocks].sort(
    (a, b) => (stockOrder.get(a.stockCode) ?? 99) - (stockOrder.get(b.stockCode) ?? 99),
  );
  if (stocks.some((s, i) => s.stockCode !== STOCK_CODES[i])) return null;
  const dedupePositions = (positions: Battle["players"][number]["positions"]) => {
    const seen = new Set<string>();
    return positions.filter((pos) => {
      const tag = `${pos.side}:${pos.stockCode}`;
      if (seen.has(tag) || pos.shares <= 0) return false;
      seen.add(tag);
      return true;
    });
  };
  const orderSeats =
    input.orderSeats.length === players.length &&
    new Set(input.orderSeats).size === players.length &&
    input.orderSeats.every((s) => s < players.length)
      ? input.orderSeats
      : players.map((p) => p.seat);
  return {
    ...input,
    orderSeats,
    usedClassicIds: [...new Set(input.usedClassicIds)],
    tradeMessage: sanitizeDisplayText(input.tradeMessage),
    plannedMoves: input.plannedMoves
      ? [...new Map(input.plannedMoves.map((m) => [m.stockCode, m])).values()]
      : null,
    moveAdjustments: [
      ...new Map(input.moveAdjustments.map((m) => [m.stockCode, m])).values(),
    ],
    players: players.map((p) => ({
      ...p,
      name: sanitizeDisplayText(p.name).slice(0, 24) || `Player ${p.seat + 1}`,
      specialResultText: p.specialResultText == null
        ? null
        : sanitizeDisplayText(p.specialResultText),
      babyDueMonths: [...new Set(p.babyDueMonths)].sort((a, b) => a - b),
      blackHit: p.blackHit
        ? { ...p.blackHit, byName: sanitizeDisplayText(p.blackHit.byName).slice(0, 24) || "?" }
        : null,
      positions: dedupePositions(p.positions),
    })),
    stocks: stocks.map((st) => ({
      ...st,
      historyPrices: st.historyPrices.length ? st.historyPrices : [st.price],
    })),
    logLines: input.logLines.map((l) => ({
      guruSecret: l.guruSecret,
      text: sanitizeDisplayText(l.text),
    })),
    events: input.events.map((ev) => ({
      ...ev,
      stockName: ev.stockName == null ? null : sanitizeDisplayText(ev.stockName),
      stockNameEn: ev.stockNameEn == null ? null : sanitizeDisplayText(ev.stockNameEn),
      reasonText: ev.reasonText == null ? null : sanitizeDisplayText(ev.reasonText),
      actionName: ev.actionName == null ? null : sanitizeDisplayText(ev.actionName),
      actionNameEn: ev.actionNameEn == null ? null : sanitizeDisplayText(ev.actionNameEn),
      resultText: ev.resultText == null ? null : sanitizeDisplayText(ev.resultText),
    })),
    guruFrozen: input.guruFrozen
      .filter((f) => players[f.seat]?.roleId === "guru")
      .map((f) => ({ ...f, positions: dedupePositions(f.positions) })),
    netWorthHistory: input.netWorthHistory
      .filter((h) => h.valuesNtd.length === players.length)
      .slice(-40),
    settle: input.settle
      ? {
          moves: [...new Map(input.settle.moves.map((m) => [m.stockCode, m])).values()],
          cards: input.settle.cards
            .filter((c) => c.seat < players.length)
            .map((c) => ({
              seat: c.seat,
              lines: c.lines.map((l) => ({
                labelText: sanitizeDisplayText(l.labelText),
                amountNtd: l.amountNtd,
              })),
            })),
        }
      : null,
    interact: input.interact
      ? {
          ...input.interact,
          draws: input.interact.draws.filter(
            (d, i, all) => d.seat < players.length &&
              all.findIndex((x) => x.seat === d.seat) === i &&
              (d.targetSeat == null || d.targetSeat < players.length),
          ),
        }
      : null,
    onlyfansReveals: input.onlyfansReveals
      ? input.onlyfansReveals
          .filter((r) => r.seat < players.length)
          .map((r) => ({ ...r, text: sanitizeDisplayText(r.text) }))
      : null,
    bankruptcies: input.bankruptcies.map((b) => ({
      ...b,
      name: sanitizeDisplayText(b.name).slice(0, 24) || `Player ${b.seat + 1}`,
    })),
  };
}

export function guruSeatsOf(battle: Battle | null): number[] {
  if (!battle) return [];
  return battle.players.filter((p) => p.roleId === "guru").map((p) => p.seat);
}

/** Strip secrets a reader must not see during play. Planned moves,
 *  news truth and the pending follow-up headline only reach the
 *  settler/host in the reveal windows (includeSecrets); guru intel
 *  only ever reaches that guru's seat; other readers see the guru's
 *  month-start financials frozen, no guru trade log lines and no
 *  guru trade/timeout feed events (guru specials stay public).
 *  Settle/win screens are public once settlement has happened. */
export function redactBattle(
  battle: Battle,
  mySeat: number,
  includeSecrets: boolean,
  fullGuru = false,
): Battle {
  const out: Battle = {
    ...battle,
    players: battle.players.map((p) =>
      p.seat === mySeat ? p : { ...p, intel: null },
    ),
  };
  if (!includeSecrets && out.screen === "game") {
    out.plannedMoves = null;
    out.newsTrue = null;
    out.pendingNewsId = null;
    out.marketMovePct = null;
    out.restMovePct = null;
    /* OnlyFans outcome stays secret until settlement reveals it. */
    out.onlyfansReveals = null;
  }
  if (out.screen === "game" && !fullGuru) {
    out.guruFrozen = [...out.guruFrozen];
    for (const guruSeat of guruSeatsOf(out)) {
      if (guruSeat === mySeat) continue;
      const player = out.players[guruSeat];
      /* A recorded battle can lack the guru's frozen month-start
         book (a cached older client recorded it without that
         field). Never withhold the whole battle over it — every
         non-driver guest then sits on the picking screen forever
         while the driver plays. Fall back to the month-start cash
         baseline with no positions: secrecy holds (live cash and
         positions never reach other devices) and the battle is
         delivered. The synthesized frozen entry keeps the
         client's frozen display working too. */
      let frozen = out.guruFrozen.find((f) => f.seat === guruSeat);
      if (!frozen) {
        frozen = {
          seat: guruSeat,
          cashNtd: player?.monthStart?.cashNtd ?? 0,
          positions: [],
        };
        out.guruFrozen.push(frozen);
      }
      if (player) {
        out.players[guruSeat] = {
          ...player,
          cashNtd: frozen.cashNtd,
          positions: frozen.positions,
          buys: 0,
          sells: 0,
          traded: false,
        };
      }
      out.logLines = out.logLines.filter((l) => !l.guruSecret);
      out.events = out.events.filter(
        (ev) => !(ev.seat === guruSeat &&
          (ev.type === "trade" || ev.type === "timeout")),
      );
      if (out.tradeMessageSeat === guruSeat) {
        out.tradeMessage = "";
        out.tradeMessageSeat = null;
      }
    }
  }
  return out;
}

/* ---------- split-table writing ---------- */

type Db = SpaceDb<typeof schema>;

async function runBatch(db: Db, statements: BatchItem<"sqlite">[]): Promise<void> {
  const [first, ...rest] = statements;
  if (first) await db.batch([first, ...rest]);
}

const BATTLE_TABLES = [
  schema.roomBattle,
  schema.roomBattleOrder,
  schema.roomBattleUsedClassics,
  schema.roomBattlePlannedMoves,
  schema.roomBattleMoveAdjustments,
  schema.roomBattlePlayers,
  schema.roomBattlePositions,
  schema.roomBattleBabyDues,
  schema.roomBattleStocks,
  schema.roomBattleStockHistory,
  schema.roomBattleLogLines,
  schema.roomBattleEvents,
  schema.roomBattleGuruFrozen,
  schema.roomBattleNetWorthHistory,
  schema.roomBattleSettleCards,
  schema.roomBattleSettleMoves,
  schema.roomBattleSettleLines,
  schema.roomBattleBankruptcies,
  schema.roomBattleInteractDraws,
  schema.roomBattleOnlyfansReveals,
] as const;

/** Delete statements for every battle row of a room, for callers
 *  that dissolve the room in the same batch. */
export function battleRowDeleteStatements(
  ctx: Ctx, code: string,
): BatchItem<"sqlite">[] {
  const db = ctx.db<typeof schema>();
  return BATTLE_TABLES.map((table) =>
    db.delete(table).where(eq(table.roomCode, code)),
  );
}

/** Delete every battle row for a room (dissolve/close/reset/back). */
export async function deleteBattleRows(ctx: Ctx, code: string): Promise<void> {
  const db = ctx.db<typeof schema>();
  await runBatch(db, battleRowDeleteStatements(ctx, code));
}

/** Delete one battle version's rows (failed record claim). */
export async function deleteBattleVersion(
  ctx: Ctx, code: string, version: number,
): Promise<void> {
  const db = ctx.db<typeof schema>();
  await runBatch(db, BATTLE_TABLES.map((table) =>
    db.delete(table).where(and(
      eq(table.roomCode, code),
      eq(table.stateVersion, version),
    )),
  ));
}

/** Delete superseded battle versions after a successful record.
 *  Only older versions: a newer in-flight record is never swept. */
export async function deleteOlderBattleVersions(
  ctx: Ctx, code: string, currentVersion: number,
): Promise<void> {
  const db = ctx.db<typeof schema>();
  await runBatch(db, BATTLE_TABLES.map((table) =>
    db.delete(table).where(and(
      eq(table.roomCode, code),
      lt(table.stateVersion, currentVersion),
    )),
  ));
}

/** Orphan sweep for battle rows whose room no longer exists. */
export async function deleteOrphanBattleRows(ctx: Ctx): Promise<void> {
  const db = ctx.db<typeof schema>();
  await runBatch(db, BATTLE_TABLES.map((table) =>
    db.delete(table).where(sql`room_code NOT IN (SELECT code FROM rooms)`),
  ));
}

export async function loadBattleSummary(
  ctx: Ctx, code: string, version: number,
): Promise<BattleSummary | null> {
  const rows = await ctx.db<typeof schema>()
    .select()
    .from(schema.roomBattle)
    .where(and(
      eq(schema.roomBattle.roomCode, code),
      eq(schema.roomBattle.stateVersion, version),
    ))
    .limit(1);
  return rows[0] ?? null;
}

/** One battle player's done flag, for turn-move validation without
 *  loading the whole battle. */
export async function loadBattlePlayerDone(
  ctx: Ctx, code: string, version: number, seat: number,
): Promise<boolean | null> {
  const rows = await ctx.db<typeof schema>()
    .select({ done: schema.roomBattlePlayers.done })
    .from(schema.roomBattlePlayers)
    .where(and(
      eq(schema.roomBattlePlayers.roomCode, code),
      eq(schema.roomBattlePlayers.stateVersion, version),
      eq(schema.roomBattlePlayers.seat, seat),
    ))
    .limit(1);
  return rows[0] ? rows[0].done === 1 : null;
}

const bool = (v: number) => v === 1;
const intBool = (v: boolean) => (v ? 1 : 0);

/** Assemble the typed battle for one recorded version. Returns
 *  null when no complete battle exists at that version. */
export async function loadBattle(
  ctx: Ctx, code: string, version: number,
  knownSummary?: BattleSummary | null,
): Promise<Battle | null> {
  const db = ctx.db<typeof schema>();
  /* Callers that already loaded the summary row (getRoom polls)
     pass it in instead of paying the same select twice. */
  const summary = knownSummary !== undefined
    ? knownSummary
    : await loadBattleSummary(ctx, code, version);
  if (!summary) return null;
  const at = (table: (typeof BATTLE_TABLES)[number]) =>
    and(eq(table.roomCode, code), eq(table.stateVersion, version));
  const [
    order, usedClassics, planned, adjustments, players, positions,
    babyDues, stocks, stockHistory, logLines, events, guruFrozen,
    history, settleCards, settleMoves, settleLines, bankruptcies,
    interactDraws, onlyfansReveals,
  ] = await Promise.all([
    db.select().from(schema.roomBattleOrder)
      .where(at(schema.roomBattleOrder))
      .orderBy(asc(schema.roomBattleOrder.position)),
    db.select().from(schema.roomBattleUsedClassics)
      .where(at(schema.roomBattleUsedClassics)),
    db.select().from(schema.roomBattlePlannedMoves)
      .where(at(schema.roomBattlePlannedMoves)),
    db.select().from(schema.roomBattleMoveAdjustments)
      .where(at(schema.roomBattleMoveAdjustments)),
    db.select().from(schema.roomBattlePlayers)
      .where(at(schema.roomBattlePlayers))
      .orderBy(asc(schema.roomBattlePlayers.seat)),
    db.select().from(schema.roomBattlePositions)
      .where(at(schema.roomBattlePositions)),
    db.select().from(schema.roomBattleBabyDues)
      .where(at(schema.roomBattleBabyDues))
      .orderBy(asc(schema.roomBattleBabyDues.dueMonth)),
    db.select().from(schema.roomBattleStocks)
      .where(at(schema.roomBattleStocks)),
    db.select().from(schema.roomBattleStockHistory)
      .where(at(schema.roomBattleStockHistory))
      .orderBy(asc(schema.roomBattleStockHistory.pointIndex)),
    db.select().from(schema.roomBattleLogLines)
      .where(at(schema.roomBattleLogLines))
      .orderBy(asc(schema.roomBattleLogLines.lineIndex)),
    db.select().from(schema.roomBattleEvents)
      .where(at(schema.roomBattleEvents))
      .orderBy(asc(schema.roomBattleEvents.eventIndex)),
    db.select().from(schema.roomBattleGuruFrozen)
      .where(at(schema.roomBattleGuruFrozen)),
    db.select().from(schema.roomBattleNetWorthHistory)
      .where(at(schema.roomBattleNetWorthHistory))
      .orderBy(asc(schema.roomBattleNetWorthHistory.month),
        asc(schema.roomBattleNetWorthHistory.seat)),
    db.select().from(schema.roomBattleSettleCards)
      .where(at(schema.roomBattleSettleCards))
      .orderBy(asc(schema.roomBattleSettleCards.seat)),
    db.select().from(schema.roomBattleSettleMoves)
      .where(at(schema.roomBattleSettleMoves)),
    db.select().from(schema.roomBattleSettleLines)
      .where(at(schema.roomBattleSettleLines))
      .orderBy(asc(schema.roomBattleSettleLines.seat),
        asc(schema.roomBattleSettleLines.lineIndex)),
    db.select().from(schema.roomBattleBankruptcies)
      .where(at(schema.roomBattleBankruptcies))
      .orderBy(asc(schema.roomBattleBankruptcies.seat)),
    db.select().from(schema.roomBattleInteractDraws)
      .where(at(schema.roomBattleInteractDraws))
      .orderBy(asc(schema.roomBattleInteractDraws.drawIndex)),
    db.select().from(schema.roomBattleOnlyfansReveals)
      .where(at(schema.roomBattleOnlyfansReveals))
      .orderBy(asc(schema.roomBattleOnlyfansReveals.revealIndex)),
  ]);
  const positionsFor = (seatNo: number, book: "current" | "frozen") =>
    positions
      .filter((pos) => pos.seat === seatNo && pos.book === book)
      .map((pos) => ({
        side: pos.side,
        stockCode: pos.stockCode as Battle["players"][number]["positions"][number]["stockCode"],
        shares: pos.shares,
        avgPrice: pos.avgPrice,
      }));
  const historyByMonth = new Map<number, number[]>();
  for (const row of history) {
    const values = historyByMonth.get(row.month) ?? [];
    values[row.seat] = row.netWorthNtd;
    historyByMonth.set(row.month, values);
  }
  const assembled: Battle = {
    screen: summary.screen,
    month: summary.month,
    turnSeat: summary.turnSeat,
    winnerSeat: summary.winnerSeat,
    winMonth: summary.winMonth,
    pendingSettle: bool(summary.pendingSettle),
    timeoutFinal: bool(summary.timeoutFinal),
    finalSettled: bool(summary.finalSettled),
    settledMonth: summary.settledMonth,
    newsId: summary.newsId,
    pendingNewsId: summary.pendingNewsId,
    newsTrue: summary.newsTrue == null ? null : bool(summary.newsTrue),
    newsCounted: bool(summary.newsCounted),
    newsTrueCount: summary.newsTrueCount,
    newsTotal: summary.newsTotal,
    usedClassicIds: usedClassics.map(
      (r) => r.classicId as Battle["usedClassicIds"][number],
    ),
    marketTrendPct: summary.marketTrendPct,
    marketBasePct: summary.marketBasePct,
    marketMovePct: summary.marketMovePct,
    marketLastMovePct: summary.marketLastMovePct,
    restMovePct: summary.restMovePct,
    restLastMovePct: summary.restLastMovePct,
    tsmcWeight: summary.tsmcWeight,
    tsmcLastMovePct: summary.tsmcLastMovePct,
    monthDeadlineAt: summary.monthDeadlineAt,
    tradeMessage: summary.tradeMessage,
    tradeMessageSeat: summary.tradeMessageSeat,
    plannedMoves: bool(summary.plannedMovesPresent)
      ? planned.map((r) => ({
          stockCode: r.stockCode as Battle["stocks"][number]["stockCode"],
          movePct: r.movePct,
        }))
      : null,
    moveAdjustments: adjustments.map((r) => ({
      stockCode: r.stockCode as Battle["stocks"][number]["stockCode"],
      adjustmentPct: r.adjustmentPct,
    })),
    orderSeats: order.map((r) => r.seat),
    players: players.map((p) => ({
      seat: p.seat,
      name: p.name,
      color: p.color,
      roleId: p.roleId,
      isCpu: bool(p.isCpu),
      cashNtd: p.cashNtd,
      buys: p.buys,
      sells: p.sells,
      traded: bool(p.traded),
      specialUsed: bool(p.specialUsed),
      specialResultText: p.specialResultText,
      done: bool(p.done),
      salaryUpNtd: p.salaryUpNtd,
      shopIncomeNtd: p.shopIncomeNtd,
      heat: p.heat,
      suspendedMonths: p.suspendedMonths,
      dadAsks: p.dadAsks,
      branches: p.branches,
      stores: p.stores,
      jobHops: p.jobHops,
      courses: p.courses,
      luckMonths: p.luckMonths,
      babies: p.babies,
      babyDueMonths: babyDues
        .filter((d) => d.seat === p.seat)
        .map((d) => d.dueMonth),
      intel: p.intelStockCode && p.intelDirection
        ? {
            stockCode: p.intelStockCode as Battle["stocks"][number]["stockCode"],
            direction: p.intelDirection,
          }
        : null,
      tenderCooldownMonths: p.tenderCooldownMonths,
      career: p.career,
      foreignMonths: p.foreignMonths,
      leetcodeCooldownMonths: p.leetcodeCooldownMonths,
      twBaseSalaryWan: p.twBaseSalaryWan,
      leetcodeTries: p.leetcodeTries,
      contestCooldownMonths: p.contestCooldownMonths,
      contestChampion: bool(p.contestChampion),
      blackCooldownMonths: p.blackCooldownMonths,
      defendCooldownMonths: p.defendCooldownMonths,
      blackHit: p.blackHitStockCode && p.blackHitMonth != null && p.blackHitByName
        ? {
            stockCode: p.blackHitStockCode as Battle["stocks"][number]["stockCode"],
            month: p.blackHitMonth,
            byName: p.blackHitByName,
          }
        : null,
      onlyfansBanned: bool(p.onlyfansBanned),
      onlyfansUses: p.onlyfansUses,
      onlyfansActive: bool(p.onlyfansActive),
      onlyfansResumeMonth: p.onlyfansResumeMonth,
      dateUses: p.dateUses,
      subscriptionUses: p.subscriptionUses,
      lastSexMonth: p.lastSexMonth,
      married: bool(p.married),
      spouseAllowanceNtd: p.spouseAllowanceNtd,
      civilPromotions: p.civilPromotions,
      talismanMonth: p.talismanMonth,
      expoShieldUntilMonth: p.expoShieldUntilMonth,
      corruptThisMonth: bool(p.corruptThisMonth),
      stats: {
        trades: p.statTrades,
        specials: p.statSpecials,
        corrupt: p.statCorrupt,
        shorts: p.statShorts,
      },
      monthStart: p.monthStartCashNtd != null
        ? {
            cashNtd: p.monthStartCashNtd,
            holdValueNtd: p.monthStartHoldValueNtd ?? 0,
            shortValueNtd: p.monthStartShortValueNtd ?? 0,
            netWorthNtd: p.monthStartNetWorthNtd ?? 0,
          }
        : null,
      bankruptCount: p.bankruptCount,
      positions: positionsFor(p.seat, "current"),
    })),
    stocks: stocks.map((s) => ({
      stockCode: s.stockCode as Battle["stocks"][number]["stockCode"],
      price: s.price,
      trendPct: s.trendPct,
      lastMovePct: s.lastMovePct,
      floatShares: s.floatShares,
      monthStartPrice: s.monthStartPrice,
      firstBuyPrice: s.firstBuyPrice,
      firstSellPrice: s.firstSellPrice,
      maxBuyPrice: s.maxBuyPrice,
      minSellPrice: s.minSellPrice,
      historyPrices: stockHistory
        .filter((h) => h.stockCode === s.stockCode)
        .map((h) => h.price),
    })),
    logLines: logLines.map((l) => ({
      guruSecret: bool(l.guruSecret),
      text: l.lineText,
    })),
    events: events.map((ev) => ({
      eventTag: ev.eventTag,
      occurredAt: ev.occurredAt,
      type: ev.type,
      seat: ev.seat,
      moveId: ev.moveId,
      ok: ev.ok == null ? null : bool(ev.ok),
      side: ev.side,
      stockCode: ev.stockCode as Battle["events"][number]["stockCode"],
      stockName: ev.stockName,
      stockNameEn: ev.stockNameEn,
      amountNtd: ev.amountNtd,
      actualNtd: ev.actualNtd,
      shares: ev.shares,
      execPrice: ev.execPrice,
      impactPct: ev.impactPct,
      profitNtd: ev.profitNtd,
      cashNtd: ev.cashNtd,
      buysLeft: ev.buysLeft,
      sellsLeft: ev.sellsLeft,
      reasonText: ev.reasonText,
      actionId: ev.actionId,
      actionName: ev.actionName,
      actionNameEn: ev.actionNameEn,
      resultText: ev.resultText,
      bought: ev.bought == null ? null : bool(ev.bought),
      cpu: ev.cpu == null ? null : bool(ev.cpu),
      moveKind: ev.moveKind,
      targetSeat: ev.targetSeat,
    })),
    guruFrozen: guruFrozen.map((f) => ({
      seat: f.seat,
      cashNtd: f.cashNtd,
      positions: positionsFor(f.seat, "frozen"),
    })),
    netWorthHistory: [...historyByMonth.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([historyMonth, valuesNtd]) => ({ month: historyMonth, valuesNtd })),
    settle: bool(summary.settlePresent)
      ? {
          moves: settleMoves.map((m) => ({
            stockCode: m.stockCode as Battle["stocks"][number]["stockCode"],
            movePct: m.movePct,
            previousPrice: m.previousPrice,
          })),
          cards: settleCards.map((card) => ({
            seat: card.seat,
            lines: settleLines
              .filter((l) => l.seat === card.seat)
              .map((l) => ({ labelText: l.labelText, amountNtd: l.amountNtd })),
          })),
        }
      : null,
    interact: summary.interactMonth != null && interactDraws.length
      ? {
          month: summary.interactMonth,
          deadlineAt: summary.interactDeadlineAt,
          draws: interactDraws.map((d) => ({
            seat: d.seat,
            card: d.card,
            resolved: bool(d.resolved),
            targetSeat: d.targetSeat,
          })),
        }
      : null,
    onlyfansReveals: bool(summary.onlyfansRevealsPresent)
      ? onlyfansReveals.map((r) => ({
          seat: r.seat, month: r.month, text: r.revealText,
        }))
      : null,
    bankruptcies: bankruptcies.map((b) => ({
      seat: b.seat,
      name: b.name,
      color: b.color,
      roleId: b.roleId,
      isCpu: bool(b.isCpu),
      netWorthNtd: b.netWorthNtd,
      longValueNtd: b.longValueNtd,
      shortValueNtd: b.shortValueNtd,
      cashBeforeNtd: b.cashBeforeNtd,
    })),
  };
  const parsed = battleSchema.safeParse(assembled);
  if (!parsed.success) return null;
  return sanitizeBattle(parsed.data);
}

/** Insert statements for one complete battle version's rows.
 *  The rows stay invisible until rooms.version switches to this
 *  version. Returned as statements so the caller can land the
 *  rows and the version switch in ONE batch round trip — the
 *  record path used to pay a separate round trip per step, and
 *  under six polling devices the init record timed out before
 *  it ever landed. */
export function battleVersionStatements(
  ctx: Ctx, code: string, version: number, battle: Battle,
): BatchItem<"sqlite">[] {
  const db = ctx.db<typeof schema>();
  const statements: BatchItem<"sqlite">[] = [
    db.insert(schema.roomBattle).values({
      roomCode: code,
      stateVersion: version,
      screen: battle.screen,
      month: battle.month,
      turnSeat: battle.turnSeat,
      winnerSeat: battle.winnerSeat,
      winMonth: battle.winMonth,
      pendingSettle: intBool(battle.pendingSettle),
      timeoutFinal: intBool(battle.timeoutFinal),
      finalSettled: intBool(battle.finalSettled),
      settledMonth: battle.settledMonth,
      newsId: battle.newsId,
      pendingNewsId: battle.pendingNewsId,
      newsTrue: battle.newsTrue == null ? null : intBool(battle.newsTrue),
      newsCounted: intBool(battle.newsCounted),
      newsTrueCount: battle.newsTrueCount,
      newsTotal: battle.newsTotal,
      marketTrendPct: battle.marketTrendPct,
      marketBasePct: battle.marketBasePct,
      marketMovePct: battle.marketMovePct,
      marketLastMovePct: battle.marketLastMovePct,
      restMovePct: battle.restMovePct,
      restLastMovePct: battle.restLastMovePct,
      tsmcWeight: battle.tsmcWeight,
      tsmcLastMovePct: battle.tsmcLastMovePct,
      monthDeadlineAt: battle.monthDeadlineAt,
      tradeMessage: battle.tradeMessage,
      tradeMessageSeat: battle.tradeMessageSeat,
      plannedMovesPresent: intBool(battle.plannedMoves != null),
      settlePresent: intBool(battle.settle != null),
      interactMonth: battle.interact?.month ?? null,
      interactDeadlineAt: battle.interact?.deadlineAt ?? null,
      onlyfansRevealsPresent: intBool(battle.onlyfansReveals != null),
    }),
  ];
  const push = (statement: BatchItem<"sqlite">) => statements.push(statement);
  /* Chunk every multi-row insert so no single statement binds
     more than 90 parameters. The public deployment's database
     caps bound parameters per statement at 100 (the sandbox
     database allows far more, which is why this only ever
     failed on the public link): a 5-player battle row insert
     binds 62 columns x 5 players = 310, the opening stock
     history 5 x 64 = 320, so the whole record batch threw,
     the retry threw again, and the platform reported the
     action outcome unknown (409) with the room stuck in
     picking at version 0. Chunking keeps the identical rows
     in the identical single batch; only the statement split
     changes (players land one row per statement). */
  /* Columns per row are derived from the row objects themselves,
     never hand-counted at the call site: the events table was
     hand-counted as 30 columns when it actually binds 31, so
     3-row chunks bound 93 parameters — under the public cap of
     100 only by luck, and one added column away from the same
     public-only 409 the chunking exists to prevent. */
  const pushRows = <T extends object>(
    rows: T[],
    make: (chunk: T[]) => BatchItem<"sqlite">,
  ) => {
    if (!rows.length) return;
    const colsPerRow = Object.keys(rows[0]!).length;
    const per = Math.max(1, Math.floor(90 / colsPerRow));
    for (let i = 0; i < rows.length; i += per) {
      push(make(rows.slice(i, i + per)));
    }
  };
  if (battle.orderSeats.length) {
    pushRows(battle.orderSeats.map((seatNo, position) => ({
      roomCode: code, stateVersion: version, position, seat: seatNo,
    })), (chunk) => db.insert(schema.roomBattleOrder).values(chunk));
  }
  if (battle.usedClassicIds.length) {
    pushRows(battle.usedClassicIds.map((classicId) => ({
      roomCode: code, stateVersion: version, classicId,
    })), (chunk) => db.insert(schema.roomBattleUsedClassics).values(chunk));
  }
  if (battle.plannedMoves?.length) {
    pushRows(battle.plannedMoves.map((m) => ({
      roomCode: code, stateVersion: version,
      stockCode: m.stockCode, movePct: m.movePct,
    })), (chunk) => db.insert(schema.roomBattlePlannedMoves).values(chunk));
  }
  if (battle.moveAdjustments.length) {
    pushRows(battle.moveAdjustments.map((m) => ({
      roomCode: code, stateVersion: version,
      stockCode: m.stockCode, adjustmentPct: m.adjustmentPct,
    })), (chunk) => db.insert(schema.roomBattleMoveAdjustments).values(chunk));
  }
  pushRows(battle.players.map((p) => ({
      roomCode: code,
      stateVersion: version,
      seat: p.seat,
      name: p.name,
      color: p.color,
      roleId: p.roleId,
      isCpu: intBool(p.isCpu),
      cashNtd: p.cashNtd,
      buys: p.buys,
      sells: p.sells,
      traded: intBool(p.traded),
      specialUsed: intBool(p.specialUsed),
      specialResultText: p.specialResultText,
      done: intBool(p.done),
      salaryUpNtd: p.salaryUpNtd,
      shopIncomeNtd: p.shopIncomeNtd,
      heat: p.heat,
      suspendedMonths: p.suspendedMonths,
      dadAsks: p.dadAsks,
      branches: p.branches,
      stores: p.stores,
      jobHops: p.jobHops,
      courses: p.courses,
      luckMonths: p.luckMonths,
      babies: p.babies,
      intelStockCode: p.intel?.stockCode ?? null,
      intelDirection: p.intel?.direction ?? null,
      tenderCooldownMonths: p.tenderCooldownMonths,
      career: p.career,
      foreignMonths: p.foreignMonths,
      leetcodeCooldownMonths: p.leetcodeCooldownMonths,
      twBaseSalaryWan: p.twBaseSalaryWan,
      leetcodeTries: p.leetcodeTries,
      contestCooldownMonths: p.contestCooldownMonths,
      contestChampion: intBool(p.contestChampion),
      blackCooldownMonths: p.blackCooldownMonths,
      defendCooldownMonths: p.defendCooldownMonths,
      blackHitStockCode: p.blackHit?.stockCode ?? null,
      blackHitMonth: p.blackHit?.month ?? null,
      blackHitByName: p.blackHit?.byName ?? null,
      onlyfansBanned: intBool(p.onlyfansBanned),
      onlyfansUses: p.onlyfansUses,
      onlyfansActive: intBool(p.onlyfansActive),
      onlyfansResumeMonth: p.onlyfansResumeMonth,
      dateUses: p.dateUses,
      subscriptionUses: p.subscriptionUses,
      lastSexMonth: p.lastSexMonth,
      married: intBool(p.married),
      spouseAllowanceNtd: p.spouseAllowanceNtd,
      civilPromotions: p.civilPromotions,
      talismanMonth: p.talismanMonth,
      expoShieldUntilMonth: p.expoShieldUntilMonth,
      corruptThisMonth: intBool(p.corruptThisMonth),
      statTrades: p.stats.trades,
      statSpecials: p.stats.specials,
      statCorrupt: p.stats.corrupt,
      statShorts: p.stats.shorts,
      monthStartCashNtd: p.monthStart?.cashNtd ?? null,
      monthStartHoldValueNtd: p.monthStart?.holdValueNtd ?? null,
      monthStartShortValueNtd: p.monthStart?.shortValueNtd ?? null,
      monthStartNetWorthNtd: p.monthStart?.netWorthNtd ?? null,
      bankruptCount: p.bankruptCount,
    })), (chunk) => db.insert(schema.roomBattlePlayers).values(chunk));
  const positionRows = [
    ...battle.players.flatMap((p) => p.positions.map((pos) => ({
      roomCode: code, stateVersion: version, seat: p.seat,
      book: "current" as const, side: pos.side,
      stockCode: pos.stockCode, shares: pos.shares, avgPrice: pos.avgPrice,
    }))),
    ...battle.guruFrozen.flatMap((f) => f.positions.map((pos) => ({
      roomCode: code, stateVersion: version, seat: f.seat,
      book: "frozen" as const, side: pos.side,
      stockCode: pos.stockCode, shares: pos.shares, avgPrice: pos.avgPrice,
    }))),
  ];
  if (positionRows.length) {
    pushRows(positionRows, (chunk) => db.insert(schema.roomBattlePositions).values(chunk));
  }
  const babyRows = battle.players.flatMap((p) =>
    p.babyDueMonths.map((dueMonth) => ({
      roomCode: code, stateVersion: version, seat: p.seat, dueMonth,
    })),
  );
  if (babyRows.length) {
    pushRows(babyRows, (chunk) => db.insert(schema.roomBattleBabyDues).values(chunk));
  }
  pushRows(battle.stocks.map((s) => ({
      roomCode: code,
      stateVersion: version,
      stockCode: s.stockCode,
      price: s.price,
      trendPct: s.trendPct,
      lastMovePct: s.lastMovePct,
      floatShares: s.floatShares,
      monthStartPrice: s.monthStartPrice,
      firstBuyPrice: s.firstBuyPrice,
      firstSellPrice: s.firstSellPrice,
      maxBuyPrice: s.maxBuyPrice,
      minSellPrice: s.minSellPrice,
    })), (chunk) => db.insert(schema.roomBattleStocks).values(chunk));
  const stockHistoryRows = battle.stocks.flatMap((s) =>
    s.historyPrices.map((historyPrice, pointIndex) => ({
      roomCode: code, stateVersion: version, stockCode: s.stockCode,
      pointIndex, price: historyPrice,
    })),
  );
  if (stockHistoryRows.length) {
    pushRows(stockHistoryRows, (chunk) => db.insert(schema.roomBattleStockHistory).values(chunk));
  }
  if (battle.logLines.length) {
    pushRows(battle.logLines.map((l, lineIndex) => ({
      roomCode: code, stateVersion: version, lineIndex,
      guruSecret: intBool(l.guruSecret), lineText: l.text,
    })), (chunk) => db.insert(schema.roomBattleLogLines).values(chunk));
  }
  if (battle.events.length) {
    pushRows(battle.events.map((ev, eventIndex) => ({
        roomCode: code,
        stateVersion: version,
        eventIndex,
        eventTag: ev.eventTag,
        occurredAt: ev.occurredAt,
        type: ev.type,
        seat: ev.seat,
        moveId: ev.moveId,
        ok: ev.ok == null ? null : intBool(ev.ok),
        side: ev.side,
        stockCode: ev.stockCode,
        stockName: ev.stockName,
        stockNameEn: ev.stockNameEn,
        amountNtd: ev.amountNtd,
        actualNtd: ev.actualNtd,
        shares: ev.shares,
        execPrice: ev.execPrice,
        impactPct: ev.impactPct,
        profitNtd: ev.profitNtd,
        cashNtd: ev.cashNtd,
        buysLeft: ev.buysLeft,
        sellsLeft: ev.sellsLeft,
        reasonText: ev.reasonText,
        actionId: ev.actionId,
        actionName: ev.actionName,
        actionNameEn: ev.actionNameEn,
        resultText: ev.resultText,
        bought: ev.bought == null ? null : intBool(ev.bought),
        cpu: ev.cpu == null ? null : intBool(ev.cpu),
        moveKind: ev.moveKind,
        targetSeat: ev.targetSeat,
      })), (chunk) => db.insert(schema.roomBattleEvents).values(chunk));
  }
  if (battle.guruFrozen.length) {
    pushRows(battle.guruFrozen.map((f) => ({
      roomCode: code, stateVersion: version,
      seat: f.seat, cashNtd: f.cashNtd,
    })), (chunk) => db.insert(schema.roomBattleGuruFrozen).values(chunk));
  }
  const historyRows = battle.netWorthHistory.flatMap((h) =>
    h.valuesNtd.map((netWorthNtd, seatNo) => ({
      roomCode: code, stateVersion: version,
      month: h.month, seat: seatNo, netWorthNtd,
    })),
  );
  if (historyRows.length) {
    pushRows(historyRows, (chunk) => db.insert(schema.roomBattleNetWorthHistory).values(chunk));
  }
  if (battle.settle?.cards.length) {
    pushRows(battle.settle.cards.map((card) => ({
      roomCode: code, stateVersion: version, seat: card.seat,
    })), (chunk) => db.insert(schema.roomBattleSettleCards).values(chunk));
    const lineRows = battle.settle.cards.flatMap((card) =>
      card.lines.map((line, lineIndex) => ({
        roomCode: code, stateVersion: version, seat: card.seat,
        lineIndex, labelText: line.labelText, amountNtd: line.amountNtd,
      })),
    );
    if (lineRows.length) {
      pushRows(lineRows, (chunk) => db.insert(schema.roomBattleSettleLines).values(chunk));
    }
  }
  if (battle.settle?.moves.length) {
    pushRows(battle.settle.moves.map((m) => ({
      roomCode: code, stateVersion: version, stockCode: m.stockCode,
      movePct: m.movePct, previousPrice: m.previousPrice,
    })), (chunk) => db.insert(schema.roomBattleSettleMoves).values(chunk));
  }
  if (battle.bankruptcies.length) {
    pushRows(battle.bankruptcies.map((b) => ({
        roomCode: code,
        stateVersion: version,
        seat: b.seat,
        name: b.name,
        color: b.color,
        roleId: b.roleId,
        isCpu: intBool(b.isCpu),
        netWorthNtd: b.netWorthNtd,
        longValueNtd: b.longValueNtd,
        shortValueNtd: b.shortValueNtd,
        cashBeforeNtd: b.cashBeforeNtd,
      })), (chunk) => db.insert(schema.roomBattleBankruptcies).values(chunk));
  }
  if (battle.interact?.draws.length) {
    pushRows(battle.interact.draws.map((d, drawIndex) => ({
      roomCode: code, stateVersion: version, drawIndex,
      seat: d.seat, card: d.card,
      resolved: intBool(d.resolved), targetSeat: d.targetSeat,
    })), (chunk) => db.insert(schema.roomBattleInteractDraws).values(chunk));
  }
  if (battle.onlyfansReveals?.length) {
    pushRows(battle.onlyfansReveals.map((r, revealIndex) => ({
      roomCode: code, stateVersion: version, revealIndex,
      seat: r.seat, month: r.month, revealText: r.text,
    })), (chunk) => db.insert(schema.roomBattleOnlyfansReveals).values(chunk));
  }
  return statements;
}

/** Write one complete battle version's rows. */
export async function writeBattleVersion(
  ctx: Ctx, code: string, version: number, battle: Battle,
): Promise<void> {
  await runBatch(
    ctx.db<typeof schema>(),
    battleVersionStatements(ctx, code, version, battle),
  );
}
