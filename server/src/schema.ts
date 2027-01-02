import { integer, primaryKey, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

/* Online rooms for Dominate TW Stock. At most 25 unexpired rooms exist
   at once. expires_at is the current phase deadline, enforced lazily
   on every room action: lobby 15 min (then release), role picking
   2 min (then unlocked players auto-random-lock, +60s host-init
   grace), battle 2 hours from game start (then release). Lobby and
   picking time do not count toward the 2-hour battle. Two watchdog
   releases sit on top of the phase deadlines, in every phase: a room
   where every device heartbeat has been silent for 2 minutes (everyone
   closed the game without leaving) releases, and a room with no human
   touch/key operation on any device for 10 minutes (everyone idle;
   polling and driver records do not count) releases.
   last_human_activity_at is that touch clock, refreshed by human
   actions and by the touch age each device reports on its poll.

   Room settings and the whole shared battle live in the fixed
   typed columns below: the elected driver records named battle
   fields, and each field lands in its own column or child table.
   Battle child rows carry state_version; rooms.version names the
   one complete recorded battle readers may see, so a replacement
   can be written before it becomes visible. */
export const rooms = sqliteTable("rooms", {
  code: text("code").primaryKey(),
  phase: text("phase", { enum: ["lobby", "picking", "playing", "finished"] }).notNull(),
  goalNtd: integer("goal_ntd").notNull(),
  dividendRate: real("dividend_rate").notNull(),
  marginEnabled: integer("margin_enabled").notNull(),
  hostDeviceTag: text("host_device_tag").notNull().default(""),
  version: integer("version").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  expiresAt: integer("expires_at").notNull(),
  graceUsed: integer("grace_used").notNull().default(0),
  /* Server board startup (month 1 generation once everyone has
     locked): idle before all-locked, preparing while an attempt
     runs, failed after the failure cap. Exactly one startup
     attempt per room holds the lease (token + expiry) at a time:
     concurrent polls see preparing without consuming an attempt,
     startupAttempts counts only attempts that actually failed
     (including a lease that expired with its worker gone, counted
     when the lease is reclaimed), and an attempt that lost its
     lease can no longer publish month 1. A failed picking room is
     sent back to the lobby at its grace deadline instead of
     rolling the grace window forward forever. */
  startupStatus: text("startup_status", {
    enum: ["idle", "preparing", "failed"],
  }).notNull().default("idle"),
  startupAttempts: integer("startup_attempts").notNull().default(0),
  startupLeaseToken: text("startup_lease_token"),
  startupLeaseExpiresAt: integer("startup_lease_expires_at").notNull().default(0),
  lastHumanActivityAt: integer("last_human_activity_at").notNull().default(0),
});

export const roomPlayers = sqliteTable("room_players", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  roomCode: text("room_code").notNull(),
  seat: integer("seat").notNull(),
  name: text("name").notNull(),
  seatDeviceTag: text("seat_device_tag").notNull(),
  roleId: text("role_id", {
    enum: [
      "engineer", "civil", "rich", "guru", "chicken",
      "influencer-busty", "influencer-dance",
    ],
  }),
  locked: integer("locked").notNull().default(0),
  lockedAt: integer("locked_at"),
  isHost: integer("is_host").notNull().default(0),
  lastSeenAt: integer("last_seen_at").notNull(),
  leftAt: integer("left_at"),
  seatReturnCode: text("seat_return_code"),
});

/* Simultaneous monthly turns: every player submits one typed turn
   move at a time (a trade, a special action, or done — final,
   never cancellable; the undone kind only remains so stale rows
   from old clients can be read and ignored by the driver)
   from their own device. Each move is stored only in the fixed
   columns below — trade side / stock code / NT$ amount / close-all
   flag for trades, special action id for specials, nothing extra
   for done. The elected driver device applies queued moves to the
   shared battle in server timestamp order (chip-pool impact order)
   and records one battle version per batch, marking moves
   applied. Moves dissolve with the room / month. move_receipt_tag
   is a one-off retry-dedupe tag minted per tap, unique in the room. */
