CREATE TABLE room_battle (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  screen TEXT NOT NULL,
  month INTEGER NOT NULL,
  turn_seat INTEGER NOT NULL,
  winner_seat INTEGER,
  win_month INTEGER,
  pending_settle INTEGER NOT NULL,
  timeout_final INTEGER NOT NULL,
  final_settled INTEGER NOT NULL,
  settled_month INTEGER,
  news_id TEXT NOT NULL,
  pending_news_id TEXT,
  news_true INTEGER,
  news_counted INTEGER NOT NULL,
  news_true_count INTEGER NOT NULL,
  news_total INTEGER NOT NULL,
  market_trend_pct REAL NOT NULL,
  market_base_pct REAL NOT NULL,
  market_move_pct REAL,
  market_last_move_pct REAL,
  rest_move_pct REAL,
  rest_last_move_pct REAL,
  tsmc_weight REAL NOT NULL,
  tsmc_last_move_pct REAL,
  month_deadline_at INTEGER,
  trade_message TEXT NOT NULL,
  trade_message_seat INTEGER,
  planned_moves_present INTEGER NOT NULL,
  settle_present INTEGER NOT NULL,
  PRIMARY KEY (room_code, state_version)
)
--> statement-breakpoint
CREATE TABLE room_battle_order (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  position INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  PRIMARY KEY (room_code, state_version, position)
)
--> statement-breakpoint
CREATE TABLE room_battle_used_classics (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  classic_id TEXT NOT NULL,
  PRIMARY KEY (room_code, state_version, classic_id)
)
--> statement-breakpoint
CREATE TABLE room_battle_planned_moves (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  stock_code TEXT,
  move_pct REAL NOT NULL,
  PRIMARY KEY (room_code, state_version, stock_code)
)
--> statement-breakpoint
CREATE TABLE room_battle_move_adjustments (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  stock_code TEXT,
  adjustment_pct REAL NOT NULL,
  PRIMARY KEY (room_code, state_version, stock_code)
)
--> statement-breakpoint
CREATE TABLE room_battle_players (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  role_id TEXT NOT NULL,
  is_cpu INTEGER NOT NULL,
  cash_ntd REAL,
  buys INTEGER NOT NULL,
  sells INTEGER NOT NULL,
  traded INTEGER NOT NULL,
  special_used INTEGER NOT NULL,
  special_result_html TEXT,
  done INTEGER NOT NULL,
  salary_up_ntd REAL NOT NULL,
  shop_income_ntd REAL NOT NULL,
  heat INTEGER NOT NULL,
  suspended_months INTEGER NOT NULL,
  dad_asks INTEGER NOT NULL,
  branches INTEGER NOT NULL,
  stores INTEGER NOT NULL,
  job_hops INTEGER NOT NULL,
  courses INTEGER NOT NULL,
  luck_months INTEGER NOT NULL,
  babies INTEGER NOT NULL,
  intel_stock_code TEXT,
  intel_direction TEXT,
  tender_cooldown_months INTEGER NOT NULL,
  career TEXT NOT NULL,
  foreign_months INTEGER NOT NULL,
  leetcode_cooldown_months INTEGER NOT NULL,
  tw_base_salary_wan REAL NOT NULL,
  leetcode_tries INTEGER NOT NULL,
  contest_cooldown_months INTEGER NOT NULL,
  contest_champion INTEGER NOT NULL,
  black_cooldown_months INTEGER NOT NULL,
  defend_cooldown_months INTEGER NOT NULL,
  black_hit_stock_code TEXT,
  black_hit_month INTEGER,
  black_hit_by_name TEXT,
  onlyfans_banned INTEGER NOT NULL,
  onlyfans_uses INTEGER NOT NULL,
  onlyfans_active INTEGER NOT NULL,
  onlyfans_resume_month INTEGER NOT NULL,
  date_uses INTEGER NOT NULL,
  subscription_uses INTEGER NOT NULL,
  last_sex_month INTEGER,
  married INTEGER NOT NULL,
  corrupt_this_month INTEGER NOT NULL,
  stat_trades INTEGER NOT NULL,
  stat_specials INTEGER NOT NULL,
  stat_corrupt INTEGER NOT NULL,
  stat_shorts INTEGER NOT NULL,
  month_start_cash_ntd REAL,
  month_start_hold_value_ntd REAL,
  month_start_short_value_ntd REAL,
  month_start_net_worth_ntd REAL,
  bankrupt_count INTEGER NOT NULL,
  PRIMARY KEY (room_code, state_version, seat)
)
--> statement-breakpoint
CREATE TABLE room_battle_positions (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  book TEXT NOT NULL,
  side TEXT,
  stock_code TEXT,
  shares REAL,
  avg_price REAL NOT NULL,
  PRIMARY KEY (room_code, state_version, seat, book, side, stock_code)
)
--> statement-breakpoint
CREATE TABLE room_battle_baby_dues (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  due_month INTEGER NOT NULL,
  PRIMARY KEY (room_code, state_version, seat, due_month)
)
--> statement-breakpoint
CREATE TABLE room_battle_stocks (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  stock_code TEXT,
  price REAL NOT NULL,
  trend_pct REAL NOT NULL,
  last_move_pct REAL,
  float_shares REAL,
  month_start_price REAL NOT NULL,
  first_buy_price REAL,
  first_sell_price REAL,
  max_buy_price REAL,
  min_sell_price REAL,
  PRIMARY KEY (room_code, state_version, stock_code)
)
--> statement-breakpoint
CREATE TABLE room_battle_stock_history (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  stock_code TEXT,
  point_index INTEGER NOT NULL,
  price REAL NOT NULL,
  PRIMARY KEY (room_code, state_version, stock_code, point_index)
)
--> statement-breakpoint
CREATE TABLE room_battle_log_lines (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  line_index INTEGER NOT NULL,
  guru_secret INTEGER NOT NULL,
  line_text TEXT NOT NULL,
  PRIMARY KEY (room_code, state_version, line_index)
)
--> statement-breakpoint
CREATE TABLE room_battle_events (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  event_index INTEGER NOT NULL,
  event_key TEXT NOT NULL,
  occurred_at INTEGER NOT NULL,
  type TEXT NOT NULL,
  seat INTEGER NOT NULL,
  move_id INTEGER,
  ok INTEGER,
  side TEXT,
  stock_code TEXT,
  stock_name TEXT,
  stock_name_en TEXT,
  amount_ntd REAL,
  actual_ntd REAL,
  shares REAL,
  exec_price REAL,
  impact_pct REAL,
  profit_ntd REAL,
  cash_ntd REAL,
  buys_left INTEGER,
  sells_left INTEGER,
  reason_text TEXT,
  action_id TEXT,
  action_name TEXT,
  action_name_en TEXT,
  result_html TEXT,
  bought INTEGER,
  cpu INTEGER,
  move_kind TEXT,
  PRIMARY KEY (room_code, state_version, event_index)
)
--> statement-breakpoint
CREATE TABLE room_battle_guru_frozen (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  cash_ntd REAL,
  PRIMARY KEY (room_code, state_version, seat)
)
--> statement-breakpoint
CREATE TABLE room_battle_net_worth_history (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  month INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  net_worth_ntd REAL NOT NULL,
  PRIMARY KEY (room_code, state_version, month, seat)
)
--> statement-breakpoint
CREATE TABLE room_battle_settle_cards (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  PRIMARY KEY (room_code, state_version, seat)
)
--> statement-breakpoint
CREATE TABLE room_battle_settle_moves (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  stock_code TEXT,
  move_pct REAL NOT NULL,
  previous_price REAL NOT NULL,
  PRIMARY KEY (room_code, state_version, stock_code)
)
--> statement-breakpoint
CREATE TABLE room_battle_settle_lines (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  line_index INTEGER NOT NULL,
  label_text TEXT NOT NULL,
  amount_ntd REAL,
  PRIMARY KEY (room_code, state_version, seat, line_index)
)
--> statement-breakpoint
CREATE TABLE room_battle_bankruptcies (
  room_code TEXT NOT NULL,
  state_version INTEGER NOT NULL,
  seat INTEGER NOT NULL,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  role_id TEXT NOT NULL,
  is_cpu INTEGER NOT NULL,
  net_worth_ntd REAL NOT NULL,
  long_value_ntd REAL NOT NULL,
  short_value_ntd REAL NOT NULL,
  cash_before_ntd REAL NOT NULL,
  PRIMARY KEY (room_code, state_version, seat)
)
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle (room_code, state_version, screen, month, turn_seat, winner_seat, win_month, pending_settle, timeout_final, final_settled, settled_month, news_id, pending_news_id, news_true, news_counted, news_true_count, news_total, market_trend_pct, market_base_pct, market_move_pct, market_last_move_pct, rest_move_pct, rest_last_move_pct, tsmc_weight, tsmc_last_move_pct, month_deadline_at, trade_message, trade_message_seat, planned_moves_present, settle_present)
SELECT r.code, r.version, CASE WHEN json_extract(r.state_json,'$.screen') IN ('game','settle','win') THEN json_extract(r.state_json,'$.screen') ELSE 'game' END, COALESCE(json_extract(r.state_json,'$.g.month'),1), COALESCE(json_extract(r.state_json,'$.g.turnIdx'),0), json_extract(r.state_json,'$.g.winnerIdx'), json_extract(r.state_json,'$.g.winMonth'), COALESCE(json_extract(r.state_json,'$.g.pendingSettle'),0), COALESCE(json_extract(r.state_json,'$.g.timeoutFinal'),0), COALESCE(json_extract(r.state_json,'$.g.finalSettled'),0), json_extract(r.state_json,'$.g.settledForMonth'), CASE WHEN json_extract(r.state_json,'$.g.news.id') IN ('tw1990','asia1997','dotcom2000','sars2003','gfc2008','euro2011','china2015','trade2018','covid2020','ship2022','rate2022','ai2023','yageo2018','yageoCrash2018','tsmc2800') THEN json_extract(r.state_json,'$.g.news.id') WHEN json_extract(r.state_json,'$.g.news.t')='黃仁勳來台逛夜市吃麻辣鍋，AI 股集體狂歡' THEN 'news-0' WHEN json_extract(r.state_json,'$.g.news.t')='AI 伺服器訂單爆滿，供應鏈全面缺貨' THEN 'news-1' WHEN json_extract(r.state_json,'$.g.news.t')='外資獲利了結，台股賣壓沉重' THEN 'news-2' WHEN json_extract(r.state_json,'$.g.news.t')='國安基金宣布進場護盤' THEN 'news-3' WHEN json_extract(r.state_json,'$.g.news.t')='Covid 新變種病毒現蹤，疫苗股噴出' THEN 'news-4' WHEN json_extract(r.state_json,'$.g.news.t')='政府網站遭大規模駭客攻擊，資安股受惠' THEN 'news-5' WHEN json_extract(r.state_json,'$.g.news.t')='寒流來襲，火鍋店大排長龍' THEN 'news-6' WHEN json_extract(r.state_json,'$.g.news.t')='食安風暴擴大，餐飲股重挫' THEN 'news-7' WHEN json_extract(r.state_json,'$.g.news.t')='紅海航運危機，運價飆漲' THEN 'news-8' WHEN json_extract(r.state_json,'$.g.news.t')='航運運價崩跌，市場供過於求' THEN 'news-9' WHEN json_extract(r.state_json,'$.g.news.t')='央行升息，金融股利差擴大' THEN 'news-10' WHEN json_extract(r.state_json,'$.g.news.t')='Fed 釋出降息訊號，全球股市大漲' THEN 'news-11' WHEN json_extract(r.state_json,'$.g.news.t')='美國 CPI 高於預期，市場恐慌殺盤' THEN 'news-12' WHEN json_extract(r.state_json,'$.g.news.t')='台幣大貶，出口股匯兌收益爆棚' THEN 'news-13' WHEN json_extract(r.state_json,'$.g.news.t')='高股息 ETF 募集熱潮，存股大軍進場' THEN 'news-14' WHEN json_extract(r.state_json,'$.g.news.t')='選舉行情啟動，內需股先行' THEN 'news-15' WHEN json_extract(r.state_json,'$.g.news.t')='颱風假連放，超商囤貨潮爆發' THEN 'news-16' WHEN json_extract(r.state_json,'$.g.news.t')='被動元件漲價潮，國巨訂單滿載' THEN 'news-17' WHEN json_extract(r.state_json,'$.g.news.t')='主力出貨傳聞，電子股盤中急殺' THEN 'news-18' WHEN json_extract(r.state_json,'$.g.news.t')='疫苗通過國際認證，海外訂單到手' THEN 'news-19' WHEN json_extract(r.state_json,'$.g.news.t')='資安法上路，企業強制加碼資安預算' THEN 'news-20' WHEN json_extract(r.state_json,'$.g.news.t')='超商聯名爆款全台瘋搶，零售股大漲' THEN 'news-21' WHEN json_extract(r.state_json,'$.g.news.t')='金融股配息優於預期，存股族加碼' THEN 'news-22' WHEN json_extract(r.state_json,'$.g.news.t')='觀光爆發，餐飲零售雙旺' THEN 'news-23' WHEN json_extract(r.state_json,'$.g.news.t')='平靜的一個月，市場無重大新聞' THEN 'news-24' WHEN json_extract(r.state_json,'$.g.news.t')='Starlink 新一代衛星訂單大增，華通衛星板產能滿載' THEN 'news-25' WHEN json_extract(r.state_json,'$.g.news.t')='太空競賽升溫，各國加碼低軌衛星佈建' THEN 'news-26' WHEN json_extract(r.state_json,'$.g.news.t')='衛星發射失敗，低軌概念股重挫' THEN 'news-27' WHEN json_extract(r.state_json,'$.g.news.t')='Starlink 訂單遞延傳聞，華通急打臉' THEN 'news-28' WHEN json_extract(r.state_json,'$.g.news.t')='AI 超級週期確認，台積電產能被訂爆' THEN 'news-29' WHEN json_extract(r.state_json,'$.g.news.t')='Covid 疫情正式落幕，全球解封消費爆發' THEN 'news-30' WHEN json_extract(r.state_json,'$.g.news.t')='黃仁勳緋聞傳聞瘋傳，科技股重挫' THEN 'news-31' WHEN json_extract(r.state_json,'$.g.news.t')='美國擴大半導體禁令，台廠受衝擊' THEN 'news-32' WHEN json_extract(r.state_json,'$.g.news.t')='台積電海外新廠量產順利，獲利創新高' THEN 'news-33' ELSE 'news-0' END, CASE WHEN json_type(r.state_json,'$.g.pendingNews')='object' THEN CASE WHEN json_extract(r.state_json,'$.g.pendingNews.id') IN ('tw1990','asia1997','dotcom2000','sars2003','gfc2008','euro2011','china2015','trade2018','covid2020','ship2022','rate2022','ai2023','yageo2018','yageoCrash2018','tsmc2800') THEN json_extract(r.state_json,'$.g.pendingNews.id') WHEN json_extract(r.state_json,'$.g.pendingNews.t')='黃仁勳來台逛夜市吃麻辣鍋，AI 股集體狂歡' THEN 'news-0' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='AI 伺服器訂單爆滿，供應鏈全面缺貨' THEN 'news-1' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='外資獲利了結，台股賣壓沉重' THEN 'news-2' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='國安基金宣布進場護盤' THEN 'news-3' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='Covid 新變種病毒現蹤，疫苗股噴出' THEN 'news-4' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='政府網站遭大規模駭客攻擊，資安股受惠' THEN 'news-5' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='寒流來襲，火鍋店大排長龍' THEN 'news-6' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='食安風暴擴大，餐飲股重挫' THEN 'news-7' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='紅海航運危機，運價飆漲' THEN 'news-8' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='航運運價崩跌，市場供過於求' THEN 'news-9' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='央行升息，金融股利差擴大' THEN 'news-10' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='Fed 釋出降息訊號，全球股市大漲' THEN 'news-11' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='美國 CPI 高於預期，市場恐慌殺盤' THEN 'news-12' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='台幣大貶，出口股匯兌收益爆棚' THEN 'news-13' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='高股息 ETF 募集熱潮，存股大軍進場' THEN 'news-14' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='選舉行情啟動，內需股先行' THEN 'news-15' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='颱風假連放，超商囤貨潮爆發' THEN 'news-16' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='被動元件漲價潮，國巨訂單滿載' THEN 'news-17' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='主力出貨傳聞，電子股盤中急殺' THEN 'news-18' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='疫苗通過國際認證，海外訂單到手' THEN 'news-19' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='資安法上路，企業強制加碼資安預算' THEN 'news-20' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='超商聯名爆款全台瘋搶，零售股大漲' THEN 'news-21' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='金融股配息優於預期，存股族加碼' THEN 'news-22' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='觀光爆發，餐飲零售雙旺' THEN 'news-23' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='平靜的一個月，市場無重大新聞' THEN 'news-24' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='Starlink 新一代衛星訂單大增，華通衛星板產能滿載' THEN 'news-25' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='太空競賽升溫，各國加碼低軌衛星佈建' THEN 'news-26' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='衛星發射失敗，低軌概念股重挫' THEN 'news-27' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='Starlink 訂單遞延傳聞，華通急打臉' THEN 'news-28' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='AI 超級週期確認，台積電產能被訂爆' THEN 'news-29' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='Covid 疫情正式落幕，全球解封消費爆發' THEN 'news-30' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='黃仁勳緋聞傳聞瘋傳，科技股重挫' THEN 'news-31' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='美國擴大半導體禁令，台廠受衝擊' THEN 'news-32' WHEN json_extract(r.state_json,'$.g.pendingNews.t')='台積電海外新廠量產順利，獲利創新高' THEN 'news-33' ELSE 'news-0' END ELSE NULL END, json_extract(r.state_json,'$.g.newsTrue'), COALESCE(json_extract(r.state_json,'$.g.newsCounted'),0), COALESCE(json_extract(r.state_json,'$.g.newsStats.trueCount'),0), COALESCE(json_extract(r.state_json,'$.g.newsStats.total'),0), COALESCE(json_extract(r.state_json,'$.g.marketTrend'),0), COALESCE(json_extract(r.state_json,'$.g.marketBase'),0), json_extract(r.state_json,'$.g.marketMove'), json_extract(r.state_json,'$.g.marketLastMove'), json_extract(r.state_json,'$.g.restMove'), json_extract(r.state_json,'$.g.restLastMove'), COALESCE(json_extract(r.state_json,'$.g.tsmcWeight'),0.5), json_extract(r.state_json,'$.g.tsmcLastMove'), json_extract(r.state_json,'$.g.monthDeadline'), COALESCE(json_extract(r.state_json,'$.g.tradeMsg'),''), json_extract(r.state_json,'$.g.tradeMsgSeat'), CASE WHEN json_type(r.state_json,'$.g.moves')='object' THEN 1 ELSE 0 END, CASE WHEN json_type(r.state_json,'$.g.settleData')='object' THEN 1 ELSE 0 END
FROM rooms r
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object'
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_order (room_code, state_version, position, seat)
SELECT r.code, r.version, o.key, o.value
FROM rooms r, json_each(r.state_json,'$.g.order') o
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object'
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_used_classics (room_code, state_version, classic_id)
SELECT r.code, r.version, u.key
FROM rooms r, json_each(r.state_json,'$.g.usedClassic') u
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND u.value=1 AND u.key IN ('tw1990','asia1997','dotcom2000','sars2003','gfc2008','euro2011','china2015','trade2018','covid2020','ship2022','rate2022','ai2023','yageo2018','yageoCrash2018','tsmc2800')
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_planned_moves (room_code, state_version, stock_code, move_pct)
SELECT r.code, r.version, m.key, m.value
FROM rooms r, json_each(r.state_json,'$.g.moves') m
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND m.key IN ('2330','2327','6547','7765','2313','7723','2603','2881','2912','00631L','00988')
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_move_adjustments (room_code, state_version, stock_code, adjustment_pct)
SELECT r.code, r.version, m.key, m.value
FROM rooms r, json_each(r.state_json,'$.g.onlineMoveAdj') m
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND m.key IN ('2330','2327','6547','7765','2313','7723','2603','2881','2912','00631L','00988')
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_players (room_code, state_version, seat, name, color, role_id, is_cpu, cash_ntd, buys, sells, traded, special_used, special_result_html, done, salary_up_ntd, shop_income_ntd, heat, suspended_months, dad_asks, branches, stores, job_hops, courses, luck_months, babies, intel_stock_code, intel_direction, tender_cooldown_months, career, foreign_months, leetcode_cooldown_months, tw_base_salary_wan, leetcode_tries, contest_cooldown_months, contest_champion, black_cooldown_months, defend_cooldown_months, black_hit_stock_code, black_hit_month, black_hit_by_name, onlyfans_banned, onlyfans_uses, onlyfans_active, onlyfans_resume_month, date_uses, subscription_uses, last_sex_month, married, corrupt_this_month, stat_trades, stat_specials, stat_corrupt, stat_shorts, month_start_cash_ntd, month_start_hold_value_ntd, month_start_short_value_ntd, month_start_net_worth_ntd, bankrupt_count)
SELECT r.code, r.version, p.key, COALESCE(json_extract(p.value,'$.name'),'玩家'), COALESCE(json_extract(p.value,'$.color'),'#888888'), CASE WHEN json_extract(p.value,'$.roleId') IN ('engineer','civil','rich','guru','chicken','influencer-busty','influencer-dance') THEN json_extract(p.value,'$.roleId') ELSE 'engineer' END, COALESCE(json_extract(p.value,'$.isCPU'),0), COALESCE(json_extract(p.value,'$.cash'),0), COALESCE(json_extract(p.value,'$.buys'),0), COALESCE(json_extract(p.value,'$.sells'),0), COALESCE(json_extract(p.value,'$.traded'),0), COALESCE(json_extract(p.value,'$.specialUsed'),0), json_extract(p.value,'$.specialResult'), COALESCE(json_extract(p.value,'$.done'),0), COALESCE(json_extract(p.value,'$.salaryUp'),0), COALESCE(json_extract(p.value,'$.shopIncome'),0), COALESCE(json_extract(p.value,'$.heat'),0), COALESCE(json_extract(p.value,'$.suspended'),0), COALESCE(json_extract(p.value,'$.dadAsks'),0), COALESCE(json_extract(p.value,'$.branches'),0), COALESCE(json_extract(p.value,'$.stores'),0), COALESCE(json_extract(p.value,'$.jobHops'),0), COALESCE(json_extract(p.value,'$.courses'),0), COALESCE(json_extract(p.value,'$.luck'),0), COALESCE(json_extract(p.value,'$.babies'),0), json_extract(p.value,'$.intel.code'), json_extract(p.value,'$.intel.dir'), COALESCE(json_extract(p.value,'$.tenderCd'),0), CASE WHEN json_extract(p.value,'$.career') IN ('tw','foreign','tw2') THEN json_extract(p.value,'$.career') ELSE 'tw' END, COALESCE(json_extract(p.value,'$.foreignMonths'),0), COALESCE(json_extract(p.value,'$.leetcodeCd'),0), COALESCE(json_extract(p.value,'$.twBaseSalary'),0), COALESCE(json_extract(p.value,'$.leetcodeTries'),0), COALESCE(json_extract(p.value,'$.contestCd'),0), COALESCE(json_extract(p.value,'$.contestChamp'),0), COALESCE(json_extract(p.value,'$.blackCd'),0), COALESCE(json_extract(p.value,'$.defendCd'),0), json_extract(p.value,'$.blackHit.code'), json_extract(p.value,'$.blackHit.month'), json_extract(p.value,'$.blackHit.by'), COALESCE(json_extract(p.value,'$.onlyfansBanned'),0), COALESCE(json_extract(p.value,'$.onlyfansUses'),0), COALESCE(json_extract(p.value,'$.onlyfansActive'),0), COALESCE(json_extract(p.value,'$.onlyfansResumeMonth'),0), COALESCE(json_extract(p.value,'$.dateUses'),0), COALESCE(json_extract(p.value,'$.subUses'),0), json_extract(p.value,'$.lastSexMonth'), COALESCE(json_extract(p.value,'$.married'),0), COALESCE(json_extract(p.value,'$.corruptThisMonth'),0), COALESCE(json_extract(p.value,'$.stats.trades'),0), COALESCE(json_extract(p.value,'$.stats.specials'),0), COALESCE(json_extract(p.value,'$.stats.corrupt'),0), COALESCE(json_extract(p.value,'$.stats.shorts'),0), json_extract(p.value,'$.monthStart.cash'), json_extract(p.value,'$.monthStart.hold'), json_extract(p.value,'$.monthStart.short'), json_extract(p.value,'$.monthStart.nw'), COALESCE(json_extract(p.value,'$.bankruptCount'),0)
FROM rooms r, json_each(r.state_json,'$.g.players') p
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object'
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_positions (room_code, state_version, seat, book, side, stock_code, shares, avg_price)
SELECT r.code, r.version, p.key, 'current', 'long', h.key, COALESCE(json_extract(h.value,'$.shares'),0), COALESCE(json_extract(h.value,'$.avg'),0)
FROM rooms r, json_each(r.state_json,'$.g.players') p, json_each(p.value,'$.holdings') h
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND h.key IN ('2330','2327','6547','7765','2313','7723','2603','2881','2912','00631L','00988') AND COALESCE(json_extract(h.value,'$.shares'),0)>0
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_positions (room_code, state_version, seat, book, side, stock_code, shares, avg_price)
SELECT r.code, r.version, p.key, 'current', 'short', h.key, COALESCE(json_extract(h.value,'$.shares'),0), COALESCE(json_extract(h.value,'$.avg'),0)
FROM rooms r, json_each(r.state_json,'$.g.players') p, json_each(p.value,'$.shorts') h
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND h.key IN ('2330','2327','6547','7765','2313','7723','2603','2881','2912','00631L','00988') AND COALESCE(json_extract(h.value,'$.shares'),0)>0
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_positions (room_code, state_version, seat, book, side, stock_code, shares, avg_price)
SELECT r.code, r.version, json_extract(f.value,'$.seat'), 'frozen', 'long', h.key, COALESCE(json_extract(h.value,'$.shares'),0), COALESCE(json_extract(h.value,'$.avg'),0)
FROM rooms r, json_each(r.state_json,'$.g.guruFrozen') f, json_each(f.value,'$.holdings') h
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND h.key IN ('2330','2327','6547','7765','2313','7723','2603','2881','2912','00631L','00988') AND COALESCE(json_extract(h.value,'$.shares'),0)>0
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_positions (room_code, state_version, seat, book, side, stock_code, shares, avg_price)
SELECT r.code, r.version, json_extract(f.value,'$.seat'), 'frozen', 'short', h.key, COALESCE(json_extract(h.value,'$.shares'),0), COALESCE(json_extract(h.value,'$.avg'),0)
FROM rooms r, json_each(r.state_json,'$.g.guruFrozen') f, json_each(f.value,'$.shorts') h
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND h.key IN ('2330','2327','6547','7765','2313','7723','2603','2881','2912','00631L','00988') AND COALESCE(json_extract(h.value,'$.shares'),0)>0
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_guru_frozen (room_code, state_version, seat, cash_ntd)
SELECT r.code, r.version, json_extract(f.value,'$.seat'), COALESCE(json_extract(f.value,'$.cash'),0)
FROM rooms r, json_each(r.state_json,'$.g.guruFrozen') f
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object'
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_baby_dues (room_code, state_version, seat, due_month)
SELECT r.code, r.version, p.key, json_extract(e.value,'$.month')
FROM rooms r, json_each(r.state_json,'$.g.players') p, json_each(p.value,'$.pending') e
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND json_extract(e.value,'$.kind')='baby'
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_stocks (room_code, state_version, stock_code, price, trend_pct, last_move_pct, float_shares, month_start_price, first_buy_price, first_sell_price, max_buy_price, min_sell_price)
SELECT r.code, r.version, json_extract(s.value,'$.code'), COALESCE(json_extract(s.value,'$.price'),1), COALESCE(json_extract(s.value,'$.trend'),0), json_extract(s.value,'$.lastMove'), json_extract(s.value,'$.floatShares'), COALESCE(json_extract(s.value,'$.monthStartPrice'),COALESCE(json_extract(s.value,'$.price'),1)), json_extract(s.value,'$.firstBuyPrice'), json_extract(s.value,'$.firstSellPrice'), json_extract(s.value,'$.maxBuyPrice'), json_extract(s.value,'$.minSellPrice')
FROM rooms r, json_each(r.state_json,'$.g.stocks') s
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND json_extract(s.value,'$.code') IN ('2330','2327','6547','7765','2313','7723','2603','2881','2912','00631L','00988')
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_stock_history (room_code, state_version, stock_code, point_index, price)
SELECT r.code, r.version, json_extract(s.value,'$.code'), h.key, h.value
FROM rooms r, json_each(r.state_json,'$.g.stocks') s, json_each(s.value,'$.history') h
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND json_extract(s.value,'$.code') IN ('2330','2327','6547','7765','2313','7723','2603','2881','2912','00631L','00988')
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_log_lines (room_code, state_version, line_index, guru_secret, line_text)
SELECT r.code, r.version, l.key, CASE WHEN substr(l.value,1,1)=char(4) THEN 1 ELSE 0 END, CASE WHEN substr(l.value,1,1)=char(4) THEN substr(l.value,2) ELSE l.value END
FROM rooms r, json_each(r.state_json,'$.g.log') l
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND l.key >= json_array_length(r.state_json,'$.g.log')-40
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_events (room_code, state_version, event_index, event_key, occurred_at, type, seat, move_id, ok, side, stock_code, stock_name, stock_name_en, amount_ntd, actual_ntd, shares, exec_price, impact_pct, profit_ntd, cash_ntd, buys_left, sells_left, reason_text, action_id, action_name, action_name_en, result_html, bought, cpu, move_kind)
SELECT r.code, r.version, e.key, COALESCE(json_extract(e.value,'$.id'),'ev-'||e.key), COALESCE(json_extract(e.value,'$.ts'),0), CASE WHEN json_extract(e.value,'$.type') IN ('trade','special','done','undone','timeout','rejected') THEN json_extract(e.value,'$.type') ELSE 'trade' END, COALESCE(json_extract(e.value,'$.seat'),0), json_extract(e.value,'$.moveId'), json_extract(e.value,'$.ok'), CASE WHEN json_extract(e.value,'$.side') IN ('buy','sell','short','cover') THEN json_extract(e.value,'$.side') ELSE NULL END, CASE WHEN json_extract(e.value,'$.code') IN ('2330','2327','6547','7765','2313','7723','2603','2881','2912','00631L','00988') THEN json_extract(e.value,'$.code') ELSE NULL END, json_extract(e.value,'$.stockName'), json_extract(e.value,'$.stockNameEn'), json_extract(e.value,'$.amount'), json_extract(e.value,'$.actual'), json_extract(e.value,'$.shares'), json_extract(e.value,'$.execPrice'), json_extract(e.value,'$.impact'), json_extract(e.value,'$.profit'), json_extract(e.value,'$.cash'), json_extract(e.value,'$.buysLeft'), json_extract(e.value,'$.sellsLeft'), json_extract(e.value,'$.reason'), json_extract(e.value,'$.actionId'), json_extract(e.value,'$.actionName'), json_extract(e.value,'$.actionNameEn'), json_extract(e.value,'$.resultHtml'), json_extract(e.value,'$.bought'), json_extract(e.value,'$.cpu'), CASE WHEN json_extract(e.value,'$.kind') IN ('trade','special','done','undone') THEN json_extract(e.value,'$.kind') ELSE NULL END
FROM rooms r, json_each(r.state_json,'$.g.onlineEvents') e
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND e.key >= json_array_length(r.state_json,'$.g.onlineEvents')-40
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_net_worth_history (room_code, state_version, month, seat, net_worth_ntd)
SELECT r.code, r.version, json_extract(h.value,'$.month'), v.key, v.value
FROM rooms r, json_each(r.state_json,'$.g.history') h, json_each(h.value,'$.values') v
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND h.key >= json_array_length(r.state_json,'$.g.history')-40
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_settle_moves (room_code, state_version, stock_code, move_pct, previous_price)
SELECT r.code, r.version, json_extract(m.value,'$.code'), COALESCE(json_extract(m.value,'$.mv'),0), COALESCE(json_extract(m.value,'$.old'),0)
FROM rooms r, json_each(r.state_json,'$.g.settleData.moveRows') m
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object' AND json_extract(m.value,'$.code') IN ('2330','2327','6547','7765','2313','7723','2603','2881','2912','00631L','00988')
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_settle_cards (room_code, state_version, seat)
SELECT r.code, r.version, json_extract(c.value,'$.seat')
FROM rooms r, json_each(r.state_json,'$.g.settleData.playerCards') c
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object'
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_settle_lines (room_code, state_version, seat, line_index, label_text, amount_ntd)
SELECT r.code, r.version, json_extract(c.value,'$.seat'), l.key, COALESCE(json_extract(l.value,'$[0]'),''), json_extract(l.value,'$[1]')
FROM rooms r, json_each(r.state_json,'$.g.settleData.playerCards') c, json_each(c.value,'$.lines') l
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object'
--> statement-breakpoint
INSERT OR IGNORE INTO room_battle_bankruptcies (room_code, state_version, seat, name, color, role_id, is_cpu, net_worth_ntd, long_value_ntd, short_value_ntd, cash_before_ntd)
SELECT r.code, r.version, COALESCE(json_extract(b.value,'$.seat'), (SELECT MIN(p.key) FROM json_each(r.state_json,'$.g.players') p WHERE json_extract(p.value,'$.name')=json_extract(b.value,'$.name')), b.key), COALESCE(json_extract(b.value,'$.name'),'玩家'), COALESCE(json_extract(b.value,'$.color'),'#888888'), CASE WHEN json_extract(b.value,'$.roleId') IN ('engineer','civil','rich','guru','chicken','influencer-busty','influencer-dance') THEN json_extract(b.value,'$.roleId') ELSE 'engineer' END, COALESCE(json_extract(b.value,'$.isCPU'),0), COALESCE(json_extract(b.value,'$.eq'),0), COALESCE(json_extract(b.value,'$.longVal'),0), COALESCE(json_extract(b.value,'$.shortVal'),0), COALESCE(json_extract(b.value,'$.cashBefore'),0)
FROM rooms r, json_each(r.state_json,'$.g.settleBankrupt') b
WHERE r.state_json IS NOT NULL AND json_valid(r.state_json) AND json_type(r.state_json,'$.g')='object'
--> statement-breakpoint
CREATE TABLE rooms_typed (
  code TEXT PRIMARY KEY,
  phase TEXT NOT NULL,
  goal_ntd INTEGER NOT NULL,
  dividend_rate REAL NOT NULL,
  margin_enabled INTEGER NOT NULL,
  host_caller_key TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  grace_used INTEGER NOT NULL DEFAULT 0
)
--> statement-breakpoint
INSERT INTO rooms_typed (code, phase, goal_ntd, dividend_rate, margin_enabled, host_caller_key, version, created_at, expires_at, grace_used)
SELECT code, phase,
  COALESCE(json_extract(settings_json,'$.goal'), 12000000),
  COALESCE(json_extract(settings_json,'$.etfRate'), 0.005),
  COALESCE(json_extract(settings_json,'$.margin'), 1),
  COALESCE(host_token, ''),
  version, created_at, expires_at, COALESCE(grace_used, 0)
