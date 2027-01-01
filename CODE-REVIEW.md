# Dominate TW Stock Online — Code Review 與修復 Plan

2026-12-28。背景：公開連結開局連續七次複測失敗（init_send_failed /
s409_action_outcome_unknown），sandbox 測試卻一直全過。A reviewer suggested stopping blind retests and
先 review code 再 plan 修復。本文件是那次 review 的結論：查了什麼、找到
什麼、已經修了什麼、還沒修的排什麼順序、公開版下一次怎麼驗證才算數。

範圍：線上同步路徑（`server/src/actions.ts`、`server/src/battle.ts`、
`client/src/online.ts` 的 poll / init / driver）。引擎玩法與平衡
（`client/src/game/engine.js`）不在這次範圍，沿用既有模擬結論。

## 結論摘要

公開版失敗的根因鏈已經清楚，而且不是單一 bug，是一類問題：
**sandbox 與公開部署的資料庫限制不同，凡是靠手算、手寫假設對齊公開版
限制的地方，都可能在 sandbox 全過、公開版才爆。** 上一輪修掉的
SQL bound parameter 上限（公開版每句 100、sandbox 高得多）是第一例；
這次 review 又找到同類的第二例（events 欄數手算錯誤，93 params），
另外找到四個與公開版無關、但同樣會讓房間卡死的競態/輸入問題。
五個都已修復（P0）。剩下的主要是負載形狀問題（全量重寫 + 1 秒輪詢），
排 P1，不需要大改架構。

## 量測（不是猜的）

用本機 harness 直接呼叫 `battleVersionStatements`、以 drizzle 的
`toSQL()` 數每句 statement 的 bound params 與 batch 語句數
（6 人、部位全滿的壓力形狀；真實對局部位較少，語句數會低一些）：

| 情境 | statements / batch | max params / 句（修前） | 修後 |
| --- | --- | --- | --- |
| 開局 month 1 | 28 | 90 | 90 |
| 中局 month 12 | 52 → 58 | **93** | 90 |
| 結算 month 12 | 62 → 68 | **93** | 90 |
| schema 上限全滿 | 92 → 98 | **93** | 90 |

其他量測：`loadBattle` 一次 20 個 select（summary + 19 張子表）；
`getRoom` 帶 battle 時約 25 個 query；battle 省略時 4–5 個。
每台裝置 poll 1 秒、record tick 700ms，一房最多 7 台裝置。

## Findings

### F1（已修）events 欄數手算錯誤：93 params，離公開版上限只差 7

`battleVersionStatements` 的 chunk 大小靠呼叫端手寫 colsPerRow。
events 寫 30，實際綁 31 欄，3 列一 chunk = 93 params。還沒超過公開版
100 上限，所以不是這次 409 的直接原因，但違反自訂的 ≤90 規則，
而且再加 3 欄就重演公開版專屬 409。其他 17 處手寫欄數逐一核對無誤。
修法不是改成 31，而是**欄數改由 row 物件自動推導**
（`Object.keys(rows[0]).length`），整類手算錯誤消失。代價：events
改 2 列一 chunk，中局 batch 語句數 +6（見 F6 的 P1 抵銷方案）。

### F2（已修）join 與 init record 競態可讓整局卡死

註解寫「room lock 會序列化 join 與 init」，但 record 類 action
刻意不在 room lock 內（鎖了會讓 init 重試排隊逾時）。實際競態：
朋友在選角加入、insert 落地在 init 的 roster 檢查之後、claim 之前
→ phase 翻 playing、加入者坐在 battle 外 → 之後每一筆 record 都
roster 不符被拒，整局卡死。修法雙邊 guard：record claim 額外要求
roster 人數等於 battle 人數（claim 失敗只是 stale，initializer 以
新名單重建 month 1）；join insert 後重查 phase，若 battle 已 claim
就刪掉自己座位回 already_started。註解已更正。

### F3（已修）名字含 markup 字元 → 開局 bad_state 無限重試

座位名字未消毒就存；battle 名字經 sanitizeDisplayText。名字
`<script>` 在 record 時被洗成不同字串，roster 比對永遠失敗，
init 每筆被拒 bad_state 直到房間解散，畫面只看到「開局被拒」。
修法：create/join/spectator 入口剝除 `<>`；record 比對改用
sanitize 後的 roster 名字（涵蓋修復前已入座的房間）。

### F4（已修）rematch 可能跳過選角、沿用舊角色直接開局

resetRoom 先翻 phase 到 picking、再清鎖。poll 落在窗口內看到
「picking + 全員已鎖（上一局的鎖）」，房主裝置立刻 init，
rematch 用舊角色直接開局，選角沒發生。修法：先清鎖/清 battle
再翻 phase（finished 期間沒有 lock/init 能落地，安全）。
同類殘留：backToLobby 翻 lobby 後才清鎖，窗口內按 start 會帶
舊鎖進 picking —— startPicking 改為進 picking 前先清所有鎖。

### F5（已修）purge 以 room code 刪 turn moves，房號回收競態

purge 釋出房間時其他子表都以捕捉的 id 刪除（防房號被新房回收後
誤刪），唯獨 room_turn_moves 以 room_code 刪。窗口極小但真實存在。
改為捕捉 id、chunk 90 刪除，與 flow marks 一致。

### F6（P1）負載形狀：全量重寫 + 高頻輪詢

每筆 battle record 重寫整個 battle（中局約 50–60 句 batch），
每台裝置每秒 poll、版本變動時各載入 20 表。這在 sandbox 無感，
在公開版就是 record 與 poll 互相排隊、逾時讀成 outcome-unknown
的溫床。已做的減負（compact init、omit-battle poll、心跳節流、
purge 節流、summary 不重複載入）都對，但形狀本身沒變。P1 方案
見下，不需要改儲存模型。