export const roomTurnMoves = sqliteTable("room_turn_moves", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  roomCode: text("room_code").notNull(),
  seat: integer("seat").notNull(),
  month: integer("month").notNull(),
  kind: text("kind", { enum: ["trade", "special", "done", "undone", "interact"] }).notNull(),
  tradeSide: text("trade_side", { enum: ["buy", "sell", "short", "cover"] }),
  stockCode: text("stock_code"),
  tradeAmountNtd: integer("trade_amount_ntd"),
  closeAll: integer("close_all").notNull().default(0),
  specialActionId: text("special_action_id"),
  /* Interaction-card choice at settlement: target seat for a
     talisman sale / expo invitation; null keeps the talisman. */
  interactTargetSeat: integer("interact_target_seat"),
  moveReceiptTag: text("move_receipt_tag").notNull(),
  createdAt: integer("created_at").notNull(),
  appliedAt: integer("applied_at"),
  /* Terminal outcome, stamped in the same batch that publishes
     the board: applied = executed on the board; game_ended =
     accepted before a winning move but never executed because
     the match ended first. Null while still queued. */
  outcome: text("outcome", { enum: ["applied", "game_ended"] }),
});

/* Spectators (e.g. a TV): watch public info only, never occupy a
   player seat and never count toward the room limit. */
export const roomSpectators = sqliteTable("room_spectators", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  roomCode: text("room_code").notNull(),
  name: text("name").notNull(),
  screenDeviceTag: text("screen_device_tag").notNull(),
  lastSeenAt: integer("last_seen_at").notNull(),
  screenReturnCode: text("screen_return_code"),
});

/* One row per recorded battle version: the scalar month/market
   fields. Planned moves, news truth and the pending follow-up
   headline are secret columns the server redacts per reader. */
export const roomBattle = sqliteTable("room_battle", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  screen: text("screen", { enum: ["game", "settle", "win"] }).notNull(),
  month: integer("month").notNull(),
  turnSeat: integer("turn_seat").notNull(),
  winnerSeat: integer("winner_seat"),
  winMonth: integer("win_month"),
  pendingSettle: integer("pending_settle").notNull(),
  timeoutFinal: integer("timeout_final").notNull(),
  finalSettled: integer("final_settled").notNull(),
  settledMonth: integer("settled_month"),
  newsId: text("news_id").notNull(),
  pendingNewsId: text("pending_news_id"),
  newsTrue: integer("news_true"),
  newsCounted: integer("news_counted").notNull(),
  newsTrueCount: integer("news_true_count").notNull(),
  newsTotal: integer("news_total").notNull(),
  marketTrendPct: real("market_trend_pct").notNull(),
  marketBasePct: real("market_base_pct").notNull(),
  marketMovePct: real("market_move_pct"),
  marketLastMovePct: real("market_last_move_pct"),
  restMovePct: real("rest_move_pct"),
  restLastMovePct: real("rest_last_move_pct"),
  tsmcWeight: real("tsmc_weight").notNull(),
  tsmcLastMovePct: real("tsmc_last_move_pct"),
  monthDeadlineAt: integer("month_deadline_at"),
  tradeMessage: text("trade_message").notNull(),
  tradeMessageSeat: integer("trade_message_seat"),
  plannedMovesPresent: integer("planned_moves_present").notNull(),
  settlePresent: integer("settle_present").notNull(),
  /* Interaction-card phase drawn at this settlement (months
     3/5/7/10/12 of each year, 4+ players): the month it belongs
     to and the server-stamped choice deadline. The draws
     themselves live in room_battle_interact_draws. */
  interactMonth: integer("interact_month"),
  /* OnlyFans pregnancy/family reveals pending this month's
     settlement animation; present flag distinguishes a redacted
     (unknown) copy from a known-empty one, like planned moves. */
  onlyfansRevealsPresent: integer("onlyfans_reveals_present").notNull().default(0),
  interactDeadlineAt: integer("interact_deadline_at"),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion] })]);

export const roomBattleOrder = sqliteTable("room_battle_order", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  position: integer("position").notNull(),
  seat: integer("seat").notNull(),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.position] })]);

export const roomBattleUsedClassics = sqliteTable("room_battle_used_classics", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  classicId: text("classic_id").notNull(),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.classicId] })]);

export const roomBattlePlannedMoves = sqliteTable("room_battle_planned_moves", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  stockCode: text("stock_code").notNull(),
  movePct: real("move_pct").notNull(),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.stockCode] })]);