FROM rooms
--> statement-breakpoint
DROP TABLE rooms
--> statement-breakpoint
ALTER TABLE rooms_typed RENAME TO rooms
--> statement-breakpoint
ALTER TABLE room_players RENAME COLUMN token TO seat_key
--> statement-breakpoint
ALTER TABLE room_players RENAME COLUMN reclaim_code TO seat_return_code
--> statement-breakpoint
DROP INDEX room_players_token_idx
--> statement-breakpoint
CREATE UNIQUE INDEX room_players_seat_key_idx ON room_players (seat_key)
--> statement-breakpoint
ALTER TABLE room_spectators RENAME COLUMN token TO screen_key
--> statement-breakpoint
ALTER TABLE room_spectators RENAME COLUMN reclaim_code TO screen_return_code
--> statement-breakpoint
DROP INDEX room_spectators_token_idx
--> statement-breakpoint
CREATE UNIQUE INDEX room_spectators_screen_key_idx ON room_spectators (screen_key)
--> statement-breakpoint
ALTER TABLE room_turn_moves RENAME COLUMN submission_key TO move_receipt_key
--> statement-breakpoint
DROP INDEX room_turn_moves_submission_idx
--> statement-breakpoint
CREATE UNIQUE INDEX room_turn_moves_receipt_idx ON room_turn_moves (room_code, move_receipt_key)