### F7（P1/P2）room lock 只在單一 isolate 內有效

`withRoomLock` 是 module-level Map；公開部署若多 isolate，
join/lock/submit 不互相序列化。目前靠原子 guard 兜底的部分都
安全：座位 unique index + 重試、鎖角 conditional update、
move receipt unique、version claim。殘留的是軟性競態：同名
去重可能出現兩個同名（回座比對變模糊）、25 房上限可能小幅
超額、pending move 上限可能小幅超額、host 轉移競態。都不會
卡死對局，列 P2 以 conditional insert 或接受軟上限處理，
不要為了它們把 record 加回 lock。

### F8（P1）flow marks 無上限、可被灌爆

markRoomFlow 只要有 live room code 就能寫（seat 可為 null），
單房 marks 沒有上限；init 失敗重試本身也會持續寫。讀取有
limit 300、purge 會清，但長卡房間的 marks 會一直長。P1：
寫入時節流修剪單房只留最新約 300 筆。

### F9（觀察）orphan battle version 累積路徑

superseded version 每 4 筆 record 清一次；lost-claim 的 orphan
靠 record catch 路徑清。purge 以捕捉到的 version 清。未發現
無界累積路徑，但公開版若再出現 record_failed，應先看 flow log
是否伴隨 orphan 清理失敗，再決定是否加定期掃描。

### F10（P1）client timer 成本

poll 1s（大廳/選角也一樣）、sendBattleUpdate 700ms 且在 writer
檢查之前就 serialize + JSON.stringify 整個 battle 算 signature、
applyGate 400ms。手機 CPU 與請求量都可再降，見 P1。

### 已確認安全（review 過、不用動）

- appliedMoveIds IN 清單上限 50 → 最多 53 params，安全。
- 所有 id-list 刪除都 chunk ≤90（purge、flow marks、turn moves）。
- 秘密遮蔽：planned moves / news truth / 股神情報與凍結帳，
  driver 與 settler 的揭露窗口一致；record 端保留未收到的秘密。
- 冪等：create/join/move/init 都有 retry 安全路徑
  （device tag、receipt tag、alreadyRecorded）。
- continuity check 擋分歧 battle 覆寫；done 不可反悔；
  月時鐘與 interact 期限 server 蓋章、record 不能延長。

## 修復 Plan

### P0 — 已完成（本次）

F1–F5 全部修復 + getRoom 不再重複載入 summary。無 schema 變更、
無玩法數字變更。驗證：harness max params 93 → 90、server
typecheck 過、sandbox 五人流程（見下）。

### P1 — 下一輪（負載減負，逐項可獨立上）

1. events 保存上限 40 → 28、logLines 40 → 24：中局 batch 語句
   數約 -8，抵銷 F1 的 +6 還有餘。代價只是慢裝置少播幾段
   動畫，狀態正確性不受影響（battle 本身才是真相）。
2. historyPrices 保存 slice(-64) → slice(-32)：引擎只用最後
   4 點畫 sparkline、streak 顯示封頂在長局才有感；長局
   stock history 語句數減半。
3. sendBattleUpdate 先做 writer 預檢（visibleScreen）再
   serialize，非 writer 裝置省下每 700ms 的全量 stringify。
4. 大廳/未全鎖選角 poll 1s → 2s；全員鎖定與對戰中維持 1s。
5. flow marks 單房上限約 300 筆（寫入節流修剪）。

### P2 — 有證據才做

- F7 軟競態：同名/房數上限改 conditional insert，或明文接受。
- 若 P1 後公開版 record 仍逾時：才考慮 delta record（只寫
  變動子表）或把 driver 搬到 server。兩者都是大改，沒有
  公開版量測證據前不要動——過去七次失敗的教訓正是
  「沒定位就改一層」。

### 明確不做

- 不把 record 加回 room lock（已證明會 wedged init 重試）。
- 不再用「sandbox 全過」當公開版可用的證據；凡涉及公開版
  限制（params、batch 語句數、payload 大小）的改動，先跑
  harness 量測再 sync。

## 公開版驗證 protocol（下一次，只跑一次受控測試）

1. Sync 前：harness max params ≤ 90、typecheck、sandbox
   五人開局+交易+結算 smoke 全過。
2. After sync, 4–6 人開一間公開房，照固定腳本走：
   錯開加入 → 鎖角 → 開局 → 每人 month 1 交易/特殊/完成 →
   結算 → month 2 開始。不要中途重開房重測。
3. 判讀標準：flow log 出現 init_recorded / init_confirmed /
   battle_shown（每台），且無 init_send_failed 連續出現。
4. 若卡住：只截一次「流程紀錄」畫面（含 errorCode 與耗時）
   就停，不要連續重試或重開房——截圖就是下一個定位證據。
5. 通過後才把公開版狀態寫回 DATA-PLAN；沒通過就以 flow log
   的 errorCode 為準進下一輪 review，不再盲改。

## 附錄：harness 怎麼跑

在 artifact 目錄放一個暫時 script（跑完刪掉，不進版控）：
import `battleVersionStatements` 與 `battleSchema`，用
`drizzle-orm/bun-sqlite` 的 in-memory db 當 mock ctx，
組 6 人 battle（month 1 / 中局 / 結算 / schema 全滿四種形狀），
對每句 statement 呼叫 `toSQL()` 統計 params 長度與語句數。
任何新增 battle 欄位、子表或保存上限的改動，都先跑它。