export const roomBattleMoveAdjustments = sqliteTable("room_battle_move_adjustments", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  stockCode: text("stock_code").notNull(),
  adjustmentPct: real("adjustment_pct").notNull(),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.stockCode] })]);

/* Every player's battle fields, one typed column each. Positions,
   baby due months and the guru's frozen month-start book live in
   their own child tables below. */
export const roomBattlePlayers = sqliteTable("room_battle_players", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  seat: integer("seat").notNull(),
  name: text("name").notNull(),
  color: text("color").notNull(),
  roleId: text("role_id", {
    enum: [
      "engineer", "civil", "rich", "guru", "chicken",
      "influencer-busty", "influencer-dance",
    ],
  }).notNull(),
  isCpu: integer("is_cpu").notNull(),
  cashNtd: real("cash_ntd").notNull(),
  buys: integer("buys").notNull(),
  sells: integer("sells").notNull(),
  traded: integer("traded").notNull(),
  specialUsed: integer("special_used").notNull(),
  specialResultText: text("special_result_text"),
  done: integer("done").notNull(),
  salaryUpNtd: real("salary_up_ntd").notNull(),
  shopIncomeNtd: real("shop_income_ntd").notNull(),
  heat: integer("heat").notNull(),
  suspendedMonths: integer("suspended_months").notNull(),
  dadAsks: integer("dad_asks").notNull(),
  branches: integer("branches").notNull(),
  stores: integer("stores").notNull(),
  jobHops: integer("job_hops").notNull(),
  courses: integer("courses").notNull(),
  luckMonths: integer("luck_months").notNull(),
  babies: integer("babies").notNull(),
  intelStockCode: text("intel_stock_code"),
  intelDirection: text("intel_direction", { enum: ["漲", "跌", "盤整"] }),
  tenderCooldownMonths: integer("tender_cooldown_months").notNull(),
  career: text("career", { enum: ["tw", "foreign", "tw2"] }).notNull(),
  foreignMonths: integer("foreign_months").notNull(),
  leetcodeCooldownMonths: integer("leetcode_cooldown_months").notNull(),
  twBaseSalaryWan: real("tw_base_salary_wan").notNull(),
  leetcodeTries: integer("leetcode_tries").notNull(),
  contestCooldownMonths: integer("contest_cooldown_months").notNull(),
  contestChampion: integer("contest_champion").notNull(),
  blackCooldownMonths: integer("black_cooldown_months").notNull(),
  defendCooldownMonths: integer("defend_cooldown_months").notNull(),
  blackHitStockCode: text("black_hit_stock_code"),
  blackHitMonth: integer("black_hit_month"),
  blackHitByName: text("black_hit_by_name"),
  onlyfansBanned: integer("onlyfans_banned").notNull(),
  onlyfansUses: integer("onlyfans_uses").notNull(),
  onlyfansActive: integer("onlyfans_active").notNull(),
  onlyfansResumeMonth: integer("onlyfans_resume_month").notNull(),
  dateUses: integer("date_uses").notNull(),
  subscriptionUses: integer("subscription_uses").notNull(),
  lastSexMonth: integer("last_sex_month"),
  married: integer("married").notNull(),
  spouseAllowanceNtd: real("spouse_allowance_ntd").notNull().default(0),
  civilPromotions: integer("civil_promotions").notNull().default(0),
  /* Interaction-card effects: talismanMonth is the one month the
     talisman protects (0 = none); expoShieldUntilMonth is the
     last month with no occupational illness after an expo trip. */
  talismanMonth: integer("talisman_month").notNull().default(0),
  expoShieldUntilMonth: integer("expo_shield_until_month").notNull().default(0),
  corruptThisMonth: integer("corrupt_this_month").notNull(),
  statTrades: integer("stat_trades").notNull(),
  statSpecials: integer("stat_specials").notNull(),
  statCorrupt: integer("stat_corrupt").notNull(),
  statShorts: integer("stat_shorts").notNull(),
  monthStartCashNtd: real("month_start_cash_ntd"),
  monthStartHoldValueNtd: real("month_start_hold_value_ntd"),
  monthStartShortValueNtd: real("month_start_short_value_ntd"),
  monthStartNetWorthNtd: real("month_start_net_worth_ntd"),
  bankruptCount: integer("bankrupt_count").notNull(),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.seat] })]);

