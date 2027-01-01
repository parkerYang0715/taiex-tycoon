/* Convert the shared engine state to/from the typed battle the
   room tables store. Same-device play never uses this path. */

import type { Battle } from "./battle";

type Pos = { shares: number; avg: number };
type EnginePlayer = {
  name: string;
  color: string;
  roleId: string | null;
  isCPU: boolean;
  cash: number;
  holdings: Record<string, Pos>;
  shorts: Record<string, Pos>;
  buys: number;
  sells: number;
  traded: boolean;
  specialUsed: boolean;
  specialResult: string | null;
  done: boolean;
  salaryUp: number;
  shopIncome: number;
  heat: number;
  suspended: number;
  dadAsks: number;
  branches: number;
  stores: number;
  jobHops: number;
  courses: number;
  luck: number;
  babies: number;
  pending: Array<{ month: number; kind: string }>;
  intel: { code: string; dir: string } | null;
  tenderCd: number;
  career: string;
  foreignMonths: number;
  leetcodeCd: number;
  twBaseSalary: number;
  leetcodeTries: number;
  contestCd: number;
  contestChamp: boolean;
  blackCd: number;
  defendCd: number;
  blackHit: { code: string; month: number; by: string } | null;
  onlyfansBanned: boolean;
  onlyfansUses: number;
  onlyfansActive: boolean;
  onlyfansResumeMonth: number;
  dateUses: number;
  subUses?: number;
  lastSexMonth: number | null;
  married: boolean;
  spouseAllowance: number;
  civilPromotions: number;
  talismanMonth: number;
  expoShieldUntil: number;
  corruptThisMonth: boolean;
  stats: { trades: number; specials: number; corrupt: number; shorts: number };
  monthStart?: { cash: number; hold: number; short: number; nw: number } | null;
  bankruptCount?: number;
};

type EngineStock = {
  code: string;
  price: number;
  trend?: number;
  lastMove?: number | null;
  floatShares?: number;
  monthStartPrice?: number;
  firstBuyPrice?: number | null;
  firstSellPrice?: number | null;
  maxBuyPrice?: number | null;
  minSellPrice?: number | null;
  history?: number[];
};

type EngineEvent = {
  id: string;
  ts: number;
  type: string;
  seat: number;
  moveId?: number;
  ok?: boolean;
  side?: string;
  code?: string;
  stockName?: string;
  stockNameEn?: string;
  amount?: number;
  actual?: number;
  shares?: number;
  execPrice?: number;
  impact?: number;
  profit?: number;
  cash?: number;
  buysLeft?: number;
  sellsLeft?: number;
  reason?: string;
  actionId?: string;
  actionName?: string;
  actionNameEn?: string;
  resultText?: string;
  bought?: boolean;
  cpu?: boolean;
  kind?: string;
  targetSeat?: number | null;
};

export type EngineState = {
  mode: string;
  cpuLevel: string;
  cpuRoleMode?: string;
  goal: number;
  etfRate: number;
  margin: boolean;
  players: EnginePlayer[];
  stocks: EngineStock[];
  month: number;
  turnIdx: number;
  order: number[];
  winner: EnginePlayer | null;
  winMonth?: number | null;
  pendingSettle?: boolean;
  timeoutFinal?: boolean;
  finalSettled?: boolean;
  settledForMonth?: number | null;
  news: { id: string; t: string; en?: string } | null;
  pendingNews?: { id: string } | null;
  newsTrue?: boolean | null;
  newsCounted?: boolean;
  newsStats?: { trueCount: number; total: number };
  usedClassic?: Record<string, boolean>;
  marketTrend?: number;
  marketBase?: number;
  marketMove?: number | null;
  marketLastMove?: number | null;
  restMove?: number | null;
  restLastMove?: number | null;
  tsmcWeight?: number;
  tsmcLastMove?: number | null;
  monthDeadline?: number | null;
  tradeMsg?: string;
  tradeMsgSeat?: number | null;
  moves?: Record<string, number> | null;
  onlineMoveAdj?: Record<string, number>;
  log?: string[];
  onlineEvents?: EngineEvent[];
  guruFrozen?: Array<{
    seat: number;
    cash: number;
    holdings: Record<string, Pos>;
    shorts: Record<string, Pos>;
  }>;
  history?: Array<{ month: number; values: number[] }>;
  settleDisplay?: {
    moveRows: Array<{ s: EngineStock; mv: number; old: number }>;
    playerCards: Array<{ p: EnginePlayer; lines: Array<[string, number | null]> }>;
  } | null;
  interact?: {
    month: number;
    deadlineAt: number | null;
    draws: Array<{
      seat: number;
      card: string;
      resolved: boolean;
      targetSeat: number | null;
    }>;
  } | null;
  onlyfansReveals?: Array<{ seat: number; month: number; text: string }>;
  settleBankrupt?: Array<{
    seat?: number;
    name: string;
    color: string;
    roleId: string;
    isCPU?: boolean;
    eq: number;
    longVal: number;
    shortVal: number;
    cashBefore: number;
  }>;
  selectedCode?: string;
  amt?: number;
  tab?: string;
  confirmAction?: unknown;
  lastNewsTitle?: string;
  drawIdx?: number;
  drawState?: string;
  drawGeneration?: number;
  cpuGeneration?: number;
  cpuRunning?: boolean;
  cpuFast?: boolean;
  cpuStatus?: unknown[];
  cpuWake?: unknown;
  onlineTakeoverSeat?: number | null;
  privacyMaskTag?: unknown;
  privacyStage?: unknown;
  lastHumanIdx?: unknown;
  animating?: boolean;
  interactDrawShown?: boolean;
  onlyfansRevealShownMonth?: number;
};

