/* Connection architecture diagram for Dominate TW Stock Online.
 *
 * A read-only explainer opened from the setup screen (and the
 * online panel) so the room / driver / polling design can be
 * reviewed on any device without joining a room. It renders
 * static bilingual markup only: no room state, no requests.
 * The header / top panel also download the same design as a
 * Markdown file (architecture-doc.ts, byte-identical to the
 * repo-root CONNECTION-ARCHITECTURE.md) built in memory, so it
 * can be saved and forwarded as a .md from any device; a
 * readonly full-text fallback covers devices that block the
 * download. Keep the numbers here and in that document in step
 * with online.ts, actions.ts, battle.ts and CODE-REVIEW.md
 * when the design changes. */

import { ARCHITECTURE_MD } from "./architecture-doc";

const b = (zh: string, en: string) =>
  `<span class="zh-only">${zh}</span><span class="en-only">${en}</span>`;

function box(cls: string, zh: string, en: string, bodyZh: string, bodyEn: string): string {
  return `<div class="arch-box ${cls}">
    <div class="arch-box-title">${b(zh, en)}</div>
    <div class="arch-box-body">${b(bodyZh, bodyEn)}</div>
  </div>`;
}

function arrow(labelZh: string, labelEn: string): string {
  return `<div class="arch-arrow" aria-hidden="true"><span class="arch-arrow-line"></span><span class="arch-arrow-label">${b(labelZh, labelEn)}</span></div>`;
}

function step(n: number, zh: string, en: string, bodyZh: string, bodyEn: string): string {
  return `<li class="arch-step">
    <span class="arch-step-no">${n}</span>
    <div><div class="arch-step-title">${b(zh, en)}</div>
    <div class="arch-step-body">${b(bodyZh, bodyEn)}</div></div>
  </li>`;
}

function section(no: string, zh: string, en: string, inner: string): string {
  return `<section class="arch-section">
    <h3><span class="arch-no">${no}</span>${b(zh, en)}</h3>
    ${inner}
  </section>`;
}