/* Long/short positions. book=current is the live book;
   book=frozen is the guru's public month-start book used to keep
   guru trades secret from other devices all month. */
export const roomBattlePositions = sqliteTable("room_battle_positions", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  seat: integer("seat").notNull(),
  book: text("book", { enum: ["current", "frozen"] }).notNull(),
  side: text("side", { enum: ["long", "short"] }).notNull(),
  stockCode: text("stock_code").notNull(),
  shares: real("shares").notNull(),
  avgPrice: real("avg_price").notNull(),
}, (t) => [primaryKey({
  columns: [t.roomCode, t.stateVersion, t.seat, t.book, t.side, t.stockCode],
})]);

export const roomBattleBabyDues = sqliteTable("room_battle_baby_dues", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  seat: integer("seat").notNull(),
  dueMonth: integer("due_month").notNull(),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.seat, t.dueMonth] })]);

/* Dynamic market fields per stock; the static catalogue (names,
   sector, volatility band) is rebuilt from the stock code. */
export const roomBattleStocks = sqliteTable("room_battle_stocks", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  stockCode: text("stock_code").notNull(),
  price: real("price").notNull(),
  trendPct: real("trend_pct").notNull(),
  lastMovePct: real("last_move_pct"),
  floatShares: real("float_shares"),
  monthStartPrice: real("month_start_price").notNull(),
  firstBuyPrice: real("first_buy_price"),
  firstSellPrice: real("first_sell_price"),
  maxBuyPrice: real("max_buy_price"),
  minSellPrice: real("min_sell_price"),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.stockCode] })]);

export const roomBattleStockHistory = sqliteTable("room_battle_stock_history", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  stockCode: text("stock_code").notNull(),
  pointIndex: integer("point_index").notNull(),
  price: real("price").notNull(),
}, (t) => [primaryKey({
  columns: [t.roomCode, t.stateVersion, t.stockCode, t.pointIndex],
})]);

export const roomBattleLogLines = sqliteTable("room_battle_log_lines", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  lineIndex: integer("line_index").notNull(),
  guruSecret: integer("guru_secret").notNull(),
  lineText: text("line_text").notNull(),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.lineIndex] })]);

/* Live-feed events other devices replay in their 3-second queue:
   one typed column per event field, never a nested document. */
export const roomBattleEvents = sqliteTable("room_battle_events", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  eventIndex: integer("event_index").notNull(),
  eventTag: text("event_tag").notNull(),
  occurredAt: integer("occurred_at").notNull(),
  type: text("type", {
    enum: ["trade", "special", "done", "undone", "timeout", "rejected", "interact"],
  }).notNull(),
  seat: integer("seat").notNull(),
  moveId: integer("move_id"),
  ok: integer("ok"),
  side: text("side", { enum: ["buy", "sell", "short", "cover"] }),
  stockCode: text("stock_code"),
  stockName: text("stock_name"),
  stockNameEn: text("stock_name_en"),
  amountNtd: real("amount_ntd"),
  actualNtd: real("actual_ntd"),
  shares: real("shares"),
  execPrice: real("exec_price"),
  impactPct: real("impact_pct"),
  profitNtd: real("profit_ntd"),
  cashNtd: real("cash_ntd"),
  buysLeft: integer("buys_left"),
  sellsLeft: integer("sells_left"),
  reasonText: text("reason_text"),
  actionId: text("action_id"),
  actionName: text("action_name"),
  actionNameEn: text("action_name_en"),
  resultText: text("result_text"),
  bought: integer("bought"),
  cpu: integer("cpu"),
  moveKind: text("move_kind", { enum: ["trade", "special", "done", "undone", "interact"] }),
  targetSeat: integer("target_seat"),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.eventIndex] })]);

export const roomBattleGuruFrozen = sqliteTable("room_battle_guru_frozen", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  seat: integer("seat").notNull(),
  cashNtd: real("cash_ntd").notNull(),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.seat] })]);

export const roomBattleNetWorthHistory = sqliteTable("room_battle_net_worth_history", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  month: integer("month").notNull(),
  seat: integer("seat").notNull(),
  netWorthNtd: real("net_worth_ntd").notNull(),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.month, t.seat] })]);

export const roomBattleSettleCards = sqliteTable("room_battle_settle_cards", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  seat: integer("seat").notNull(),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.seat] })]);