type EngineBridge = {
  newPlayer(name: string, i: number): EnginePlayer;
  stockDefByCode(code: string): EngineStock;
  newsById(id: string): EngineState["news"];
};

function positionsToBattle(
  holdings: Record<string, Pos> | undefined,
  shorts: Record<string, Pos> | undefined,
): Battle["players"][number]["positions"] {
  return [
    ...Object.entries(holdings ?? {}).map(([stockCode, pos]) => ({
      side: "long" as const,
      stockCode: stockCode as Battle["stocks"][number]["stockCode"],
      shares: pos.shares,
      avgPrice: pos.avg,
    })),
    ...Object.entries(shorts ?? {}).map(([stockCode, pos]) => ({
      side: "short" as const,
      stockCode: stockCode as Battle["stocks"][number]["stockCode"],
      shares: pos.shares,
      avgPrice: pos.avg,
    })),
  ].filter((pos) => pos.shares > 0);
}

function positionsFromBattle(positions: Battle["players"][number]["positions"]): {
  holdings: Record<string, Pos>;
  shorts: Record<string, Pos>;
} {
  const holdings: Record<string, Pos> = {};
  const shorts: Record<string, Pos> = {};
  for (const pos of positions) {
    const book = pos.side === "long" ? holdings : shorts;
    book[pos.stockCode] = { shares: pos.shares, avg: pos.avgPrice };
  }
  return { holdings, shorts };
}

function eventToBattle(ev: EngineEvent, stocks: EngineStock[]): Battle["events"][number] {
  return {
    eventTag: ev.id,
    occurredAt: ev.ts,
    type: ev.type as Battle["events"][number]["type"],
    seat: ev.seat,
    moveId: ev.moveId ?? null,
    ok: ev.ok ?? null,
    side: (ev.side ?? null) as Battle["events"][number]["side"],
    stockCode: (ev.code && stocks.some((st) => st.code === ev.code)
      ? ev.code : null) as Battle["events"][number]["stockCode"],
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
    moveKind: (ev.kind ?? null) as Battle["events"][number]["moveKind"],
    targetSeat: ev.targetSeat ?? null,
  };
}

function eventFromBattle(ev: Battle["events"][number]): EngineEvent {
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

function guruFrozenToBattle(g: EngineState): Battle["guruFrozen"] {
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

function screenOf(g: EngineState): Battle["screen"] {
  if (g.winner) return "win";
  if (g.settledForMonth === g.month) return "settle";
  return "game";
}

export function serializeEngineBattle(g: EngineState | null): Battle | null {
  if (!g || !g.news || !Array.isArray(g.stocks) || g.stocks.length === 0) return null;
  return {
    screen: screenOf(g),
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
      floatShares: Number.isFinite(s.floatShares) ? (s.floatShares ?? null) : null,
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
    events: (g.onlineEvents ?? []).slice(-40).map((ev) => eventToBattle(ev, g.stocks)),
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

export function restoreEngineBattle(
  game: EngineBridge,
  battle: Battle,
  settings: { goal: number; etfRate: number; margin: boolean },
): EngineState {
  const players: EnginePlayer[] = battle.players.map((bp) => {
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
    lastNewsTitle: news?.t ?? "",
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