function diagramHtml(): string {
  return `
  <div class="arch-verdict">
    ${b(
      "<b>一句話：</b>每台裝置都跑一份完整遊戲引擎；伺服器不算遊戲，只管房間、行動排隊、盤面版本、保密與期限。真正把大家的行動套進共用盤面的，是當選 <b>driver</b> 的那台裝置（通常是房主手機）；其他人每秒輪詢，跟上 driver 發布的新版本。",
      "<b>In one line:</b> every device runs the full game engine; the server never computes the game — it owns rooms, the move queue, battle versions, secrecy and deadlines. The elected <b>driver</b> device (usually the host phone) applies everyone's moves to the shared battle and publishes each new version; everyone else polls once a second to follow.",
    )}
  </div>

  ${section("1", "系統拓撲：誰跟誰說話", "Topology: who talks to whom", `
    <div class="arch-flow">
      <div class="arch-col">
        ${box("arch-client", "玩家手機 ×6", "Player phones ×6",
          "每台一份 engine.js。自己操作只送出「行動」，不直接改共用盤面；畫面永遠顯示伺服器確認過的版本。",
          "One engine.js per phone. A tap only submits a move; the screen always shows a server-confirmed battle version.")}
        ${box("arch-client", "電視／觀戰 ×1", "TV / spectator ×1",
          "只看公開資訊；也可以是開房的房主大畫面。股神情報永遠不進這台。",
          "Public information only; may also host as the big screen. Guru intel never reaches it.")}
        ${box("arch-local", "同裝置／單挑電腦", "Same-device / vs CPU",
          "純本機，不進伺服器，重新整理就重開。與連線共用同一引擎。",
          "Fully local, never touches the server, restarts on refresh. Same engine as online.")}
      </div>
      ${arrow("每 1 秒 getRoom 輪詢＋心跳；行動 submitTurnMove；driver 發布新版本",
              "getRoom poll + heartbeat every 1s; submitTurnMove; driver publishes versions")}
      <div class="arch-col">
        ${box("arch-server", "伺服器 actions ×15", "Server actions ×15",
          "房間：create／join／spectator／start／back／lock／leave／close／reset<br>同步：getRoom／submitTurnMove／recordInitBattle／updateRoomBattle<br>診斷：mark／list 流程紀錄",
          "Rooms: create / join / spectator / start / back / lock / leave / close / reset<br>Sync: getRoom / submitTurnMove / recordInitBattle / updateRoomBattle<br>Diagnostics: mark / list flow records")}
        ${box("arch-server", "伺服器只做裁判", "Server as referee only",
          "身分由裝置標籤判定（不信任裝置自報座位）、階段期限、driver 選舉、依讀者保密過濾、版本搶佔與連續性檢查。不擲骰、不算成交、不跑引擎。",
          "Identity from the device tag (never a claimed seat), phase deadlines, driver election, per-reader redaction, version claim and continuity checks. No dice, no trade math, no engine.")}
      </div>
      ${arrow("固定欄位 typed columns；一筆版本一個 batch 原子切換",
              "Typed columns only; one batch per version, switched atomically")}
      <div class="arch-col">
        ${box("arch-db", "資料庫 25 張表", "Database: 25 tables",
          "<code>rooms</code> 階段／期限／version 指標<br><code>room_players</code>・<code>room_spectators</code> 座位／心跳<br><code>room_turn_moves</code> 行動佇列<br><code>room_battle</code>＋19 子表 版本化盤面<br><code>room_flow_marks</code> 連線診斷",
          "<code>rooms</code> phase / deadline / version pointer<br><code>room_players</code> · <code>room_spectators</code> seats / heartbeat<br><code>room_turn_moves</code> move queue<br><code>room_battle</code> + 19 child tables, versioned battle<br><code>room_flow_marks</code> connection diagnostics")}
        ${box("arch-db", "容量與壽命", "Capacity & lifetime",
          "同時最多 25 間房；每局最多 7 台裝置。房間是短命的：期限一到整房解散、房號回收，不留歷史、無帳號、無存檔。",
          "At most 25 rooms; 7 devices per battle. Rooms are ephemeral: at the deadline the whole room dissolves and the code is recycled. No history, accounts or saves.")}
      </div>
    </div>
    <p class="arch-note">${b(
      "沒有即時推播通道：同步靠三個本機計時器——輪詢 1 秒、發布檢查 700ms、結算守門 400ms。版本沒變時 getRoom 省略整份盤面，只回名單／階段／倒數；心跳寫入節流為 4 秒一次。",
      "There is no push channel: sync runs on three local timers — 1s poll, 700ms publish check, 400ms settle gate. When the version is unchanged getRoom omits the battle and returns roster / phase / countdown only; heartbeat writes are throttled to once per 4s.",
    )}</p>
  `)}

  ${section("2", "房間生命週期與期限", "Room lifecycle & deadlines", `
    <div class="arch-states">
      <div class="arch-state"><b>lobby</b><span>${b("大廳 15 分鐘<br>4 位數房號加入", "Lobby 15 min<br>join by 4-digit code")}</span></div>
      <div class="arch-state-arrow" aria-hidden="true">→</div>
      <div class="arch-state"><b>picking</b><span>${b("選角 2 分鐘<br>未鎖自動隨機鎖；全鎖後 +60 秒開局寬限", "Picking 2 min<br>unlocked auto-random-lock; +60s init grace once all locked")}</span></div>
      <div class="arch-state-arrow" aria-hidden="true">→</div>
      <div class="arch-state arch-state-wide"><b>playing</b><span>${b("對戰 2 小時（大廳／選角不計）<br>每月 2 分鐘同時行動 → 結算 → 互動卡 60 秒（第 3/6/9/12 月）→ 下個月<br>最後 1 分鐘提醒、最後 10 秒直接結算，淨資產最高者勝", "Battle 2 hours (lobby / picking excluded)<br>2-minute simultaneous month → settlement → 60s interaction cards (months 3/6/9/12) → next month<br>Warned at T-60s; force-settled at T-10s, highest net worth wins")}</span></div>
      <div class="arch-state-arrow" aria-hidden="true">→</div>
      <div class="arch-state"><b>finished</b><span>${b("再來一局回選角<br>或回大廳等遲到朋友", "Rematch back to picking<br>or back to lobby for late friends")}</span></div>
    </div>
    <p class="arch-note">${b(
      "期限由伺服器在每次房間操作時檢查（lazy purge）：到期房間立刻解散並釋出名額。Watchdog 釋放（所有階段）：全員按離開立即解散；所有裝置心跳沉默 2 分鐘（全員關掉遊戲）釋放；10 分鐘沒有任何人觸控／按鍵操作（全員發呆；輪詢與 driver 發布不算，裝置在輪詢夾帶距上次觸控時間）也釋放，釋放前 1 分鐘 bar 警告、點畫面保留。選角期間、甚至全員鎖定後盤面落地前，遲到朋友都還能加入；盤面一落地就不再收人。身分三件套：<b>房號</b>（公開、4 位數）、<b>裝置標籤</b>（只放本機記憶體，重新整理就消失）、<b>拿回碼</b>（8 碼、只顯示在自己裝置；房號＋原名＋拿回碼回座位，只用名字拿不回，成功後標籤與拿回碼輪替）。",
      "Deadlines are enforced lazily on every room action: an expired room dissolves at once and frees its slot. Watchdog releases in every phase: everyone tapping Leave dissolves at once; every device heartbeat silent for 2 minutes (everyone closed the game) releases; and 10 minutes with no human touch/key on any device releases too (polling and driver records never count — devices report their last-touch age on each poll; the bar warns in the final minute and a tap keeps the room). Late friends may join during picking, even after everyone locked, until the battle lands. Identity is three pieces: the <b>room code</b> (public, 4 digits), the <b>device tag</b> (memory only, gone on refresh) and the <b>return code</b> (8 characters, shown only on its owner's device; code + original name + return code reclaims the seat — name alone never does — and both rotate on return).",
    )}</p>
  `)}

  ${section("3", "開局：只有一台裝置生成第 1 月", "Battle start: exactly one device generates month 1", `
    <ol class="arch-steps">
      ${step(1, "全員鎖角", "Everyone locks a role",
        "≤4 人角色不重複、5 人以上同角色最多 2 人；逾時未鎖者伺服器隨機鎖定。",
        "Unique roles at 4 or fewer players, at most 2 per role at 5+; the server random-locks anyone still unlocked at the deadline.")}
      ${step(2, "只有房主生成盤面", "Only the host generates the board",
        "其他裝置停在選角畫面等確認，絕不先顯示自己生成的盤面——早期每台各生成一局，就是不同步的根源。",
        "Everyone else waits on the picking screen and never shows a self-generated board — each device generating its own month 1 was the original desync.")}
      ${step(3, "compact init 送出", "Compact init record",
        "recordInitBattle 只送第 1 月非預設欄位（新聞／計畫漲跌／開盤價／起始現金／股神情報），伺服器以預設值展開成完整盤面。",
        "recordInitBattle sends only month-1 non-default fields (news / planned moves / opening prices / starting cash / guru intel); the server expands defaults into the full battle.")}
      ${step(4, "版本搶佔 v0 → v1", "Version claim v0 → v1",
        "新版本列先寫好（讀者看不到），同一個 batch 才把 rooms.version 切過去；搶佔同時要求名單人數與盤面一致，遲到加入不會讓整局卡死。",
        "The new version's rows are written invisibly first; one batch then switches rooms.version. The claim also requires the roster size to match the battle, so a late join cannot wedge the game.")}
      ${step(5, "全員輪詢到同一局", "Everyone polls into the same battle",
        "客人 getRoom 拿到 v1（秘密已依讀者過濾）才進遊戲；房主送出遺失回應時，重送會得到 alreadyRecorded 確認，不會重複開局。",
        "Guests enter only after polling v1 (secrets already redacted per reader). If the host's response is lost, a retry returns alreadyRecorded instead of starting twice.")}
      ${step(6, "救援開局（單一指定座位）", "Rescue init (one designated seat)",
        "房主沉默超過 8 秒、或全員鎖定 20 秒盤面還沒落地，由座位最前的新鮮非房主玩家接手生成——仍然只有一台。",
        "If the host is silent over 8s, or everyone has been locked 20s with no battle recorded, the lowest-seat fresh non-host player takes over — still exactly one device.")}
    </ol>
  `)}

  ${section("4", "每月同步回合：排隊 → driver 套用 → 發布", "Simultaneous month: queue → driver applies → publish", `
    <ol class="arch-steps">
      ${step(1, "全員同時行動（2 分鐘月時鐘）", "Everyone acts at once (2-minute month clock)",
        "月時鐘由伺服器在月初蓋章，任何裝置都不能延長。交易／特殊行動／完成／互動卡選擇都是一種 typed move。",
        "The month clock is stamped by the server at month start; no device can extend it. Trade / special / done / interaction choice are all typed moves.")}
      ${step(2, "行動進佇列 room_turn_moves", "Moves enter the queue",
        "固定欄位：種類、交易方向、股票代碼、NT$ 金額、全平旗標、特殊行動 id、互動目標座位。每按一次附去重標籤，重試不會重複入列；每人待處理上限 6 筆。完成不可反悔，特殊行動成功即自動完成。",
        "Fixed fields: kind, trade side, stock code, NT$ amount, close-all flag, special action id, interaction target seat. Each tap carries a dedupe receipt tag so retries never double-queue; at most 6 pending per player. Done is final; a successful special auto-completes.")}
      ${step(3, "只有 driver 看得到待處理行動", "Only the driver sees pending moves",
        "getRoom 只把 pendingMoves 給當選 driver，同時給它未遮蔽的股神財務（套用交易需要）；其他人連佇列內容都拿不到。",
        "getRoom hands pendingMoves only to the elected driver, together with unredacted guru financials (needed to apply trades); nobody else even sees the queue.")}
      ${step(4, "driver 依伺服器時間順序套用", "Driver applies in server timestamp order",
        "籌碼池價格衝擊依行動先後發生。逾時未完成者自動買高股息 ETF（現金 10%）；離線／離開座位由 driver 以中等智力、偏高風險 CPU 代打。",
        "Chip-pool price impact follows action order. Unfinished players auto-buy the dividend ETF (10% of cash) at timeout; offline or left seats are CPU-driven by the driver (medium skill, high-risk sizing).")}
      ${step(5, "發布新版本 v+1", "Publish version v+1",
        "一批行動一個版本：盤面列、版本切換、已套用行動標記在同一個 batch 落地，讀者永遠只看到完整版本。送出前先剝除預設值欄位縮小 payload。",
        "One version per batch: battle rows, the version switch and applied-move marks land in a single batch, so readers only ever see a complete version. Default-valued fields are stripped before sending.")}
      ${step(6, "全員輪詢套用＋3 秒動畫佇列", "Everyone polls, applies, replays 3s each",
        "每個可見操作依到達順序各播滿 3 秒、不重疊（股神交易不進他人佇列，特殊行動公開照播）。最後一個播完才進結算；全員完成另有 4 秒 watchdog 強制結算防卡死。",
        "Each visible operation plays a full 3 seconds in arrival order, never overlapping (guru trades never enter others' queues; guru specials are public). Settlement waits for the last slot; a 4-second all-done watchdog force-settles if that chain wedges.")}
      ${step(7, "結算與下個月", "Settlement & next month",
        "結算者（通常房主）跑結算並發布；互動卡持卡人在各自裝置同時選（60 秒），driver 套用、離線自動處理，全員選完才能進下個月。新月由房主裝置發布並重新蓋月時鐘。",
        "The settler (usually the host) runs settlement and publishes; interaction-card holders choose simultaneously on their own devices (60s), the driver applies and auto-resolves idle holders, and the next month cannot start until all have chosen. The host publishes the new month and the server re-stamps the clock.")}
    </ol>
  `)}

  ${section("5", "角色選舉與斷線接管", "Elections & disconnect takeover", `
    <div class="arch-table-wrap"><table class="arch-table">
      <thead><tr><th>${b("角色", "Role")}</th><th>${b("誰擔任", "Who")}</th><th>${b("負責什麼", "Responsibility")}</th></tr></thead>
      <tbody>
        <tr><td><b>${b("房主 host", "Host")}</b></td><td>${b("開房裝置（玩家或電視）", "The creating device (player or TV)")}</td><td>${b("開始選角、回大廳、關房、生成第 1 月、發布新月、通常也是 driver 與結算者", "Starts picking, back to lobby, closes the room, generates month 1, publishes new months; usually also driver and settler")}</td></tr>
        <tr><td><b>driver</b></td><td>${b("房主新鮮（8 秒內有心跳）優先，否則座位最前的新鮮玩家", "Host while fresh (heartbeat within 8s), else lowest-seat fresh player")}</td><td>${b("套用行動佇列、CPU 代打離線座位、發布盤面版本。選舉由 lastSeen 推導，伺服器與每台裝置算出同一人", "Applies the move queue, CPU-drives offline seats, publishes battle versions. Derived from last-seen times, so server and every device elect the same one")}</td></tr>
        <tr><td><b>${b("結算者 settler", "Settler")}</b></td><td>${b("與 driver 相同選舉（8 秒沉默門檻）", "Same election as driver (8s silence)")}</td><td>${b("跑月結算；對戰最後 20 秒取得結算秘密，最後 10 秒強制結算", "Runs month settlement; receives settle secrets at T-20s and force-settles at T-10s")}</td></tr>
        <tr><td><b>${b("觀戰 spectator", "Spectator")}</b></td><td>${b("每房 1 台主畫面", "One main screen per room")}</td><td>${b("只看公開資訊，不佔玩家座位、不算人數上限", "Public information only; takes no player seat and does not count toward player limits")}</td></tr>
        <tr><td><b>CPU</b></td><td>${b("離線逾 25 秒或離開的座位", "Seats offline over 25s or left")}</td><td>${b("由 driver 代打（中等智力、偏高風險）；玩家重連／回座位即拿回控制", "Driven by the driver (medium, high-risk); reconnecting or reclaiming the seat returns control")}</td></tr>
      </tbody>
    </table></div>
    <p class="arch-note">${b(
      "關鍵前提：driver 必須先把伺服器最新版本顯示在自己畫面上，才可以套用行動或發布——拿著分歧本機盤面的裝置不得寫入，避免覆寫大家的進度。伺服器另有連續性檢查（同月同新聞同月初價、新月承接結算價格／現金／部位），分歧盤面即使版本對齊也會被拒。",
      "Key precondition: the driver must be showing the server's latest version before applying moves or publishing — a device holding a divergent local battle may not write. The server also runs a continuity check (same month, news and month-start prices; a new month must carry over settled prices, cash and positions), so a divergent battle is refused even with a matching version.",
    )}</p>
  `)}

  ${section("6", "保密：誰看得到什麼", "Secrecy: who sees what", `
    <div class="arch-table-wrap"><table class="arch-table">
      <thead><tr><th>${b("秘密", "Secret")}</th><th>${b("看得到的人", "Visible to")}</th><th>${b("其他人看到", "Everyone else sees")}</th></tr></thead>
      <tbody>
        <tr><td>${b("計畫漲跌／新聞真假／下則新聞", "Planned moves / news truth / next headline")}</td><td>${b("結算者（最後 20 秒）與結算畫面", "Settler (final 20s) and the settle screen")}</td><td>null</td></tr>
        <tr><td>${b("股神情報（股票＋方向）", "Guru intel (stock + direction)")}</td><td>${b("股神本人", "The guru only")}</td><td>null</td></tr>
        <tr><td>${b("股神即時現金／部位／交易事件", "Guru live cash / positions / trade events")}</td><td>${b("股神本人＋driver（套用需要）", "Guru + driver (to apply moves)")}</td><td>${b("月初凍結的財務數字，交易不播", "Financials frozen at month start; trades never replayed")}</td></tr>
        <tr><td>${b("待處理行動佇列", "Pending move queue")}</td><td>driver</td><td>${b("拿不到", "Not delivered")}</td></tr>
        <tr><td>OnlyFans ${b("懷孕／被發現結果", "pregnancy / discovery outcome")}</td><td>${b("結算揭曉動畫（全場）", "Settlement reveal animation (everyone)")}</td><td>${b("月中遮蔽", "Redacted during the month")}</td></tr>
        <tr><td>${b("流程紀錄 flow marks", "Flow marks")}</td><td>${b("同房裝置（大廳／選角按鈕）", "Devices seated in the room (lobby / picking button)")}</td><td>${b("房外讀不到；內容只有事件名／座位／階段／版本／錯誤碼／耗時，無名字與標籤", "No outside read path; only event name / seat / phase / version / error code / timing — no names or tags")}</td></tr>
      </tbody>
    </table></div>
    <p class="arch-note">${b(
      "遮蔽在伺服器端依讀者執行（redactBattle），不是靠畫面隱藏；沒收到秘密的寫入者發布時，伺服器會保留原秘密，不會被 null 洗掉。",
      "Redaction runs server-side per reader (redactBattle), not by hiding UI; when a writer who never received a secret publishes, the server preserves the stored secret instead of letting null erase it.",
    )}</p>
  `)}

  ${section("7", "一致性與失敗復原", "Consistency & failure recovery", `
    <div class="arch-grid2">
      ${box("arch-server", "版本搶佔（樂觀鎖）", "Version claim (optimistic lock)",
        "發布者帶 baseVersion；與 rooms.version 不符即拒絕（stale），裝置改抓伺服器版本顯示，不硬寫。舊版本列每 4 筆發布清掃一次。",
        "Publishers send baseVersion; a mismatch is refused (stale) and the device fetches and shows the server version instead of forcing a write. Superseded rows are swept every 4 records.")}
      ${box("arch-server", "SQL 參數上限切分", "SQL parameter-cap chunking",
        "公開部署每句 SQL 上限 100 個 bound parameters（sandbox 高得多，測不出）。所有多列寫入依欄數自動推導切分、每句 ≤90（玩家列 62 欄＝一列一句）；寫入失敗回明確拒絕 record_failed，永不 throw 成結果不明。",
        "The public database caps each SQL statement at 100 bound parameters (the sandbox allows far more, so it never shows there). Multi-row writes chunk by auto-derived column count at 90 or fewer per statement (player rows are 62 columns: one row per statement); a failed write returns a definite record_failed refusal, never an outcome-unknown throw.")}
      ${box("arch-client", "重試冪等", "Idempotent retries",
        "開房／加入靠裝置標籤（回應遺失拿回同一座位）、行動靠去重標籤、開局靠 alreadyRecorded。逾時先輪詢確認是否已落地，仍在選角才重送。",
        "Create / join by device tag (a lost response returns the same seat), moves by receipt tag, init by alreadyRecorded. On timeout the client polls to confirm landing before resending.")}
      ${box("arch-client", "診斷：流程紀錄", "Diagnostics: flow records",
        "加入／鎖角／全員鎖定／開局送出與確認等 21 種事件，裝置與伺服器都標記。開局卡住時截一張流程紀錄（含錯誤碼與耗時）就能定位，不用連續重測。",
        "21 event kinds — join / lock / all-locked / init send and confirmation — marked by devices and the server. One screenshot of the flow log (error code + timing) localizes a stuck start; no repeated retesting.")}
    </div>
  `)}

  ${section("8", "已知限制與待議（給 review 用）", "Known limits & open questions (for review)", `
    <ul class="arch-list">
      <li>${b("<b>負載形狀（P1）：</b>每筆發布重寫整份盤面（開局約 28 句 batch、中局約 52–68 句），每台裝置每秒輪詢、版本變動時各載入 20 張表。減負方案已排：events／log／歷史保存上限下修、大廳輪詢放寬、非 writer 不做全量序列化——不需要改儲存模型。",
        "<b>Load shape (P1):</b> each publish rewrites the whole battle (about 28 statements at start, 52–68 mid-game); every device polls each second and loads 20 tables on a version change. Planned relief: smaller events / log / history retention, slower lobby polling, no full serialization on non-writers — no storage-model change needed.")}</li>
      <li>${b("<b>房間鎖只在單一 isolate 內：</b>join／lock／submit 的序列化靠原子 guard 兜底（座位 unique、條件更新、去重標籤、版本搶佔）都安全；殘留軟競態只有同名可能重複、25 房上限小幅超額這類不卡局的問題（P2）。刻意不把 record 加回鎖內——已證明會讓開局重試排隊逾時。",
        "<b>Room lock is single-isolate:</b> join / lock / submit rely on atomic guards (seat uniqueness, conditional updates, receipt tags, version claim), which hold; residual soft races are duplicate names or a slightly over-cap room count — nothing that wedges a game (P2). Records deliberately stay outside the lock: locking them wedged init retries before.")}</li>
      <li>${b("<b>driver 是運算者＝信任邊界：</b>伺服器驗證欄位形狀、連續性與選舉，但不重算隨機與成交結果；driver 裝置的引擎結果即真相。這是朋友連線的取捨，不是防作弊架構。",
        "<b>The driver computes, so it is the trust boundary:</b> the server validates field shapes, continuity and elections but does not recompute randomness or trade results; the driver engine's outcome is the truth. A friends-game trade-off, not an anti-cheat design.")}</li>
      <li>${b("<b>流程紀錄無單房上限（P1）：</b>卡住的房間標記會一直長，讀取有上限、解散會清；排定寫入時修剪至約 300 筆。",
        "<b>Flow marks have no per-room cap yet (P1):</b> a stuck room keeps appending; reads are capped and dissolution cleans up. Trimming to about 300 on write is planned.")}</li>
      <li>${b("<b>公開連結開局尚未驗證：</b>sandbox 多人流程全過不等於公開版可用（參數上限就是這樣漏的）。下一步是一次受控公開測試：4–6 人固定腳本走完開局→交易→結算→第 2 月，判讀看流程紀錄的 init_recorded／init_confirmed／battle_shown；卡住只截圖、不連續重開房。",
        "<b>Public-link start is still unverified:</b> sandbox passes do not prove the public deployment (that is how the parameter cap slipped through). Next step is one controlled public test: 4–6 people, fixed script through start → trades → settlement → month 2, judged by init_recorded / init_confirmed / battle_shown in the flow log; if it sticks, screenshot once and stop.")}</li>
    </ul>
    <p class="arch-note">${b(
      "檔案對照：client online.ts（輪詢／driver／佇列／選舉鏡像）、game engine.js（玩法引擎，每台一份）、server actions.ts（房間與同步 actions）、battle.ts（盤面欄位驗證／遮蔽／切分寫入）、schema.ts（25 張表）。完整 review 與修復順序見 CODE-REVIEW.md。",
      "File map: client online.ts (polling / driver / queue / election mirror), game engine.js (the engine, one per device), server actions.ts (room and sync actions), battle.ts (battle validation / redaction / chunked writes), schema.ts (25 tables). Full review and fix order: CODE-REVIEW.md.",
    )}</p>
  `)}`;
}

