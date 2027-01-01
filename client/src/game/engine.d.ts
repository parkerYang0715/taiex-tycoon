/* Types for the original game engine (engine.js, extracted verbatim
   from the static Dominate TW Stock with small online patches). */
export interface GamePosition {
  shares: number;
  avg: number;
}

export interface GamePlayer {
  name: string;
  color: string;
  roleId: string | null;
  isCPU: boolean;
  cash: number;
  holdings: Record<string, GamePosition>;
  shorts: Record<string, GamePosition>;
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
  [field: string]: unknown;
}

export interface GameStock {
  code: string;
  name: string;
  sector: string;
  sectorName: string;
  price: number;
  vol: number;
  min: number;
  max: number;
  sens: number;
  stars: number;
  float: number;
  note: string;
  history: number[];
  lastMove: number | null;
  trend: number;
  floatShares: number;
  monthStartPrice: number;
  firstBuyPrice: number | null;
  firstSellPrice: number | null;
  maxBuyPrice: number | null;
  minSellPrice: number | null;
  [field: string]: unknown;
}

export interface NewsDef {
  id: string;
  t: string;
  d: string;
  en?: string;
  fx: Record<string, number>;
  w: number;
  classic?: boolean;
  year?: string;
  name?: string;
  followUp?: NewsDef;
  target?: { code: string; price: number; min: number; max: number; revCap: number };
  [field: string]: unknown;
}

export interface SettleDisplay {
  moveRows: Array<{ s: GameStock; mv: number; old: number }>;
  playerCards: Array<{ p: GamePlayer; lines: Array<[string, number | null]> }>;
}

export interface GameState {
  players: GamePlayer[];
  log?: string[];
  mode: string;
  cpuLevel: string;
  cpuRoleMode?: string;
  goal: number;
  etfRate: number;
  margin: boolean;
  month: number;
  stocks: GameStock[];
  news: NewsDef | null;
  newsTrue: boolean | null;
  moves?: Record<string, number> | null;
  turnIdx: number;
  order: number[];
  winner: GamePlayer | null;
  winMonth?: number | null;
  timeoutFinal?: boolean;
  finalSettled?: boolean;
  settledForMonth?: number | null;
  pendingSettle?: boolean;
  onlineTakeoverSeat?: number | null;
  onlineMoveAdj?: Record<string, number>;
  onlineEvents?: OnlineEvent[];
  monthDeadline?: number | null;
  history?: Array<{ month: number; values: number[] }>;
  guruFrozen?: Array<{ seat: number; cash: number;
    holdings: Record<string, GamePosition>;
    shorts: Record<string, GamePosition> }>;
  tradeMsg?: string;
  tradeMsgSeat?: number | null;
  usedClassic?: Record<string, boolean>;
  pendingNews?: NewsDef | null;
  newsStats?: { trueCount: number; total: number };
  newsCounted?: boolean;
  marketTrend?: number;
  marketBase?: number;
  marketMove?: number | null;
  marketLastMove?: number | null;
  restMove?: number | null;
  restLastMove?: number | null;
  tsmcWeight?: number;
  tsmcLastMove?: number | null;
  lastNewsTitle?: string;
  settleDisplay?: SettleDisplay | null;
  interact?: {
    month: number;
    deadlineAt: number | null;
    draws: Array<{
      seat: number; card: string; resolved: boolean;
      targetSeat: number | null;
    }>;
  } | null;
  interactDrawShown?: boolean;
  onlyfansReveals?: Array<{ month: number; seat: number; text: string }>;
  onlyfansRevealShownMonth?: number;
  settleBankrupt?: Array<{
    seat?: number;
    name: string; color: string; roleId: string; isCPU: boolean;
    eq: number; longVal: number; shortVal: number; cashBefore: number;
  }>;
  selectedCode: string;
  amt: number;
  tab: string;
  [field: string]: unknown;
}

export interface OnlineEvent {
  id: string;
  ts: number;
  type: string;
  seat: number;
  moveId?: number | null;
  ok?: boolean;
  side?: string;
  code?: string;
  stockName?: string;
  stockNameEn?: string;
  amount?: number | null;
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
}

export interface RoleDef {
  id: string;
  img: string;
  char: string;
  color: string;
  name: string;
  en: string;
  start: number;
  [field: string]: unknown;
}

export interface GameBridge {
  G: GameState | null;
  setupMode: string;
  ROLES: RoleDef[];
  newsById(id: string): NewsDef;
  stockDefByCode(code: string): GameStock;
  newPlayer(name: string, i: number): GamePlayer;
  initGame(): void;
  startMonth(): void;
  settleMonth(): void;
  renderGame(): void;
  renderSettleScreen(moveRows: unknown, playerCards: unknown): void;
  renderSetup(): void;
  renderGallery(): void;
  renderTicker(): void;
  renderDraw(): void;
  showScreen(id: string): void;
  playWinAnim(): void;
  showWin(confetti?: boolean): void;
  cpuTakeTurn(): Promise<void>;
  endTurn(): void;
  cur(): GamePlayer;
  netWorth(p: GamePlayer): number;
  roleById(id: string): RoleDef;
  isEN(): boolean;
  tr(html: string): string;
  setLang(lang: string): void;
  setSetupMode(m: string): void;
  playActionAnim(
    p: GamePlayer,
    a: { id: string; name: string; enName?: string },
    reveal: () => string | null,
    done: () => void,
    opts?: { totalMs?: number },
  ): void;
  actionsFor(p: GamePlayer): Array<{ id: string; name: string; enName?: string }>;
  showTradePopup(o: {
    ok: boolean; side: string; title: string;
    rows?: Array<[string, string]>; note?: string; reason?: string;
  }, silent?: boolean): void;
  closeTradePopup(): void;
  doBuy(amount: number, opts?: { code?: string; silent?: boolean }): boolean;
  applyOnlineMove(seat: number, kind: string, fields: {
    tradeSide?: string; stockCode?: string; tradeAmountNtd?: number;
    closeAll?: boolean; specialActionId?: string;
    interactTargetSeat?: number | null;
  }): OnlineEvent[];
  resolveInteract(seat: number, targetSeat: number | null,
    opts?: { cpu?: boolean }): OnlineEvent | null;
  cpuResolveInteract(seat: number): OnlineEvent | null;
  autoInteractTarget(seat: number, cpuStyle: boolean): number | null | undefined;
  interactPending(): boolean;
  playInteractDrawAnim(done?: () => void): void;
  playOnlyfansRevealAnim(done?: () => void): void;
  setExpoPosterImg(img: string): void;
  setTravelPosterImg(img: string): void;
  setEventImgs(map: Record<string, string>): void;
  playInteractEventAnim(ev: OnlineEvent, done?: () => void): void;
  renderInteractPanel(): void;
  isInteractMonth(m: number): boolean;
  interactDrawCount(n: number): number;
  applyOnlineTimeout(seat: number): OnlineEvent[];
  cpuDriveOnline(seat: number): OnlineEvent[];
  panelPlayer(): GamePlayer;
  viewerSeat(): number | null;
  fmt(v: number): string;
  sfx(name: string): void;
}

export const __game: GameBridge;