export const roomBattleSettleMoves = sqliteTable("room_battle_settle_moves", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  stockCode: text("stock_code").notNull(),
  movePct: real("move_pct").notNull(),
  previousPrice: real("previous_price").notNull(),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.stockCode] })]);

export const roomBattleSettleLines = sqliteTable("room_battle_settle_lines", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  seat: integer("seat").notNull(),
  lineIndex: integer("line_index").notNull(),
  labelText: text("label_text").notNull(),
  amountNtd: real("amount_ntd"),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.seat, t.lineIndex] })]);

export const roomBattleBankruptcies = sqliteTable("room_battle_bankruptcies", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  seat: integer("seat").notNull(),
  name: text("name").notNull(),
  color: text("color").notNull(),
  roleId: text("role_id", {
    enum: [
      "engineer", "civil", "rich", "guru", "chicken",
      "influencer-busty", "influencer-dance",
    ],
  }).notNull(),
  isCpu: integer("is_cpu").notNull(),
  netWorthNtd: real("net_worth_ntd").notNull(),
  longValueNtd: real("long_value_ntd").notNull(),
  shortValueNtd: real("short_value_ntd").notNull(),
  cashBeforeNtd: real("cash_before_ntd").notNull(),
}, (t) => [primaryKey({ columns: [t.roomCode, t.stateVersion, t.seat] })]);

/* Interaction-card draws for one settlement: who drew which card
   (talisman / expo), whether they have chosen, and whom they
   picked (talisman buyer / expo guest; null = kept the talisman
   or not chosen yet). */
export const roomBattleInteractDraws = sqliteTable("room_battle_interact_draws", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  drawIndex: integer("draw_index").notNull(),
  seat: integer("seat").notNull(),
  card: text("card", { enum: ["talisman", "expo", "expo-travel"] }).notNull(),
  resolved: integer("resolved").notNull().default(0),
  targetSeat: integer("target_seat"),
}, (t) => [primaryKey({
  columns: [t.roomCode, t.stateVersion, t.drawIndex],
})]);

/* OnlyFans settlement reveals: pregnancy / family-discovery outcome
   held secret during the month, revealed by animation to everyone
   at settlement. One row per reveal (duplicate streamer roles can
   reveal in the same month). */
export const roomBattleOnlyfansReveals = sqliteTable("room_battle_onlyfans_reveals", {
  roomCode: text("room_code").notNull(),
  stateVersion: integer("state_version").notNull(),
  revealIndex: integer("reveal_index").notNull(),
  seat: integer("seat").notNull(),
  month: integer("month").notNull(),
  revealText: text("reveal_text").notNull(),
}, (t) => [primaryKey({
  columns: [t.roomCode, t.stateVersion, t.revealIndex],
})]);

/* Connection / picking / battle-start room flow marks, marked by
   devices at key moments (join, lock, all-locked, init recording,
   confirmation) and by the server when an init record lands or is
   refused. Fixed typed columns only: event name, seat, phase,
   battle version, a short error code and timing — never names,
   device tags, return codes or free text. Marks dissolve with
   their room like every other room row (a day-old prune on
   write is only a backstop), and only devices seated in that
   room can read them; they exist so a failed start can be
   checked from what actually happened on each device. */
export const roomFlowMarks = sqliteTable("room_flow_marks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  roomCode: text("room_code").notNull(),
  seat: integer("seat"),
  isHost: integer("is_host").notNull().default(0),
  isSpectator: integer("is_spectator").notNull().default(0),
  event: text("event", {
    enum: [
      "room_created", "room_create_failed", "joined", "join_failed",
      "spectator_joined", "spectator_join_failed", "return_failed",
      "picking_started", "picking_start_failed", "role_locked",
      "role_lock_failed", "all_locked_seen", "init_generated",
      "init_waiting", "init_send_failed", "init_rejected",
      "init_recorded", "init_confirmed", "battle_shown",
      "poll_failed", "room_exited",
    ],
  }).notNull(),
  phase: text("phase", { enum: ["lobby", "picking", "playing", "finished"] }),
  stateVersion: integer("state_version"),
  errorCode: text("error_code"),
  durationMs: integer("duration_ms"),
  playerCount: integer("player_count"),
  createdAt: integer("created_at").notNull(),
});