/* Save the architecture document as a .md file, built in memory
   from the embedded copy. Nothing is stored or sent anywhere;
   the player forwards the saved file however they like. */
function downloadArchitectureMd(): void {
  const blob = new Blob([ARCHITECTURE_MD], {
    type: "text/markdown;charset=utf-8",
  });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = "dominate-tw-stock-connection-architecture.md";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
  const status = document.getElementById("archDownloadStatus");
  if (status) status.classList.remove("hidden");
}

let lastFocus: HTMLElement | null = null;

function openArchitecture(): void {
  const overlay = document.getElementById("archOverlay");
  if (!overlay) return;
  lastFocus = document.activeElement as HTMLElement | null;
  overlay.classList.remove("hidden");
  document.body.classList.add("arch-open");
  overlay.scrollTop = 0;
  document.getElementById("archCloseBtn")?.focus();
}

function closeArchitecture(): void {
  const overlay = document.getElementById("archOverlay");
  if (!overlay) return;
  overlay.classList.add("hidden");
  document.body.classList.remove("arch-open");
  lastFocus?.focus();
}

export function initArchitecture(): void {
  if (document.getElementById("archOverlay")) return;

  const overlay = document.createElement("div");
  overlay.id = "archOverlay";
  overlay.className = "arch-overlay hidden";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", "archTitle");
  overlay.innerHTML = `
    <div class="arch-head">
      <h2 id="archTitle">${b("連線設計框架", "Connection Architecture")}</h2>
      <button type="button" class="arch-download-btn" data-arch-download>${b("下載 .md", "Download .md")}</button>
      <button type="button" id="archCloseBtn" class="arch-close" aria-label="${"關閉連線架構圖 Close architecture diagram"}">✕</button>
    </div>
    <div class="arch-body">
      <div class="arch-download">
        <div class="arch-download-text">
          <div class="arch-download-title">${b("把這份架構存成檔案轉傳", "Save this design as a file to forward")}</div>
          <div class="arch-download-note">${b(
            "下載 Markdown（.md）檔，內容與下面圖解相同，存好後就能傳給朋友 review。",
            "Download the Markdown (.md) file — same content as the diagram below, ready to send for review.",
          )}</div>
          <div id="archDownloadStatus" class="arch-download-status hidden" role="status">${b(
            "已開始下載 dominate-tw-stock-connection-architecture.md",
            "Downloading dominate-tw-stock-connection-architecture.md",
          )}</div>
        </div>
        <button type="button" class="arch-download-btn arch-download-main" data-arch-download>${b("下載連線架構 .md", "Download architecture .md")}</button>
        <details class="arch-md-fallback">
          <summary>${b("下載沒反應？展開選取全文複製", "Download blocked? Expand to select and copy the full text")}</summary>
          <label class="arch-md-label" for="archMdText">${b("連線架構 Markdown 全文", "Connection architecture Markdown, full text")}</label>
          <textarea id="archMdText" class="arch-md-text" readonly rows="12" aria-label="${"連線架構 Markdown 全文 Connection architecture Markdown full text"}"></textarea>
          <button type="button" id="archMdSelectBtn" class="arch-download-btn">${b("選取全文", "Select all")}</button>
        </details>
      </div>
      ${diagramHtml()}
    </div>`;
  document.body.appendChild(overlay);
  document.getElementById("archCloseBtn")?.addEventListener("click", closeArchitecture);
  overlay.querySelectorAll("[data-arch-download]").forEach((btn) =>
    btn.addEventListener("click", downloadArchitectureMd),
  );
  const mdText = document.getElementById("archMdText") as HTMLTextAreaElement | null;
  if (mdText) {
    mdText.value = ARCHITECTURE_MD;
    mdText.addEventListener("click", () => mdText.select());
  }
  document.getElementById("archMdSelectBtn")?.addEventListener("click", () => {
    mdText?.focus();
    mdText?.select();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !overlay.classList.contains("hidden")) closeArchitecture();
  });

  const makeButton = (id: string) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.id = id;
    btn.className = "arch-entry-btn";
    btn.innerHTML = b("連線架構圖：房間／driver／輪詢怎麼運作", "Connection architecture: rooms / driver / polling");
    btn.addEventListener("click", openArchitecture);
    return btn;
  };

  const hero = document.querySelector(".hero");
  if (hero && !document.getElementById("archEntryBtn")) {
    const wrap = document.createElement("div");
    wrap.className = "arch-entry";
    wrap.appendChild(makeButton("archEntryBtn"));
    hero.after(wrap);
  }
  const onlinePanel = document.getElementById("onlinePanel");
  if (onlinePanel && !document.getElementById("archEntryBtnOnline")) {
    const wrap = document.createElement("div");
    wrap.className = "arch-entry arch-entry-online";
    wrap.appendChild(makeButton("archEntryBtnOnline"));
    onlinePanel.appendChild(wrap);
  }
}
