"use strict";
/* ================= helpers ================= */
const W = 10000;
const $ = id => document.getElementById(id);
const rand = (a,b) => a + Math.random()*(b-a);
const randInt = (a,b) => Math.floor(rand(a,b+1));
/* Non-uniform payouts: real income is right-skewed, not uniform — most
   outcomes cluster near the low/normal end and the headline high end is
   rare. skewInt(a,b,power): larger power = high end rarer (mean is about
   a+(b-a)/(power+1)). Strong roles get a bigger power so their big
   payouts stay exceptional; weaker roles a smaller one so they are not
   punished twice. tierInt([[weight,lo,hi],...]) is the explicit-tier
   version used for monthly role income, where the tier odds are shown
   to the player. */
const skewInt = (a,b,power) => Math.round(a + (b-a)*Math.pow(Math.random(), power));
function tierInt(tiers){
  let roll = Math.random();
  for(const [w,lo,hi] of tiers){ if(roll < w) return randInt(lo,hi); roll -= w; }
  const last = tiers[tiers.length-1]; return randInt(last[1], last[2]);
}
const pick = arr => arr[Math.floor(Math.random()*arr.length)];
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
function fmtZh(n){
  const s = n<0 ? "-" : "", a = Math.abs(n);
  if(a >= 1e8) return s + (a/1e8).toFixed(2).replace(/\.?0+$/,"") + " 億";
  if(a >= 1e4) return s + (Math.round(a/1000)/10).toLocaleString("zh-TW",{maximumFractionDigits:1}) + " 萬";
  return s + Math.round(a).toLocaleString("zh-TW") + " 元";
}
/* English amounts: NT$1.8M at/above a million, NT$800k below it —
   never NT$1800k. Sign sits outside: -NT$1.8M. */
function fmtEn(n){
  const s = n<0 ? "-" : "", a = Math.abs(n);
  if(a >= 999500) return s + "NT$" + (a/1e6).toFixed(2).replace(/\.?0+$/,"") + "M";
  if(a >= 1000) return s + "NT$" + Math.round(a/1000) + "k";
  return s + "NT$" + Math.round(a);
}
function fmt(n){ return isEN() ? fmtEn(n) : fmtZh(n); }
const fmtFull = n => (n<0?"-NT$":"NT$") + Math.abs(Math.round(n)).toLocaleString("zh-TW");
const pct = v => { if(!isFinite(v)) return "—"; /* never render NaN% */
  const r = Math.round(v*10)/10;
  return (r>0?"+":"") + (r===0 ? "0.0" : r.toFixed(1)) + "%"; };
/* Whole-percent P&L without "-0%" / "+0%". */
const pct0 = v => { const r = Math.round(v);
  return (r>0?"+":"") + r + "%"; };
const esc = s => String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
/* ---- language: 中文 | En, switchable any time by whoever is
   holding the device; kept in memory for the whole game,
   never reset between players. ---- */
let LANG = "zh";
let lastTradePopup = null; /* re-rendered on language switch */
const isEN = () => LANG==="en";
const L = (zh,en) => isEN() ? en : zh;
/* Stored result/warning text (special-action outcomes, trade
   popups, trade message, log lines) is generated once but read
   after a possible language switch, so it carries both languages:
   bi(zh,en) packs them with control-char separators and tr()
   unpacks the side matching the current toggle at render time.
   Every renderer of stored text already passes through tr(). */
const bi = (zh,en) => "\u0001" + zh + "\u0002" + en + "\u0003";
function biSide(html, lang){
  return String(html).replace(/\u0001([\s\S]*?)\u0002([\s\S]*?)\u0003/g,
    (m,zh,en) => lang==="en" ? en : zh);
}
/* ================= flavor copy pools （花邊文案池） =================
   Every scandal-adjacent message draws one line at random from a
   pool, success and flop kept separate, so repeat plays stop
   reading the same sentence. Entries are [zh, en] pairs (both
   languages travel together through bi()); a third element is a
   draw weight — RARE lines (the spiciest / most iconic) come up
   about a quarter as often as a normal line. Flavor only: no
   pool entry ever states an amount, odds or cost, so the rolled
   numbers printed next to it stay the single source of truth.
   The sugar-daddy / stock-pun / scene / OnlyFans / marriage
   batches are adopted wholesale and extended in the same style
   to every role's scandal messages (date scenes per role, life
   risks, streamer income, rich-kid party). */
const RARE = 0.25;
function pickFlavor(pool){
  let total = 0;
  for(const e of pool) total += (e[2]==null ? 1 : e[2]);
  let roll = Math.random()*total;
  for(const e of pool){ roll -= (e[2]==null ? 1 : e[2]); if(roll < 0) return e; }
  return pool[pool.length-1];
}
/* ---- 金主暈船：大轉帳（成功） ---- */
const SUGAR_BIG = [
  ["金主暈船了！「等我離婚就娶你，先匯安家費。」轉帳備註還寫「不要省」。這句話他每個月對不同人講，今天輪到你。",
   "He fell hard! \"Once I divorce her, I'll marry you — settling-in money first.\" Memo: \"don't skimp.\" He says this to someone new every month; today it's you."],
  ["他說喜歡被罵，你罵他廢物，他轉得更多。",
   "He likes being scolded. You called him useless; he wired even more."],
  ["他戴上你買的項圈，說今晚你是主人，零用錢是「上供」。",
   "He put on the collar you bought: tonight you're the master, the allowance is tribute.", RARE],
  ["護士服、女僕裝、西裝秘書輪著來，他說這叫「職業體驗」，加碼。",
   "Nurse, maid, office-secretary outfits in rotation — he calls it career exploration and pays extra."],
  ["他要求你只穿他的襯衫拍照，說這是他的「專屬桌布」。",
   "He asked for a photo in only his shirt — his exclusive wallpaper, he says."],
  ["冰塊、蠟燭、羽毛，道具清單全刷他的卡，他還問夠不夠。",
   "Ice, candles, feathers — the whole prop list on his card, and he asked if it was enough."],
  ["他說老婆不讓他玩的你都讓，所以錢也只給你。",
   "Whatever his wife won't let him do, you allow — so the money only goes to you."],
  ["你在他耳邊說那檔股票會漲，他說你說什麼都對，明天全倉。",
   "You whispered that stock will rise. He said whatever you say is right — all-in tomorrow."],
  ["你說你被套牢了，他說他來幫你解套，轉帳解套金。",
   "You said you were trapped in a position; he wired bailout money to set you free."],
  ["他問要不要加碼，你說今晚加碼，他秒懂，錢先到。",
   "He asked about adding to the position. You said tonight we add. He understood instantly; money arrived first."],
  ["漲停鎖死，他傳訊息說「我也是」，附轉帳。",
   "Limit-up, locked. He texted \"me too\" — with a wire attached."],
  ["跌停打開，他說需要你護盤，護盤基金入帳。",
   "Limit-down cracked open; he says he needs you to defend his price. Defense fund wired."],
  ["他說他老婆那邊做空，你這邊做多，部位全押你。",
   "He's short his wife, long you — whole position bet on you."],
  ["融資維持率不足，他補保證金，說不能讓你斷頭，他捨不得。",
   "Margin maintenance call — he topped up your collateral: can't let you get liquidated, he'd miss you."],
  ["他說今晚不當沖，要留倉過夜，留倉費先付。",
   "No day-trading tonight, he says — holding overnight, overnight fee paid upfront."],
  ["借券費他包了，說借你的心不用還，利息他付一輩子。",
   "He covered the borrow fee: borrowing your heart needs no return, he'll pay interest for life."],
  ["除權息日，他說今晚換他除息給你，現金股利入帳。",
   "Ex-dividend day — tonight he pays you the dividend, in cash."],
  ["你說要停損，他說不准，抱緊處理，他加碼攤平。",
   "You wanted to stop-loss; he said no, hold tight — and averaged down for you."],
  ["溫泉旅館房間只有一張床，他說他訂錯了，補償金先匯。",
   "Hot-spring room, one bed. He swears he booked wrong; compensation wired first."],
  ["遊艇出海，暈船的是他，吐完還堅持轉帳，說不能失禮。",
   "On the yacht he's the seasick one — threw up, still insisted on wiring: can't be rude."],
  ["健身教練說這堂練核心，練著練著練到飯店去了，課費他出。",
   "The trainer said core day; somehow training moved to a hotel. He paid for the workout.", RARE],
  ["同學會遇到舊情人，他說當年沒追到，現在用錢補回來。",
   "Reunion run-in with an old flame: couldn't win you back then, he'll make it up in cash now."],
  ["老闆說加班費另外算，會議室見，門記得鎖。",
   "The boss said overtime pays extra — meeting room, lock the door."],
  ["賣包護盤：他把老婆的包賣了來補你的保證金，說包再買就有，你不能賠。",
   "He sold his wife's handbag to top up your margin: bags can be rebought, you must not lose.", RARE],
  ["他說這叫價值投資，抱你抱到財富自由，股利先預付。",
   "He calls it value investing — holding you until financial freedom, dividends prepaid."],
  ["你喊他一聲哥哥，他說這聲值一張漲停，錢馬上到。",
   "You called him big brother once; he said that was worth a limit-up and wired immediately."],
];
const SUGAR_BIG_BUSTY = [
  ["直播間榜一私下約你，說斗內只是前菜，正餐的錢另外算。",
   "The top donor booked you privately: tips were just the appetizer, the main course pays separately."],
  ["他說你的專屬內容他全包了，別人只能看預告，尾款先匯。",
   "He bought out your exclusive content — everyone else gets the trailer. Balance wired first."],
];
const SUGAR_BIG_DANCE = [
  ["他說想看你跳一支只給他看的舞，舞蹈教室包場費加安家費一起匯。",
   "He wants a dance only for him — studio rental and settling-in money wired together."],
  ["瑜伽褲還沒換，他先轉帳，說這叫預約金，核心訓練他陪練。",
   "Yoga pants not even on yet and he wired a booking fee — core training, he'll spot you."],
];
/* ---- 金主暈船：小額安家費 ---- */
const SUGAR_SMALL = [
  ["金主小暈，匯了安家費：「先拿去花，下個月再說。」下個月他可能就換人暈了。",
   "Mildly smitten, small allowance wired: \"Spend this first, more next month.\" Next month he may fall for someone else."],
  ["房東說這個月房租不用錢，晚上來他家談續約。",
   "The landlord waived this month's rent — come over tonight to discuss renewal."],
  ["修水電修到半夜，師傅說這單不收錢，還倒貼你紅包。",
   "Plumbing fixed at midnight; the repairman refused payment and left you an envelope instead."],
  ["前任求復合，轉帳當誠意金，你收錢不復合。",
   "Ex begging to get back together, wire as sincerity money. You took the money, not the ex."],
  ["按摩師說這是特殊療程，療程結束他還給小費，說下次預約你。",
   "The masseur called it a special treatment, then tipped you and booked you for next time."],
  ["他說先試單一張，表現好再加碼，試單的錢先到。",
   "A trial order first, he says — perform well and he adds. Trial money arrived."],
  ["他把股利零頭全給你，說零股也是愛，湊滿一張再說。",
   "He gave you his dividend spare change: odd lots are love too, full lot later."],
  ["他說今晚只買零股，明天看心情再決定要不要整張抱走。",
   "Odd lot tonight, he says; tomorrow he'll decide whether to take the whole position home."],
];
/* ---- 金主暈船：清醒翻臉（翻車） ---- */
const SUGAR_SOBER = [
  ["對方清醒了。昨晚還說要娶你，今天已讀不回，還把禮物討回去。暈船的是他，醒的也是他。",
   "He sobered up. Last night: marriage. Today: left on read, gifts clawed back. He fell, he woke."],
  ["車窗霧氣太重，警察敲窗關切，罰單加拖吊費你出。",
   "Windows too fogged; police knocked to check in. Ticket and tow fee on you."],
  ["午休會議室門沒鎖，被同事撞見，封口費加請客賠罪。",
   "Lunch-break meeting room, door unlocked, coworker walked in. Hush money plus an apology dinner."],
  ["喊錯名字就算了，你喊的是他老婆的名字。",
   "Calling the wrong name is bad enough — you called his wife's name.", RARE],
  ["膝蓋瘀青、聲音沙啞，護膝護腰加喉糖，職業傷害自費。",
   "Bruised knees, hoarse voice — knee pads, back brace, throat lozenges. Occupational injury, self-paid."],
  ["遊艇上他吐在你身上，乾洗費他出，但氣氛全沒了，轉帳也沒了。",
   "He threw up on you on the yacht. Dry cleaning on him, mood gone, wire gone too."],
  ["教練同一招教三個學員，你們在更衣室相認，集體退費還倒賠。",
   "The trainer taught the same move to three clients; you recognized each other in the locker room. Group refund, still out of pocket."],
  ["他說要回去陪老婆過結婚紀念日，昨晚的承諾當作沒聽過。",
   "He has to go home for his wedding anniversary; last night's promises never happened."],
  ["他說這檔他停損了，部位出清，連你的訊息一起封鎖。",
   "He stop-lossed this position — fully exited, your messages blocked with it."],
];
/* ---- 金主暈船：被正宮抓包（翻車） ---- */
const SUGAR_CAUGHT = [
  ["被正宮抓包了！轉帳紀錄被翻出來，正宮殺到直播間討錢。金主立刻切割：「我跟她不熟。」",
   "His wife found the transfers and stormed the stream demanding refunds. He cut ties instantly: \"I barely know her.\""],
  ["他老婆找上門，說要跟你「談談」，談判結果是你賠錢退場。",
   "His wife showed up for a \"talk.\" Negotiation result: you pay and exit."],
  ["錄影本來要當籌碼，結果被正宮全家都看完了。",
   "The video was meant as leverage; his whole family ended up watching it.", RARE],
  ["溫泉被他老婆的閨蜜認出來，封口費談判破裂，你賠錢跑路。",
   "Recognized at the hot spring by his wife's best friend. Hush-money talks collapsed; you paid and fled."],
  ["房東老婆查房，說房租照收，還要加收「精神賠償」。",
   "The landlord's wife inspected the room: rent still due, plus emotional damages."],
  ["正宮用小號訂閱你蒐證三個月，證據齊全才一次討回來。",
   "His wife subscribed under a fake name and collected evidence for three months before striking."],
  ["轉帳備註寫「安家費」被正宮截圖，股版都沒這麼好查。",
   "The wire memo said \"settling-in money.\" His wife screenshotted it — easier to trace than any stock."],
];
/* ---- 結婚（一次性） ---- */
const MARRY_OK = [
  ["結婚了！這次是真的嫁了，不能離婚重結刷聘金。",
   "Married! For real this time — no divorce-and-remarry dowry farming."],
  ["婚前協議寫明每月零用錢金額，不給就分房睡，他簽得比貸款還快。",
   "Prenup spells out the monthly allowance — no pay, separate bedrooms. He signed faster than a loan.", RARE],
  ["他說這次不當沖，長期持有你一輩子，聘金是保證金。",
   "No day-trading this time, he says — holding you for life, dowry as collateral."],
  ["戒指戴上那刻他說：漲停鎖死，以後只抱你這一檔。",
   "Ring on, he said: limit-up locked — you're his only position from now on."],
  ["婚禮上他哭著說，套牢一輩子也甘願，親友紅包先幫你收好。",
   "At the wedding he cried that being trapped for life is fine, and collected the envelopes for you."],
];
const MARRY_STALL = [
  ["婚事拖延。對方說「再給我一點時間」，戒指還沒買、日子還沒看，這個月就這樣過去了。下個月可以再談。",
   "Stalled. \"Give me a little more time\" — no ring, no date, month gone. Try again next month."],
  ["他說等這檔解套就結婚，結果越套越深，婚期跟股價一起盤整。",
   "He'll marry you once his position untraps; it dug deeper, wedding date consolidating with the price."],
  ["他說先同居試單，表現好再整張買下，試單試了一整個月。",
   "Trial cohabitation first, full position later — the trial ran a whole month."],
  ["他媽媽說要先合八字，合完又說要看日子，日子看到下個月去了。",
   "His mom wants fortune-matching, then an auspicious date; the date hunt ate the month."],
];
const MARRY_COLLAPSE = [
  ["婚事談崩了。聘金談不攏翻臉。還沒結婚，下個月可以再談，金主暈船也還能用。",
   "Talks collapsed over the dowry. Still unmarried — retry next month, Sugar Daddy still open."],
  ["他跟前妻的贍養費還在競價，開價比你的持股還高，婚事先擱著，籌備費先賠了。",
   "His alimony bidding war with the ex-wife is priced above your portfolio; wedding shelved, prep costs sunk.", RARE],
  ["他說聘金要分期，你說結婚不是融資，談判當場斷頭。",
   "He wanted the dowry in installments; you said marriage isn't margin trading. Talks liquidated on the spot."],
  ["他老婆還沒離成，先來跟你談結婚，東窗事發，籌備費全賠。",
   "He wasn't even divorced yet. It all blew up; prep costs gone."],
];
/* ---- OnlyFans ---- */
const ONLYFANS_FLAVOR = [
  ["直播斗內解鎖下一顆扣子，扣子永遠解不完，斗內永遠停不下來。",
   "Tips unlock the next button; the buttons never run out, neither do the tips."],
  ["原味內衣競標，榜一和榜二殺紅眼，成交價創站內紀錄。",
   "Worn-lingerie auction: top two donors went to war, record price here.", RARE],
  ["訂閱者加價聽你叫他「主人」，他說這比股票賺錢還爽。",
   "A subscriber paid extra to hear you call him master — better than stock profits, he says."],
  ["榜一要求包月買斷專屬，其他粉絲抗議，管理員出面調停，你兩邊收錢。",
   "Top donor wants an exclusive buyout; other fans protested, mods mediated, you collected from both sides."],
  ["客製影片內容是踩他的照片，他說這叫「付費被羞辱」，還給五星好評。",
   "Custom video: stepping on his photo. He calls it paid humiliation and left five stars."],
  ["榜一說這叫價值投資，別人追漲停，他追你的更新，月月續費不手軟。",
   "The top donor calls it value investing: others chase limit-ups, he chases your updates, renewing monthly."],
  ["鐵粉說薪水先扣房租，剩下的全是你的，訂閱費比他的持股還穩。",
   "A simp pays rent first, the rest is yours — his subscription is steadier than his portfolio."],
];
const ONLYFANS_PREG = [
  ["驗孕棒兩條線，漲停鎖死的是肚子。",
   "Two lines on the test — this position is locked in."],
  ["他說留倉過夜，結果真的留倉了，十個月後交割。",
   "He said hold overnight; it really held. Settlement in ten months."],
];
const ONLYFANS_FAMILY_SUPPORT = [
  ["被家人發現了！沒想到家人很支持：「自己賺錢有什麼好丟臉的」。",
   "Family found out — and they support her! \"Earning your own money is nothing to be ashamed of.\""],
  ["媽媽說早知道這麼好賺，當年她也去拍，紅包塞得比誰都快。",
   "Mom said if she'd known it paid this well she'd have filmed too — fastest envelope of all.", RARE],
];
const ONLYFANS_FAMILY_PITY = [
  ["被家人發現了！家人說「你好可憐」，要求不能再拍了。",
   "Family found out! \"You poor thing,\" they said — filming must stop."],
  ["爸爸沉默一整晚，最後塞錢說：回家，家裡養你，別拍了。",
   "Dad was silent all night, then handed over money: come home, we'll support you, stop filming."],
];
/* ---- 跟女友上床（五個男角色共用結果池＋角色場景） ---- */
const DATE_DAD = [
  ["岳父在飯桌上越看你越順眼：「年輕人，我投資你。」愛情與事業雙豐收。",
   "Her dad warmed up at dinner: \"Kid, I'm investing in you.\" Love and career both pay."],
  ["岳父說女兒交給你他放心，嫁妝先預付，叫你不要讓他失望。",
   "Her dad trusts you with his daughter; dowry prepaid, don't disappoint him."],
  ["岳父喝了兩杯，說你這檔他長期持有，資金先到位。",
   "Two drinks in, her dad says he's holding you long-term; funds wired first."],
  ["女友在岳父耳邊說你股票很準，岳父當場加碼投資你。",
   "She whispered you're great at stocks; her dad added to his position in you on the spot."],
];
const DATE_ENVELOPE = [
  ["感情升溫，女友塞給你紅包：「拿去買股票，不准賠。」壓力山大。",
   "She slipped you an envelope: \"Buy stocks. Don't lose it.\" No pressure."],
  ["她說今晚不當沖，留倉過夜，留倉費她付，紅包先給你。",
   "No day-trading tonight, she says — hold overnight, she pays the overnight fee, envelope first."],
  ["漲停鎖死，她傳訊息說「我也是」，附紅包。",
   "Limit-up locked; she texted \"me too\" with an envelope attached."],
  ["她說你被套牢沒關係，她陪你攤平，紅包是攤平資金。",
   "Trapped in a position is fine, she'll average down with you — envelope is the averaging fund."],
];
const DATE_PREG = [
  ["中獎了！女友懷孕，爸爸模式啟動。",
   "Jackpot — she's pregnant. Dad mode on."],
  ["她說留倉過夜，結果真的留倉了，十個月後交割。",
   "She said hold overnight; it really held. Settlement in ten months."],
  ["停損來不及，部位變成長期持有，還是會長大的那種。",
   "No stop-loss in time — the position became long-term, the kind that grows."],
];
const DATE_SCENE = {
  engineer:[
    ["準時下班不加班，會議室的門這次記得鎖，鍵盤先放一邊。",
     "Left on time, meeting-room door locked this time, keyboard set aside."],
    ["她說你寫程式的手很穩，今晚驗收一下，工程師的肝先休息。",
     "She said your coding hands are steady and wants to inspect tonight; the liver rests."],
    ["加班費換成溫泉旅館，房間只有一張床，她說訂錯了，剛好。",
     "Overtime pay became a hot-spring room, one bed — she says booking error, perfect."]],
  civil:[
    ["下班不蓋章，公文先放一邊，今晚只核准她一個案子。",
     "No stamps after hours, paperwork aside — tonight only her case gets approved."],
    ["她說你穿西裝的樣子很正經，正經人壞起來最要命。",
     "She says you look so proper in a suit — proper men are the dangerous ones."],
    ["應酬推掉，考績先不管，今晚的績效由她打分數。",
     "Skipped the banquet, review can wait — she grades tonight's performance."]],
  rich:[
    ["超跑停好，金項鍊不離身，派對散場後只剩你們兩個。",
     "Supercar parked, gold chain on, party over — just the two of you."],
    ["遊艇出海，暈船的是你，她扶你進船艙說躺著比較好。",
     "On the yacht you're the seasick one; she helps you to the cabin to lie down."],
    ["她說喜歡被你寵的感覺，你刷卡不眨眼，今晚換她寵你。",
     "She loves being spoiled by you, card swiped without blinking — tonight she spoils you."]],
  guru:[
    ["放下手機不盯盤，她說今晚的走勢由她決定，漲停鎖死。",
     "Phone down, no chart-watching — she decides tonight's move: limit-up, locked."],
    ["她在你耳邊說那檔會漲，你說你說什麼都對，明天全倉，今晚先全倉。",
     "She whispered that stock will rise; whatever she says is right — all-in tomorrow, all-in tonight first."],
    ["股版先關掉，推文明天再發，今晚只推她一個人。",
     "Board closed, posts tomorrow — tonight she's the only position."]],
  chicken:[
    ["攤位收好，油鍋熄火，雞排的香氣還沒散，她說今晚吃你。",
     "Stall closed, fryer off, chicken aroma lingering — she says tonight you're on the menu."],
    ["排隊人潮散了，她留下來幫你洗碗，洗著洗著洗到房間去了。",
     "Queue gone, she stayed to wash dishes — somehow washing moved to the bedroom."],
    ["新口味先讓她試吃，她說好吃，再來一份，人也要一份。",
     "She tastes the new flavor first: delicious, seconds please — and one of you too."]],
};
const DATE_CAP = {
  engineer:[["工程師準時下班，跟女友上床……❤️","Engineer leaves on time — in bed with girlfriend…❤️"],
            ["鍵盤放下，今晚不加班……❤️","Keyboard down, no overtime tonight…❤️"],
            ["會議室門鎖好，驗收中……❤️","Meeting-room door locked, inspecting…❤️"]],
  civil:[["公務員下班不蓋章，跟女友上床……❤️","No stamps tonight — in bed with girlfriend…❤️"],
         ["公文放一邊，只核准她……❤️","Paperwork aside, only her case approved…❤️"],
         ["今晚績效由她打分數……❤️","She grades tonight's performance…❤️"]],
  rich:[["富二代金項鍊不離身，上床中……❤️","Gold chain stays on, in bed…❤️"],
        ["超跑停好，派對散場……❤️","Supercar parked, party over…❤️"],
        ["遊艇船艙，躺著比較好……❤️","Yacht cabin, lying down is better…❤️"]],
  guru:[["股神放下手機，跟女友上床……❤️","Phone down — in bed with girlfriend…❤️"],
        ["今晚走勢由她決定……❤️","She decides tonight's move…❤️"],
        ["漲停鎖死，他也是……❤️","Limit-up locked, him too…❤️"]],
  chicken:[["雞排王跟女友上床……❤️","Chicken king in bed with girlfriend…❤️"],
           ["攤位收好，油鍋熄火……❤️","Stall closed, fryer off…❤️"],
           ["新口味試吃中……❤️","Tasting the new flavor…❤️"]],
  "influencer-busty":[["抖奶妹讓金主暈船中……❤️","Sugar daddy falling for the busty streamer…❤️"],
                      ["榜一暈船中，轉帳準備……❤️","Top donor falling hard, wire ready…❤️"],
                      ["他說老婆不讓玩的你都讓……❤️","Whatever his wife won't allow, you do…❤️"]],
  "influencer-dance":[["跳舞妹讓金主暈船中……❤️","Sugar daddy falling for the dance streamer…❤️"],
                      ["核心訓練，練到飯店去了……❤️","Core training, somehow at a hotel…❤️"],
                      ["只給他看的舞，包場中……❤️","A dance only for him, studio booked…❤️"]],
};
/* ---- 富二代派對找金主／網紅收入（花邊相鄰） ---- */
const PARTY_OK = [
  ["派對上認識金主大哥，一句「年輕人有想法」就投資。",
   "Met a whale at the party: \"Kid's got vision.\" Invested."],
  ["派對認識的姐姐說喜歡年輕的，投資當作交朋友，錢先匯。",
   "An older sister at the party likes them young; investment as friendship, wired first."],
  ["包廂裡大哥說你酒量不錯，酒量好的人運氣不會差，當場投資。",
   "In the VIP room the boss praised your drinking — good drinkers have good luck. Invested on the spot."],
];
const PARTY_FAIL = [
  ["派對超嗨，照片超多，投資人一個都沒有。錢買了回憶。",
   "Great party, zero investors. Money bought memories."],
  ["派對認識的新朋友只想跟你回家，不想跟你合夥，投資沒下文。",
   "New party friends wanted to go home with you, not into business with you. No investment."],
  ["大哥說改天再聊，改天就是沒有那天，派對費自己吞。",
   "The boss said let's talk another day — that day never comes. Party costs sunk."],
];
const SUBS_PUSH = [
  ["訂閱人數創新高，專屬內容收入入帳。鐵粉的愛，月月續費。",
   "Subs at record high, exclusive-content income in. Simps renew monthly."],
  ["鐵粉說薪水先扣房租，剩下的全是你的，續費比他的持股還穩。",
   "A simp pays rent first, the rest is yours — renewals steadier than his portfolio."],
  ["榜一帶頭續費，留言說這叫長期持有，抱緊不賣。",
   "Top donor renewed first: this is long-term holding, never selling."],
];
const SPONSOR_OK = [
  ["業配順利上線，廠商說下次還找你。",
   "Brand deal live; the brand wants you again."],
  ["廠商說你穿什麼都好看，業配費加碼，照片他自己留了好幾張。",
   "The brand says everything looks good on you, fee raised — he kept several photos for himself."],
];
const SPONSOR_FAIL = [
  ["被網友抓包沒標「廣告」，炎上退費。黑紅也是紅？",
   "Caught not labeling ads: refund after the backlash. Bad press is press?"],
  ["舊照被翻出來跟業配對照，網友說根本同一套，炎上退費。",
   "Old photos surfaced matching the ad outfit; netizens called it out, refund paid."],
];
const VIRAL_OK = [
  ["影片爆紅千萬觀看！你紅了！",
   "Video viral, ten million views! You're famous!"],
  ["扣子解到一半的影片爆了，留言全是「下一顆」，斗內跟著爆。",
   "The half-unbuttoned video exploded; comments all say \"next button,\" tips exploded too."],
];
const VIRAL_FAIL = [
  ["影片石沉大海，演算法今天不愛你，訂閱鐵粉還在就好。",
   "Video flopped; the algorithm hates you today, simps remain."],
  ["影片被限流，鐵粉說沒關係，他們全都截圖留念了，流量費聊勝於無。",
   "Video throttled; simps say fine, they kept screenshots. Traffic money is something."],
];
const GIG_OK = [
  ["商演大成功，主辦單位說尾牙還找你。",
   "Gig smashed it; booked for the year-end party too."],
  ["台下大哥看呆了，商演費之外還塞紅包，說下次包場看你跳。",
   "A boss in the audience was stunned — envelope on top of the fee, private show next time."],
];
const GIG_HURT = [
  ["最後一個大跳扭傷腳踝，舞者就是拿身體換錢。",
   "Sprained ankle on the last jump — dancers trade their bodies for money."],
  ["核心訓練太拚，腰先抗議，醫藥費自己吞，教練說下次輕一點。",
   "Core training too hard, back protested first; medical bill yours, trainer says gentler next time."],
];
const VIRAL_DANCE_OK = [
  ["舞蹈挑戰爆紅千萬觀看！全台都在學你的舞！",
   "Dance challenge viral, ten million views! Everyone is learning your dance!"],
  ["瑜伽褲舞蹈影片爆了，留言全是學動作的，斗內跟著爆。",
   "The yoga-pants dance video exploded; comments all learning the moves, tips exploded too."],
];
const VIRAL_DANCE_FAIL = [
  ["影片石沉大海，演算法今天不愛你，標案才是你的主場。",
   "Video flopped; the algorithm hates you today, tenders are your real stage."],
  ["影片被限流，鐵粉截圖留念，流量費聊勝於無。",
   "Video throttled; simps kept screenshots, traffic money is something."],
];
/* ---- 放黑函成功時的八卦加料（含小三找上門） ---- */
const BLACK_FLAVOR = [
  ["股版瘋傳的不是財報，是對手小三懷孕的消息，鄉民吃瓜吃到忘記看盤。",
   "What spread wasn't earnings — it was the rival's mistress being pregnant. Degens ate popcorn, forgot the charts.", RARE],
  ["黑函裡夾了一張對手跟小三的合照，殺傷力比做空報告還大。",
   "The hit piece included a photo of the rival with his mistress — deadlier than the short report."],
  ["對手忙著跟老婆解釋，根本沒空護盤，股價先跌為敬。",
   "The rival was busy explaining to his wife, no time to defend the price. It fell first."],
];
const STOCK_EN = {"2330":"TSMC","2327":"Yageo","6547":"Medigen",
  "2313":"Compeq","7723":"Chujia Hotpot","2603":"Evergreen","2881":"Fubon Financial",
  "00988":"Dividend ETF"};
const SECTOR_EN = {semi:"Chips",elec:"Components",bio:"Biotech",
  leo:"LEO Satellite",food:"Hotpot",ship:"Shipping",fin:"Financials",
  etf:"ETF",market:"Market"};
const STOCK_NOTE_EN = {
  "2330":"Steady 12 mo, then big swings; 40–60% of index",
  "2327":"Wildest: 26–51%/mo",
  "6547":"Pops on pandemic rumors, else sleeps",
  "2313":"Satellite orders = limit-up; ghost stories = limit-down",
  "7723":"Cold snap queues; food scare crashes it",
  "2603":"Freight rates flip overnight",
  "2881":"Steady; rallies on dividends",
  "00988":"Monthly dividend (cap NT$400k), small moves"};
const stockName = s => isEN() ? (STOCK_EN[s.code]||s.name) : s.name;
const stockNote = s => isEN() ? (STOCK_NOTE_EN[s.code]||s.note) : s.note;
const sectorName = s => isEN() ? (SECTOR_EN[s.sector]||s.sectorName) : s.sectorName;
const roleName = r => isEN() ? r.en : r.name;

/* ================= data: stocks ================= */
/* vol = idiosyncratic swing, min/max = monthly move band (%), sens = news sensitivity.
   Bands were scaled to ~0.85x of the original 20-60% design (now
   roughly 17-51%) together with the trend-continuation change:
   playtest feedback said moves felt larger than reality and too
   random, and simulations showed the old bands + margin + 20% ETF
   dividend ended most games by month 12. With trend continuation,
   these bands, a NT$25M default goal and 10% default ETF dividend,
   simulated games (4P, hard AI) average ~18-19 months. */
const STOCKS = [
  {code:"2330", name:"台積電",   sector:"semi",   sectorName:"半導體",   price:1080, vol:9,  min:0,  max:38, sens:0.9,  stars:2, float:30000,
   note:"前 12 月穩漲，後期大漲大跌；佔大盤 40～60%"},
  {code:"2327", name:"國巨",     sector:"elec",   sectorName:"被動元件", price:620,  vol:29, min:26, max:51, sens:1.5,  stars:5, float:9000,
   note:"震幅最大，26～51%/月"},
  {code:"6547", name:"高端疫苗", sector:"bio",    sectorName:"生技疫苗", price:85,   vol:26, min:21, max:47, sens:1.35, stars:4, float:6000,
   note:"有疫情就噴，沒疫情躺平"},

  {code:"2313", name:"華通",     sector:"leo",    sectorName:"低軌衛星", price:190,  vol:24, min:21, max:44, sens:1.35, stars:4, float:7000,
   note:"星鏈訂單來就漲停，鬼故事來就跌停"},
  {code:"7723", name:"築間",     sector:"food",   sectorName:"餐飲火鍋", price:72,   vol:20, min:17, max:38, sens:1.15, stars:4, float:5000,
   note:"寒流排隊，食安跌停"},
  {code:"2603", name:"長榮",     sector:"ship",   sectorName:"航運",     price:185,  vol:24, min:21, max:43, sens:1.3,  stars:4, float:12000,
   note:"運價說變就變"},
  {code:"2881", name:"富邦金",   sector:"fin",    sectorName:"金融",     price:92,   vol:17, min:17, max:34, sens:1.0,  stars:3, float:18000,
   note:"穩健，配息季有行情"},
  {code:"00988",name:"高股息ETF",sector:"etf",    sectorName:"ETF", price:50, vol:3, min:0, max:6, sens:0.25, stars:1, float:0,
   note:"月配息（上限 40 萬），股價小幅波動"},
];
const SECTOR_NAME = {semi:"半導體",elec:"被動元件",bio:"生技疫苗",leo:"低軌衛星",food:"餐飲",ship:"航運",fin:"金融",etf:"ETF",market:"全市場"};

/* ================= data: roles ================= */
const ROLES = [
  {id:"engineer", img:"data:image/gif;base64,R0lGODlhAQABAAAAACw=", char:"工", color:"#0b6bcb", name:"竹科工程師", en:"Science-Park Engineer",
   tag:"加班到 9 點，肝是公司的，錢是自己的",
   start:50*W, salary:6*W, living:3*W,
   stats:["起始 <b>50 萬</b>","月薪 <b>6 萬</b>","季分紅 <b>23～32 萬×4</b>","生活費 3 萬/月","重症 <b>4.5%/月</b>","面外商 <b>18%・月薪 25 萬</b>"],
   desc:"季分紅 23～32 萬（3/6/9/12 月）。起薪 6 萬，<b>台商跳槽最多成功 3 次</b>（50%/40%/30%，每次月薪 +1～2.5 萬、多數 +1～1.8 萬，跳滿約 9～13.5 萬）。<b>刷題面外商</b>：18% 上岸月薪 <b>25 萬</b>（無分紅），半年 40% 被裁；被裁自動降回<b>台商頂薪 12～14 萬</b>＋季分紅 29～47 萬，之後台商跳槽鎖定、但可再面外商。失敗冷卻 3 月。每月 4.5% 重症（職業病），醫藥費 50～100 萬。",
   specials:"接外包（低）・跳槽（低）・刷題面外商（高）・跟女友上床"},
  {id:"civil", img:"data:image/gif;base64,R0lGODlhAQABAAAAACw=", char:"公", color:"#12805c", name:"高階公務員", en:"Senior Civil Servant",
   tag:"能蓋章決標，才有人塞紅包",
   start:50*W, salary:9*W, living:2.5*W,
   stats:["起始 <b>50 萬</b>","月薪 <b>9 萬</b>","無分紅","生活費 2.5 萬/月","職業病 <b>3%/月</b>"],
   desc:"月薪 9 萬，起步是薦任科長。貪污（風聲 0）：25% 貪不到、60% 紅包 +35～72 萬（2,000 萬長局 35～76 萬）、15% 被抓罰 180 萬＋停職 3 月。貪越多風聲越緊，停手才退。升等最多 3 次：薦任科長→簡任專門委員→簡任副處長→簡任處長，月薪逐步 +1.2/+1.5/+1.8 萬，升滿就到頂。職業病：久坐腰椎＋三高 3%/月，醫藥費 35～75 萬。",
   specials:"演講費（低）・升等（低）・貪汙（高）・跟女友上床"},
  {id:"rich", img:"data:image/gif;base64,R0lGODlhAQABAAAAACw=", char:"富", color:"#b97a0a", name:"富二代 8+9", en:"Rich-Kid Heir",
   tag:"沒薪水，爸爸的錢就是我的錢",
   start:300*W, salary:0, living:15*W,
   stats:["起始 <b>275 萬</b>（2,000 萬模式 300 萬）","無薪水","揮霍 <b>15 萬/月</b>","職業病 <b>3.5%/月</b>"],
   desc:"起始 275 萬（2,000 萬長局 300 萬），月燒 15 萬。躺買 ETF 會被追上，要主動出擊。職業病：酒精肝＋痛風 3.5%/月，私立醫院醫藥費 55～120 萬。",
   specials:"跟爸伸手（低）・超跑出租（低）・幣圈梭哈（高）・跟女友上床"},
  {id:"guru", img:"data:image/gif;base64,R0lGODlhAQABAAAAACw=", char:"股", color:"#7c3aed", name:"PTT 少年股神", en:"PTT Stock Guru",
   tag:"股版第四大法人，推文比分析師準",
   start:50*W, salary:4.5*W, living:2*W,
   stats:["起始 <b>50 萬</b>","兼職 <b>4.5 萬/月</b>","偷看一檔方向","生活費 2 萬/月","職業病 <b>3.5%/月</b>"],
   desc:"每月偷看一檔漲跌方向（多人先跳迴避遮罩）。職業病：乾眼視網膜＋頸椎 3.5%/月，醫藥費 30～70 萬。",
   specials:"訂閱群（低）・開課賣講義（低）・槓桿當沖（高）・跟女友上床"},
  {id:"chicken", img:"data:image/gif;base64,R0lGODlhAQABAAAAACw=", char:"雞", color:"#d92d20", name:"夜市雞排王", en:"Night-Market Chicken King",
   tag:"雞排排隊，現金流比薪水穩",
   start:50*W, salary:0, living:2.5*W,
   stats:["起始 <b>50 萬</b>","攤位 <b>4～12 萬/月</b>","分店 <b>35 萬・+4.5 萬/月</b>","生活費 2.5 萬/月","職業病 <b>3.5%/月</b>"],
   desc:"攤位月利 4～12 萬（多數 4～8 萬）。分店 35 萬/間、每月 +4.5 萬。夜市王比賽冷卻 3 月，冠軍布條 +1.5 萬/月不疊加。職業病：油煙呼吸道＋燙傷 3.5%/月，醫藥費 30～65 萬。",
   specials:"開分店（低）・新口味（低）・夜市王比賽（高）・跟女友上床"},
  {id:"influencer-busty", img:"data:image/gif;base64,R0lGODlhAQABAAAAACw=", char:"奶", color:"#db2777", name:"抖奶直播主", en:"Busty Streamer",
   tag:"鐵粉月月續費，旺月才衝高",
   start:50*W, salary:0, living:3.5*W,
   stats:["起始 <b>50 萬</b>","訂閱 <b>3～20 萬/月</b>","生活費 3.5 萬/月","<b>OnlyFans 50～150 萬</b>","職業病 <b>3.5%/月</b>"],
   desc:"訂閱 3～20 萬/月（多數 3～6 萬）。任一玩家（含本人）達目標 73% 時可開 OnlyFans 月入 50～150 萬（高額稀有）：按一次開拍，之後自動續拍、月底被動入帳，不用也不能再按；懷孕或被家人發現，下個月起停拍（支持 +10 萬停拍一個月後可再開／心疼 +20 萬永久停拍）。職業病：腰椎＋聲帶結節 3.5%/月，醫藥費 35～80 萬。金主暈船可重複：38% 轉帳 +10～24 萬、12% 真的離婚娶你（聘金 +45～90 萬＋配偶零用錢 2.5 萬/月，婚後金主封鎖、改跟老公上床）、28% 翻臉 -8～18 萬、22% 被正宮抓包 -12～28 萬。",
   specials:"訂閱衝刺（低）・美妝業配（低）・OnlyFans 衝刺（高）・金主暈船"},
  {id:"influencer-dance", img:"data:image/gif;base64,R0lGODlhAQABAAAAACw=", char:"舞", color:"#9333ea", name:"跳舞直播主", en:"Dance Streamer",
   tag:"訂閱少，標案一中賺一波",
   start:50*W, salary:0, living:3.5*W,
   stats:["起始 <b>50 萬</b>","訂閱 <b>2～8 萬/月</b>","標案 <b>27%・100～170 萬</b>","生活費 3.5 萬/月","職業病 <b>4.5%/月</b>"],
   desc:"訂閱 2～8 萬/月（多數 2～5 萬）。政府標案 27% 中 100～170 萬，冷卻 1 月，可一直投。職業病：膝蓋半月板＋腳踝 4.5%/月，醫藥費 20～55 萬。金主暈船可重複：38% 轉帳 +10～24 萬、12% 真的離婚娶你（聘金 +45～90 萬＋配偶零用錢 2.5 萬/月，婚後金主封鎖、改跟老公上床）、28% 翻臉 -8～18 萬、22% 被正宮抓包 -12～28 萬。",
   specials:"商演（低）・爆紅舞蹈（低）・政府標案（高）・金主暈船"},
];
const roleById = id => ROLES.find(r=>r.id===id);
/* Rich kid start differs by goal mode (see initGame): label both
   amounts at setup, the actual one once the goal is known. */
function startLabel(r, goal){
  if(r.id!=="rich") return fmt(r.start);
  if(goal) return fmt(goal<=1200*W ? 275*W : 300*W);
  return L("275 萬（2,000 萬模式 300 萬）","NT$2.75M (NT$3M in NT$20M mode)");
}
/* Engineer career ladder. Taiwan-company job hops: at most 3
   successful hops from the NT$60k starting salary, success
   50/40/30%, each raise NT$10-25k/month (right-skewed, mean
   ~NT$16k, mostly 10-18k), so a maxed-out Taiwan salary lands
   around NT$90-135k (expected ~108k) — just under the layoff
   landing zone. Coding grind -> foreign company: 18% interview
   success, foreign salary NT$250k/month with no bonus, a layoff
   roll every 6 months in the foreign job (40%), and on layoff an
   automatic return to a Taiwanese company at the top Taiwan
   salary band NT$120-140k/month total (right-skewed, mean
   ~127.7k; prior hop/cert raises are folded into that total, not
   stacked on top) plus quarterly bonus NT$290k-470k (right-
   skewed, mean ~35.7萬). After a layoff the Taiwan hop ladder is
   locked for good, but interviewing at a foreign company again
   is allowed (a second layoff re-negotiates the 120-140k band).
   Blended foreign/tw2 comp ~24.7萬/month vs the original
   ~14.8萬 (6萬 + 26.5萬/quarter bonus), so one success is worth
   roughly +9.9萬/month for the rest of the game; the 3-month
   freeze after a failed interview stops monthly spam. */
const FOREIGN = {chance:18, salary:25, layoffChance:40, layoffEvery:6, failCd:3,
  twSalary:[12,14], twBonus:[29,47]};
const JOBHOP = {max:3, chances:[50,40,30], raise:[10,25]}; /* raise in 千元 */
/* Engineer's average monthly comp in 萬, bonus amortised. */
function engineerAvgComp(p){
  if(p.career==="foreign") return FOREIGN.salary;
  if(p.career==="tw2") return p.twBaseSalary + p.salaryUp/W + 35.7/3;
  return 6 + p.salaryUp/W + 26.5/3;
}

/* ================= data: news ================= */
/* fx: sector -> tilt % (before sensitivity). minMonth: late-game events. weight: draw weight */
const NEWS = [
  {t:"黃仁勳來台逛夜市吃麻辣鍋，AI 股集體狂歡", d:"AI 教主一句「台灣是 AI 中心」，半導體與電子股買盤湧入，鄉民連夜改暱稱加 AI。",
   fx:{semi:26,elec:18,leo:10}, w:3,
   ptt:[["push","jensen_fan","教主吃什麼我買什麼"],["push","leek2026","夜市概念股漲停了沒"],["arrow","calm_down","先說好這次不要又畢業"] ]},
  {t:"AI 伺服器訂單爆滿，供應鏈全面缺貨", d:"科技大廠資本支出再加碼，半導體產能被訂到明年，被動元件跟著漲價。",
   fx:{semi:30,elec:24}, w:3,
   ptt:[["push","server_king","缺貨就是漲價，簡單"],["boo","short_only","利多出盡啦，空軍集合"],["push","hodl_tw","本多終勝，攤平就對了"] ]},
  {t:"外資獲利了結，台股賣壓沉重", d:"外資單月大賣超，提款機模式開啟，全市場承壓，存股族默默撿便宜。",
   fx:{market:-16}, w:3,
   ptt:[["boo","foreign_atm","外資又來提款了"],["push","dividend_life","跌才有便宜撿，存股不怕"],["arrow","newbie888","請問現在是畢業季嗎"] ]},
  {t:"國安基金宣布進場護盤", d:"政府喊話「台股基本面良好」，國安基金進場，全市場信心回升。",
   fx:{market:15,fin:12}, w:2,
   ptt:[["push","gov_put","政府的 put 最香"],["push","all_in_dad","歐印了各位"],["boo","skeptic99","護盤護到我畢業"] ]},
  {t:"Covid 新變種病毒現蹤，疫苗股噴出", d:"新變種傳染力增強，各國重啟疫苗採購，高端疫苗訂單傳聞滿天飛；餐飲首當其衝。",
   fx:{bio:38,food:-22}, w:3,
   ptt:[["push","vaccine_god","高端噴了！這次是真的"],["boo","hotpot_lover","我的築間……"],["arrow","mask_seller","口罩股是不是也要漲"] ]},
  {t:"駭客攻擊地面通訊站，低軌衛星備援需求爆增", d:"多個地面站被攻陷，政府與企業緊急採購衛星通訊備援，華通衛星板詢問度爆增。",
   fx:{leo:34,semi:6}, w:3,
   ptt:[["push","hacker_hunter","駭客是衛星股的業務員"],["push","it_slave","公司終於肯買衛星備援了"],["arrow","leek2026","早知道就買華通不買疫苗"] ]},
  {t:"寒流來襲，火鍋店大排長龍", d:"氣溫驟降，築間訂位全滿，餐飲股旺季提前報到。",
   fx:{food:28}, w:2,
   ptt:[["push","hotpot_lover","築間排隊排到馬路上"],["push","winter_is_coming","火鍋股就是冬天股"],["boo","diet_fail","邊吃邊看股票，雙倍快樂"] ]},
  {t:"食安風暴擴大，餐飲股重挫", d:"知名餐廳爆出食材問題，消費者信心崩盤，餐飲類股賣壓沉重。",
   fx:{food:-30}, w:2,
   ptt:[["boo","foodie_tw","以後只吃自己煮的"],["arrow","bargain_hunter","跌深就是買點？"],["boo","hotpot_lover","我的築間又……"] ]},
  {t:"紅海航運危機，運價飆漲", d:"航道受阻，貨櫃運價一週翻倍，長榮訂單接到手軟。",
   fx:{ship:36}, w:3,
   ptt:[["push","sailor_moon","水手們上船了！"],["push","evergreen_fan","長榮這次真的長榮"],["boo","importer99","運費漲到我哭出來"] ]},
  {t:"航運運價崩跌，市場供過於求", d:"新船大量交付，運價腰斬，航運股獲利了結賣壓湧現。",
   fx:{ship:-34}, w:2,
   ptt:[["boo","sailor_moon","船沉了各位"],["arrow","dividend_life","航運配息還香嗎"],["boo","leek2026","畢業文寫一半了"] ]},
  {t:"央行升息，金融股利差擴大", d:"央行意外升息，銀行放款利差改善，金融股受惠；高估值科技股承壓。",
   fx:{fin:20,semi:-10,elec:-12}, w:2,
   ptt:[["push","banker_dad","金融股終於輪到我"],["boo","tech_slave","升息升到我心痛"],["arrow","calm_down","存股族表示無感"] ]},
  {t:"Fed 釋出降息訊號，全球股市大漲", d:"美國通膨降溫，市場押注降息，資金回流亞洲，全市場雨露均霑。",
   fx:{market:18}, w:2,
   ptt:[["push","fed_watcher","降息就是噴"],["push","all_in_dad","歐印歐印"],["boo","short_only","空軍又被嘎了"] ]},
  {t:"美國 CPI 高於預期，市場恐慌殺盤", d:"通膨黏性超乎預期，升息陰影再起，全球股市同步下挫。",
   fx:{market:-18}, w:2,
   ptt:[["boo","cpi_hater","早安大爆崩"],["boo","leek2026","閉著眼睛買，閉著眼睛虧"],["arrow","bargain_hunter","別人恐懼我貪婪……先恐懼一下"] ]},
  {t:"台幣大貶，出口股匯兌收益爆棚", d:"台幣貶破關鍵價位，半導體與電子出口商匯兌收益大增。",
   fx:{semi:18,elec:16,ship:10}, w:2,
   ptt:[["push","export_king","貶值就是利多"],["boo","travel_lover","我的日本機票……"],["push","hodl_tw","出口股躺著賺"] ]},
  {t:"高股息 ETF 募集熱潮，存股大軍進場", d:"新 ETF 募集金額破紀錄，成分股買盤湧入，金融與 ETF 雙雙受惠。",
   fx:{etf:5,fin:16,market:7}, w:2,
   ptt:[["push","dividend_life","存股族的勝利"],["boo","ptt_guru","溢價買 ETF 的都是韭菜"],["arrow","newbie888","請問現在上車還來得及嗎"] ]},
  {t:"選舉行情啟動，內需股先行", d:"選舉倒數，政策利多頻傳，金融、餐飲等內需股買盤進駐。",
   fx:{fin:14,food:16}, w:2,
   ptt:[["push","election_bet","選舉行情不買對不起自己"],["arrow","calm_down","選完記得跑"],["push","hotpot_lover","內需股站起來了"] ]},
  {t:"颱風假連放，火鍋外帶囤貨潮爆發", d:"強颱逼近，民眾掃空火鍋料與泡麵，築間外帶鍋物訂單爆滿，航運停航。",
   fx:{food:24,ship:-10}, w:2,
   ptt:[["push","typhoon_day","泡麵架全空了"],["push","hotpot_lover","築間外帶排到巷口"],["boo","sailor_moon","船都進港躲颱風了"] ]},
  {t:"被動元件漲價潮，國巨訂單滿載", d:"AI 伺服器用量暴增，被動元件供不應求，國巨傳出調漲報價。",
   fx:{elec:34,semi:8}, w:3,
   ptt:[["push","capacitor_god","國巨這次不一樣"],["boo","leek2026","上次這樣說我畢業了"],["push","server_king","漲價就是噴，歷史重演"] ]},
  {t:"主力出貨傳聞，電子股盤中急殺", d:"市場傳出大戶調節持股，電子股尾盤跳水，鄉民哀號遍野。",
   fx:{elec:-28,semi:-10}, w:2,
   ptt:[["boo","leek2026","主力出貨，韭菜接盤"],["boo","graduation","畢業文預備"],["arrow","ptt_guru","沒賣就不算賠，懂？"] ]},
  {t:"疫苗通過國際認證，海外訂單到手", d:"高端疫苗取得國際認證，海外採購訂單敲定，生技股全面慶祝。",
   fx:{bio:34}, w:2,
   ptt:[["push","vaccine_god","終於等到這一天"],["push","bio_believer","生技股的春天"],["boo","short_only","空單先跑為敬"] ]},
  {t:"國際海事新制上路，合規船隊搶單", d:"IMO 新制要求船舶加裝資安與碳排監測，長榮合規船隊領先同業，訂單能見度大增。",
   fx:{ship:28,fin:6}, w:2,
   ptt:[["push","sailor_moon","法規就是訂單，水手上船"],["push","importer99","運費又要漲了嗎"],["arrow","leek2026","航運股還能追嗎"] ]},
  {t:"築間聯名鍋物爆款全台瘋搶，餐飲股大漲", d:"限量聯名湯底開賣即秒殺，築間訂位與外帶雙爆，餐飲類股跟著沾光。",
   fx:{food:26}, w:2,
   ptt:[["push","hotpot_lover","排隊排到巷口"],["push","collector99","我搶到三個"],["boo","diet_fail","熱量跟股價一起噴"] ]},
  {t:"金融股配息優於預期，存股族加碼", d:"金控獲利亮眼，配息金額超乎市場預期，金融股買盤湧入。",
   fx:{fin:24,etf:4}, w:2,
   ptt:[["push","dividend_life","配息入帳最開心"],["push","banker_dad","金融股穩穩的幸福"],["arrow","ptt_guru","除息前買都是笨蛋（我買了）"] ]},
  {t:"觀光爆發，餐飲大旺", d:"來台旅客創新高，夜市與餐廳人潮洶湧，內需消費全面升溫。",
   fx:{food:24}, w:2,
   ptt:[["push","night_market","夜市擠到走不動"],["push","hotpot_lover","築間外國人也排隊"],["arrow","calm_down","內需股的春天"] ]},
  {t:"平靜的一個月，市場無重大新聞", d:"沒有大事發生，股版只剩盤中閒聊與畢業文，各股走自己的路，純拚運氣與選股。",
   fx:{}, w:3,
   ptt:[["arrow","ptt_guru","沒新聞就是最大的新聞"],["arrow","leek2026","今天也要努力不畢業"],["push","hodl_tw","無聊盤最適合存股"] ]},
  {t:"星鏈新一代衛星訂單大增，華通衛星板產能滿載", d:"衛星公司加速部署新一代星鏈衛星，衛星板龍頭華通訂單排到明年，股版鄉民集體喊「飛向宇宙」。",
   fx:{leo:36,semi:8}, w:3,
   ptt:[["push","leo_king","華通這次真的要飛了"],["push","all_in_dad","低軌衛星歐印"],["boo","short_only","本夢比太高，空軍集合"] ]},
  {t:"太空競賽升溫，各國加碼低軌衛星佈建", d:"FCC 核准百萬顆衛星部署計畫，中美競逐低軌頻譜，台廠衛星供應鏈訂單想像空間打開，半導體也跟著受惠。",
   fx:{leo:32,semi:10}, w:2,
   ptt:[["push","space_race","地上 AI 漲不動，改飛宇宙"],["arrow","calm_down","百萬顆是十幾年後的事吧"],["push","leo_king","先上車再說"] ]},
  {t:"衛星發射失敗，低軌概念股重挫", d:"火箭升空後爆炸，衛星部署時程被迫延後，低軌衛星概念股賣壓湧現，華通首當其衝。",
   fx:{leo:-36}, w:2,
   ptt:[["boo","leo_king","火箭炸了，我的華通也炸了"],["boo","leek2026","畢業文改寫太空版"],["arrow","bargain_hunter","跌深就是買點？先看發射重啟"] ]},
  {t:"星鏈訂單遞延傳聞，華通急打臉", d:"市場傳出衛星板降價與訂單遞延，華通出面澄清「訂單能見度不變」，但股價仍被鬼故事打到跌停。",
   fx:{leo:-32,semi:-6}, w:2,
   ptt:[["boo","ghost_story","鬼故事又來了"],["push","leo_king","澄清了啦，救救華通"],["boo","graduation","處置股出關又跌停"] ]},
  /* ---- late game (month 13+) ---- */
  {t:"AI 超級週期確認，台積電產能被訂爆", d:"全球 AI 晶片需求失控，台積電先進製程供不應求，股價一飛沖天，電子供應鏈全面跟漲。",
   fx:{semi:42,elec:26,leo:14}, w:4, minMonth:13,
   ptt:[["push","jensen_fan","AI 超級週期來了！"],["push","all_in_dad","台積電歐印不解釋"],["boo","short_only","空軍集體畢業"] ]},
  {t:"Covid 疫情正式落幕，全球解封消費爆發", d:"疫情警戒全面解除，報復性消費席捲全球，半導體、餐飲訂單齊噴，疫苗股光環褪去。",
   fx:{semi:30,food:28,bio:-26}, w:4, minMonth:13,
   ptt:[["push","hotpot_lover","解封第一餐就是火鍋"],["boo","vaccine_god","疫苗股的時代結束了"],["push","collector99","報復性消費來了"] ]},
  {t:"黃仁勳緋聞傳聞瘋傳，科技股重挫", d:"AI 教主被拍到深夜與神秘女子吃麻辣鍋，傳聞滿天飛，科技股信心崩盤；國巨跌最兇，台積電相對抗跌。",
   fx:{semi:-24,elec:-38,leo:-22}, w:4, minMonth:13,
   ptt:[["boo","jensen_fan","教主你怎麼了"],["boo","leek2026","國巨直接躺平"],["arrow","calm_down","台積電跌比較少，抱緊處理"] ]},
  {t:"美國擴大半導體禁令，台廠受衝擊", d:"出口管制再升級，半導體與電子股訂單能見度下降，市場恐慌調節。",
   fx:{semi:-28,elec:-32,leo:12}, w:3, minMonth:13,
   ptt:[["boo","tech_slave","禁令又來了"],["push","leo_king","衛星通訊反而受惠"],["boo","graduation","畢業文連載中"] ]},
  {t:"台積電海外新廠量產順利，獲利創新高", d:"海外廠良率超乎預期，台積電法說會上修展望，股價再創歷史新高。",
   fx:{semi:36,elec:14,fin:8}, w:3, minMonth:13,
   ptt:[["push","hodl_tw","護國神山不是叫假的"],["push","all_in_dad","早買早享受"],["arrow","newbie888","現在買還來得及嗎"] ]},
];
/* One-line English summary per news item, same order as NEWS. PTT pushes stay Chinese. */
const NEWS_EN = [
  "Jensen Huang tours a Taiwan night market; AI stocks rally.",
  "AI orders overflow; chip and component supply tightens.",
  "Foreign investors take profits; broad selling pressure hits.",
  "The National Stabilization Fund steps in to support the market.",
  "A new Covid variant emerges; vaccine stocks surge, dining is hit.",
  "Hackers hit ground stations; satellite standby demand surges.",
  "A cold snap hits; hot-pot restaurants are packed.",
  "A food-safety scandal spreads; restaurant stocks slide.",
  "Red Sea shipping crisis; freight rates spike.",
  "Freight rates collapse on oversupply; shipping stocks fall.",
  "The central bank hikes rates; banks gain, tech is pressured.",
  "The Fed signals rate cuts; global stocks rally.",
  "US CPI beats forecasts; markets panic-sell.",
  "The Taiwan dollar weakens; exporters book FX gains.",
  "A high-dividend ETF craze draws retail money in.",
  "An election rally lifts domestic-demand stocks.",
  "Typhoon stockpiling: hot-pot takeout orders explode.",
  "Passive components raise prices; Yageo orders are full.",
  "Big-holder selling is rumored; electronics dip late.",
  "The vaccine wins international approval; overseas orders land.",
  "New IMO rules take effect; compliant fleets win orders.",
  "A hot-pot collab sells out; dining stocks jump.",
  "Bank dividends beat expectations; savers add positions.",
  "A tourism boom; dining is hot.",
  "A quiet month with no major news; stocks drift on their own.",
  "Satellite-network orders surge; Compeq's satellite-board capacity is full.",
  "The space race heats up; countries expand LEO satellite plans.",
  "A satellite launch fails; LEO concept stocks tumble.",
  "Satellite-network order-delay rumors hit Compeq despite its denial.",
  "The AI supercycle is confirmed; TSMC capacity is booked out.",
  "Covid is officially over; reopening spending explodes.",
  "A Jensen Huang affair rumor spreads; tech stocks tumble.",
  "The US tightens chip export bans; Taiwan tech is hit.",
  "TSMC overseas fab ramps smoothly; profits hit a record.",
];
NEWS.forEach((n,i)=>{ n.en = NEWS_EN[i] || ""; });

/* ================= data: classic market events ================= */
/* Historical episodes, reenacted in game form — but only as news.
   They never set the opening market and never headline month 1.
   From month 2 they sit in the same weighted monthly news pool as
   every regular headline, each with a small weight (0.5 vs 2-4 for
   regular items), so any given month has roughly a 10% chance of
   some classic, any one specific classic (Yageo to 1,200, TSMC to
   2,800) shows up in only about one game in ten, and a whole game
   may see none at all. Each classic can appear at most once per
   game; when one does appear it behaves like regular news (75%
   true / 25% reversed, no aftershock) — with one exception: the
   2018 Yageo arc is two-part, so a true surge to 1,200 is followed
   next month by the crash-back-to-300 headline. Two classics carry
   a price target (target): that stock's move aims at the target
   price, still capped by the game's monthly swing band, so the
   headline price is approached, not guaranteed to the dollar. */
const CLASSIC_EVENTS = [
  {id:"tw1990", classic:true, year:"1990", name:"台股萬二崩盤",
   t:"【經典重演・1990】台股萬二崩盤重演，散戶畢業文洗版",
   d:"指數從 12,682 點歷史高點一路崩落，全民炒股的熱潮瞬間冷卻，金融與內需股跌最兇，營業大廳只剩嘆氣聲。",
   en:"Classic replay, 1990: Taiwan's index crashes from its 12,682 peak; financials and domestic stocks lead the fall.",
   fx:{market:-18,fin:-26,food:-16}, w:0.5,
   ptt:[["boo","old_leek","萬二那年我把房子押進去了"],["arrow","calm_down","歷史總是驚人的相似"],["boo","graduation","畢業文從 1990 寫到現在"] ]},
  {id:"asia1997", classic:true, year:"1997", name:"亞洲金融風暴",
   t:"【經典重演・1997】亞洲金融風暴席捲，台幣與股市雙殺",
   d:"泰銖崩盤引發連鎖反應，亞洲貨幣競相貶值，外資大舉撤離，金融與航運首當其衝。",
   en:"Classic replay, 1997: the Asian financial crisis hits; currencies and stocks fall together, banks and shipping are hit hardest.",
   fx:{market:-16,fin:-22,ship:-18,semi:-10}, w:0.5,
   ptt:[["boo","foreign_atm","外資跑得比誰都快"],["arrow","dividend_life","這種時候存股要心臟大顆"],["boo","sailor_moon","船還沒出港就先沉了"] ]},
  {id:"dotcom2000", classic:true, year:"2000", name:"網路泡沫＋核四停建",
   t:"【經典重演・2000】網路泡沫破裂＋核四停建，電子股腰斬",
   d:"網路泡沫在美國破裂，台灣又遇政黨輪替與核四停建爭議，半導體、被動元件與低軌衛星概念股估值全面修正。",
   en:"Classic replay, 2000: the internet bubble bursts and a nuclear-plant halt shakes Taiwan; chip and electronics valuations collapse.",
   fx:{semi:-34,elec:-36,leo:-30,market:-12}, w:0.5,
   ptt:[["boo","dotcom_ghost","當年隨便沾網路就漲停"],["boo","leek2026","國巨腰斬再腰斬"],["arrow","hodl_tw","泡沫破了才知道誰在裸泳"] ]},
  {id:"sars2003", classic:true, year:"2003", name:"SARS 風暴",
   t:"【經典重演・2003】SARS 疫情擴散，餐飲急凍、疫苗股噴出",
   d:"和平醫院封院震撼全台，民眾不敢出門消費，火鍋店人潮蒸發，生技疫苗股反而成為避風港。",
   en:"Classic replay, 2003: SARS freezes dining as people stay home; vaccine stocks surge.",
   fx:{bio:30,food:-30,ship:-16}, w:0.5,
   ptt:[["push","vaccine_god","疫情股又站上舞台"],["boo","hotpot_lover","火鍋店整間只有我"],["arrow","mask_seller","口罩比股票還難買"] ]},
  {id:"gfc2008", classic:true, year:"2008", name:"全球金融海嘯",
   t:"【經典重演・2008】雷曼倒閉引爆金融海嘯，全球股市崩盤",
   d:"美國次貸危機燒成全球金融海嘯，雷曼兄弟倒閉，台股跟著腰斬，金融與航運跌到懷疑人生，無薪假遍地開花。",
   en:"Classic replay, 2008: Lehman's collapse triggers the global financial crisis; Taiwan stocks halve, banks and shipping are crushed.",
   fx:{market:-20,fin:-34,ship:-28,semi:-16}, w:0.5,
   ptt:[["boo","banker_dad","金融股跌到我不敢開 APP"],["boo","sailor_moon","航運跟著海嘯一起沉"],["arrow","bargain_hunter","別人恐懼我……也恐懼"] ]},
  {id:"euro2011", classic:true, year:"2011", name:"歐債危機",
   t:"【經典重演・2011】歐債危機延燒，希臘差點退出歐元區",
   d:"歐洲主權債務危機一波未平一波又起，全球避險情緒高漲，金融與航運訂單同步凍結。",
   en:"Classic replay, 2011: the eurozone debt crisis spreads; risk-off selling hits banks and shipping.",
   fx:{market:-16,fin:-24,ship:-22}, w:0.5,
   ptt:[["boo","euro_watcher","希臘的新聞看到麻木"],["arrow","calm_down","歐洲打噴嚏，台股重感冒"],["boo","leek2026","畢業文歐洲分部成立"] ]},
  {id:"china2015", classic:true, year:"2015", name:"中國股災",
   t:"【經典重演・2015】中國股災＋人民幣貶值，台股被拖下水",
   d:"陸股泡沫破裂、人民幣無預警貶值，亞洲股市連環殺盤，半導體與電子供應鏈訂單能見度驟降。",
   en:"Classic replay, 2015: China's stock crash and yuan devaluation drag Taiwan down; chip supply chains are hit.",
   fx:{market:-16,semi:-22,elec:-20,fin:-14}, w:0.5,
   ptt:[["boo","tech_slave","對岸跌停，我們跟著跌"],["arrow","export_king","訂單先凍結再說"],["boo","graduation","亞洲韭菜大團結"] ]},
  {id:"trade2018", classic:true, year:"2018", name:"中美貿易戰",
   t:"【經典重演・2018】中美貿易戰開打，科技供應鏈大洗牌",
   d:"美國對中國加徵關稅，台廠被迫遷廠轉單，半導體、電子與航運承壓，但衛星通訊與轉單題材逆勢受惠。",
   en:"Classic replay, 2018: the US-China trade war reshuffles supply chains; tech and shipping suffer, satellite communications benefit.",
   fx:{semi:-20,elec:-22,ship:-18,leo:16}, w:0.5,
   ptt:[["boo","export_king","關稅清單一出來就頭痛"],["push","leo_king","衛星通訊反而接到轉單"],["arrow","calm_down","遷廠遷到懷疑人生"] ]},
  {id:"covid2020", classic:true, year:"2020", name:"Covid 熔斷後大放水",
   t:"【經典重演・2020】Covid 熔斷後央行大放水，股市 V 型反轉",
   d:"疫情讓美股一個月熔斷四次，各國央行隨即無限 QE 救市，資金狂潮推升半導體、低軌衛星與疫苗股，餐飲仍在寒冬。",
   en:"Classic replay, 2020: Covid circuit-breakers, then unlimited QE; chips, satellites and vaccines rebound in a V, dining stays cold.",
   fx:{market:14,bio:32,leo:18,food:-12}, w:0.5,
   ptt:[["push","fed_watcher","印鈔機開下去就對了"],["push","vaccine_god","疫苗股的黃金年代"],["boo","hotpot_lover","只有火鍋還在冬天"] ]},
  {id:"ship2022", classic:true, year:"2022", name:"航海王傳說",
   t:"【經典重演・2022航海王】塞港＋運價飆天，長榮變身航海王",
   d:"全球塞港、貨櫃一櫃難求，運價漲到歷史天價，長榮獲利與股價齊噴，水手們集體上船，股版天天喊「航海王」。",
   en:"Classic replay, the 2022 shipping kings: port congestion sends freight rates to record highs and Evergreen soars.",
   fx:{ship:38,market:6}, w:0.5,
   ptt:[["push","sailor_moon","航海王出航了各位！"],["push","evergreen_fan","長榮這次真的長榮"],["boo","importer99","運費比貨還貴"] ]},
  {id:"rate2022", classic:true, year:"2022", name:"全球升息熊市",
   t:"【經典重演・2022】通膨失控、Fed 狂升息，科技股熊市",
   d:"通膨衝上四十年高點，Fed 一口氣升息到底，高估值科技股殺到見骨，半導體與電子庫存堆積，只有金融股靠利差撐場。",
   en:"Classic replay, 2022: runaway inflation and aggressive Fed hikes crush tech valuations; banks hold up on wider margins.",
   fx:{semi:-30,elec:-28,leo:-24,fin:12,market:-10}, w:0.5,
   ptt:[["boo","cpi_hater","升息升到我畢業"],["push","banker_dad","金融股這次是避風港"],["boo","tech_slave","庫存堆到天花板"] ]},
  {id:"ai2023", classic:true, year:"2023", name:"AI 狂潮",
   t:"【經典重演・2023】ChatGPT 引爆 AI 狂潮，台積電領軍狂歡",
   d:"生成式 AI 橫空出世，全球瘋搶 GPU 與先進製程，台積電與電子供應鏈訂單爆滿，AI 概念股天天漲停。",
   en:"Classic replay, 2023: ChatGPT ignites the AI boom; TSMC and the electronics supply chain rally hard.",
   fx:{semi:38,elec:22,leo:20,market:8}, w:0.5,
   ptt:[["push","jensen_fan","AI 狂潮正式啟動"],["push","all_in_dad","台積電歐印不解釋"],["arrow","newbie888","現在上車還來得及嗎"] ]},
  /* Two-part arc: if the surge to 1,200 comes true, next month's
     headline is guaranteed to be the crash back to 300 (itself still
     75% true / 25% reversed), so holders must decide whether to run.
     If the surge reverses, the arc never happened and no follow-up. */
  {id:"yageo2018", classic:true, year:"2018", name:"國巨衝 1,200 再回 300",
   t:"【經典重演・2018國巨】被動元件之亂！國巨衝到 1,200",
   d:"MLCC 缺貨漲價到失控，國巨被散戶與主力一起推向 1,200，股版天天喊「這次不一樣」。但歷史劇本寫得很清楚：衝到 1,200 之後，下個月就崩回 300——跑得掉的才是你的錢，抱過頭的發畢業文。",
   en:"Classic replay, 2018: the passive-component frenzy sends Yageo toward 1,200 — but history says it crashes back to 300 next month. Sell in time or graduate.",
   fx:{elec:30,semi:8,market:4}, w:0.5,
   target:{code:"2327", price:1200, min:35, max:60, revCap:60},
   ptt:[["push","capacitor_god","國巨一千二！被動元件之亂重演"],["push","leek2026","這次不一樣，我先歐印了"],["boo","old_leek","上次衝到一千二，下個月就回三百，你們忘了嗎"] ],
   followUp:{id:"yageoCrash2018", classic:true, year:"2018", name:"國巨崩回 300",
     t:"【經典重演・2018國巨】漲價潮結束，國巨崩回 300",
     d:"缺貨神話破滅、庫存堆滿倉庫，國巨從 1,200 一路崩回 300，追高的人集體畢業。還抱著的，現在跑還來得及——除非這次消息反轉。",
     en:"Classic replay, 2018: the component-shortage myth ends and Yageo crashes from 1,200 back toward 300. Holders, run — unless the news reverses.",
     fx:{elec:-36,semi:-10,market:-6}, w:0,
     target:{code:"2327", price:300, min:-60, max:-30, revCap:60},
     ptt:[["boo","leek2026","一千二買的我，現在只剩三百"],["arrow","calm_down","歷史劇本第一頁就寫好了"],["boo","capacitor_god","被動元件之亂，亂的是我的帳戶"] ]}},
  {id:"tsmc2800", classic:true, year:"未來", name:"台積電衝上 2,800",
   t:"【經典重演・未來】護國神山登頂，台積電衝上 2,800",
   d:"AI 訂單與先進製程壟斷全面爆發，外資目標價一路喊到 2,800，台積電單月強攻登頂——連前 12 個月的穩定成長節奏都被打破，電子供應鏈全面跟漲。神山登頂月，沒上車的人只能看戲。",
   en:"Classic replay, the future: TSMC storms toward 2,800 on AI orders and process leadership, breaking even its early-game stable-growth pace; the supply chain rallies with it.",
   fx:{semi:34,elec:20,leo:12,market:10}, w:0.5,
   target:{code:"2330", price:2800, min:30, max:60, revCap:28},
   ptt:[["push","all_in_dad","台積電二八零零！神山登頂了"],["push","jensen_fan","AI 的盡頭是台積電"],["boo","short_only","空軍在山頂集體畢業"] ]},
];

/* Stable headline ids for the typed online battle: regular news
   are news-0.. in catalogue order; classics and the Yageo
   follow-up already carry ids. The battle stores only the id and
   each device rebuilds the full headline from this catalogue. */
NEWS.forEach((n, i) => { n.id = `news-${i}`; });
const NEWS_BY_ID = {};
for(const n of [...NEWS, ...CLASSIC_EVENTS]){
  NEWS_BY_ID[n.id] = n;
  if(n.followUp) NEWS_BY_ID[n.followUp.id] = n.followUp;
}
const newsById = id => NEWS_BY_ID[id] || NEWS[0];
const stockDefByCode = code => STOCKS.find(s => s.code === code);

/* ================= state ================= */
const PLAYER_COLORS = ["#d92d20","#0b6bcb","#12805c","#b97a0a","#7c3aed","#db2777","#0891b2","#65a30d"];
let G = null;
let setupMode = "multi"; /* "multi" | "cpu" */
let cpuLevel = "normal";
let cpuRoleMode = "random"; /* "random" | "pick" (1v1 only) */
let cpuPickedRole = "engineer";
let setupRolePicks = ["random","random","random","random","random","random","random","random"];
let genCounter = 0; /* invalidates stale async CPU/draw timers across restarts */
const CPU_LEVELS = {
  easy:   {name:"韭菜電腦", en:"Rookie CPU", stars:"★☆☆",
           desc:"追高殺低，新手練習用",
           style:"跟推文走・很少做空"},
  normal: {name:"散戶 AI", en:"Retail AI", stars:"★★☆",
           desc:"看新聞下單，利空會做空",
           style:"跟新聞・會停損"},
  hard:   {name:"主力 AI", en:"Pro CPU", stars:"★★★",
           desc:"精算期望值，落後拚、領先守",
           style:"冷血算 EV"},
};
let setupCount = 4;
let setupNames = ["玩家 1","玩家 2","玩家 3","玩家 4","玩家 5","玩家 6","玩家 7","玩家 8"];
/* Role duplicates: 4 or fewer players (incl. 1v1 vs CPU) -> every role
   unique (cap 1). 5+ players -> duplicates allowed, same role at most
   2, and random draws still prefer roles nobody has yet. */
const maxPerRole = total => total <= 4 ? 1 : 2;
function normalizeSetupRolePicks(){
  /* Shrinking to <=4 players can strand duplicate manual picks:
     keep the first holder, send later duplicates back to random. */
  const cap = maxPerRole(setupCount), seen = {};
  for(let i=0;i<setupCount;i++){
    const rp = setupRolePicks[i];
    if(!rp || rp==="random") continue;
    seen[rp] = (seen[rp]||0)+1;
    if(seen[rp] > cap) setupRolePicks[i] = "random";
  }
}

function newPlayer(name, i){
  return { name, color:PLAYER_COLORS[i%8], roleId:null, isCPU:false, cash:0, holdings:{}, shorts:{},
    buys:0, sells:0, traded:false, specialUsed:false, specialResult:null, done:false,
    salaryUp:0, shopIncome:0, heat:0, suspended:0, dadAsks:0, branches:0, stores:0,
    jobHops:0, courses:0, luck:0, babies:0, pending:[], intel:null, tenderCd:0,
    career:"tw", foreignMonths:0, leetcodeCd:0, twBaseSalary:0, leetcodeTries:0,
    contestCd:0, contestChamp:false, blackCd:0, defendCd:0, blackHit:null,
    onlyfansBanned:false, onlyfansUses:0, onlyfansActive:false, onlyfansResumeMonth:0,
    dateUses:0, lastSexMonth:null, married:false, spouseAllowance:0,
    civilPromotions:0, talismanMonth:0, expoShieldUntil:0,
    corruptThisMonth:false, stats:{trades:0, specials:0, corrupt:0, shorts:0} };
}
const stockByCode = code => G.stocks.find(s=>s.code===code);
function holdingsValue(p){
  let v=0; for(const code in p.holdings) v += p.holdings[code].shares * stockByCode(code).price;
  return v;
}
/* Short selling （融券做空）: p.shorts[code] = {shares, avg} is borrowed
   stock already sold — the sale proceeds sit in cash, and the shares
   are owed back, so the position is a liability at market value.
   Covering （回補） buys the shares back: profit = (avg - price) x
   shares. Net worth = cash + long value - short liability. Longs
   and shorts share one gross-exposure cap (2x net worth, same as
   the old margin cap) so shorting cannot stack extra leverage on
   top of margin longs, total shorts are capped at 1x net worth,
   and the 2%/month borrow fee on short value mirrors the 2%
   margin interest on a fully borrowed long book.
   The dividend ETF cannot be shorted, and one stock cannot be
   long and short at once (sell out / cover first, then flip). */
const SHORT_FEE = 0.02; /* monthly borrow fee on short market value: at the 1x-net-worth short cap this costs 2% of net worth/month, mirroring margin interest on a fully borrowed long book */
function shortsValue(p){
  let v=0; for(const code in (p.shorts||{})) v += p.shorts[code].shares * stockByCode(code).price;
  return v;
}
const grossValue = p => holdingsValue(p) + shortsValue(p);
const netWorth = p => p.cash + holdingsValue(p) - shortsValue(p);
/* Mom control: net worth under NT$50k -> system blocks high-risk /
   negative-asset operations only. Selling, cash-buying the low-vol
   high-dividend ETF, and no-loss special actions stay allowed. */
const MOM_LIMIT = 5*W;
/* Bankruptcy: net worth below this at month-end = all longs and
   shorts liquidated to zero, cash reset to NT$100k, restart.
   Between the limit and zero the player keeps their positions
   (mom control) and can still rebound. Tuned by simulation. */
const BANKRUPT_LIMIT = -100*W;
const momLocked = p => netWorth(p) < MOM_LIMIT;
/* Poor-player protection: total assets (cash + stock holdings,
   minus short liability — i.e. net worth) at or below NT$1.5M can
   never trigger occupational illness or a sudden life accident at
   settlement; kicking someone that broke is just cruel. Voluntary
   risks the player chose (bribery, sugar daddy, pregnancy) still
   apply, and lucky random events still happen. Measured once at
   settlement, after that month's income and living costs land. */
const SAFE_ASSETS_LIMIT = 150*W;
const disasterProtected = p => netWorth(p) <= SAFE_ASSETS_LIMIT;
/* Interaction cards （互動卡）: at settlement every three months
   starting month 3 (3,6,9,12,15,18,21,24…),
   4-6 players draw 2 cards, 7+ draw 3; 2-3 players skip the phase.
   Each draw is one of three equally likely cases (1/3 each):
   護身符 (talisman), 玉石俱焚 adult expo, or travel expo; repeats
   allowed. Talisman protects the NEXT month only: bad-event odds
   halved (success-chance specials fail half as often, passive
   illness/life-risk/random-loss/layoff/OnlyFans odds halved) and
   losses halved (special net loss refunded half, passive bills
   halved). It can instead be sold for NT$100k to a player holding
   at least NT$200k cash, who cannot refuse and gains the effect.
   Expo: invite one player (cannot refuse); both spend 20% of
   assets (cash and long shares x0.8; net worth at or below zero
   spends nothing) and neither suffers occupational illness for
   the next two months. */
function isInteractMonth(m){ return m>=3 && m%3===0; }
function interactDrawCount(n){ return n<4 ? 0 : n<=6 ? 2 : 3; }
function talismanActive(p){ return !!G && !!p && p.talismanMonth===G.month; }
function expoShieldActive(p){
  return !!G && !!p && (p.expoShieldUntil||0) >= G.month && (p.expoShieldUntil||0) > 0
    && G.month > (p.expoShieldUntil||0) - 2;
}
const TALISMAN_PRICE = 10*W;      /* NT$100k forced-sale price */
const TALISMAN_BUYER_CASH = 20*W; /* buyer must hold at least NT$200k cash */
/* Final sprint (busty streamer only): when any player (including herself) reaches 73%
   of the goal (the "finals circle"), she may open OnlyFans for
   NT$500k-1.5M/month subscription income (right-skewed, top end
   rare), at the risk of pregnancy. Pressing once opens it; from
   the next month it auto-continues as unstable passive income paid
   at month-end settlement — no need, and no way, to press again,
   it does not consume the special action, and it keeps paying even
   if the rival drops below 73% or she takes the lead. It only
   stops when she gets pregnant or family finds out: that month's
   income is still paid, filming stops from the next month.
   Family discovery splits half/half: support (+NT$100k envelope,
   lay low one month, may reopen after) vs pity (+NT$200k, stop
   for good). Pregnancy pauses filming until after the birth.
   No police / reporting risk. Any player reaching 73% unlocks
   it, including her own lead. */
const SPRINT_RATIO = 0.73;
function sprintRival(p){
  if(!G) return null;
  return G.players.filter(x=>netWorth(x) >= G.goal*SPRINT_RATIO)
    .sort((a,b)=>netWorth(b)-netWorth(a))[0] || null;
}
/* Eligible to press (open / reopen) right now. While auto-continuing
   (onlyfansActive) the card is a status display, not a button. */
const onlyfansUnlocked = p =>
  p.roleId==="influencer-busty" && !p.onlyfansBanned && !p.onlyfansActive
  && !(p.pending && p.pending.length)
  && (p.onlyfansResumeMonth||0) <= (G ? G.month : 0)
  && !!sprintRival(p);
/* Reminder banner at the top of her special-action tab whenever
   OnlyFans is unlocked but not yet opened — the sprint card sits
   among the other specials and is easy to forget in the finals
   circle. Names who crossed 73% and adapts when this month's
   special is already spent / locked by trading. */
function onlyfansReminderHTML(p){
  if(!onlyfansUnlocked(p)) return "";
  const rival = sprintRival(p);
  const pct = Math.round(netWorth(rival)/G.goal*100);
  const whoZh = rival===p ? `你已達目標 <b>${pct}%</b>`
    : `<b>${esc(rival.name)}</b> 已達目標 <b>${pct}%</b>`;
  const whoEn = rival===p ? `You are at <b>${pct}%</b> of the goal`
    : `<b>${esc(rival.name)}</b> is at <b>${pct}%</b> of the goal`;
  const spent = p.specialUsed || p.done;
  const tailZh = spent
    ? "本月特殊行動已用掉——<b>下個月一進來先按「OnlyFans 衝刺」</b>，別再忘記！"
    : p.traded
    ? "本月已交易、特殊行動鎖定——<b>下個月先按「OnlyFans 衝刺」</b>，別再忘記！"
    : "別忘了按下方 <b>「OnlyFans 衝刺」</b>：按一次開拍，月入 <b>50～150 萬</b>，之後自動續拍、月底被動入帳，不佔特殊行動。";
  const tailEn = spent
    ? "This month's special is spent — <b>press OnlyFans Sprint first thing next month</b>, don't forget again!"
    : p.traded
    ? "You traded this month, so specials are locked — <b>press OnlyFans Sprint first next month</b>, don't forget again!"
    : "Don't forget the <b>OnlyFans Sprint</b> card below: press once to open, <b>NT$500k–1.5M/mo</b>, then it auto-continues as passive month-end income without using your special.";
  return `<div class="onlyfans-reminder" role="alert">
    <div class="ofr-title">${L("🔞 OnlyFans 已解鎖！","🔞 OnlyFans Unlocked!")}</div>
    <div>${L(`${whoZh}（73% 觸發）。${tailZh}`,`${whoEn} (73% trigger). ${tailEn}`)}</div>
  </div>`;
}
/* Escalating exposure: every 2 cumulative OnlyFans months, pregnancy
   +2pp and family-discovery +3pp, capped at 24% / 36% (reached at
   12 uses). Simulated: chain EV ~580萬 over ~7.9 uses vs ~796萬 flat;
   finals-circle comeback stays strong but not guaranteed. */
function onlyfansOdds(p){
  const step = Math.floor((p.onlyfansUses||0)/2);
  return {preg:Math.min(24,12+2*step), fam:Math.min(36,18+3*step)};
}
/* One OnlyFans filming month, shared by the opening press (income
   lands immediately, special action consumed) and every passive
   continuation month (income lands at settlement, special action
   and trading stay free). Rolls pregnancy and family discovery
   independently; either one stops filming from next month while
   this month's income is still paid. Sets onlyfansActive for the
   following month. Cash is NOT applied here — the caller applies
   `net` (action) or the gain/pay/bonus lines (settlement) — but
   uses/pending/banned/resume state is. Deductions are capped so
   the month alone never creates negative net worth. */
function runOnlyfansMonth(p, passive){
  const gain = tierInt([[0.55,50,78],[0.29,79,105],[0.12,106,130],[0.04,131,150]])*W;
  const odds = onlyfansOdds(p);
  p.onlyfansUses = (p.onlyfansUses||0)+1;
  const headZh = passive
    ? `OnlyFans 自動續拍，收入 <b>${fmtZh(gain)}</b> 入帳！`
    : `OnlyFans 開張，收入 <b>${fmtZh(gain)}</b> 入帳！`;
  const headEn = passive
    ? `OnlyFans auto-continued: <b>${fmtEn(gain)}</b> in!`
    : `OnlyFans open: <b>${fmtEn(gain)}</b> in!`;
  const eventsZh = [], eventsEn = [];
  const ofFlavor = pickFlavor(ONLYFANS_FLAVOR);
  eventsZh.push(ofFlavor[0]); eventsEn.push(ofFlavor[1]);
  let cost = 0, pregnant = false;
  const badFactor = talismanActive(p) ? 0.5 : 1; /* talisman halves bad odds */
  if(Math.random() < odds.preg/100*badFactor){
    pregnant = true;
    if(p.pending.length){
      eventsZh.push(`驗孕棒兩條線……是上次的，已經在待產中——下個月起停拍，寶寶出生後才能再開。`);
      eventsEn.push(`Two lines on the test… from last time, already expecting — filming stops from next month; reopen after the birth.`);
    } else {
      cost += 17*W; /* care 15萬 + postpartum-center deposit 2萬; 48萬 balance at birth */
      p.pending.push({month:G.month+10, kind:"baby"});
      const pregFlavor = pickFlavor(ONLYFANS_PREG);
      eventsZh.push(`${pregFlavor[0]}懷孕了！產檢與安胎 -15 萬、月子中心訂金 -2 萬，預產期在第 ${G.month+10} 個月（出生時付月子中心尾款 -48 萬、親友紅包 +18 萬，之後每月育兒津貼 +1 萬）。本月收入照領，<b>下個月起停拍</b>，寶寶出生後才能再開。`);
      eventsEn.push(`${pregFlavor[1]} Pregnant! Care -NT$150k + postpartum deposit -NT$20k, due month ${G.month+10} (NT$480k balance at birth, family envelopes +NT$180k, then +NT$10k/mo child allowance). This month still pays; <b>filming stops from next month</b>, reopen after the birth.`);
    }
  }
  let bonus = 0, family = null;
  if(Math.random() < odds.fam/100*badFactor){
    if(Math.random() < 0.5){
      family = "support"; bonus += 10*W;
      p.onlyfansResumeMonth = G.month+2; /* lay low next month, may reopen the month after */
      const famFlavor = pickFlavor(ONLYFANS_FAMILY_SUPPORT);
      eventsZh.push(`${famFlavor[0]}還塞了 <b>10 萬紅包</b>。本月收入照領，但先<b>停拍一個月避風頭</b>，第 ${G.month+2} 個月起可再開。`);
      eventsEn.push(`${famFlavor[1]} Plus a <b>NT$100k envelope</b>. This month still pays, but she <b>lays low for one month</b>; may reopen from month ${G.month+2}.`);
    } else {
      family = "pity"; bonus += 20*W; p.onlyfansBanned = true;
      const famFlavor = pickFlavor(ONLYFANS_FAMILY_PITY);
      eventsZh.push(`${famFlavor[0]}塞了 <b>20 萬</b>，但要求<b>不能再拍了</b>——本月收入照領，下個月起 OnlyFans 生涯到此結束。`);
      eventsEn.push(`${famFlavor[1]} Handing her <b>NT$200k</b> — but she <b>must stop filming</b>. This month still pays; OnlyFans career over from next month.`);
    }
  }
  const pay = Math.min(cost, Math.max(0, netWorth(p)+gain-1*W));
  if(pay < cost){
    eventsZh.push(`扣款超過負擔上限，剩餘 ${fmtZh(cost-pay)} 改分期／家人代墊，不變負資產。`);
    eventsEn.push(`Deductions capped; remaining ${fmtEn(cost-pay)} on installments/family. No negative net worth.`);
  }
  const stopped = pregnant || !!family;
  p.onlyfansActive = !stopped && !p.onlyfansBanned;
  const net = gain - pay + bonus;
  let tailZh, tailEn;
  if(p.onlyfansActive){
    const nx = onlyfansOdds(p);
    tailZh = `已拍 ${p.onlyfansUses} 次：下個月<b>自動續拍</b>，月底被動入帳（不用也不能再按，不佔特殊行動、也能交易）。下次懷孕 ${nx.preg}%、被家人發現 ${nx.fam}%（每拍 2 次上升，上限 24%／36%）；懷孕或被發現，下個月起停拍。`;
    tailEn = `Filmed ${p.onlyfansUses}x so far: next month <b>auto-continues</b>, paid passively at month end (no pressing, special action and trading stay free). Next odds ${nx.preg}% pregnancy, ${nx.fam}% family finds out (rises every 2 uses, caps 24%/36%); either event stops filming from the following month.`;
  } else {
    tailZh = `已拍 ${p.onlyfansUses} 次：OnlyFans 下個月起停拍。`;
    tailEn = `Filmed ${p.onlyfansUses}x so far: OnlyFans stops from next month.`;
  }
  /* Pregnancy / family discovery stays secret until this month's
     settlement, where it is revealed to everyone with an animation
     (playOnlyfansRevealAnim). The opening press shows only income;
     the passive month already lands at settlement. */
  if((pregnant || family) && G){
    if(!Array.isArray(G.onlyfansReveals)) G.onlyfansReveals = [];
    G.onlyfansReveals = G.onlyfansReveals.filter(r=>r.month===G.month);
    G.onlyfansReveals.push({month:G.month, seat:G.players.indexOf(p),
      text:bi([...eventsZh, tailZh].join("<br>"),
              [...eventsEn, tailEn].join("<br>"))});
  }
  return {gain, pay, cost, bonus, net, pregnant, family,
          headZh, headEn, eventsZh, eventsEn, tailZh, tailEn};
}
/* Partner sex （跟女友上床）, synced with the offline game:
   pregnancy risk from the first month — 10% first time, +5% per
   use, capped 40%. The two good outcomes shrink in their 40:38
   ratio (dad invests / envelope), so EV decays and farming it
   monthly courts a baby. */
function dateOdds(p){
  const preg = Math.min(40, 10+(p.dateUses||0)*5);
  const dad = Math.round((100-preg)*40/78);
  return { preg, dad, env: 100-preg-dad };
}
/* Civil-servant ladder, real Taiwan titles/grades (central agency):
   薦任科長 (grade 9) -> 簡任專門委員 (grade 10) -> 簡任副處長
   (grade 11) -> 簡任處長 (grade 12, same grade as 參事）. Promotion
   is capped at 3 successes — no promoting to 簡任 twice — and each
   step is harder and pays a bigger permanent raise. Index =
   promotions already won. */
const CIVIL_LADDER = [
  {zh:"薦任科長", en:"Section Chief", gradeZh:"薦任第九職等"},
  {zh:"簡任專門委員", en:"Senior Specialist", gradeZh:"簡任第十職等",
   chance:55, raise:1.2},
  {zh:"簡任副處長", en:"Deputy Director", gradeZh:"簡任第十一職等",
   chance:45, raise:1.5},
  {zh:"簡任處長", en:"Director", gradeZh:"簡任第十二職等",
   chance:35, raise:1.8},
];
const civilTitle = p =>
  CIVIL_LADDER[Math.min(3, Math.max(0, p.civilPromotions||0))];
/* Sugar-daddy infatuation (streamer roles), synced with the
   offline game: a new patron each month — 38% wires NT$100-240k
   ("once I divorce I'll marry you — settlement money first"), 12%
   actually divorces and marries her (ONE-TIME dowry NT$450-900k +
   NT$25k/mo spouse allowance; sugar then locks forever, replaced
   by spouse-date), 28% sobers up and demands it back, 22% his
   wife catches them. dateUses counts sugar uses for streamers. */
const SUGAR = {marry:12, transfer:38, sober:28, caught:22, allowance:2.5};
/* Occupational illness: every profession carries a monthly medical
   risk themed to the job, settled at month end (skips the random
   personal event that month). Engineer keeps the original severe-
   illness numbers (4.5%, NT$500k-1M); the rest are scaled to income
   and fragility — rich kid pays private-hospital bills, dance
   streamer gets frequent small joint injuries. Expected cost/month:
   engineer ~3.2萬, rich ~2.9萬, busty ~1.9萬, others ~1.6萬.
   Insurance caps the out-of-pocket share so this alone never pushes
   net worth negative (leaves at least NT$10k when possible).
   Moderate partner sex （跟女友上床／金主暈船） last month cuts this
   month's risk by 30% relative （身心舒緩） — it does not stack, and
   OnlyFans filming does not count (that is work, not rest). */
const OCC_ILLNESS = {
  engineer:{risk:4.5, bill:[50,100], zh:"過勞重症", en:"overwork collapse",
    flavorZh:"長期加班傷身，休養後繼續拚分紅（記得留醫療預備金）",
    flavorEn:"Chronic overwork caught up — rest, then back to chasing bonuses (keep a medical reserve)"},
  civil:{risk:3.0, bill:[35,75], zh:"久坐腰椎＋三高", en:"desk spine + hypertension",
    flavorZh:"久坐蓋章腰椎抗議，住院調養，公文先放一邊",
    flavorEn:"Years of desk-stamping wrecked the spine — hospital rest, paperwork can wait"},
  rich:{risk:3.5, bill:[55,120], zh:"酒精肝＋痛風", en:"alcoholic liver + gout",
    flavorZh:"派對太嗨酒精肝發作，私立醫院住好住滿，爸爸的錢包在哭",
    flavorEn:"Party-hard liver flare-up — private hospital, full stay, dad's wallet weeps"},
  guru:{risk:3.5, bill:[30,70], zh:"乾眼視網膜＋頸椎", en:"retina strain + neck",
    flavorZh:"盯盤盯到視網膜抗議，醫生警告：少看盤，多看遠方",
    flavorEn:"Stared at charts until the retina protested — doctor says look at horizons, not tickers"},
  chicken:{risk:3.5, bill:[30,65], zh:"油煙呼吸道＋燙傷", en:"fume lungs + burns",
    flavorZh:"油煙吸太多又被油噴，攤位休息幾天，排隊人潮先散",
    flavorEn:"Too much fryer smoke and a splash burn — stall rests, queue disperses"},
  "influencer-busty":{risk:3.5, bill:[35,80], zh:"腰椎＋聲帶結節", en:"spine + vocal nodules",
    flavorZh:"直播腰椎與聲帶一起抗議，停播休養，鐵粉留言集氣",
    flavorEn:"Spine and vocal cords protest together — stream paused, simps send prayers"},
  "influencer-dance":{risk:4.5, bill:[20,55], zh:"膝蓋半月板＋腳踝", en:"knee meniscus + ankle",
    flavorZh:"練舞練到半月板受傷，復健期間只能坐著直播聊天",
    flavorEn:"Danced the meniscus into injury — rehab streams are sit-down chat only"},
};
const sexReliefActive = p => !!G && p.lastSexMonth!=null && G.month - p.lastSexMonth === 1;
function occRisk(p){
  const occ = OCC_ILLNESS[p.roleId]; if(!occ) return 0;
  if(expoShieldActive(p)) return 0; /* expo trip: two illness-free months */
  return occ.risk * (sexReliefActive(p) ? 0.7 : 1)
    * (talismanActive(p) ? 0.5 : 1);
}
/* Expected NT$萬 kept next month by partner sex this month
   (30% relative cut), for CPU action valuation. */
function sexReliefValue(p){
  const occ = OCC_ILLNESS[p.roleId]; if(!occ || disasterProtected(p)) return 0;
  const meanBill = occ.bill[0] + (occ.bill[1]-occ.bill[0])/2.4; /* skewInt power 1.4 */
  return 0.3 * occ.risk/100 * meanBill;
}
/* Role-specific life risks: ~4%/month per player at settlement
   (skipped in an occupational-illness month so disasters do not
   stack), one event drawn from the role's pool. Costs are
   right-skewed (skewInt power 1.8: most near the low end, the
   headline bill rare) and capped like illness bills so the event
   alone never creates negative net worth. Expected cost/month at
   4%: engineer ~1.7萬, civil ~1.2萬, rich ~3.1萬 (he can afford
   it), guru/chicken/dance ~1.3-1.4萬 (chicken's affair bill sits
   at its pool average, so adding it leaves the EV unchanged),
   busty ~1.8萬 — same order
   as occupational illness, not a second salary tax. */
const LIFE_RISK_P = 0.04;
const LIFE_RISKS = {
  engineer:[
    {zh:"被詐騙集團騙走投資款", en:"Scammed out of investment money",
     bill:[25,90], flavorZh:"假投資群組老師帶單，匯出去才發現是詐騙，報警也追不回來。",
     flavorEn:"Fake investment guru in a chat group — wired first, realized later. Police report filed, money gone."},
    {zh:"外遇被抓包，封口費", en:"Affair exposed — hush money",
     bill:[20,70], flavorZh:"手機訊息被發現，談判桌上簽了和解，錢包比肝還痛。",
     flavorEn:"Chat logs found. Settlement signed at the kitchen table; wallet hurts more than the liver.",
     flavors:[
       ["手機訊息被發現，談判桌上簽了和解，錢包比肝還痛。",
        "Chat logs found. Settlement signed at the kitchen table; wallet hurts more than the liver."],
       ["午休會議室門沒鎖，被同事撞見，封口費加請客賠罪，女友那邊還要再談一次。",
        "Lunch-break meeting room, door unlocked, coworker walked in — hush money, apology dinner, and still the girlfriend to face."],
       ["說加班，定位卻在溫泉旅館，女友截圖留證據，和解金比季分紅還痛。",
        "Said overtime; location said hot-spring hotel. She kept screenshots; settlement hurts more than the bonus."],
       ["喊錯名字就算了，喊的是女友閨蜜的名字，封口費直接加倍談。",
        "Wrong name is bad enough — it was her best friend's name. Hush money doubled.", RARE]]},
    {zh:"加班開車追撞，賠償維修", en:"Rear-end crash after overtime",
     bill:[15,60], flavorZh:"下班太累恍神追撞前車，修車加賠償，保險只賠一部分。",
     flavorEn:"Nodded off driving home from overtime. Repairs plus compensation; insurance covered only part."}],
  civil:[
    {zh:"酒駕被攔，罰款加考績泡湯", en:"DUI stop — fine, review ruined",
     bill:[15,45], flavorZh:"應酬後心存僥倖開車回家，酒測超標，罰款之外考績直接黑掉。",
     flavorEn:"Drove home after a banquet and blew over the limit. Fine paid, annual review blackened."},
    {zh:"外遇被抓包，封口費", en:"Affair exposed — hush money",
     bill:[20,65], flavorZh:"公務員最怕上新聞，低調和解，錢花下去只求不要鬧大。",
     flavorEn:"A civil servant fears headlines most. Quiet settlement, paid to keep it small.",
     flavors:[
       ["公務員最怕上新聞，低調和解，錢花下去只求不要鬧大。",
        "A civil servant fears headlines most. Quiet settlement, paid to keep it small."],
       ["公文夾裡掉出一封情書，被同事撿到，封口費加請客，考績先放一邊。",
        "A love letter fell out of the document folder; a coworker picked it up. Hush money and dinner; review aside."],
       ["應酬後沒回家，行車紀錄全被老婆調出來，談判桌上只剩簽字。",
        "Didn't come home after the banquet; wife pulled the dashcam. Negotiation ended in a signature."],
       ["她說要去機關門口拉布條，你連夜談和解，錢花下去只求低調。",
        "She threatened a banner outside the agency; overnight settlement, paid for quiet.", RARE]]},
    {zh:"親戚借錢跑路", en:"Relative borrowed and vanished",
     bill:[12,50], flavorZh:"親戚說週轉一下就好，結果人間蒸發，家族聚會都不敢提。",
     flavorEn:"A relative needed a quick loan, then vanished. Nobody mentions it at family dinners."}],
  rich:[
    {zh:"超跑出車禍，維修加賠償", en:"Supercar crash — repairs + damages",
     bill:[45,160], flavorZh:"山路耍帥失控撞護欄，人沒事，車頭全毀，爸爸在電話那頭沉默了十秒。",
     flavorEn:"Showboating on a mountain road, met the guardrail. Driver fine, front end totaled, dad silent for ten seconds."},
    {zh:"派對被仙人跳勒索", en:"Party extortion setup",
     bill:[35,120], flavorZh:"派對認識的新朋友翻臉勒索，律師說花錢消災比較快。",
     flavorEn:"New party friend turned extortionist. Lawyer says paying is faster than fighting.",
     flavors:[
       ["派對認識的新朋友翻臉勒索，律師說花錢消災比較快。",
        "New party friend turned extortionist. Lawyer says paying is faster than fighting."],
       ["超跑副駕的合照被拿來勒索，爸爸在電話那頭沉默十秒，律師先付錢消災。",
        "Passenger-seat selfie used for extortion; dad silent ten seconds, lawyer paid to end it."],
       ["包廂裡認識的姐姐翻臉，說不給錢就找爸爸談，你只好先給。",
        "The sister from the VIP room turned: pay or she talks to dad. You paid."],
       ["錄影本來是回憶，結果變成籌碼，對方開價比你的持股還高，談判後賠錢退場。",
        "The video was a memory, then leverage — priced above your portfolio; you paid and exited.", RARE]]},
    {zh:"朋友合夥投資跑路", en:"Partner ran off with the investment",
     bill:[40,140], flavorZh:"兄弟說穩賺的案子，錢匯過去人就消失了，爸爸：「早就跟你說過。」",
     flavorEn:"A 'sure thing' deal with a bro. Money wired, bro gone. Dad: 'Told you so.'"}],
  guru:[
    {zh:"被假老師詐騙群組騙錢", en:"Scammed by a fake guru group",
     bill:[18,75], flavorZh:"少年股神也會被騙：假老師帶單群組，匯款後群組直接解散。",
     flavorEn:"Even the guru gets scammed: fake mentor group, wire sent, group dissolved."},
    {zh:"喊盤被粉絲告，求償和解", en:"Follower lawsuit over a hype post",
     bill:[15,65], flavorZh:"跟單賠錢的粉絲提告求償，律師費加和解金，股版還開了專文嘲諷。",
     flavorEn:"A follower who copied the trade sued. Legal fees plus settlement, and a mocking board thread."},
    {zh:"外遇被抓包，封口費", en:"Affair exposed — hush money",
     bill:[15,60], flavorZh:"女友翻到手機，和解條件談了三天，錢包先投降。",
     flavorEn:"Girlfriend found the phone. Three days of negotiation; the wallet surrendered first.",
     flavors:[
       ["女友翻到手機，和解條件談了三天，錢包先投降。",
        "Girlfriend found the phone. Three days of negotiation; the wallet surrendered first."],
       ["直播忘關麥，旁邊的聲音全場都聽到了，女友也在線，封口費加道歉文。",
        "Forgot to mute the stream; everyone heard the voice beside you, girlfriend included. Hush money plus apology post."],
       ["股版有人爆料你跟小三的合照，鄉民吃瓜，你忙著談和解。",
        "Someone posted your photo with a mistress; degens ate popcorn while you negotiated."],
       ["喊錯名字，喊的是女友的名字，旁邊那位當場翻臉，兩邊都要賠。",
        "Wrong name — the girlfriend's name. The woman beside you flipped too; both sides got paid.", RARE]]}],
  chicken:[
    {zh:"攤位火災，設備燒毀", en:"Stall fire — equipment destroyed",
     bill:[20,80], flavorZh:"半夜電線走火，油鍋設備全燒了，停業好幾天重買設備。",
     flavorEn:"Wiring fire overnight. Fryers and gear gone, closed for days to re-equip."},
    {zh:"食安客訴，賠償加公關", en:"Food-safety complaint — payout + PR",
     bill:[12,55], flavorZh:"客人吃壞肚子上網爆料，賠償加道歉文，排隊人潮先散一半。",
     flavorEn:"A customer got sick and posted about it. Compensation, apology post, queue halved."},
    {zh:"員工受傷，醫藥費加慰問金", en:"Worker injured — medical + consolation",
     bill:[15,60], flavorZh:"員工被熱油燙傷，醫藥費全包再加慰問金，老闆不好當。",
     flavorEn:"Worker scalded by hot oil. Full medical plus consolation money. Being the boss is hard."},
    {zh:"外遇被抓包，封口費", en:"Affair exposed — hush money",
     bill:[16,65], flavorZh:"女友來攤位幫忙，撞見你跟熟客阿姨眉來眼去，封口費談了三天。",
     flavorEn:"Girlfriend came to help at the stall and caught you flirting with a regular. Three days of hush-money talks.",
     flavors:[
       ["女友來攤位幫忙，撞見你跟熟客阿姨眉來眼去，封口費談了三天。",
        "Girlfriend came to help at the stall and caught you flirting with a regular. Three days of hush-money talks."],
       ["收攤後說去進貨，定位卻在汽車旅館，女友截圖留證據，和解金先付。",
        "Said restocking after close; location said motel. Screenshots kept, settlement paid."],
       ["新口味試吃員不只試吃雞排，女友翻到訊息，談判桌上錢包先投降。",
        "The new-flavor taster tasted more than chicken; girlfriend found the chats, wallet surrendered."],
       ["喊錯名字，喊的是女友的名字，攤位排隊的人全聽到了，封口費加請客。",
        "Wrong name — the girlfriend's name, heard by the whole queue. Hush money plus free chicken for all.", RARE]]}],
  "influencer-busty":[
    {zh:"舊照被瘋傳，公關處理費", en:"Old photos spread online — PR costs",
     bill:[25,95], flavorZh:"舊照被瘋傳，請公關團隊滅火，鐵粉留言集氣。",
     flavorEn:"Old photos spread everywhere. PR team hired to calm it down; simps sending support.",
     flavors:[
       ["舊照被瘋傳，請公關團隊滅火，鐵粉留言集氣。",
        "Old photos spread everywhere. PR team hired to calm it down; simps sending support."],
       ["前任把舊照全放出來，榜一說沒關係他全留著，公關費還是要出。",
        "An ex released the old photos; top donor says he kept them all, PR bill still yours."],
       ["錄影本來要當籌碼，結果被正宮全家看完了，公關連夜滅火。",
        "The video was leverage; his whole family watched it, PR worked overnight.", RARE]]},
    {zh:"被跟蹤狂騷擾，搬家換鎖", en:"Stalker harassment — moved house",
     bill:[18,70], flavorZh:"跟蹤狂找到住處，只好連夜搬家換鎖，押金也拿不回來。",
     flavorEn:"A stalker found the address. Moved overnight, changed locks, deposit lost.",
     flavors:[
       ["跟蹤狂找到住處，只好連夜搬家換鎖，押金也拿不回來。",
        "A stalker found the address. Moved overnight, changed locks, deposit lost."],
       ["榜二跟到直播間樓下，說只是想見一面，保全加搬家費一起來。",
        "The number-two donor followed you to the studio building, just to meet once. Security plus moving costs."],
       ["房東說最近有人打聽你住哪，你連夜搬走，押金跟房租一起打水漂。",
        "Landlord said someone asked where you live; you moved overnight, deposit and rent gone."]]},
    {zh:"稅務補稅加罰款", en:"Back taxes plus penalty",
     bill:[20,85], flavorZh:"國稅局查到業配收入沒申報，補稅加罰款，會計師費另計。",
     flavorEn:"Tax office found unreported brand income. Back taxes, penalty, bookkeeper extra."},
    {zh:"被騙炮，難過喝酒花錢", en:"Used for sex, drowned sorrows drinking",
     bill:[10,50], flavorZh:"以為遇到真愛，結果對方只是騙炮。難過包場喝酒，朋友陪喝到天亮，酒錢全算她的。",
     flavorEn:"Thought it was love; he only wanted sex. Booked out a bar, drank till dawn with friends — her tab.",
     flavors:[
       ["以為遇到真愛，結果對方只是騙炮。難過包場喝酒，朋友陪喝到天亮，酒錢全算她的。",
        "Thought it was love; he only wanted sex. Booked out a bar, drank till dawn with friends — her tab."],
       ["他說今晚留倉過夜，結果開盤就跑，連停損都不設。難過喝酒，酒錢全算她的。",
        "He said hold overnight, then ran at the open without a stop-loss. Drinking it off, her tab."],
       ["他說要長期持有，隔天就出清封鎖。朋友陪喝到天亮，酒錢全算她的。",
        "Long-term hold, he said; exited and blocked next day. Friends drank till dawn, her tab."],
       ["健身教練說練核心，練完人就消失，課費加酒錢一起賠，難過到天亮。",
        "Trainer said core day, then vanished — class fee and bar tab both hers, sad till dawn.", RARE]]}],
  "influencer-dance":[
    {zh:"社群頁面被惡搞，公關澄清費", en:"Page vandalized — PR clarification",
     bill:[15,65], flavorZh:"社群頁面被惡搞發詐騙文，請公關澄清，粉絲先掉一波。",
     flavorEn:"Her page was vandalized with scam posts. PR clarification issued; followers dipped.",
     flavors:[
       ["社群頁面被惡搞發詐騙文，請公關澄清，粉絲先掉一波。",
        "Her page was vandalized with scam posts. PR clarification issued; followers dipped."],
       ["前任冒用你的名義發舊照，公關連夜澄清，粉絲先掉一波，鐵粉留言集氣。",
        "An ex impersonated you and posted old photos; PR clarified overnight, followers dipped, simps rallied."],
       ["金主正宮開小號來留言鬧場，公關澄清費加封口費一起來。",
        "A benefactor's wife trolled under a fake name; PR and hush money together.", RARE]]},
    {zh:"稅務補稅加罰款", en:"Back taxes plus penalty",
     bill:[15,75], flavorZh:"標案與商演收入漏報，國稅局找上門，補稅罰款一起來。",
     flavorEn:"Tender and gig income under-reported. Tax office arrived with back taxes and a penalty."},
    {zh:"舞蹈教室租約糾紛，賠押金", en:"Studio lease dispute — deposit lost",
     bill:[12,55], flavorZh:"教室租約談崩，押金被扣光，還要賠違約金，練舞先回公園。",
     flavorEn:"Studio lease fell apart. Deposit kept, penalty owed, practice moved back to the park."},
    {zh:"被騙炮，難過喝酒花錢", en:"Used for sex, drowned sorrows drinking",
     bill:[10,50], flavorZh:"以為遇到真愛，結果對方只是騙炮。難過包場喝酒，朋友陪喝到天亮，酒錢全算她的。",
     flavorEn:"Thought it was love; he only wanted sex. Booked out a bar, drank till dawn with friends — her tab.",
     flavors:[
       ["以為遇到真愛，結果對方只是騙炮。難過包場喝酒，朋友陪喝到天亮，酒錢全算她的。",
        "Thought it was love; he only wanted sex. Booked out a bar, drank till dawn with friends — her tab."],
       ["他說想看你跳一支只給他看的舞，跳完人就消失。難過喝酒，酒錢全算她的。",
        "He wanted a dance only for him, then vanished. Drinking it off, her tab."],
       ["教練同一招教三個學員，更衣室相認後一起喝酒罵他，酒錢全算她的。",
        "Same trainer, three clients; locker-room reunion became a drinking night cursing him, her tab."],
       ["他說今晚不當沖要留倉，結果天亮就出清，連訊息都不回。朋友陪喝到天亮。",
        "Hold overnight, he said; exited at dawn, no reply. Friends drank till dawn with her.", RARE]]}],
};
const MOM_SAFE_ACTIONS = new Set([
  "overtime","jobhop","leetcode", /* engineer */
  "sidejob","promote",           /* civil */
  "subs",                        /* guru */
  "contest",                     /* chicken: min +2萬 */
  "subs-push",                   /* busty: guaranteed gain */
  "gig","viral-dance",           /* dance: gig min net 0, viral min +1萬 */
]);
function maxBuyAmount(p){
  if(!G.margin) return Math.max(0, p.cash);
  return Math.max(0, netWorth(p)*2 - grossValue(p));
}
/* Leverage caps (no unlimited borrowing):
   - Margin debt (negative cash) at most 1x net worth, and total
     gross exposure (longs + shorts) at most 2x net worth — the
     gross cap is what enforces the debt cap when opening trades.
   - Total short liability at most 1x net worth, on top of the
     gross cap, so an all-in short is 1x (plus up to 1x of longs),
     not 2x: short losses are unbounded, so shorts get half the
     directional leverage of longs. Simulations: this cap plus a
     2% borrow fee keeps standard games averaging ~16 months
     (vs ~18 long-only, ~15.3 with uncapped 2x shorts at 1% fee).
   Mom control is enforced in doShort itself (covering stays
   allowed, opening does not). */
function maxShortAmount(p){
  if(!G.margin) return 0;
  return Math.max(0, Math.min(netWorth(p)*2 - grossValue(p),
                               netWorth(p) - shortsValue(p)));
}
/* Margin debt is only the borrowed part backed by long positions.
   Negative cash from a fine / expenses with no holdings (e.g. a
   caught bribe: envelope - NT$1.8M fine) is unsecured debt, NOT
   margin debt: it is labelled 欠款 and charged no margin interest,
   so a player with no positions is never trapped by interest on a
   fine. Recovery is salary + safe actions (mom control), with
   bankruptcy reset below -NT$1M. */
const marginDebt = p => Math.min(Math.max(0, -p.cash), holdingsValue(p));
const cashDebtLabel = p => p.cash>=0 ? ""
  : marginDebt(p)>0 ? L("（融資負債）"," (margin debt)")
  : L("（欠款，非融資）"," (debt, not margin)");
const marginLimit = p => G.margin ? Math.max(0, netWorth(p)) : 0;      /* borrow at most 1x net worth */
const grossLimit = p => G.margin ? Math.max(0, netWorth(p)*2) : 0;     /* total exposure at most 2x */
const shortLimit = p => G.margin ? Math.max(0, netWorth(p)) : 0;       /* total shorts at most 1x */
/* Online simultaneous turns: every player acts on their own device
   at the same time. cur() is the ACTOR whose action is being
   executed: normally this device's own seat; while the elected
   driver device applies another player's queued action (or drives
   an offline seat with the CPU) it is that seat. The spectator/TV
   screen has no seat and falls back to seat order for display.
   Same-device / vs-CPU keep the sequential turn order. */
let onlineActorSeat = null;
function viewerSeat(){
  if(!G || G.mode!=="online" || typeof window==="undefined" || !window.__onlineMySeat) return null;
  const seat = window.__onlineMySeat();
  return (typeof seat==="number" && G.players[seat]) ? seat : null;
}
const cur = () => {
  if(G && G.mode==="online"){
    if(onlineActorSeat!=null && G.players[onlineActorSeat]) return G.players[onlineActorSeat];
    const seat = viewerSeat();
    if(seat!=null) return G.players[seat];
  }
  return G.players[(G.order && G.order.length) ? G.order[G.turnIdx] : G.turnIdx];
};
/* Whose panel this screen shows: online always your own character
   (never the player whose action the driver is applying). */
function panelPlayer(){
  if(G && G.mode==="online"){
    const seat = viewerSeat();
    if(seat!=null) return G.players[seat];
  }
  return cur();
}
/* Guru trade secrecy (online): during the month, other devices see
   the guru's month-start financials frozen — cash, holdings, shorts
   and trade counts never move on their screens, and guru trade log
   lines (marked with a control prefix) are filtered out. The guru's
   special action stays public. Price impact itself is market data
   and stays visible, unattributed. */
const GURU_LOG_MARK = "\u0004";
function guruFrozenFor(p){
  if(!G || G.mode!=="online" || !p || p.roleId!=="guru" || !G.guruFrozen) return null;
  const seat = G.players.indexOf(p);
  if(viewerSeat()===seat) return null;
  const list = Array.isArray(G.guruFrozen) ? G.guruFrozen : [G.guruFrozen];
  return list.find(f=>f && f.seat===seat) || null;
}
function displayCash(p){ const f = guruFrozenFor(p); return f ? f.cash : p.cash; }
function displayShortsValue(p){
  const f = guruFrozenFor(p);
  if(!f) return shortsValue(p);
  let v = 0;
  for(const code in (f.shorts||{})) v += f.shorts[code].shares * stockByCode(code).price;
  return v;
}
function displayNetWorth(p){
  const f = guruFrozenFor(p);
  if(!f) return netWorth(p);
  let v = f.cash;
  for(const code in (f.holdings||{})) v += f.holdings[code].shares * stockByCode(code).price;
  for(const code in (f.shorts||{})) v -= f.shorts[code].shares * stockByCode(code).price;
  return v;
}
/* ---- 籌碼池 (finite float) + price impact ----
   Every individual stock has a finite float (s.float, in 萬 at the
   opening price; ETFs have none — creation/redemption absorbs flow).
   A trade pushes the price immediately: impact% grows with trade
   size vs the pool, capped at 6% per trade, and execution is at the
   post-impact price (buyers pay the pushed price, sellers receive
   the smashed price — pumping your own holding then dumping cannot
   extract the pump). Monthly cumulative cap: the price can never be
   pushed more than 10% above the month-start price, nor more than
   10% above the first buy execution of the month (mirror image on
   the sell side), so even if everyone piles into one stock, the
   last buyer pays at most ~10% more than the first buyer. Buys are
   also hard-capped by the float players have not yet taken. */
const IMPACT_CAP = 6;        /* per-trade price impact cap (%) */
const IMPACT_MONTH_CAP = 10; /* monthly cumulative impact cap (%) */
function heldShares(code){
  let n=0; for(const pl of G.players){ const h=pl.holdings[code]; if(h) n+=h.shares; }
  return n;
}
function concentration(s){ /* share of the float held by all players */
  if(!s.floatShares || !isFinite(s.floatShares)) return 0;
  return clamp(heldShares(s.code)/s.floatShares, 0, 1);
}
function floatRoom(s){ /* NT$ value of float not yet held by players */
  if(!s.floatShares || !isFinite(s.floatShares)) return Infinity;
  return Math.max(0, (s.floatShares - heldShares(s.code)) * s.price);
}
function impactPct(s, amount){
  if(!s.float) return 0;
  return Math.min(IMPACT_CAP, amount/(s.float*W)*60); /* 10% of pool -> 6% cap */
}
function impactExecPrice(s, amount, dir){
  /* Execution price after chip-pool impact, without mutating —
     used by the trade confirmation preview and applyImpact. */
  if(!s.float) return s.price;
  const start = s.monthStartPrice || s.price;
  let hi = start*(1+IMPACT_MONTH_CAP/100), lo = start*(1-IMPACT_MONTH_CAP/100);
  if(s.firstBuyPrice)  hi = Math.min(hi, s.firstBuyPrice*(1+IMPACT_MONTH_CAP/100));
  if(s.firstSellPrice) lo = Math.max(lo, s.firstSellPrice*(1-IMPACT_MONTH_CAP/100));
  let np = clamp(s.price*(1 + dir*impactPct(s,amount)/100), lo, hi);
  np = Math.max(1, Math.round(np*10)/10);
  if(np > hi) np = Math.floor(hi*10)/10;   /* rounding must not break the cap */
  if(np < lo) np = Math.ceil(lo*10)/10;
  return np;
}
function applyImpact(s, amount, dir){
  /* dir +1 buy/cover, -1 sell/short. Moves s.price, returns the
     execution price (the post-impact price). */
  if(!s.float) return s.price;
  const np = impactExecPrice(s, amount, dir);
  s.price = np;
  if(dir>0){
    if(!s.firstBuyPrice) s.firstBuyPrice = np;
    s.maxBuyPrice = Math.max(s.maxBuyPrice||0, np);
  } else {
    if(!s.firstSellPrice) s.firstSellPrice = np;
    s.minSellPrice = Math.min(s.minSellPrice||Infinity, np);
  }
  return np;
}
function largestLong(p){
  let best=null;
  for(const code in p.holdings){
    const st=stockByCode(code);
    if(st.sector==="etf") continue;
    const value=p.holdings[code].shares*st.price;
    if(!best || value>best.value) best={code, s:st, value};
  }
  return best;
}
/* Hype target: biggest individual-stock position (long or short).
   The dividend ETF never counts — same guard family as defend,
   which needs an individual-stock long. Returns {code,s,value,dir}. */
function hypeTargetOf(p){
  let best=null;
  for(const code in p.holdings){
    const st=stockByCode(code);
    if(st.sector==="etf") continue;
    const value=p.holdings[code].shares*st.price;
    if(!best || value>best.value) best={code, s:st, value, dir:1};
  }
  for(const code in (p.shorts||{})){
    const st=stockByCode(code);
    if(st.sector==="etf") continue;
    const value=p.shorts[code].shares*st.price;
    if(!best || value>best.value) best={code, s:st, value, dir:-1};
  }
  return best;
}
function hasEtfOnlyPosition(p){
  const codes=[...Object.keys(p.holdings), ...Object.keys(p.shorts||{})];
  return codes.length>0 && codes.every(c=>{
    return stockByCode(c).sector==="etf"; });
}
/* Adjust this month's planned move (hype / black-letter / defend).
   If the stock is TSMC, the index display follows through its
   40-60% index weight — shouting or attacking TSMC drags the whole
   market reading with it. Returns the actual delta applied. */
function adjustPlannedMove(code, delta){
  if(!G.moves || G.moves[code]==null){
    /* online non-host device: planned moves are secret here, so record
       the adjustment; the settling device applies it before settle. */
    G.onlineMoveAdj = G.onlineMoveAdj || {};
    G.onlineMoveAdj[code] = Math.round(((G.onlineMoveAdj[code]||0)+delta)*10)/10;
    return delta;
  }
  const s = stockByCode(code);
  const cap = (code==="2330" && G.month<=12) ? 20 : s.max;
  const before = G.moves[code];
  G.moves[code] = Math.round(clamp(before+delta, -cap, cap)*10)/10;
  const actual = Math.round((G.moves[code]-before)*10)/10;
  if(code==="2330" && actual!==0){
    const w = G.tsmcWeight || 0.5;
    G.marketMove = Math.round(clamp(G.marketMove + w*actual, -25, 25)*10)/10;
  }
  return actual;
}
function logMsg(html){ G.log.unshift(html); if(G.log.length>40) G.log.pop(); }
function chance(base,p){
  let prob = base + (p && p.luck>0 ? 0.10 : 0);
  /* Talisman month: a success-chance special fails half as often. */
  if(p && talismanActive(p)) prob = prob + (1-prob)*0.5;
  return Math.random() < prob;
}
function showScreen(id){
  ["screen-setup","screen-draw","screen-game","screen-settle","screen-win"]
    .forEach(s=>$(s).classList.toggle("hidden", s!==id));
  if(id!=="screen-game") $("guruPrivacy").classList.add("hidden");
  window.scrollTo({top:0});
}

/* Phrase translator for free-form result/log text in English mode.
   Chrome (buttons/labels) uses L() directly; long result strings
   from special actions go through tr() so they follow the toggle. */
const TR_PHRASES = [
  ["現金（賣得款項入帳）","Cash (proceeds in)"],
  ["（媽媽管控：僅現金買高股息ETF）"," (mom control: cash-buy dividend ETF only)"],
  ["0（融資融券已關閉）","0 (margin/shorting off)"],
  ["0（媽媽管控：不能新做空）","0 (mom control: no new shorts)"],
  ["本局關閉（上限 0）","Off this game (limit 0)"],
  ["想買金額","Want to buy"],["想賣金額","Want to sell"],
  ["想做空金額","Want to short"],["想回補金額","Want to cover"],
  ["實際成交金額","Filled amount"],["實現損益","Realized P&L"],
  ["價格衝擊","Price impact"],["融資額度","Margin limit"],
  ["總部位額度","Gross limit"],["可買額度","Buy room"],
  ["可做空額度","Short room"],["做空額度","Short limit"],
  ["目前空單負債","Short liability"],["目前持有","Holding"],
  ["剩餘現金","Cash left"],["剩餘持股","Holding left"],["剩餘空單","Shorts left"],
  ["賣出股數","Shares sold"],["回補股數","Shares covered"],
  ["空單已全數回補","All covered"],["已全數賣出","All sold"],["已全數回補","All covered"],
  ["未持有","None"],["無空單","No shorts"],
  ["空單負債（交易後）","Shorts (after)"],
  ["本月買入／回補剩餘","Buys/covers left"],["本月賣出／做空剩餘","Sells/shorts left"],
  ["目前空單","Short now"],
  ["空單最多淨資產 1 倍","shorts max 1x net worth"],
  ["淨資產 2 倍","2x net worth"],["淨資產 1 倍","1x net worth"],
  ["已在外商領 NT$250k，台商跳槽先緩緩","Already earning NT$250k at a foreign company"],
  ["沒有 NT$500k 以上的個股持股可護盤","No holding of NT$500k+ to defend"],
  ["沒有部位可喊盤，先買入或做空建倉","No position to hype — buy or short first"],
  ["只有 ETF 部位不能喊盤，需個股部位","ETF-only position can't be hyped — need a stock position"],
  ["沒有個股部位可喊盤，先買入或做空建倉","No stock position to hype — buy or short a stock first"],
  ["只有 ETF 部位不能護盤，需 50 萬以上個股持股","ETF-only position can't be defended — need a NT$500k+ stock holding"],
  ["沒有 50 萬以上的個股持股可護盤（ETF 不算）","No NT$500k+ stock holding to defend (ETFs don't count)"],
  ["目前沒有對手重倉個股（需 NT$1M 以上）","No rival holding of NT$1M+ to attack"],
  ["已用空單","shorts used"],["剩餘可開","room to open"],
  ["已用","used"],["剩餘","left"],["市值","value"],["負債","liability"],
  ["高股息ETF","dividend ETF"],["高端疫苗","Medigen"],
  ["華通","Compeq"],["築間","Chujia Hotpot"],
  ["長榮","Evergreen"],["富邦金","Fubon Financial"],
  ["竹科工程師","Science-Park Engineer"],["高階公務員","Senior Civil Servant"],
  ["富二代 8+9","Rich-Kid Heir"],["PTT 少年股神","PTT Stock Guru"],["夜市雞排王","Night-Market Chicken King"],
  ["抖奶直播主","Busty Streamer"],["跳舞直播主","Dance Streamer"],
  ["跟女友上床","Sex with girlfriend"],["金主暈船","Sugar Daddy"],["結婚（一次性）","Marriage (once)"],["已婚，不能再找金主","Married — no more sugar daddies"],["已結婚，結婚只有一次","Already married — marriage is one-time"],["已達簡任處長，升等上限 3 次","Director reached — promotion cap (3) hit"],["上床","sex"],
  ["韭菜電腦","Rookie CPU"],["散戶 AI","Retail AI"],["主力 AI","Pro CPU"],
  ["已在外商任職，被裁員回台商後才能再面","Already at a foreign company; interview again after a layoff"],
  ["已跳槽成功 3 次，台商薪水到頂","Already hopped 3 times — Taiwan salary topped out"],
  ["回台商已是頂薪，台商跳槽鎖定（可再面外商）","Back at top Taiwan salary — hops locked (foreign interviews still open)"],
  ["外商凍結期冷卻中（剩","Interview freeze ("],["已在外商領 25 萬，台商跳槽先緩緩","Already earning NT$250k at a foreign company"],
  ["停職中，沒位置蓋章，廠商不塞紅包","Suspended — no desk to approve tenders, no bribes"],
  ["已開滿 2 間","Already 2 shops (max)"],["已開滿 3 間分店","Already 3 branches (max)"],
  ["夜市王比賽冷卻中（剩","Night-Market King contest cooldown ("],
  ["家人給了 20 萬要求停拍，無法再開 OnlyFans","Family paid NT$200k to stop; OnlyFans is over"],
  ["寶寶出生・月子中心尾款","Baby born · postpartum center balance"],
  ["恭喜寶寶出生！之後每月育兒津貼 +1 萬","Baby born! +NT$10k/mo child allowance from now on"],
  ["尚未解鎖：其他玩家達","Locked: unlocks when a rival reaches"],
  ["（門檻 73%，只差 27%）才可開"," (73% of goal, within 27%)"],
  ["標案冷卻中（剩","Tender cooldown ("],["已上滿 3 次課","Already took 3 courses (max)"],
  ["目前沒有對手重倉個股（需 100 萬以上）","No rival holding of NT$1M+ to attack"],
  ["放黑函冷卻中（剩","Black-letter cooldown ("],["寫手不接案","the hit-piece writer refuses"],
  ["沒有 50 萬以上的個股持股可護盤","No holding of NT$500k+ to defend"],
  ["護盤冷卻中（剩","Defend cooldown ("],["護盤資金不足","not enough cash to defend"],
  ["預估成交價","Est. execution price"],["籌碼衝擊","chip impact"],["單筆上限 6%・同月累計上限 10%","6% per trade · 10% monthly cap"],
  ["ETF 無籌碼衝擊","ETF, no chip impact"],["現價","price"],["股票","Stock"],
  ["買入金額","Buy amount"],["賣出金額","Sell amount"],
  ["做空金額","Short amount"],["回補金額","Cover amount"],
  ["成交金額（入帳）","Received"],["成交金額（收現金）","Cash received"],
  ["成交金額（支出）","Paid"],["成交金額","Amount"],
  ["整股取整","whole shares, rounded down"],
  ["整股向下取整，不超過輸入額","whole shares, never above entered"],
  ["整股向下取整","whole shares, rounded down"],["未用","unused"],
  ["成交股數","Shares"],["借券股數","Borrowed shares"],["全數賣出","all sold"],["全數回補","all covered"],
  ["現金／融資拆分","Cash / margin split"],["全用現金","all cash"],["不用融資","no margin"],
  ["融資負債變","margin debt becomes"],["上限","limit"],["月息 2%","2%/mo interest"],
  ["交易後現金","Cash after"],["本月買入／回補剩餘","Buys/covers left"],["本月賣出／做空剩餘","Sells/shorts left"],
  ["確認後剩","after confirm"],["籌碼集中度","Concentration"],["集中度","Concentration"],["剩餘可買約","left ~"],
  ["持股均價","Avg cost"],["做空均價","Short avg"],["預估損益","Est. P&L"],
  ["空單負債（交易後）","Shorts (after)"],["淨資產 1 倍","1x net worth"],
  ["借券費","Borrow fee"],["每月 2%（以空單市值計，月底扣款）","2%/mo, month-end"],
  ["全賣","Sell all"],["全部回補","Cover all"],
  ["本月已使用特殊行動，不能再交易。","Special used — no trading."],
  ["本月買入／回補次數已用完（每月最多 2 次）。","No buys/covers left this month (max 2)."],
  ["本月賣出／做空次數已用完（每月最多 2 次）。","No sells/shorts left this month (max 2)."],
  ["媽媽管控中：只能用現金買高股息ETF，這筆會被擋下。","Mom control: cash-buy dividend ETF only; this will be blocked."],
  ["媽媽管控中：不能融資買入，金額超過現金。","Mom control: no margin buying; amount exceeds cash."],
  ["媽媽管控中：不能新做空（可以回補既有空單）。","Mom control: no new shorts (covering is allowed)."],
  ["高股息ETF不可做空。","Dividend ETF cannot be shorted."],
  ["本局融資融券已關閉，不能做空。","Margin/shorting is off this game."],
  ["超過可買額度","Exceeds buy room"],["超過可做空額度","Exceeds short room"],
  ["超過剩餘籌碼約","Exceeds remaining float ~"],["確認也會被擋下","confirming will still be blocked"],
  ["總部位上限淨資產 2 倍","gross limit 2x net worth"],["空單上限淨資產 1 倍","short limit 1x net worth"],
  ["金額不足買 1 股","Not enough for 1 share"],["金額不足賣 1 股","Not enough to sell 1 share"],
  ["金額不足做空 1 股","Not enough to short 1 share"],["金額不足回補 1 股","Not enough to cover 1 share"],
  ["交易後本月不能用特殊行動。","Trading locks special this month."],
  ["預估損益僅供參考。","Est. P&L is indicative."],
  ["跌賺漲賠，漲太多強制回補。","Profit on falls; big rallies force cover."],
  ["買入成功","Buy Done"],["賣出成功","Sell Done"],["做空成功","Short Done"],["回補成功","Cover Done"],
  ["無法買入","Cannot Buy"],["無法賣出","Cannot Sell"],["無法做空","Cannot Short"],["無法回補","Cannot Cover"],
  ["媽媽擋下","Mom Blocks"],["成交價","Execution price"],["現金餘額","Cash balance"],
  ["持股","Holding"],["平均成本","Avg cost"],["未實現損益","Unrealized P&L"],
  ["冷卻中","Cooldown"],["現金不足","Not enough cash"],["剩","left"],
  ["第","Month "],["個月"," months"],["月底結算","Month-End Settlement"],
  ["本月新聞","This month's headline"],["消息成真","Headline true"],["消息反轉","Headline reversed"],
  ["照箭頭方向推","pushed as arrowed"],["反方向推，幅度約八成","opposite push at 0.8x"],
  ["無方向性新聞","No directional news"],["新聞利多","News bullish"],["新聞利空","News bearish"],
  ["大盤","Index"],["其他股票","other stocks"],["權重","weight"],
  ["薪水","Salary"],["生活費","Living costs"],["配息入帳","Dividend received"],
  ["融資利息","Margin interest"],["借券費扣除","Borrow fee charged"],
  ["淨資產","Net worth"],["現金","Cash"],["破產","Bankruptcy"],["債務重整","debt restructuring"],
  ["全部持股與空單強制平倉歸零","all longs and shorts liquidated to zero"],
  ["重新開始","restart"],["救濟金","relief cash"],

  ["本月已使用特殊行動，不能再交易","Special action used this month; no trading"],
  ["行動結果","Action Result"],["電腦行動結果","CPU Action Result"],
  ["淨資產","net worth"],["現金","cash"],["入帳","received"],["扣除","deducted"],
  ["成功","success"],["失敗","failed"],["機率","chance"],["冷卻","cooldown"],
  ["個月"," months"],["月薪","monthly salary"],["生活費","living costs"],
  ["配息","dividend"],["利息","interest"],["借券費","borrow fee"],
  ["融資","margin"],["做空","short"],["回補","cover"],["買入","buy"],["賣出","sell"],
  ["持股","holding"],["空單","short position"],["多單","long position"],
  ["股價","share price"],["大盤","index"],["台積電","TSMC"],["國巨","Yageo"],
  ["新聞","news"],["成真","came true"],["反轉","reversed"],["趨勢","trend"],
  ["偏多","bullish"],["偏空","bearish"],["媽媽管控","mom control"],["媽媽","mom"],
  ["財富自由","financial freedom"],["門檻","goal"],["獲勝","wins"],["冠軍","champion"],
  ["獎金","prize"],["紅包","red envelope"],["罰款","fine"],["停職","suspension"],
  ["醫藥費","medical bill"],["薪水","salary"],["分紅","bonus"],["收入","income"],
  ["支出","expense"],["成本","cost"],["利潤","profit"],["虧損","loss"],["損益","P&L"],
  ["本月行動順序","Turn order this month"],["行動順序","turn order"],
  ["新聞發布","headline released"],["座位順序","seat order"],
  ["落後者優先","lagging player first"],["蛇形輪換","snake rotation"],
  ["開盤價隨機生成","Random opening prices"],["經典事件","Classic event"],
  ["決勝圈","Finals circle"],["後期市場","Late market"],["已達目標","reached"],
  ["本月","this month"],["下個月","next month"],["上個月","last month"],
  ["玩家","player"],["電腦","CPU"],["角色","role"],["特殊行動","special action"],
  ["交易","trade"],["股票","stock"],["市場","market"],["籌碼","chips"],
  ["黑函","black letter"],["護盤","defend"],["攻擊","attack"],["反擊","counter"],
  ["沒有","no"],["不能","cannot"],["可以","can"],["已經","already"],
  ["恭喜","congratulations"],["太好了","great"],["可惜","too bad"],
  ["鄉民","degens"],["股版","the board"],["老師","guru"],["老闆","boss"],
  ["爸爸","dad"],["女友","girlfriend"],["寶寶","baby"],["懷孕","pregnant"],
  ["結婚","married"],["離婚","divorced"],["分手","breakup"],
  ["萬","0k"],["億","00M"],["股"," shares"],["次"," times"],["級"," level"],
  ["，",", "],["。",". "],["；","; "],["：",": "],["、",", "],
  ["（"," ("],["）",")"],["／"," / "],["・"," · "],["＋","+"],["～","–"],
  ["「",' "'],["」",'" '],["！","! "],["？","? "],
];
function tr(html){
  if(html==null) return html;
  let out = biSide(html, isEN() ? "en" : "zh");
  if(!isEN()) return out;
  /* 180萬 -> NT$1.8M (not NT$1800k); 80萬 -> NT$800k */
  out = out.replace(/([\d][\d,.]*)\s*萬/g, (m,v)=>fmtEn(parseFloat(v.replace(/,/g,""))*1e4));
  out = out.replace(/([\d][\d,.]*)\s*億/g, (m,v)=>fmtEn(parseFloat(v.replace(/,/g,""))*1e8));
  for(const [zh,en] of TR_PHRASES) out = out.split(zh).join(en);
  /* Phrase substitution can glue words together (fee2%/mo, moeach):
     re-space letter/digit and known suffix joins. */
  out = out.replace(/(\d)([a-z]{3,})/g, "$1 $2") /* Month 2headline -> Month 2 headline */
           .replace(/([A-Za-z])(\d)/g, "$1 $2")
           .replace(/\bmo(each|left|only)\b/g, "mo $1")
           .replace(/([a-z])(NT\$)/g, "$1 $2");
  return out;
}
const ROLE_EN = {
  engineer:{tag:"Works till 9pm; liver is the company's, money is yours",
    stats:["Start <b>NT$500k</b>","Salary <b>NT$60k/mo</b>","Quarterly bonus <b>NT$230–320k x4</b>","Living NT$30k/mo","Occupational illness <b>4.5%/mo</b>","Interview <b>18% → NT$250k/mo</b>"],
    desc:"Quarterly bonus NT$230–320k. Starts at NT$60k/mo; <b>Taiwan job hops succeed at most 3 times</b> (50/40/30%, +NT$10–25k/mo each, mostly 10–18k; maxed ≈ NT$90–135k/mo). <b>Coding interview</b>: 18% land NT$250k/mo (no bonus), 40% layoff every 6 mo; laid off = automatic return at the <b>top Taiwan salary NT$120–140k/mo</b> + NT$290–470k quarterly, Taiwan hops locked after that but foreign interviews stay open. Fail = 3-mo freeze. Occupational illness (overwork) 4.5%/mo, NT$500k–1M bill.",
    specials:"Freelance (low) · Job hop (low) · Coding interview (high) · Sex"},
  civil:{tag:"Senior enough to approve tenders — bribes find you",
    stats:["Start <b>NT$500k</b>","Salary <b>NT$90k/mo</b>","No bonus","Living NT$25k/mo","Occupational illness <b>3%/mo</b>"],
    desc:"NT$90k/mo, starting as a Section Chief. Bribe (heat 0): 25% nothing, 60% +NT$350–720k (NT$350–760k in NT$20M long game), 15% caught — NT$1.8M fine + 3 mo suspended. Heat rises each time; cool off to reset. Promotion max 3 times: Section Chief → Senior Specialist → Deputy Director → Director, +NT$12k/15k/18k per month step by step, then topped out. Occupational illness: desk spine + hypertension 3%/mo, NT$350–750k bill.",
    specials:"Speaking fees (low) · Promotion (low) · Bribe (high) · Sex"},
  rich:{tag:"No salary — dad's money is my money",
    stats:["Start <b>NT$2.75M</b> (NT$3M in NT$20M mode)","No salary","Burns <b>NT$150k/mo</b>","Occupational illness <b>3.5%/mo</b>"],
    desc:"Starts at NT$2.75M (NT$3M in the NT$20M long game), burns NT$150k/mo. Sitting in the ETF gets you caught — attack. Occupational illness: alcoholic liver + gout 3.5%/mo, private-hospital bill NT$550k–1.2M.",
    specials:"Ask dad (low) · Supercar rental (low) · Crypto YOLO (high) · Sex"},
  guru:{tag:"PTT legend; diamond hands, paper brain",
    stats:["Start <b>NT$500k</b>","Side income <b>NT$45k/mo</b>","Peeks one stock","Living NT$20k/mo","Occupational illness <b>3.5%/mo</b>"],
    desc:"Peek one stock's direction monthly (look-away screen in multiplayer). Occupational illness: retina strain + neck 3.5%/mo, NT$300–700k bill.",
    specials:"Tip group (low) · Lecture notes (low) · Leveraged day trade (high) · Sex"},
  chicken:{tag:"Fried-chicken queue, steadier than salary",
    stats:["Start <b>NT$500k</b>","Stall <b>NT$40–120k/mo</b>","Branch <b>NT$350k, +NT$45k/mo</b>","Living NT$25k/mo","Occupational illness <b>3.5%/mo</b>"],
    desc:"Stall NT$40–120k/mo (mostly 40–80k). Branches NT$350k, +NT$45k/mo. Contest: 3-mo cooldown, champion banner +NT$15k/mo, no stacking. Occupational illness: fume lungs + burns 3.5%/mo, NT$300–650k bill.",
    specials:"Branch (low) · New flavor (low) · Night-market contest (high) · Sex"},
  "influencer-busty":{tag:"Simps renew monthly; hot months spike",
    stats:["Start <b>NT$500k</b>","Subs <b>NT$30–200k/mo</b>","Living NT$35k/mo","<b>OnlyFans NT$500k–1.5M</b>","Occupational illness <b>3.5%/mo</b>"],
    desc:"Subs NT$30–200k/mo (mostly 30–60k). Any player (including herself) at 73% of goal unlocks OnlyFans: NT$500k–1.5M/mo (top end rare). Press once to open; it then auto-continues as month-end passive income — no need, and no way, to press again. Pregnancy or family finding out stops it from next month (support +NT$100k, reopen after a 1-mo pause; pity +NT$200k, stop for good). Occupational illness: spine + vocal nodules 3.5%/mo, NT$350–800k bill. Sugar Daddy is repeatable: 38% wire +NT$100–240k, 12% he really divorces and marries you (dowry +NT$450–900k + NT$25k/mo allowance; sugar then locks, replaced by sex with husband), 28% he sobers up -NT$80–180k, 22% his wife catches you -NT$120–280k.",
    specials:"Sub push (low) · Brand deal (low) · OnlyFans (high) · Sugar Daddy"},
  "influencer-dance":{tag:"Small subs, big government tenders",
    stats:["Start <b>NT$500k</b>","Subs <b>NT$20–80k/mo</b>","Tender <b>26% · NT$1–1.7M</b>","Living NT$35k/mo","Occupational illness <b>4.5%/mo</b>"],
    desc:"Subs NT$20–80k/mo (mostly 20–50k). Gov tender: 27% win NT$1–1.7M, 1-mo cooldown — keep bidding. Occupational illness: knee meniscus + ankle 4.5%/mo, NT$200–550k bill. Sugar Daddy is repeatable: 38% wire +NT$100–240k, 12% he really divorces and marries you (dowry +NT$450–900k + NT$25k/mo allowance; sugar then locks, replaced by sex with husband), 28% he sobers up -NT$80–180k, 22% his wife catches you -NT$120–280k.",
    specials:"Gig (low) · Viral dance (low) · Gov tender (high) · Sugar Daddy"},
};
const ACTION_EN = {
  overtime:["Freelance","<b>+NT$100–180k</b> (mostly 100–140k). Risk: 20% ER visit -NT$60k."],
  leetcode:["LeetCode Interview","<b>18% land NT$250k/mo</b> (no bonus). Risk: 40% layoff every 6 mo (back at NT$120–140k/mo + quarterly bonus); fail = 3-mo freeze."],
  jobhop:["Job Hop (max 3)","50/40/30% success, <b>+NT$10–25k/mo</b> permanent. Risk: fail = nothing."],
  bribe:["Bribe","Heat 0: 25% nothing, 60% <b>+NT$350–720k</b>, 15% caught (NT$1.8M fine + 3-mo suspension). Heat up = worse odds."],
  sidejob:["Speaking Fees","Steady <b>+NT$40–70k</b>, no risk."],
  promote:["Promotion","55/45/35% per step, <b>+NT$12k/15k/18k/mo</b> permanent, max 3. Risk: fail = retry next month."],
  dad:["Ask Dad","61% (decays per ask) he wires <b>NT$600k–1.2M</b>. Risk: fail -NT$100k. Patience resets yearly."],
  crypto:["Crypto YOLO","NT$500k in: 38% <b>NT$1.5M</b>, 22% NT$750k. Risk: 40% zero."],
  carshop:["Supercar Rental","Pay NT$1.2M → <b>+NT$110k/mo</b> (max 2). No risk."],
  subs:["Tip Group","<b>+NT$40–100k</b>, +NT$5k/mo passive (max 3x). No risk."],
  lecture:["Lecture Notes","<b>+NT$60–110k</b>. Risk: 15% reported for unlicensed advice -NT$60k."],
  daytrade:["Leveraged Day Trade","55% win <b>+NT$500k</b>. Risk: 45% lose NT$400k. Needs NT$200k cash margin."],
  branch:["Branch","Pay NT$350k → <b>+NT$45k/mo</b> (max 3). No risk."],
  recipe:["New Flavor","55% hit <b>+NT$440k</b>. Risk: 45% flop -NT$80k."],
  contest:["Night-Market Contest","38% champion <b>+NT$550k</b> (+NT$15k/mo banner once); else NT$20k. 3-mo cooldown."],
  "subs-push":["Sub Push","Steady <b>+NT$130–190k</b>, no risk."],
  sponsor:["Brand Deal","<b>+NT$140–260k</b>. Risk: 15% ad scandal -NT$160k."],
  "onlyfans":["OnlyFans Sprint","Any player at 73%: press once, <b>NT$500k–1.5M/mo</b> auto-continuing passive. Risk: pregnancy/family discovery stops it next month (odds rise with uses, caps 24%/36%)."],
  tender:["Gov Tender","<b>27% win NT$1–1.7M</b>. Risk: 73% lose NT$50k. 1-mo cooldown."],
  gig:["Gig","<b>+NT$80–180k</b>. Risk: 12% sprain -NT$80k."],
  "viral-dance":["Viral Dance","25%: <b>+NT$600k</b>, +NT$20k/mo forever; else NT$10k."],
  date:["Sex with Girlfriend","Dad invests <b>+NT$250–550k</b> or +NT$30k. Risk: pregnancy 10% first time, +5% per use, cap 40% (NT$20k deposit, NT$480k at birth in 10 mo)."],
  sugar:["Sugar Daddy","38% wire <b>+NT$100–240k</b>; 12% he divorces & marries you (dowry +NT$450–900k + NT$25k/mo, sugar locks). Risk: 28% sobers up -NT$80–180k; 22% wife catches you -NT$120–280k."],
  "spouse-date":["Sex with Husband","35% couple livestream <b>+NT$100–200k</b>; 35% tips +NT$40–90k. Risk: 15% fight -NT$50–120k; 15% STI -NT$120–300k."],
};
const CPU_EN = {
  easy:{desc:"Chases news, panic-sells", style:"follows the posts"},
  normal:{desc:"Trades the news, shorts bad news", style:"news-driven"},
  hard:{desc:"EV machine: shorts, best specials", style:"cold-blooded"},
};
/* Untouched default names (玩家 N / Player N, CPU level names) follow
   the toggle; names a player typed are never rewritten. */
function localizeDefaultName(name){
  const m = /^(?:玩家|Player) (\d+)$/.exec(String(name||"").trim());
  if(m) return isEN() ? "Player "+m[1] : "玩家 "+m[1];
  for(const lv of Object.values(CPU_LEVELS))
    if(name===lv.name || name===lv.en) return isEN() ? lv.en : lv.name;
  return name;
}
function setLang(lang){
  /* Harvest names typed so far before re-rendering the setup form,
     so switching language mid-typing never wipes them. */
  if(!$("screen-setup").classList.contains("hidden")) keepNames();
  const ae = document.activeElement;
  const focusId = ae && /^(INPUT|SELECT|TEXTAREA)$/.test(ae.tagName) ? ae.id : null;
  const selStart = focusId && ae.selectionStart, selEnd = focusId && ae.selectionEnd;
  LANG = lang;
  setupNames = setupNames.map(localizeDefaultName);
  if(G) G.players.forEach(pl=>{ pl.name = localizeDefaultName(pl.name); });
  document.body.classList.toggle("lang-en", isEN());
  document.documentElement.lang = isEN() ? "en" : "zh-Hant";
  $("sfxLabel").textContent = L("音效","Sound");
  $("langZhBtn").setAttribute("aria-pressed", !isEN());
  $("langEnBtn").setAttribute("aria-pressed", isEN());
  document.querySelectorAll("option[data-en]").forEach(o=>{
    if(!o.dataset.zh) o.dataset.zh = o.textContent;
    o.textContent = isEN() ? o.dataset.en : o.dataset.zh;
  });
  renderSetup(); renderGallery(); renderTicker();
  if(G){
    if(!$("screen-draw").classList.contains("hidden")) renderDraw();
    else if(!$("screen-game").classList.contains("hidden")) renderGame();
    else if(!$("screen-settle").classList.contains("hidden") && G.settleDisplay)
      renderSettleScreen(G.settleDisplay.moveRows, G.settleDisplay.playerCards);
    else if(!$("screen-win").classList.contains("hidden")) showWin(false);
  }
  /* Overlays sit above the page; the lang bar sits above them, so a
     switch with a confirm/popup/animation open re-renders it too. */
  if(pendingTrade && !$("tradeConfirm").classList.contains("hidden"))
    requestTrade(pendingTrade.side, pendingTrade.amount, {all:pendingTrade.all});
  if(lastTradePopup && !$("tradePopup").classList.contains("hidden"))
    showTradePopup(lastTradePopup, true);
  if(!$("actionAnim").classList.contains("hidden")){
    const cap=$("animCaption"), ttl=$("actionAnimTitle"), who=$("actionAnimWho"),
          skip=$("animSkip"), res=$("animResult");
    if(cap.dataset.zh) cap.textContent = isEN() ? cap.dataset.en : cap.dataset.zh;
    if(ttl.dataset.zh) ttl.textContent = isEN() ? ttl.dataset.en : ttl.dataset.zh;
    if(who.dataset.zh) who.textContent = isEN() ? who.dataset.en : who.dataset.zh;
    if(skip.dataset.zh) skip.innerHTML = isEN() ? skip.dataset.en : skip.dataset.zh;
    if(res._rawHtml) res.innerHTML = animResultHTML(res._rawHtml, res._isCPU);
  }
  const cpuNameEl = $("cpuPlayerName");
  if(cpuNameEl) cpuNameEl.value = localizeDefaultName(cpuNameEl.value);
  if(focusId){
    const el = $(focusId);
    if(el){ el.focus(); try{ el.setSelectionRange(selStart, selEnd); }catch(e){} }
  }
}

/* ================= sound effects (WebAudio synth) =================
   All sounds are synthesized live (no audio files, no copyrighted
   melodies — genre homages only). 1-3s per action/trade, moderate
   volume, mutable from the top bar. CPU actions play too; CPU
   fast-forward shortens them. */
let SFX_ON = true, audioCtx = null, masterGain = null;
function ensureAudio(){
  if(!SFX_ON) return null;
  try{
    if(!audioCtx){
      const AC = window.AudioContext || window.webkitAudioContext;
      if(!AC) return null;
      audioCtx = new AC();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = 0.4; /* moderate volume */
      masterGain.connect(audioCtx.destination);
    }
    if(audioCtx.state==="suspended") audioCtx.resume();
    return audioCtx;
  }catch(e){ return null; }
}
function tone(ctx, t, freq, dur, type, vol, slideTo){
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type || "sine"; o.frequency.setValueAtTime(freq, t);
  if(slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20,slideTo), t+dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol||0.2, t+0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
  o.connect(g); g.connect(masterGain);
  o.start(t); o.stop(t+dur+0.05);
}
function noiseBurst(ctx, t, dur, filterType, freq, vol, slideTo){
  const len = Math.max(1, Math.floor(ctx.sampleRate*dur));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for(let i=0;i<len;i++) d[i] = Math.random()*2-1;
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = filterType||"bandpass";
  f.frequency.setValueAtTime(freq||1000, t);
  if(slideTo) f.frequency.exponentialRampToValueAtTime(Math.max(40,slideTo), t+dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol||0.15, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t+dur);
  src.connect(f); f.connect(g); g.connect(masterGain);
  src.start(t); src.stop(t+dur+0.05);
}
/* sax-ish lead: sawtooth through lowpass with vibrato */
function saxNote(ctx, t, freq, dur, vol){
  const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = "sawtooth"; o.frequency.value = freq;
  const vib = ctx.createOscillator(), vibG = ctx.createGain();
  vib.frequency.value = 5.2; vibG.gain.value = freq*0.012;
  vib.connect(vibG); vibG.connect(o.frequency);
  f.type = "lowpass"; f.frequency.value = 1400; f.Q.value = 2;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol||0.16, t+0.09);
  g.gain.setValueAtTime(vol||0.16, t+dur-0.12);
  g.gain.linearRampToValueAtTime(0, t+dur);
  o.connect(f); f.connect(g); g.connect(masterGain);
  o.start(t); o.stop(t+dur+0.05); vib.start(t); vib.stop(t+dur+0.05);
}
const SFX = {
  /* cha-ching: coins + register ding */
  trade(ctx,t,k){ [1568,2093,2637].forEach((f,i)=>tone(ctx,t+i*0.07*k,f,0.28*k,"triangle",0.22));
    noiseBurst(ctx,t,0.12*k,"highpass",5000,0.10);
    tone(ctx,t+0.24*k,1319,0.5*k,"sine",0.24); tone(ctx,t+0.24*k,2637,0.4*k,"sine",0.10); },
  fail(ctx,t,k){ tone(ctx,t,196,0.35*k,"square",0.10,147); tone(ctx,t+0.18*k,147,0.4*k,"square",0.10,110); },
  /* 90s R&B slow-jam homage: soft pad + sax phrase (original melody) */
  date(ctx,t,k){ [311,392,466].forEach(f=>tone(ctx,t,f,2.6*k,"sine",0.07));
    [[622,0],[587,0.55],[466,1.05],[523,1.6]].forEach(([f,dt])=>saxNote(ctx,t+dt*k,f,0.62*k,0.15)); },
  /* page flips + keyboard */
  study(ctx,t,k){ for(let i=0;i<3;i++) noiseBurst(ctx,t+i*0.32*k,0.22*k,"bandpass",900+i*300,0.16,2400);
    for(let i=0;i<10;i++) noiseBurst(ctx,t+0.15*k+i*0.11*k,0.03,"highpass",3000,0.08); },
  /* 60-second countdown intro feel: ticks + rising sweep + ding */
  course(ctx,t,k){ for(let i=0;i<6;i++) tone(ctx,t+i*0.16*k,1200,0.05,"square",0.10);
    tone(ctx,t+0.9*k,440,0.7*k,"sawtooth",0.10,1760);
    tone(ctx,t+1.6*k,2093,0.6*k,"triangle",0.22); },
  bribe(ctx,t,k){ for(let i=0;i<4;i++) noiseBurst(ctx,t+i*0.14*k,0.1*k,"bandpass",2600,0.13);
    [1319,1760,2093].forEach((f,i)=>tone(ctx,t+0.55*k+i*0.08*k,f,0.3*k,"triangle",0.18)); },
  dad(ctx,t,k){ [1047,1319,1568,1319,1760].forEach((f,i)=>tone(ctx,t+i*0.16*k,f,0.3*k,"sine",0.18)); },
  crypto(ctx,t,k){ noiseBurst(ctx,t,1.1*k,"bandpass",300,0.20,4200);
    tone(ctx,t,220,1.1*k,"sawtooth",0.08,1320);
    noiseBurst(ctx,t+1.15*k,0.7*k,"lowpass",400,0.30,60); },
  chicken(ctx,t,k){ for(let i=0;i<26;i++)
      noiseBurst(ctx,t+Math.random()*1.5*k,0.05,"highpass",3800,0.05+Math.random()*0.07);
    tone(ctx,t+1.55*k,1568,0.35*k,"triangle",0.16); },
  edm(ctx,t,k){ for(let i=0;i<8;i++){ tone(ctx,t+i*0.22*k,120,0.16,"sine",0.30,45);
      if(i%2) noiseBurst(ctx,t+i*0.22*k,0.04,"highpass",7000,0.08); }
    [523,659,784,1047].forEach((f,i)=>tone(ctx,t+i*0.44*k,f,0.3*k,"square",0.07)); },
  hype(ctx,t,k){ noiseBurst(ctx,t,1.4*k,"bandpass",700,0.16,1400);
    [784,988,1175].forEach((f,i)=>tone(ctx,t+0.2*k+i*0.22*k,f,0.4*k,"sawtooth",0.08)); },
  blackletter(ctx,t,k){ for(let i=0;i<9;i++) noiseBurst(ctx,t+i*0.13*k,0.035,"bandpass",1800,0.14);
    tone(ctx,t+0.4*k,73,1.8*k,"sine",0.26,55); tone(ctx,t+0.4*k,110,1.8*k,"triangle",0.12,82); },
  defend(ctx,t,k){ [392,523,659].forEach((f,i)=>tone(ctx,t+i*0.16*k,f,0.55*k,"sawtooth",0.11));
    tone(ctx,t+0.5*k,2093,0.5*k,"triangle",0.14); noiseBurst(ctx,t+0.5*k,0.25*k,"bandpass",3400,0.10); },
  keyboard(ctx,t,k){ for(let i=0;i<16;i++) noiseBurst(ctx,t+i*0.09*k,0.03,"highpass",3200,0.09);
    tone(ctx,t+1.5*k,1319,0.4*k,"triangle",0.16); },
  fanfare(ctx,t,k){ [523,659,784,1047].forEach((f,i)=>tone(ctx,t+i*0.15*k,f,0.6*k,"triangle",0.18)); },
  slot(ctx,t,k){ for(let i=0;i<12;i++) tone(ctx,t+i*0.09*k,880+Math.random()*880,0.08,"square",0.07);
    [1568,2093,2637,3136].forEach((f,i)=>tone(ctx,t+1.1*k+i*0.09*k,f,0.4*k,"triangle",0.18)); },
  bell(ctx,t,k){ tone(ctx,t,1568,1.4*k,"sine",0.18); tone(ctx,t,2093,1.1*k,"sine",0.08); },
  party(ctx,t,k){ [659,784,988,1319,988,1319].forEach((f,i)=>tone(ctx,t+i*0.14*k,f,0.3*k,"square",0.09));
    noiseBurst(ctx,t+0.8*k,0.5*k,"bandpass",1200,0.12); },
  stamp(ctx,t,k){ tone(ctx,t,90,0.3*k,"sine",0.34,50); noiseBurst(ctx,t,0.12*k,"lowpass",600,0.2);
    [1319,1760].forEach((f,i)=>tone(ctx,t+0.35*k+i*0.1*k,f,0.35*k,"triangle",0.16)); },
  scooter(ctx,t,k){ tone(ctx,t,140,1.3*k,"sawtooth",0.07,320); tone(ctx,t+1.35*k,1568,0.3*k,"triangle",0.15); },
};
const ACTION_SFX = {
  overtime:"keyboard", leetcode:"study", jobhop:"fanfare", cert:"study",
  bribe:"bribe", lottery:"slot", sidejob:"scooter", promote:"fanfare",
  dad:"dad", crypto:"crypto", carshop:"fanfare", party:"party",
  hype:"hype", subs:"hype", daytrade:"slot",
  branch:"chicken", recipe:"chicken", contest:"chicken",
  "subs-push":"edm", sponsor:"edm", viral:"edm", onlyfans:"date",
  tender:"stamp", gig:"edm", "viral-dance":"edm",
  date:"date", sugar:"date", "spouse-date":"date", lecture:"hype",
  scratch:"slot", charity:"bell", course:"course",
  defend:"defend", blackletter:"blackletter",
};
function playSfx(kind, fast){
  if(!SFX_ON) return;
  const ctx = ensureAudio(); if(!ctx) return;
  const fn = SFX[kind] || SFX.trade;
  try{ fn(ctx, ctx.currentTime+0.02, fast?0.45:1); }catch(e){}
}
function playActionSfx(actionId, fast){
  const key = String(actionId).split("-")[0]==="blackletter" ? "blackletter"
    : (ACTION_SFX[actionId] || ACTION_SFX[String(actionId).split("-")[0]] || "trade");
  playSfx(key, fast);
}

/* ================= setup screen ================= */
function renderSetup(){
  $("modeMultiBtn").setAttribute("aria-pressed", setupMode==="multi");
  $("modeCpuBtn").setAttribute("aria-pressed", setupMode==="cpu");
  $("multiSetup").classList.toggle("hidden", setupMode!=="multi");
  $("cpuSetup").classList.toggle("hidden", setupMode!=="cpu");
  $("startBtn").innerHTML = setupMode==="cpu"
    ? (cpuRoleMode==="pick"
        ? L("開始對戰（電腦抽角色）","Start vs CPU (CPU Draws)")
        : L("開始對戰（抽角色）","Start vs CPU (Draw)"))
    : L("抽角色開始","Draw &amp; Start");
  $("countRow").innerHTML = [2,3,4,5,6,7,8].map(n =>
    `<button class="count-btn" data-count="${n}" aria-pressed="${n===setupCount}">${n} ${L("人","Players")}</button>`).join("");
  normalizeSetupRolePicks();
  const roleCap = maxPerRole(setupCount);
  $("roleDupNote").innerHTML = setupCount <= 4
    ? L(`${setupCount} 人：<b>角色不重複</b>。`, `${setupCount} players: <b>roles unique</b>.`)
    : L(`${setupCount} 人：可重複（同款最多 2 位），隨機優先抽沒人用的。`, `${setupCount} players: duplicates OK (max 2 each).`);
  const pickCounts = {};
  setupRolePicks.slice(0,setupCount).forEach(rp=>{
    if(rp!=="random") pickCounts[rp] = (pickCounts[rp]||0)+1;
  });
  $("nameGrid").innerHTML = Array.from({length:setupCount},(_,i)=>
    `<div><label for="name${i}">${L(`玩家 ${i+1} 名字`,`Player ${i+1} Name`)}</label>
     <input id="name${i}" maxlength="12" value="${esc(setupNames[i])}">
     <label class="role-label" for="rolePick${i}">${L("角色","Role")}</label>
     <select id="rolePick${i}" data-role-pick="${i}" aria-label="${L(`玩家 ${i+1} 角色選擇`,`Player ${i+1} role`)}">
       <option value="random" ${setupRolePicks[i]==="random"?"selected":""}>${L("隨機抽","Random")}</option>
       ${ROLES.map(r=>{
         const c = pickCounts[r.id]||0;
         const full = c>=roleCap && setupRolePicks[i]!==r.id;
         const tag = !c ? "" : roleCap===1
           ? (setupRolePicks[i]===r.id ? L("（已選）"," (picked)") : L("（已被選）"," (taken)"))
           : L(`（已選 ${c}/2${full?"，已滿":""}）`,` (${c}/2 picked${full?", full":""})`);
         return `<option value="${r.id}" ${setupRolePicks[i]===r.id?"selected":""} ${full?"disabled":""}>${roleName(r)}・${L("起始","Start")} ${startLabel(r)}${tag}</option>`;
       }).join("")}
     </select></div>`).join("");
  document.querySelectorAll("[data-count]").forEach(b=>b.addEventListener("click",()=>{
    keepNames(); setupCount = +b.dataset.count; renderSetup();
  }));
  document.querySelectorAll("[data-role-pick]").forEach(sel=>sel.addEventListener("change",()=>{
    keepNames();
    setupRolePicks[+sel.dataset.rolePick] = sel.value;
    renderSetup();
  }));
  const cpuNameEl = $("cpuPlayerName");
  if(cpuNameEl && document.activeElement!==cpuNameEl) cpuNameEl.value = setupNames[0];
  $("diffRow").innerHTML = Object.entries(CPU_LEVELS).map(([key,lv])=>
    `<button class="diff-btn" data-diff="${key}" aria-pressed="${key===cpuLevel}">
       <span class="d-name">${isEN()?lv.en:lv.name} ${lv.stars}</span>
       <span class="d-desc">${isEN()?(CPU_EN[key]||{}).desc||lv.desc:lv.desc}</span></button>`).join("");
  document.querySelectorAll("[data-diff]").forEach(b=>b.addEventListener("click",()=>{
    keepNames(); cpuLevel = b.dataset.diff; renderSetup();
  }));
  const lv = CPU_LEVELS[cpuLevel];
  $("cpuPreview").innerHTML = `
    <div class="cpu-avatar" aria-hidden="true">AI</div>
    <div>
      <div style="font-weight:900;font-size:1.08rem">${L("對手：","Opponent: ")}${isEN()?lv.en:lv.name} ${lv.stars}</div>
      <div class="dim" style="font-size:.9rem">${isEN()
        ? `${(CPU_EN[cpuLevel]||{}).desc||lv.desc} · ${(CPU_EN[cpuLevel]||{}).style||lv.style}. Role drawn at start; same rules as you.`
        : `${lv.desc}・${lv.style}。角色開局抽，規則跟你相同。`}</div>
    </div>`;
  $("roleModePickBtn").setAttribute("aria-pressed", cpuRoleMode==="pick");
  $("roleModeRandomBtn").setAttribute("aria-pressed", cpuRoleMode==="random");
  $("rolePickGrid").classList.toggle("hidden", cpuRoleMode!=="pick");
  $("rolePickGrid").innerHTML = ROLES.map(r=>
    `<button class="role-pick-btn" data-pick-role="${r.id}" aria-pressed="${cpuPickedRole===r.id}">
       <img src="${r.img}" alt="${roleName(r)}">
       <span><span class="rp-name">${roleName(r)}</span>
       <span class="rp-meta">${L("起始","Start")} ${startLabel(r)}</span></span>
     </button>`).join("");
  document.querySelectorAll("[data-pick-role]").forEach(b=>b.addEventListener("click",()=>{
    keepNames(); cpuPickedRole = b.dataset.pickRole; renderSetup();
  }));
  const picked = roleById(cpuPickedRole);
  $("rolePickNote").innerHTML = cpuRoleMode==="pick"
    ? L(`你選 <b>${picked.name}</b>（起始 ${startLabel(picked)}），電腦抽其他角色。`, `You: <b>${picked.en}</b> (start ${startLabel(picked)}). CPU draws another.`)
    : L(`雙方各抽一個，<b>不重複</b>。`, `Both draw — <b>never duplicates</b>.`);
}
function keepNames(){
  for(let i=0;i<setupCount;i++){ const el=$("name"+i); if(el) setupNames[i]=el.value.trim()||L("玩家 "+(i+1),"Player "+(i+1)); }
  const cpuEl = $("cpuPlayerName");
  if(cpuEl && setupMode==="cpu") setupNames[0] = cpuEl.value.trim() || L("玩家 1","Player 1");
}
function roleCardHTML(r){
  const en = ROLE_EN[r.id] || {};
  return `<div class="role-card">
    <div class="role-head">
      <div class="role-badge"><img src="${r.img}" alt="${roleName(r)}"></div>
      <div><div class="role-name">${roleName(r)}</div><div class="role-tag">${isEN()?(en.tag||r.tag):r.tag}</div></div>
    </div>
    <div class="role-stats">${(isEN()?(en.stats||r.stats):r.stats).map(s=>`<span class="chip">${s}</span>`).join("")}</div>
    <p>${isEN()?(en.desc||r.desc):r.desc}</p>
    <p class="specials">${L("特殊行動：","Special: ")}<b>${isEN()?(en.specials||r.specials):r.specials}</b></p>
  </div>`;
}
/* 角色介紹：一次只顯示一個，左右箭頭（或圓點）切換，循環播放 */
let roleGalleryIdx = 0, roleGalleryDir = 0;
function stepRoleGallery(dir){
  roleGalleryIdx = (roleGalleryIdx + dir + ROLES.length) % ROLES.length;
  roleGalleryDir = dir;
  renderGallery();
}
function renderGallery(){
  roleGalleryIdx = ((roleGalleryIdx % ROLES.length) + ROLES.length) % ROLES.length;
  const stage = $("roleGallery");
  stage.className = "role-stage" + (roleGalleryDir>0 ? " slide-r" : roleGalleryDir<0 ? " slide-l" : "");
  stage.innerHTML = roleCardHTML(ROLES[roleGalleryIdx]);
  roleGalleryDir = 0;
  $("rolePrevBtn").setAttribute("aria-label", L("上一個角色","Previous role"));
  $("roleNextBtn").setAttribute("aria-label", L("下一個角色","Next role"));
  $("roleDots").innerHTML = ROLES.map((r,i)=>
    `<button class="role-dot" data-role-dot="${i}" aria-current="${i===roleGalleryIdx}"
       aria-label="${roleName(r)}"></button>`).join("")
    + `<span class="role-count">${roleGalleryIdx+1} / ${ROLES.length}</span>`;
  document.querySelectorAll("[data-role-dot]").forEach(b=>b.addEventListener("click",()=>{
    const i = +b.dataset.roleDot;
    if(i === roleGalleryIdx) return;
    roleGalleryDir = i > roleGalleryIdx ? 1 : -1;
    roleGalleryIdx = i;
    renderGallery();
  }));
  $("stockPreview").innerHTML = STOCKS.map(s=>
    `<div><div class="code">${s.code}・${sectorName(s)}</div>
     <div class="nm">${stockName(s)}</div>
     <div class="sec">${L("震幅","Volatility")} ${"★".repeat(s.stars)}${"☆".repeat(5-s.stars)}・${
       s.code==="2330" ? L("前期 -8%～+14%，後期 -24%～+38%","Early -8% to +14%, late -24% to +38%")
       : s.sector==="etf" ? L("股價 ±6%＋每月配息（上限 40 萬）","Price ±6% + monthly dividend (cap NT$400k)")
       : L(`單月 ${s.min}～${s.max}%`,`Monthly ${s.min}–${s.max}%`)}${s.float?L(`・籌碼池約 ${s.float.toLocaleString("zh-TW")} 萬`,` · Chip pool ~${fmtEn(s.float*W)}`):L("・ETF 無籌碼衝擊"," · ETF, no impact")}<br>${stockNote(s)}</div></div>`).join("");
}
function renderTicker(){
  const items = G ? G.stocks : STOCKS;
  const html = items.map(s=>{
    const m = s.lastMove||0, cls = m>0?"color:#ff8a80":(m<0?"color:#5eead4":"color:#93a5b5");
    return `<span>${s.code} ${stockName(s)} <b>${s.price.toFixed(s.price<100?1:0)}</b> <b style="${cls}">${s.lastMove!=null?pct(m):"—"}</b></span>`;
  }).join("");
  $("tickerTrack").innerHTML = html + html;
}

function fxChipsHTML(fx, cls){
  return Object.entries(fx).map(([sec,v])=>
    `<span class="${cls} ${v>0?"good":"bad"}">${isEN()?(SECTOR_EN[sec]||SECTOR_NAME[sec]):SECTOR_NAME[sec]} ${v>0?L("▲ 利多","▲ Bullish"):L("▼ 利空","▼ Bearish")}</span>`
  ).join(" ") || `<span class="${cls} flat">${L("無方向，看趨勢","No direction")}</span>`;
}
/* ================= draw roles ================= */
function startDraw(){
  keepNames();
  let players;
  if(setupMode==="cpu"){
    const human = newPlayer(setupNames[0]||L("玩家 1","Player 1"), 0);
    if(cpuRoleMode==="pick"){ human.roleId = cpuPickedRole; human.rolePicked = true; }
    const cpu = newPlayer(isEN()?CPU_LEVELS[cpuLevel].en:CPU_LEVELS[cpuLevel].name, 1);
    cpu.isCPU = true; /* CPU opponent role is always drawn at random */
    players = [human, cpu];
  } else {
    players = setupNames.slice(0,setupCount).map((n,i)=>{
      const pl = newPlayer(n,i);
      if(setupRolePicks[i] && setupRolePicks[i]!=="random"){
        pl.roleId = setupRolePicks[i]; pl.rolePicked = true;
      }
      return pl;
    });
  }
  /* Defensive: enforce the duplicate cap even if setup state went stale. */
  const cap0 = maxPerRole(players.length), held = {};
  players.forEach(pl=>{
    if(!pl.roleId) return;
    held[pl.roleId] = (held[pl.roleId]||0)+1;
    if(held[pl.roleId] > cap0){ pl.roleId = null; pl.rolePicked = false; }
  });
  const allPicked = players.every(pl=>pl.roleId);
  G = { players, mode:setupMode, cpuLevel, cpuRoleMode,
        goal:+$("goalSel").value, etfRate:+$("etfSel").value, margin:$("marginSel").value==="1",
        month:1, stocks:openingStocks(), news:null, newsTrue:true, moves:{}, turnIdx:0,
        log:[], selectedCode:"2330", amt:50*W, tab:"news", confirmAction:null,
        drawIdx:0, drawState: allPicked ? "done" : (players[0].roleId ? "revealed" : "ready"),
        drawGeneration:++genCounter, cpuGeneration:++genCounter, cpuRunning:false,
        cpuFast:false, cpuStatus:[], cpuWake:null,
        usedClassic:{}, pendingNews:null,
        newsStats:{trueCount:0,total:0}, newsCounted:false, marketTrend:0,
        marketMove:0, marketLastMove:null, restMove:0, restLastMove:null,
        tsmcWeight:0.5, tsmcLastMove:null, order:players.map((_,i)=>i),
        lastNewsTitle:"", winner:null };
  showScreen("screen-draw");
  renderTicker(); /* ticker already shows this game's opening market */
  renderDraw();
}
/* Role duplicates: <=4 players (incl. CPU) all unique; 5+ may repeat
   up to 2 per role, but random draws prefer unused roles first, so a
   duplicate only happens via manual picks or when every role is taken
   (the 8th player). */
function roleCounts(){
  const counts = {};
  G.players.forEach(pl=>{ if(pl.roleId) counts[pl.roleId]=(counts[pl.roleId]||0)+1; });
  return counts;
}
function availableRoles(){
  const counts = roleCounts();
  const unused = ROLES.filter(r=>!counts[r.id]);
  if(unused.length) return unused; /*盡量不要重複*/
  const cap = maxPerRole(G.players.length);
  const avail = ROLES.filter(r=>(counts[r.id]||0)<cap);
  return avail.length ? avail : ROLES; /* never empty in practice */
}
function renderDraw(){
  const i = G.drawIdx, p = G.players[i];
  const drawStage = G.drawState==="done" ? L("抽籤完成","Draw complete")
    : G.drawState==="revealed" ? L("已抽出","Drawn")
    : L("抽籤中……","The wheel of fate turns…");
  $("drawNote").textContent = G.players.length <= 4
    ? drawStage + L("（四人以內角色全不重複，已選／已抽到的角色自動避開）",
        " (all roles unique at 4 players or fewer)")
    : drawStage + L("（五人以上才可能重複，隨機優先抽還沒人用的角色，同一角色最多 2 位）",
        " (duplicates only at 5+, max 2 per role)");
  $("drawProgress").textContent = G.mode==="cpu"
    ? (G.drawState==="done" ? L("角色揭曉，你先手","Roles revealed — you first")
        : L(`第 ${i+1} / 2 位${p.isCPU?"（電腦自動抽籤）":"（你抽籤）"}`,
            `${i+1} / 2 ${p.isCPU?"(CPU draws)":"(your draw)"}`))
    : L(`第 ${i+1} / ${G.players.length} 位`,`Player ${i+1} / ${G.players.length}`);
  if(G.drawState==="done"){
    $("drawWho").textContent = G.mode==="cpu" ? L("雙方角色揭曉","Roles Revealed") : L("全員角色揭曉","All Roles Revealed");
    $("drawSlot").textContent = "開";
    $("drawSlot").style.background = "#d92d20";
    $("drawResult").innerHTML =
      `<p class="dim" style="margin:0 0 10px">${L("開盤價隨機生成；經典事件之後才可能出現，也可能整局都沒有。",
        "Random opening prices; classics may appear later — or never.")}</p>`
      + G.players.map(pl=>{
      const r=roleById(pl.roleId);
      return `<div class="move-row"><span class="nm"><span class="dot" style="background:${pl.color};display:inline-grid;vertical-align:-6px;margin-right:6px">${r.char}</span>${esc(pl.name)}${pl.isCPU?` <span class="chip">${L("電腦 CPU","CPU")}</span>`:""}</span><span>${roleName(r)}・${L("起始","Start")} ${startLabel(r,G.goal)}</span></div>`;
    }).join("");
    $("drawBtn").disabled = false;
    $("drawBtn").textContent = G.mode==="cpu" ? L("開始對戰（你先手）","Start (you first)") : L("開始遊戲","Start Game");
    $("drawAllBtn").classList.add("hidden");
    return;
  }
  $("drawWho").innerHTML = p.isCPU
    ? L(`電腦 <span style="color:${p.color}">${esc(p.name)}</span> 抽籤中……`,
        `CPU <span style="color:${p.color}">${esc(p.name)}</span> drawing…`)
    : (p.rolePicked
        ? L(`<span style="color:${p.color}">${esc(p.name)}</span> 自己選的角色`,
            `<span style="color:${p.color}">${esc(p.name)}</span>'s picked role`)
        : L(`輪到 <span style="color:${p.color}">${esc(p.name)}</span> 抽籤`,
            `<span style="color:${p.color}">${esc(p.name)}</span>, draw your role`));
  const undrawn = G.players.filter(pl=>!pl.roleId).length;
  /* With one (or zero) players left there is no "rest" to randomize —
     hide the button instead of leaving a dead/misleading control. */
  $("drawAllBtn").classList.toggle("hidden", G.mode==="cpu" || undrawn<=1);
  $("drawAllBtn").disabled = false;
  $("drawAllBtn").innerHTML = G.players.some(pl=>pl.rolePicked)
    ? L("其餘隨機（不能反悔）","Randomize Rest (no take-backs)")
    : L("全部隨機（不能反悔）","Randomize All (no take-backs)");
  if(G.drawState==="ready"){
    $("drawSlot").textContent = "？"; $("drawSlot").style.background = "#33475c";
    $("drawResult").innerHTML = "";
    $("drawBtn").disabled = !!p.isCPU;
    $("drawBtn").textContent = p.isCPU ? L("電腦抽籤中…","CPU Drawing…") : L("抽籤","Draw");
  } else if(G.drawState==="revealed"){
    const r = roleById(p.roleId);
    $("drawSlot").innerHTML = `<img src="${r.img}" alt="${r.name}仿真人頭像">`;
    $("drawSlot").style.background = "#fff";
    $("drawResult").innerHTML = roleCardHTML(r);
    $("drawBtn").disabled = !!p.isCPU;
    $("drawBtn").textContent = p.isCPU
      ? L("電腦抽好了，準備開戰…","CPU drew — get ready…")
      : (i === G.players.length-1
          ? (G.mode==="cpu" ? L("看雙方陣容","See Matchup") : L("看全員陣容","See All Roles"))
          : (G.players[i+1].isCPU ? L("已選定，換電腦抽籤","Next: CPU Draws")
             : (G.players[i+1].roleId ? L("下一位（已選角色）","Next Player") : L("下一位抽籤","Next Player Draws"))));
  }
  /* CPU draws itself, then advances to the matchup screen */
  if(p.isCPU && (G.drawState==="ready" || G.drawState==="revealed")){
    const generation = G.drawGeneration, stateAt = G.drawState, idxAt = G.drawIdx;
    clearTimeout(G.cpuDrawTimer);
    G.cpuDrawTimer = setTimeout(()=>{
      if(!G || G.drawGeneration!==generation || G.drawState!==stateAt || G.drawIdx!==idxAt) return;
      if($("screen-draw").classList.contains("hidden")) return;
      doDraw();
    }, stateAt==="ready" ? 850 : 1700);
  }
}
function doDraw(){
  if(G.drawState==="done"){ initGame(); return; }
  if(G.drawState==="revealed"){
    G.drawIdx++;
    G.drawState = G.drawIdx >= G.players.length ? "done"
      : (G.players[G.drawIdx].roleId ? "revealed" : "ready");
    renderDraw(); return;
  }
  if(G.drawState!=="ready") return;
  G.drawState = "spinning";
  $("drawBtn").disabled = true; $("drawAllBtn").disabled = true;
  const slot = $("drawSlot"); slot.classList.add("spin");
  const generation = G.drawGeneration, idxAt = G.drawIdx;
  const pool = availableRoles(); /* taken roles excluded (<=4) / unused preferred (5+) */
  const iv = setInterval(()=>{
    if(!G || G.drawGeneration!==generation){ clearInterval(iv); return; }
    const r = pick(pool); slot.textContent = r.char; slot.style.background = r.color;
  }, 75);
  setTimeout(()=>{
    clearInterval(iv); slot.classList.remove("spin");
    if(!G || G.drawGeneration!==generation) return; /* exited to main menu mid-spin */
    G.players[idxAt].roleId = pick(availableRoles()).id;
    G.drawState = "revealed";
    $("drawBtn").disabled = false; $("drawAllBtn").disabled = false;
    renderDraw();
  }, 950);
}
function drawAll(){
  G.drawGeneration++; clearTimeout(G.cpuDrawTimer);
  G.players.forEach(p=>{ if(!p.roleId) p.roleId = pick(availableRoles()).id; });
  G.drawState = "done"; renderDraw();
}
/* Leave the draw stage and go back to the setup (main menu) screen.
   Bump the generation counters and clear timers so a spin animation or the CPU's
   auto-draw scheduled before exiting cannot fire afterwards and
   mutate this (or the next) game's state; also re-enable the draw
   buttons, which the spin disables, so the next draw is not stuck.
   Setup inputs (names, mode, settings, role picks) stay as they were. */
function exitDrawToSetup(){
  if(G){ G.drawGeneration++; G.cpuGeneration++; clearTimeout(G.cpuDrawTimer); }
  $("drawSlot").classList.remove("spin");
  $("drawBtn").disabled = false;
  $("drawAllBtn").disabled = false;
  showScreen("screen-setup");
}

/* ================= game init & month generation ================= */
const roundPrice = v => v<100 ? Math.round(v*10)/10 : Math.round(v);
/* Opening market for this game: no classic event is replayed at the
   open. Prices are randomized in three layers — a whole-market
   factor, a per-sector factor, and per-stock jitter — and a 7-month
   pre-game history trending toward each opening level is generated,
   so opening prices, sparklines, and last-month moves differ every
   game and last game's entry prices cannot be copied. */
/* Trend continuation (momentum): each stock carries a trend strength
   (in %-points) that is an exponentially-weighted average of its past
   monthly moves — last month weighs most, older months decay. The
   monthly move generator adds a fraction of it, so a stock that just
   surged tends to keep rising and one that just crashed tends to keep
   falling, instead of every month being an independent coin flip.
   Strong news (and price-target classics) can still reverse it. The
   whole market likewise carries a shared marketTrend. */
const NEWS_TRUE_P = 0.75;       /* headline direction comes true */
const NEWS_REVERSE_FACTOR = 0.8;/* reversed headlines push 0.8x the other way */
function trendOf(s){ return s.trend||0; }
function updateTrend(s, mv){
  s.trend = clamp(trendOf(s)*0.55 + mv*0.45, -20, 20);
}
function streakOf(s){
  let n=0, sign=0;
  for(let i=s.history.length-1;i>0;i--){
    const d = s.history[i]-s.history[i-1];
    if(d===0) break;
    const sg = d>0?1:-1;
    if(sign===0) sign=sg;
    if(sg!==sign) break;
    n++;
  }
  return {n, sign};
}
function trendBadgeHTML(s){
  const t = trendOf(s), st = streakOf(s);
  /* Opening history is pre-generated, so an early streak partly
     predates the game — say so instead of implying it was played. */
  const preGame = G && st.n > Math.max(0, G.month-1);
  const streak = st.n>=2 ? L(`${st.sign>0?"連漲":"連跌"}${st.n}月${preGame?"（含開局前走勢）":""}・`,
                             `${st.n}mo ${st.sign>0?"up":"down"} streak${preGame?" (incl. pre-game)":""} · `) : "";
  if(t>=4)  return `<span class="trend-badge up">${L("趨勢","Trend")} ▲ ${streak}${L("偏多","bullish")} ${pct(Math.round(t))}</span>`;
  if(t<=-4) return `<span class="trend-badge down">${L("趨勢","Trend")} ▼ ${streak}${L("偏空","bearish")} ${pct(Math.round(t))}</span>`;
  return `<span class="trend-badge">${L("趨勢","Trend")} ◆ ${streak}${L("方向不明","unclear")}</span>`;
}
function openingStocks(){
  const marketMul = Math.exp(rand(-0.20,0.20));
  const sectorMul = {};
  for(const s of STOCKS)
    if(!(s.sector in sectorMul)) sectorMul[s.sector] = Math.exp(rand(-0.38,0.38));
  return STOCKS.map(s=>{
    let mul = marketMul * sectorMul[s.sector];
    if(s.sector==="etf") mul = 1 + (mul-1)*0.25; /* ETF opens near par */
    const jitter = s.sector==="etf" ? rand(0.96,1.04) : rand(0.90,1.11);
    const price = roundPrice(Math.max(5, s.price*mul*jitter));
    const drift = clamp(Math.log(Math.max(0.2,mul))/7*100, -8, 8); /* %/month into the open */
    /* Pre-game history is autocorrelated too (each step keeps 55% of
       the previous step's deviation), so opening sparklines show
       readable trends instead of white noise, and the opening trend
       strength matches the chart players see. */
    let prevStep = drift;
    const steps = Array.from({length:7},()=>{
      const step = clamp(drift + 0.55*(prevStep-drift) + rand(-s.vol,s.vol)*0.22, -45, 45);
      prevStep = step;
      return step;
    });
    const history = [price];
    for(let i=steps.length-1;i>=0;i--)
      history.unshift(roundPrice(Math.max(1, history[0]/(1+steps[i]/100))));
    const lastMove = Math.round((price/history[history.length-2]-1)*1000)/10;
    let trend = 0;
    for(const step of steps) trend = clamp(trend*0.55 + step*0.45, -20, 20);
    return {...s, price, history, lastMove, trend,
      floatShares: s.float ? s.float*W/price : Infinity,
      monthStartPrice: price, firstBuyPrice:null, firstSellPrice:null,
      maxBuyPrice:null, minSellPrice:null};
  });
}
function initGame(){
  if(!G.stocks) G.stocks = openingStocks();
  G.month = 1; G.lastNewsTitle = ""; G.winner = null;
  G.privacyMaskTag = null; G.privacyStage = null; /* 新局股神回合重新跳迴避遮罩 */
  G.usedClassic = {}; G.pendingNews = null;
  G.newsStats = {trueCount:0,total:0}; G.newsCounted = false; G.marketTrend = 0;
  G.marketMove = 0; G.marketLastMove = null; G.restMove = 0; G.restLastMove = null;
  G.tsmcWeight = 0.5; G.tsmcLastMove = null;
  G.order = G.players.map((_,i)=>i);
  G.players.forEach(p=>{
    const r = roleById(p.roleId);
    /* Per-mode balance (2026-12-22 sims, 2,000 4P games/mode): the
       rich kid's NT$3M start is 25% of the NT$12M goal and won ~31%
       there, so the short game starts him at NT$2.75M; the NT$20M
       long game keeps NT$3M (~25% win rate). */
    const startCash = (p.roleId==="rich" && G.goal<=1200*W) ? 275*W : r.start;
    Object.assign(p, {cash:startCash, holdings:{}, shorts:{}, buys:0, sells:0, traded:false,
      specialUsed:false, specialResult:null, done:false, salaryUp:0, shopIncome:0, heat:0,
      suspended:0, dadAsks:0, branches:0, stores:0, jobHops:0, courses:0,
      luck:0, babies:0, pending:[], intel:null, tenderCd:0, contestCd:0, contestChamp:false, blackCd:0, defendCd:0, blackHit:null,
      career:"tw", foreignMonths:0, leetcodeCd:0, twBaseSalary:0, leetcodeTries:0,
      onlyfansBanned:false, onlyfansUses:0, onlyfansActive:false, onlyfansResumeMonth:0, dateUses:0, lastSexMonth:null, married:false, spouseAllowance:0, civilPromotions:0, talismanMonth:0, expoShieldUntil:0, corruptThisMonth:false,
      stats:{trades:0, specials:0, corrupt:0, shorts:0}});
  });
  startMonth();
  showScreen("screen-game");
}
const TSMC_DRIFT = 3.5;  /* early-TSMC monthly drift base (was 5 before it carried the index) */
const REST_DRAG = 1.0;   /* non-TSMC index drag (%-points/month): the rest of the market lags the mountain */
function genMoves(){
  const fx = G.news.fx, moves = {};
  /* Shared market drift carries month to month instead of being
     re-rolled from scratch: bull/bear months tend to come in runs. */
  const marketBase = clamp((G.marketTrend||0)*0.4 + rand(-6,6), -12, 12);
  G.marketBase = marketBase;
  /* The index （大盤） is built from TSMC: TSMC carries a 40-60%
     weight (starts at 50%, drifts with its relative performance,
     see settleMonth), the rest of the market carries the remainder.
     Rest-of-market move = shared drift + the headline's whole-market
     push (75% true / 25% reversed at 0.8x) minus a small drag —
     in Taiwan the mountain outruns everything else. The index is
     display only (no tradable 2x ETF): it is shown in the header
     and at settlement so players can read the market, capped at
     ±25%/month. Individual stocks add sector push, trend and
     idiosyncratic roll on top, swinging 17-51%. */
  const marketFx = G.newsTrue ? (fx.market||0) : -(fx.market||0)*NEWS_REVERSE_FACTOR;
  G.restMove = Math.round(clamp(marketBase + marketFx - REST_DRAG, -25, 25)*10)/10;
  for(const s of G.stocks){
    let tilt = (fx[s.sector]||0) + (fx.market||0);
    if(!G.newsTrue) tilt = -tilt*NEWS_REVERSE_FACTOR;
    const mom = trendOf(s); /* trend continuation, %-points */
    let raw;
    if(s.code==="2330" && G.month<=12){
      /* TSMC early/mid: stable growth, muted news impact, gentle trend.
         Drift base lowered 5 -> 3.5 now that TSMC carries 40-60% of
         the index display. */
      raw = clamp(TSMC_DRIFT + tilt*0.22 + mom*0.18 + rand(-5,6), -8, 14);
    } else if(s.sector==="etf"){
      raw = clamp(1 + marketBase*0.3 + tilt*s.sens + mom*0.2 + rand(-2.5,2.5), -6, 6);
    } else {
      /* News tilt + about a third of the stock's trend strength +
         a smaller idiosyncratic roll than before (0.50 vs 0.62 of
         the old vol, and vol itself is scaled down with the swing
         bands): direction is now substantially explained by last
         month's trend and this month's headline instead of a fresh
         coin flip. Simulations: same-sign continuation ~68% of
         months (vs ~55% for independent rolls) — readable, not a
         lock; strong headlines still reverse trends. */
      raw = marketBase + tilt*s.sens + mom*0.32 + rand(-s.vol, s.vol)*0.50;
      if(Math.abs(raw) < s.min){
        const sign = raw===0 ? (Math.random()<0.5?-1:1) : Math.sign(raw);
        raw = sign * rand(s.min, s.min+8);
      }
      raw = clamp(raw, -s.max, s.max);
      if(s.code==="2330") raw = clamp(raw, -24, 38); /* late TSMC: falls less than Yageo */
    }
    moves[s.code] = Math.round(raw*10)/10;
  }
  /* Price-target classics (Yageo 1,200 / back to 300, TSMC 2,800):
     the named stock moves toward the headline price, jittered a
     little and still capped by its monthly band (Yageo ±60%, TSMC
     +60% up but only -28% on a reversal — it falls less than
     Yageo). This overrides TSMC's early stable-growth band for
     that one month: the mountain-top month breaks the rhythm. */
  if(G.news.target){
    const t = G.news.target, s = G.stocks.find(x=>x.code===t.code);
    const planned = clamp((t.price/s.price-1)*100 + rand(-5,5), t.min, t.max);
    moves[t.code] = Math.round((G.newsTrue
      ? planned
      : clamp(-planned*NEWS_REVERSE_FACTOR, -t.revCap, t.revCap))*10)/10;
  }
  /* Index display = TSMC (40-60% weight) + rest of market. */
  const w = G.tsmcWeight || 0.5;
  G.marketMove = Math.round(clamp(w*moves["2330"] + (1-w)*G.restMove, -25, 25)*10)/10;
  return moves;
}
function startMonth(){
  /* All events are just news in one weighted pool. Classic events
     join the pool from month 2 (never as the opening headline) with
     a small weight each, at most once per game — so a classic may
     surface mid-game, or not at all this game. The one scheduled
     exception is the Yageo arc's second half: a true surge to
     1,200 queues the crash-back-to-300 headline for next month. */
  let news = G.pendingNews;
  G.pendingNews = null;
  if(!news){
    const pool = NEWS.filter(n => (!n.minMonth || G.month>=n.minMonth) && n.t!==G.lastNewsTitle)
      .concat(G.month>=2
        ? CLASSIC_EVENTS.filter(n => !G.usedClassic[n.id] && n.t!==G.lastNewsTitle)
        : []);
    let total = pool.reduce((a,n)=>a+n.w,0), roll = Math.random()*total;
    news = pool[0];
    for(const n of pool){ roll -= n.w; if(roll<=0){ news=n; break; } }
  }
  G.news = news; G.lastNewsTitle = news.t;
  if(news.classic) G.usedClassic[news.id] = true;
  G.newsTrue = Math.random() < NEWS_TRUE_P;
  G.newsCounted = false;
  /* Queue the arc's second half only if the surge actually happens;
     players learn that at settlement, not from this scheduling. */
  if(news.followUp && G.newsTrue) G.pendingNews = news.followUp;
  G.moves = genMoves();
  /* Snake / catch-up order: month 1 is seat order; from month 2 the
     lagging player moves first (net worth ascending, ties keep the
     reverse of last month's order), so the leader — who also pays
     chip-pool impact prices after everyone else has pushed them —
     cannot compound a first-mover advantage every month. */
  if(G.mode==="online"){
    /* Simultaneous turns: no snake order online — everyone acts at
       once on their own device; chip-pool impact follows the order
       actions reach the server. */
    G.order = G.players.map((_,i)=>i);
  } else if(G.month===1 || !G.order || G.order.length!==G.players.length){
    G.order = G.players.map((_,i)=>i);
  } else {
    const prevPos = {}; G.order.forEach((pi,pos)=>{ prevPos[pi]=pos; });
    G.order = G.players.map((_,i)=>i).sort((a,b)=>
      (netWorth(G.players[a])-netWorth(G.players[b])) || (prevPos[b]-prevPos[a]));
  }
  for(const s of G.stocks){
    s.monthStartPrice = s.price;
    s.firstBuyPrice = null; s.firstSellPrice = null;
    s.maxBuyPrice = null; s.minSellPrice = null;
  }
  G.turnIdx = 0; G.tab = "news"; G.confirmAction = null; G.confirmDoneUntil = 0;
  G.interact = null; G.interactDrawShown = false;
  G.onlyfansReveals = []; G.onlyfansRevealShownMonth = 0;
  G.amt = 50*W; /* custom amount resets monthly — no stale all-in */
  G.log = [];
  G.players.forEach(p=>{
    p.buys=0; p.sells=0; p.traded=false; p.specialUsed=false; p.specialResult=null; p.done=false;
    p.intel=null; p.corruptThisMonth=false;
    if(p.tenderCd>0) p.tenderCd--; /* government-tender cooldown ticks each new month */
    if(p.contestCd>0) p.contestCd--; /* night-market contest cooldown ticks each new month */
    if(p.leetcodeCd>0) p.leetcodeCd--; /* foreign-interview freeze ticks each new month */
    if(p.blackCd>0) p.blackCd--;   /* black-letter cooldown */
    if(p.defendCd>0) p.defendCd--; /* defend cooldown */
  });
  /* Asset baseline for the panel's vs-last-month readout, and the
     net-worth history behind the settlement trend chart. */
  G.players.forEach(p=>{
    p.monthStart = {cash:p.cash, hold:holdingsValue(p),
      short:shortsValue(p), nw:netWorth(p)};
  });
  if(!Array.isArray(G.history) || G.month===1)
    G.history = [{month:0, values:G.players.map(p=>Math.round(netWorth(p)))}];
  const enName = n => String(n).replace(/^玩家 (\d+)$/, "Player $1")
    .replace("韭菜電腦","Rookie CPU").replace("散戶 AI","Retail AI").replace("主力 AI","Pro CPU");
  logMsg(bi(`<b>第 ${G.month} 個月</b>新聞發布：${esc(news.t)}`,
            `<b>Month ${G.month} headline</b>: ${esc(news.en || news.t)}`));
  if(G.mode==="online"){
    /* Freeze the guru's public financials for the month (trade
       secrecy) and reset the live feed; the server stamps the
       2-minute month deadline when this state is published. */
    G.guruFrozen = G.players.map((x,gi)=>x.roleId==="guru" ? {seat:gi, cash:x.cash,
      holdings:JSON.parse(JSON.stringify(x.holdings||{})),
      shorts:JSON.parse(JSON.stringify(x.shorts||{}))} : null).filter(Boolean);
    G.onlineEvents = [];
    G.monthDeadline = null;
    G.pendingSettle = false;
    G.tradeMsg = ""; G.tradeMsgSeat = null;
    logMsg(bi(`<b>同時行動開始</b>：全員同時在自己的裝置操作，限時 <b>2 分鐘</b>；大家的交易與特殊行動排隊依序播放、每個 3 秒（少年股神的交易保密、特殊行動公開）。全員完成（按完成不能反悔；特殊行動執行後自動完成）或時間到後，最後一個操作播完就結算，逾時未完成自動買入高股息 ETF（現金 10%）。`,
              `<b>Simultaneous turns</b>: everyone acts at once on their own device, <b>2 minutes</b> on the clock. Everyone's trades and specials queue and play one at a time, 3 seconds each (guru trades secret, specials public). When everyone is done (Done cannot be undone; a special auto-completes the month) or time runs out, settlement follows after the last queued action; unfinished players auto-buy the dividend ETF (10% cash).`));
  } else logMsg(bi(`<b>本月行動順序</b>（${G.month===1?"座位順序，下月起落後者優先":"落後者優先・蛇形輪換"}）：${
    G.order.map(pi=>esc(G.players[pi].name)).join(" → ")}`,
    `<b>Turn order</b> (${G.month===1?"seat order; lagging player first from next month":"lagging player first, snake rotation"}): ${
    G.order.map(pi=>esc(enName(G.players[pi].name))).join(" → ")}`));
  if(G.month===1){
    logMsg(bi(`<b>開盤價隨機生成</b>；經典事件之後才可能出現。`,
              `<b>Random opening prices</b>; classic events may appear later.`));
    logMsg(bi(`<b>大盤指數</b>：台積電佔 40～60%＋其他股，結算與上方顯示大盤漲跌（純顯示，不能買）。`,
              `<b>Index</b>: TSMC 40–60% + others; shown in the header and at settlement (display only, not tradable).`));
    logMsg(bi(`<b>籌碼池</b>：大買推價、大賣砸盤（單筆 ≤6%、同月 ≤10%）。`,
              `<b>Chip pool</b>: big buys push price up, big sells smash it (≤6%/trade, ≤10%/mo).`));
    logMsg(bi(`<b>特殊行動</b>：每角色 4 個（2 低風險＋1 高風險＋1 做愛），卡片標風險與機率。`,
              `<b>Specials</b>: 4 per role (2 low-risk + 1 high-risk + 1 sex); cards show the risk odds.`));
  }
  else if(news.classic)
    logMsg(bi(`<b>經典事件【${news.year} ${news.name}】</b>出現，75% 成真、25% 反轉。`
      + (news.followUp ? `衝高成真，下月接「崩回 300」。` : ""),
      `<b>Classic event [${news.year}]</b> appears — 75% true, 25% reversed.`
      + (news.followUp ? ` If the surge comes true, next month crashes back to 300.` : "")));
  if(G.month===13) logMsg(bi(`<b>後期市場</b>：台積電波動放大！`,
                             `<b>Late market</b>: TSMC swings get bigger!`));
  const sprintLeader = [...G.players].sort((a,b)=>netWorth(b)-netWorth(a))[0];
  /* lagging-first order can put the CPU first in 1v1 */
  if(cur() && cur().isCPU && G.mode!=="online") setTimeout(()=>{ if(G && cur() && cur().isCPU) cpuTakeTurn(); }, 60);
  if(sprintLeader && netWorth(sprintLeader) >= G.goal*SPRINT_RATIO)
    logMsg(bi(`<b>決勝圈！</b>${esc(sprintLeader.name)} 已達目標 73%（${fmtZh(netWorth(sprintLeader))}）！`
      + (G.players.some(x=>onlyfansUnlocked(x))
          ? `抖奶直播主解鎖 OnlyFans 衝刺（按一次開拍，之後自動續拍被動入帳 50～150 萬/月，懷孕或被家人發現下個月起停拍）。` : ""),
      `<b>Finals circle!</b> ${esc(enName(sprintLeader.name))} reached 73% of the goal (${fmtEn(netWorth(sprintLeader))})!`
      + (G.players.some(x=>onlyfansUnlocked(x))
          ? ` Busty Streamer unlocks the OnlyFans sprint (press once, then NT$500k–1.5M/mo auto-continue passive income; pregnancy or family discovery stops it from next month).` : "")));
  renderGame();
  if(G.mode==="online" && window.__onlineAfterMonth) window.__onlineAfterMonth();
}
function monthLabel(){
  const y = Math.floor((G.month-1)/12)+1, m = (G.month-1)%12+1;
  return isEN() ? `Month ${G.month}` : `第 ${G.month} 個月`;
}

/* ================= rendering: game ================= */
/* Past-3-months trend from monthly closes: last 4 history points =
   last 3 monthly moves + cumulative. The opening history is
   pre-generated (7 steps trending into the open), so month 1 already
   shows a full 3 months; each settlement appends that month's close,
   so the window rolls forward. Intra-month chip impact is not in
   history until settlement — this is completed months only. */
function past3Moves(s){
  const pts = (s.history||[]).slice(-4);
  const moves = [];
  for(let i=1;i<pts.length;i++)
    moves.push(Math.round((pts[i]/pts[i-1]-1)*1000)/10);
  const cum = pts.length>1 ? Math.round((pts[pts.length-1]/pts[0]-1)*1000)/10 : 0;
  return {pts, moves, cum};
}
function past3SparkSVG(s, w, hgt){
  const {pts, cum} = past3Moves(s);
  if(pts.length<2) return "";
  const min=Math.min(...pts), max=Math.max(...pts), span=(max-min)||1;
  const pad=3, iw=w-pad*2, ih=hgt-pad*2;
  const xy = pts.map((v,i)=>[pad+i*(iw/(pts.length-1)), pad+ih-((v-min)/span)*ih]);
  const col = cum>=0 ? "var(--up)" : "var(--down)";
  const line = xy.map(([x,y])=>`${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const dots = xy.map(([x,y],i)=>
    `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i===xy.length-1?2.8:2}" fill="${col}"/>`).join("");
  return `<svg class="spark" width="${w}" height="${hgt}" aria-hidden="true"><polyline points="${line}" fill="none" stroke="${col}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>${dots}</svg>`;
}
function past3HTML(s, big){
  const {moves, cum} = past3Moves(s);
  if(!moves.length) return "";
  const cls = v => v>0 ? "up" : (v<0 ? "down" : "dim");
  const arrow = cum>0 ? "▲" : (cum<0 ? "▼" : "◆");
  const pre = G && G.month<=3;
  const aria = L(`近三個月${pre?"（含開局前走勢）":""} ${moves.map(m=>pct(m)).join("、")}，累計 ${pct(cum)}`,
                 `Past 3 months${pre?" (incl. pre-game)":""} ${moves.map(m=>pct(m)).join(", ")}, cumulative ${pct(cum)}`);
  return `<span class="past3${big?" past3-big":""}" role="img" aria-label="${aria}">`
    + `<span class="lbl">${L("近3月","3Mo")}${G && G.month===1 ? L("（開局前）"," (pre-game)") : ""}</span>`
    + past3SparkSVG(s, big?96:60, big?26:20)
    + `<span class="cum ${cls(cum)}">${arrow} ${pct(cum)}</span>`
    + `<span>${moves.map(m=>`<span class="mv ${cls(m)}">${pct(m)}</span>`)
        .join('<span class="sep">›</span>')}</span></span>`;
}
/* Same-device handoff: when the turn passes to a different human,
   cover the screen until they confirm, so nobody fat-fingers the
   previous player's turn and the pass is explicit. Online (own
   devices) and vs-CPU (one human) never show it. */
let handoffAckTag = "";
function syncHandoff(){
  let el = $("handoffOverlay");
  const p = G && G.mode==="multi" ? cur() : null;
  const humans = G ? G.players.filter(x=>!x.isCPU).length : 0;
  const key = p ? (G.drawGeneration||0)+":"+G.month+":"+G.turnIdx+":"+G.players.indexOf(p) : "";
  const show = !!p && !p.isCPU && humans>=2
    && G.lastHumanIdx!=null && G.lastHumanIdx!==G.players.indexOf(p)
    && handoffAckTag!==key
    && !$("screen-game").classList.contains("hidden");
  if(!show){ if(el) el.classList.add("hidden"); return; }
  if(!el){
    el = document.createElement("div");
    el.id = "handoffOverlay";
    el.className = "handoff-overlay";
    el.setAttribute("role","alertdialog");
    el.setAttribute("aria-modal","true");
    document.body.appendChild(el);
  }
  const r = roleById(p.roleId);
  el.innerHTML = `<div class="handoff-card">
    <div class="handoff-emoji" aria-hidden="true">📱</div>
    <h2>${L(`請把裝置交給 <span style="color:${p.color}">${esc(p.name)}</span>`,
            `Pass the device to <span style="color:${p.color}">${esc(p.name)}</span>`)}</h2>
    <p>${L(`${roleName(r)}・第 ${G.month} 個月，輪到你操作。`,
            `${roleName(r)} · Month ${G.month} — your turn.`)}</p>
    <button type="button" class="big-btn" id="handoffBtn">${L(`我是 ${esc(p.name)}，開始操作`,
            `I'm ${esc(p.name)} — start`)}</button>
  </div>`;
  el.classList.remove("hidden");
  const btn = $("handoffBtn");
  btn.addEventListener("click", ()=>{
    handoffAckTag = key;
    G.lastHumanIdx = G.players.indexOf(p);
    el.classList.add("hidden");
    renderGame();
  });
  btn.focus();
}
function renderGame(){
  if(!G) return; /* left the room mid-request: nothing to render */
  renderTicker();
  $("monthBadge").textContent = monthLabel() + (G.month>12 ? L("・後期市場"," · Late Market") : "");
  $("goalBadge").textContent = L(
    `目標 ${fmt(G.goal)}｜ETF 配息 ${(G.etfRate*100).toFixed(0)}%/月｜做空${G.margin?"開":"關"}｜台積電佔大盤 ${Math.round((G.tsmcWeight||0.5)*100)}%${G.marketLastMove!=null?`｜上月大盤 ${pct(G.marketLastMove)}`:""}`,
    `Goal ${fmt(G.goal)} | ETF ${(G.etfRate*100).toFixed(0)}%/mo | Shorting ${G.margin?"on":"off"} | TSMC ${Math.round((G.tsmcWeight||0.5)*100)}% of index${G.marketLastMove!=null?` | Index last mo ${pct(G.marketLastMove)}`:""}`);
  /* leaderboard */
  const sorted = [...G.players].sort((a,b)=>displayNetWorth(b)-displayNetWorth(a));
  $("board").innerHTML = sorted.map((p,i)=>{
    const r=roleById(p.roleId), nw=displayNetWorth(p);
    const prog = clamp(nw/G.goal*100,0,100);
    const online = G.mode==="online";
    const isMe = online && viewerSeat()===G.players.indexOf(p);
    return `<div class="p-chip ${online ? (isMe?"current":"") : (p===cur()?"current":"")}">
      <span class="rank">#${i+1}</span>
      <div class="who"><span class="dot" style="background:${p.color}">${r.char}</span>${esc(p.name)}
        ${p.isCPU?`<span class="chip">${L("電腦 CPU","CPU")}</span>`:""}
        ${online
          ? (p.done
            ? `<span class="chip" style="border-color:#2fbf8f;color:#2fbf8f">${L("✓ 已完成","✓ Done")}</span>`
            : `<span class="chip" style="border-color:var(--amber);color:var(--amber)">${L("操作中","Acting")}</span>`)
            + (isMe?`<span class="chip">${L("你","You")}</span>`:"")
          : (p===cur()?`<span class="chip" style="border-color:var(--amber);color:var(--amber)">${L("操作中","Playing")}</span>`:"")}
        ${nw<MOM_LIMIT?`<span class="chip" style="border-color:var(--up);color:var(--up)">${L("媽媽管控","Mom Control")}</span>`:""}
        ${nw>=G.goal*SPRINT_RATIO?`<span class="chip" style="border-color:var(--up);color:var(--up)">${L("決勝圈","Finals")}</span>`:""}
        ${p.onlyfansActive?`<span class="chip" style="border-color:#db2777;color:#db2777">${L("OnlyFans 續拍中","OnlyFans Auto-Continuing")}</span>`:onlyfansUnlocked(p)?`<span class="chip" style="border-color:#db2777;color:#db2777">${L("OnlyFans 已解鎖","OnlyFans Unlocked")}</span>`:""}${sexReliefActive(p)?`<span class="chip" style="border-color:#2fbf8f;color:#2fbf8f">${L("💆 身心舒緩・職業病 -30%","💆 Relaxed · illness -30%")}</span>`:""}${talismanActive(p)?`<span class="chip" style="border-color:#0ea5e9;color:#0284c7">${L("🧿 護身符・本月壞事件機率與損失減半","🧿 Talisman · bad odds/losses halved this month")}</span>`:""}${expoShieldActive(p)?`<span class="chip" style="border-color:#db2777;color:#db2777">${L(`🎪 成人展免疫・職業病免發至第 ${p.expoShieldUntil} 月`,`🎪 Expo shield · no illness through month ${p.expoShieldUntil}`)}</span>`:""}</div>
      <div class="worth">${fmt(nw)}</div>
      <div class="meta">${roleName(r)}・${L("現金","Cash")} ${fmt(displayCash(p))}${displayCash(p)<0?L("（融資中）"," (on margin)"):""}${displayShortsValue(p)>0?L(`・空單 ${fmt(displayShortsValue(p))}`,` · Shorts ${fmt(displayShortsValue(p))}`):""}${guruFrozenFor(p)?L("・交易保密"," · trades secret"):""}</div>
      <div class="bar"><i style="width:${prog}%"></i></div>
    </div>`;
  }).join("");
  /* 本月行動順序：蛇形輪換／落後者優先；連線同時制改顯示全員狀態 */
  const order = (G.order && G.order.length===G.players.length) ? G.order : G.players.map((_,i)=>i);
  if(G.mode==="online"){
    const doneCount = G.players.filter(x=>x.done).length;
    $("orderBar").innerHTML = `<span class="o-label">${L("同時行動","Simultaneous")}</span>`
      + G.players.map((pl,pi)=>{
          const rr=roleById(pl.roleId);
          const cls = pl.done ? "done" : "current";
          return `<span class="o-chip ${cls}"><span class="dot" style="background:${pl.color}">${rr.char}</span>${esc(pl.name)}${viewerSeat()===pi?L("（你）"," (you)"):""}${pl.done?L(" ✓ 已完成"," ✓ done"):L("・操作中"," · acting")}</span>`;
        }).join("")
      + `<span class="o-note">${L(`已完成 ${doneCount}/${G.players.length}・限時 2 分鐘，操作排隊各播 3 秒，最後一個播完結算`,
          `Done ${doneCount}/${G.players.length} · 2-min clock; actions queue 3s each, settlement after the last`)}</span>`;
  } else $("orderBar").innerHTML = `<span class="o-label">${L("本月順序","Turn Order")}</span>`
    + order.map((pi,pos)=>{
        const pl=G.players[pi], rr=roleById(pl.roleId);
        const cls = pos<G.turnIdx ? "done" : (pos===G.turnIdx ? "current" : "");
        return `${pos?'<span class="o-arrow">→</span>':""}<span class="o-chip ${cls}"><span class="dot" style="background:${pl.color}">${rr.char}</span>${pos+1}. ${esc(pl.name)}${pl.isCPU?L("（電腦）"," (CPU)"):""}${pos<G.turnIdx?" ✓":(pos===G.turnIdx?L("・操作中"," · playing"):"")}</span>`;
      }).join("")
    + `<span class="o-note">${G.month===1
        ? L("第 1 月照座位，之後落後者先。", "Month 1 seat order, then lagging player first.")
        : L("落後者先搶籌碼，領先者最後。", "Lagging player first; leader last.")}</span>`;
  /* news */
  const fxChips = fxChipsHTML(G.news.fx, "fx-chip")
    + (G.news.target
        ? `<span class="fx-chip ${G.news.target.min>0?"good":"bad"}">${esc(stockName(G.stocks.find(x=>x.code===G.news.target.code)||{name:"",code:""}))} ${L("目標價","Target")} ${G.news.target.price.toLocaleString("zh-TW")} ${G.news.target.min>0?"▲":"▼"}</span>`
        : "");
  const directional = Object.keys(G.news.fx).length>0 || !!G.news.target;
  const ns = G.newsStats || {trueCount:0,total:0};
  const recordTxt = ns.total>0
    ? L(`本局成真 ${ns.trueCount}/${ns.total}（${Math.round(ns.trueCount/ns.total*100)}%）`,
        `True so far ${ns.trueCount}/${ns.total} (${Math.round(ns.trueCount/ns.total*100)}%)`)
    : L("本局第一則","First headline");
  const oddsHTML = directional ? `
    <div class="odds" role="img" aria-label="${L("新聞成真率 75%，反轉率 25%。","75% true, 25% reversed.")}${recordTxt}">
      <div class="odds-head">
        <span class="big true">${L("成真率 75%","75% True")}</span>
        <span class="record">${recordTxt}</span>
        <span class="big fake">${L("反轉率 25%","25% Reversed")}</span>
      </div>
      <div class="odds-bar" aria-hidden="true">
        <div class="seg-true">${L("75% 成真","75% true")}</div><div class="seg-fake">${L("25% 反轉","25% reversed")}</div>
      </div>
      <div class="odds-labels">
        <span><b style="color:#ff8a80">${L("成真（75%）","True (75%)")}</b>${L("：照箭頭推",": as arrowed")}</span>
        <span><b style="color:#5eead4">${L("反轉（25%）","Reversed (25%)")}</b>${L("：反方向推，八成力",": opposite, 0.8x")}</span>
      </div>
      <div class="odds-note">${L("單檔仍受趨勢與波動影響，不保證同方向。", "Trend and volatility still apply per stock.")}</div>
    </div>` : `
    <div class="odds">
      <div class="odds-head"><span class="big" style="color:#f5b942">${L("無方向新聞","No Direction")}</span>
      <span class="record">${recordTxt}</span></div>
      <div class="odds-note">${L("本月看趨勢與波動。", "Trend and volatility rule this month.")}</div>
    </div>`;
  if(isEN()){
    /* Reddit / r/wallstreetbets skin for the same headline */
    const fxSum = Object.values(G.news.fx).reduce((a,v)=>a+v,0)
      + (G.news.target ? (G.news.target.min>0?20:-20) : 0);
    const bullish = fxSum>0, bearish = fxSum<0;
    const flair = G.news.classic ? "DD" : (Math.abs(fxSum)>=18 ? "YOLO" : "News");
    const suffix = bullish ? " 🚀🚀🚀 TO THE MOON, diamond hands only 💎🙌"
      : bearish ? " — puts printing, bagholders in shambles 📉"
      : " — sideways chop, theta gang eating";
    const upvotes = (1200 + ((G.month*733 + (G.news.t||"").length*137) % 48000)).toLocaleString("en-US");
    const bullMemes = ["Tendies incoming 🍗💰","YOLO'd my rent money, no ragrets","Diamond hands 💎🙌 paper hands get rekt",
      "This is the way. To the moon 🚀","Bears are in shambles rn","Stonks only go up 📈"];
    const bearMemes = ["Bagholders assembling 🛍️","Puts printing, thanks for the tendies 🍗","RIP bulls, see you at Wendy's",
      "Diamond hands? More like bag hands","Short it. Short it all.","Sir, this is a casino 🎰"];
    const flatMemes = ["Sideways = theta gang wins","No direction? Just DCA and chill","Casino is closed today apparently"];
    let bi=0, bei=0, fi=0;
    const comments = G.news.ptt.map(([k,id])=>{
      const txt = k==="push" ? bullMemes[bi++%bullMemes.length]
        : k==="boo" ? bearMemes[bei++%bearMemes.length]
        : flatMemes[fi++%flatMemes.length];
      const cv = (37 + ((id.length*91 + G.month*17) % 4200)).toLocaleString("en-US");
      return `<div class="r-comment"><span class="u">u/${esc(id)}</span> <span class="cv">⬆ ${cv}</span><br>${txt}</div>`;
    }).join("");
    $("newsCard").outerHTML = `<div class="reddit" id="newsCard">
      <div class="r-head"><span class="r-sub">r/wallstreetbets</span>
        <span>· Posted by u/degenerate_mod · Month ${G.month}</span>
        <span class="r-flair">${flair}</span>
        ${G.news.classic?`<span>Classic replay: ${esc(G.news.year||"")} (game version)</span>`:""}</div>
      <h2>${esc(G.news.en||G.news.t)}${suffix}</h2>
      <div class="r-body">${esc(G.news.en||"")} <span style="color:#818384">(Fictional headline. 75% true, 25% reversed — settlement reveals which.)</span></div>
      <div class="fx">${fxChips}</div>
      ${oddsHTML}
      <div class="r-votes"><span><span class="up-arrow">⬆</span> ${upvotes}</span><span>⬇</span>
        <span>💬 ${G.news.ptt.length} comments</span><span>↗ Share</span><span>🏆 Award</span></div>
      <div class="r-comments">${comments}</div>
    </div>`;
  } else {
    const card = $("newsCard");
    card.className = "news";
    card.innerHTML = `
    <div class="kicker">${G.news.classic
      ? `PTT Stock 板・經典事件重演【${G.news.year} ${G.news.name}】（遊戲化重演）`
      : "PTT Stock 板・本月頭條（虛構新聞）"}</div>
    <h2>${esc(G.news.t)}</h2>
    <div class="desc">${esc(G.news.d)}</div>
    <div class="en-summary" lang="en"><span class="en-tag">EN</span>${esc(G.news.en||"")}</div>
    <div class="fx">${fxChips}</div>
    ${oddsHTML}
    <div class="ptt">${G.news.ptt.map(([k,id,txt])=>{
      const label = k==="push"?"推":(k==="boo"?"噓":"→");
      return `<div><span class="${k}">${label}</span> <span class="id">${esc(id)}</span>：${esc(txt)}</div>`;
    }).join("")}</div>`;
  }
  G.players.forEach(ensureGuruIntel); /* month-start intel for every guru (display gated below) */
  renderStocks();
  renderActionPanel();
  $("monthLog").innerHTML = G.log
    .filter(l=>!(typeof l==="string" && l.startsWith(GURU_LOG_MARK)
      && !(G.mode==="online" && viewerSeat()!=null
        && G.players[viewerSeat()] && G.players[viewerSeat()].roleId==="guru")))
    .map(l=>`<li>${tr(typeof l==="string" && l.startsWith(GURU_LOG_MARK) ? l.slice(1) : l)}</li>`).join("");
  syncHandoff();
}
function stocksOwner(){
  if(!G || !G.players) return cur();
  if(G.mode==="cpu") return G.players.find(x=>!x.isCPU) || cur();
  if(G.mode==="online"){
    const seat = viewerSeat();
    if(seat!=null) return G.players[seat];
    /* Spectator/TV: never the guru's live positions. */
    return G.players.find(x=>x.roleId!=="guru") || G.players[0] || cur();
  }
  return cur();
}
function renderStocks(){
  const p = stocksOwner();
  const posHead = document.querySelector("table.stocks thead th:last-child");
  const spectating = G.mode==="online" &&
    !(typeof window!=="undefined" && window.__onlineMySeat && window.__onlineMySeat()!=null);
  if(posHead) posHead.innerHTML = spectating
    ? L(`部位（${esc(p.name)}）`,`Position (${esc(p.name)})`)
    : L(`我的部位`,`My Position`);
  const intelOwner = visibleIntelOwner(); /* non-null only on the guru's own screen */
  const frozen = guruFrozenFor(p);
  const ownHoldings = frozen ? (frozen.holdings||{}) : p.holdings;
  const ownShorts = frozen ? (frozen.shorts||{}) : (p.shorts||{});
  $("stockBody").innerHTML = G.stocks.map(s=>{
    const h = ownHoldings[s.code], sh = ownShorts[s.code];
    const hv = h ? h.shares*s.price : 0;
    const pl = h ? (s.price-h.avg)/h.avg*100 : 0;
    const sv = sh ? sh.shares*s.price : 0;
    const spl = sh ? (sh.avg-s.price)/sh.avg*100 : 0; /* short P&L%: up when price falls */
    const isIntel = !!intelOwner && intelOwner.intel.code===s.code;
    return `<tr data-code="${s.code}" class="${G.selectedCode===s.code?"selected":""}${isIntel?" intel-row":""}" tabindex="0"
        aria-label="${L("選取","Select")} ${stockName(s)}">
      <td><span class="s-name">${stockName(s)}</span><span class="s-sec">${sectorName(s)}</span><br>
        <span class="s-code">${s.code}・${L("震幅","Vol")} ${"★".repeat(s.stars)}</span><br>
        ${trendBadgeHTML(s)}<br>${past3HTML(s)}
        ${s.float?`<br><span class="chip-badge${concentration(s)>=0.5?" hot":""}">${L("集中度","Concentration")} ${Math.round(concentration(s)*100)}%${concentration(s)>=0.5?L("・搶光了"," · grabbed"):""}</span>`:""}
        ${isIntel?`<br><span class="intel-badge">🔮 ${L("股神情報","Guru Intel")} ${intelOwner.intel.dir==="漲"?"▲":(intelOwner.intel.dir==="跌"?"▼":"—")} ${isEN()?(intelOwner.intel.dir==="漲"?"UP":(intelOwner.intel.dir==="跌"?"DOWN":"FLAT")):intelOwner.intel.dir}</span>`:""}
        ${h?`<br><span class="hold-badge">${L("持有","Long")} ${fmt(hv)}（${pct0(pl)}）</span>`:""}
        ${sh?`<br><span class="short-badge">${L("空單","Short")} ${fmt(sv)}（${pct0(spl)}）</span>`:""}</td>
      <td><b>${s.price.toFixed(s.price<100?1:0)}</b></td>
      <td class="${s.lastMove>0?"up":(s.lastMove<0?"down":"dim")}">${s.lastMove!=null?pct(s.lastMove):"—"}</td>
      <td>${h?Math.floor(h.shares).toLocaleString("zh-TW")+L(" 股"," sh"):(sh?L("空 ","Short ")+Math.floor(sh.shares).toLocaleString("zh-TW")+L(" 股"," sh"):"—")}</td>
    </tr>`;
  }).join("");
  document.querySelectorAll("#stockBody tr").forEach(tr=>{
    const select = ()=>{ G.selectedCode = tr.dataset.code; G.tradeMsg=""; renderStocks(); renderActionPanel();
      /* Phone layout stacks the order panel above this table:
         picking here lands the player back on the order controls
         instead of leaving them to scroll up to buy. */
      if(window.innerWidth<=900 && G.tab==="trade")
        $("actionPanel")?.scrollIntoView({block:"start", behavior:"smooth"}); };
    tr.addEventListener("click", select);
    tr.addEventListener("keydown", e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); select(); } });
  });
}
function incomeDesc(p){
  const r = roleById(p.roleId);
  if(isEN()){
    switch(p.roleId){
      case "engineer":
        if(p.career==="foreign") return `Foreign · ${fmt(FOREIGN.salary*W)}/mo · ${p.foreignMonths}mo in, ${FOREIGN.layoffChance}% layoff/6mo`;
        if(p.career==="tw2") return `Taiwan co. top salary · ${fmt(p.twBaseSalary*W+p.salaryUp)}/mo · bonus NT$290–470k/qtr · hops locked${p.leetcodeCd>0?` · freeze ${p.leetcodeCd}mo`:""}`;
        return `Salary ${fmt(6*W+p.salaryUp)}/mo · hops ${p.jobHops||0}/3 · bonus NT$230–320k/qtr${p.leetcodeCd>0?` · freeze ${p.leetcodeCd}mo`:""}`;
      case "civil": return p.suspended>0 ? `${civilTitle(p).en} · Suspended ${p.suspended}mo, unpaid` : `${civilTitle(p).en} · Salary ${fmt(9*W+p.salaryUp)}/mo`;
      case "rich": return p.shopIncome>0 ? `Shops ${fmt(p.shopIncome)}/mo` : "No salary";
      case "guru": return `Side income ${fmt(4.5*W+p.salaryUp)}/mo`;
      case "chicken": return `Stall NT$40–120k${p.branches?` + branches ${fmt(p.branches*4.5*W)}`:""}${p.contestChamp?" + banner NT$15k":""}/mo · contest ${p.contestCd>0?`${p.contestCd}mo cd`:"open"}`;
      case "influencer-busty": return `Subs NT$30–200k/mo${p.salaryUp?` + fame ${fmt(p.salaryUp)}`:""}`
        + (p.married ? ` · married, spouse allowance ${fmt(p.spouseAllowance||0)}/mo` : "")
        + (p.onlyfansActive ? " · OnlyFans auto-continuing (month-end passive)"
           : p.onlyfansBanned ? " · OnlyFans closed"
           : (p.onlyfansResumeMonth||0) > (G?G.month:0) ? " · OnlyFans laying low"
           : onlyfansUnlocked(p) ? " · OnlyFans unlocked" : "");
      case "influencer-dance": return `Subs NT$20–80k/mo${p.salaryUp?` + fame ${fmt(p.salaryUp)}`:""} · tender ${p.tenderCd>0?`${p.tenderCd}mo cd`:"open"}${p.married?` · married, spouse allowance ${fmt(p.spouseAllowance||0)}/mo`:""}`;
    }
    return "";
  }

  switch(p.roleId){
    case "engineer":
      if(p.career==="foreign")
        return `外商・月薪 ${fmt(FOREIGN.salary*W)}・任職 ${p.foreignMonths} 月，半年 ${FOREIGN.layoffChance}% 被裁`;
      if(p.career==="tw2")
        return `台商頂薪・月薪 ${fmt(p.twBaseSalary*W+p.salaryUp)}・季分紅 29～47 萬・跳槽鎖定${p.leetcodeCd>0?`・冷卻 ${p.leetcodeCd} 月`:""}`;
      return `月薪 ${fmt(6*W+p.salaryUp)}・跳槽 ${p.jobHops||0}/3・季分紅 23～32 萬${p.leetcodeCd>0?`・冷卻 ${p.leetcodeCd} 月`:""}`;
    case "civil": return p.suspended>0 ? `${civilTitle(p).zh}・停職 ${p.suspended} 月，無薪` : `${civilTitle(p).zh}・月薪 ${fmt(9*W+p.salaryUp)}`;
    case "rich": return p.shopIncome>0 ? `店面 ${fmt(p.shopIncome)}/月` : "無薪水";
    case "guru": return `兼職 ${fmt(4.5*W+p.salaryUp)}/月`;
    case "chicken": return `攤位 4～12 萬${p.branches?`＋分店 ${fmt(p.branches*4.5*W)}`:""}${p.contestChamp?"＋布條 1.5 萬":""}/月・比賽${p.contestCd>0?`冷卻 ${p.contestCd} 月`:"可參加"}`;
    case "influencer-busty": return `訂閱 3～20 萬/月${p.salaryUp?`＋名氣 ${fmt(p.salaryUp)}`:""}`
      + (p.married ? `・已婚，配偶零用錢 ${fmt(p.spouseAllowance||0)}/月` : "")
      + (p.onlyfansActive ? "・OnlyFans 續拍中（月底被動入帳）"
         : p.onlyfansBanned ? "・OnlyFans 已關閉"
         : (p.onlyfansResumeMonth||0) > (G?G.month:0) ? "・OnlyFans 停拍避風頭"
         : onlyfansUnlocked(p) ? "・OnlyFans 已解鎖" : "");
    case "influencer-dance": return `訂閱 2～8 萬/月${p.salaryUp?`＋名氣 ${fmt(p.salaryUp)}`:""}・標案${p.tenderCd>0?`冷卻 ${p.tenderCd} 月`:"可投"}${p.married?`・已婚，配偶零用錢 ${fmt(p.spouseAllowance||0)}/月`:""}`;
  }
  return "";
}
function positionRowsHTML(p){
  const longs = Object.entries(p.holdings).map(([code,hh])=>{
    const st = stockByCode(code), v = hh.shares*st.price;
    const pl = (st.price-hh.avg)/hh.avg*100;
    return `<tr><td>${stockName(st)} <span class="dim">${L("多單","Long")}</span></td><td>${fmt(v)}</td>
      <td class="${pl>=0?"up":"down"}">${pct0(pl)}</td></tr>`;
  }).join("");
  const shorts = Object.entries(p.shorts||{}).map(([code,hh])=>{
    const st = stockByCode(code), v = hh.shares*st.price;
    const pl = (hh.avg-st.price)/hh.avg*100; /* short profits when price falls */
    return `<tr><td>${stockName(st)} <span class="short-badge">${L("空單","Short")}</span></td><td>-${fmt(v)}</td>
      <td class="${pl>=0?"up":"down"}">${pct0(pl)}</td></tr>`;
  }).join("");
  return longs + shorts;
}
function kvHTML(p, mom){
  const base = p.monthStart;
  const dNw = base ? netWorth(p)-base.nw : null;
  const dCash = base ? p.cash-base.cash : null;
  const dPct = base && base.nw ? dNw/Math.abs(base.nw)*100 : null;
  const deltaHTML = base ? `<div class="wide"><div class="k">${L("較上月底","Vs Last Month-End")}</div><div class="v ${dNw>=0?"up":"down"}">${L("淨資產","Net worth")} ${dNw>=0?"+":""}${fmt(dNw)}${dPct!=null?` (${dNw>=0?"+":""}${dPct.toFixed(1)}%)`:""}<span class="dim" style="font-weight:700">・${L("現金","Cash")} ${dCash>=0?"+":""}${fmt(dCash)}</span></div></div>` : "";
  return `<div class="kv">
        <div><div class="k">${L("現金","Cash")}${cashDebtLabel(p)}</div><div class="v ${p.cash<0?"down":""}">${fmtFull(p.cash)}</div></div>
        <div><div class="k">${L("多單市值","Long Value")}</div><div class="v">${fmtFull(holdingsValue(p))}</div></div>
        <div><div class="k">${L("空單負債","Short Liability")}</div><div class="v ${shortsValue(p)>0?"down":""}">${shortsValue(p)>0?"-"+fmtFull(shortsValue(p)):fmtFull(0)}</div></div>
        <div><div class="k">${L("淨資產","Net Worth")}${mom?L("（媽媽管控）"," (mom control)"):""}</div><div class="v ${mom?"down":""}">${fmt(netWorth(p))}</div></div>
        <div class="wide"><div class="k">${L("距目標","To Goal")}</div><div class="v">${netWorth(p)>=G.goal?L("已達標！","Reached!"):fmt(G.goal-netWorth(p))}</div></div>
        ${deltaHTML}
      </div>`;
}
/* Margin/short quota box shown right in the trade area: cash
   balance, margin limit/used/remaining, gross exposure, and the
   short limit/used/remaining — so nobody buys blind. Caps:
   margin debt <= 1x net worth, gross <= 2x, shorts <= 1x. */
function quotaBoxHTML(p, mom){
  const nw = netWorth(p), debt = marginDebt(p);
  const mLim = marginLimit(p), gLim = grossLimit(p), sLim = shortLimit(p);
  const gross = grossValue(p), sv = shortsValue(p);
  const mRemain = mom ? 0 : Math.max(0, mLim - debt);
  const sRemain = mom ? 0 : maxShortAmount(p);
  const gRemain = mom ? 0 : maxBuyAmount(p);
  if(!G.margin) return `<div class="quota-box">
    <div class="q-head"><span>${L("現金餘額","Cash Balance")}</span><span class="mono ${p.cash<0?"down":""}">${fmtFull(p.cash)}</span></div>
    <div class="q-row"><span>${L("融資（關）","Margin (off)")}</span><span class="mono">${L(`上限 0・已用 ${fmt(debt)}・剩餘 0`,`Limit 0 · Used ${fmt(debt)} · Left 0`)}</span></div>
    <div class="q-row"><span>${L("做空（關）","Shorting (off)")}</span><span class="mono">${L(`上限 0・已用空單 ${fmt(sv)}・剩餘 0`,`Limit 0 · Shorts ${fmt(sv)} · Left 0`)}</span></div>
    <div class="q-row"><span>${L("可買（僅現金）","Buy Room")}</span><span class="mono">${fmt(maxBuyAmount(p))}</span></div>
  </div>`;
  return `<div class="quota-box">
    <div class="q-head"><span>${L("現金餘額","Cash Balance")}</span><span class="mono ${p.cash<0?"down":""}">${fmtFull(p.cash)}${cashDebtLabel(p)}</span></div>
    <div class="q-row"><span>${L("融資（≤1 倍）","Margin (≤1x)")}</span>
      <span class="mono">${L(`上限 ${fmt(mLim)}・已用 ${fmt(debt)}・剩餘 ${fmt(mRemain)}`,`Limit ${fmt(mLim)} · Used ${fmt(debt)} · Left ${fmt(mRemain)}`)}</span></div>
    <div class="q-row"><span>${L("總部位（≤2 倍）","Gross (≤2x)")}</span>
      <span class="mono">${L(`上限 ${fmt(gLim)}・已用 ${fmt(gross)}（多 ${fmt(holdingsValue(p))}＋空 ${fmt(sv)}）・剩餘可開 ${fmt(gRemain)}`,`Limit ${fmt(gLim)} · Used ${fmt(gross)} (long ${fmt(holdingsValue(p))} + short ${fmt(sv)}) · Room ${fmt(gRemain)}`)}</span></div>
    <div class="q-row"><span>${L("做空（≤1 倍）","Shorts (≤1x)")}</span>
      <span class="mono">${L(`上限 ${fmt(sLim)}・已用空單 ${fmt(sv)}・剩餘可做空 ${fmt(sRemain)}`,`Limit ${fmt(sLim)} · Shorts ${fmt(sv)} · Room ${fmt(sRemain)}`)}</span></div>
    ${mom?`<div class="q-row"><span style="color:var(--up);font-weight:900">${L("媽媽管控","Mom Control")}</span><span>${L(`融資與新做空額度為 0・可用現金買高股息ETF ${fmt(Math.max(0,p.cash))}・可賣／回補`,`Margin/new shorts = 0 · cash-buy dividend ETF up to ${fmt(Math.max(0,p.cash))} · sell/cover OK`)}</span></div>`:""}
  </div>`;
}
/* Live hint for the entered amount: how much cash vs margin a buy
   would use, whether it exceeds the cap (and will be blocked),
   and what a short of this size would do to the short quota. */
function amtHintHTML(p, amt){
  const nw = netWorth(p), cashAvail = Math.max(0, p.cash);
  const cashUsed = Math.min(amt, cashAvail), marginUsed = Math.max(0, amt - cashUsed);
  const buyRoom = momLocked(p) ? cashAvail : maxBuyAmount(p);
  const shortRoom = momLocked(p) ? 0 : maxShortAmount(p);
  const buyPart = amt > buyRoom
    ? L(`<b>買入 ${fmt(amt)} 超過可買額度 ${fmt(buyRoom)}，會被擋下</b>（${momLocked(p)
        ? "媽媽管控：只能用現金買高股息ETF，不能融資"
        : G.margin
        ? `總部位上限＝淨資產 2 倍 ${fmt(grossLimit(p))}，已用 ${fmt(grossValue(p))}`
        : "融資融券已關閉，只能用現金"}）`,
        `<b>Buy ${fmt(amt)} exceeds buy room ${fmt(buyRoom)} — will be blocked</b> (${momLocked(p)
        ? "mom control: cash-buy dividend ETF only, no margin"
        : G.margin
        ? `gross limit 2x net worth ${fmt(grossLimit(p))}, used ${fmt(grossValue(p))}`
        : "margin off, cash only"})`)
    : L(`買入 ${fmt(amt)}：用現金 <b>${fmt(cashUsed)}</b>${marginUsed>0
        ? `＋融資 <b>${fmt(marginUsed)}</b>（融資負債變 ${fmt(marginDebt(p)+marginUsed)}／上限 ${fmt(marginLimit(p))}，月息 2%）`
        : "，不用融資"}`,
        `Buy ${fmt(amt)}: cash <b>${fmt(cashUsed)}</b>${marginUsed>0
        ? ` + margin <b>${fmt(marginUsed)}</b> (debt becomes ${fmt(marginDebt(p)+marginUsed)} / limit ${fmt(marginLimit(p))}, 2%/mo)`
        : ", no margin"}`);
  const shortPart = !G.margin
    ? L("做空：本局融資融券關閉，不能做空","Shorting: margin/shorting is off this game")
    : amt > shortRoom
    ? L(`<b>做空 ${fmt(amt)} 超過可做空額度 ${fmt(shortRoom)}，會被擋下</b>（空單上限＝淨資產 1 倍 ${fmt(shortLimit(p))}，已用空單 ${fmt(shortsValue(p))}；總部位上限 2 倍）`,
        `<b>Short ${fmt(amt)} exceeds short room ${fmt(shortRoom)} — will be blocked</b> (short limit 1x net worth ${fmt(shortLimit(p))}, shorts ${fmt(shortsValue(p))}; gross cap 2x)`)
    : L(`做空 ${fmt(amt)}：先收現金 ${fmt(amt)}，空單變 ${fmt(shortsValue(p)+amt)}／上限 ${fmt(shortLimit(p))}（借券費 2%/月）`,
        `Short ${fmt(amt)}: receive cash ${fmt(amt)} now, shorts become ${fmt(shortsValue(p)+amt)} / limit ${fmt(shortLimit(p))} (2%/mo borrow fee)`);
  const sel = stockByCode(G.selectedCode);
  let impactPart = "";
  if(sel && sel.float){
    const ip = impactPct(sel, amt);
    const conc = Math.round(concentration(sel)*100);
    impactPart = L(`<br>籌碼衝擊（${sel.name}）：買約 <b>+${ip.toFixed(1)}%</b>、賣約 <b>-${ip.toFixed(1)}%</b>（單筆 ≤6%、同月 ≤10%）；集中度 ${conc}%，剩約 ${fmt(floatRoom(sel))}。`,
      `<br>Impact (${stockName(sel)}): buy ~<b>+${ip.toFixed(1)}%</b>, sell ~<b>-${ip.toFixed(1)}%</b> (≤6%/trade, ≤10%/mo); concentration ${conc}%, left ~${fmt(floatRoom(sel))}.`);
  } else if(sel){
    impactPart = L(`<br>${sel.name} 是 ETF，<b>無籌碼衝擊</b>。`, `<br>${stockName(sel)}: ETF, <b>no impact</b>.`);
  }
  return buyPart + "<br>" + shortPart + impactPart;
}
/* ---- 少年股神迴避遮罩（多人同台） ----
   股神的情報是他的優勢，但全桌共用一台裝置時會被看光。輪到真人
   股神（且至少 2 位真人）時，先跳全螢幕遮罩請其他人迴避，本人按
   確認才顯示情報；按「遮住」後情報在操作畫面保持隱藏，想再看要
   重新走一次遮罩。單人打電腦沒有人需要迴避，情報直接顯示；
   電腦股神的情報本來就不顯示。狀態以「月:回合:玩家」為標籤，
   同一回合重繪（切分頁、切語言）不會重跳遮罩。 */
function guruPrivacyNeeded(p){
  if(G && G.mode==="online") return false; /* online: intel only on guru's own device */
  return !!p && p.roleId==="guru" && !p.isCPU
    && G.players.filter(x=>!x.isCPU).length>=2;
}
function guruPrivacyTag(p){
  return G.month+":"+G.turnIdx+":"+G.players.indexOf(p);
}
/* Generate this month's guru intel from the pre-rolled moves (offline
   modes only). Online the host precomputes it once at month start and
   the server only sends it to the guru's own seat; rendering must
   never regenerate it here — a non-guru device that holds moves
   (host/settler) would otherwise invent a different intel and push
   it over the real one. */
function ensureGuruIntel(p){
  if(!p || p.roleId!=="guru" || p.intel) return;
  if(G && G.mode==="online") return;
  const cand = pick(G.stocks.filter(x=>x.sector!=="etf"));
  const mv = G.moves ? G.moves[cand.code] : null;
  if(mv!=null) p.intel = {code:cand.code, dir: mv>3?"漲":(mv<-3?"跌":"盤整")};
}
/* Intel may be shown on this screen only for a human guru whose
   privacy mask is not in play (vs CPU / online own device). Same-device
   multiplayer keeps it behind the mask; a CPU guru's intel never shows.
   Online is fail-closed by DEVICE and TURN: the host generated the
   intel and a shared battle may carry it, so it renders only when this
   device's seat is the guru's seat AND it is the guru's turn — an
   always-on intel block during other players' turns read as "my
   turn" in playtest (2026-12-22). The spectator/TV main screen
   (seat null) and every other player's device never render the bar
   or the badge. */
function guruIntelVisible(p){
  if(!p || p.roleId!=="guru" || p.isCPU || !p.intel || guruPrivacyNeeded(p)) return false;
  if(G && G.mode==="online"){
    const seat = (typeof window!=="undefined" && window.__onlineMySeat)
      ? window.__onlineMySeat() : null;
    return seat!=null && G.players.indexOf(p)===seat;
  }
  return true;
}
/* The guru whose intel this screen may show, if any (online: only
   on the guru's own device during the guru's own turn). */
function visibleIntelOwner(){
  if(!G || !G.players) return null;
  return G.players.find(x=>guruIntelVisible(x)) || null;
}
function guruIntelHTML(p, peekId){
  if(!p || !p.intel) return "";
  if(guruPrivacyNeeded(p))
    return `<div class="intel intel-hidden"><span>🔮 ${L("股神專屬情報已遮住","Guru-only intel hidden")}</span>
      <button class="peek-btn" id="${peekId||"guruPeekBtn"}">${L("再看一次","Peek Again")}</button></div>`;
  if(!guruIntelVisible(p)) return ""; /* another device's intel: render nothing */
  const st = stockByCode(p.intel.code);
  const dirCls = p.intel.dir==="漲" ? "up" : (p.intel.dir==="跌" ? "down" : "flat");
  const dirArrow = p.intel.dir==="漲" ? "▲" : (p.intel.dir==="跌" ? "▼" : "—");
  const dirTxt = isEN()
    ? (p.intel.dir==="漲" ? "UP" : (p.intel.dir==="跌" ? "DOWN" : "FLAT"))
    : "「"+p.intel.dir+"」";
  return `<div class="guru-intel-bar" role="note" aria-label="${L(
      `股神專屬情報：${st.name}（${st.code}）本月將${p.intel.dir}，只有你看得到`,
      `Guru-only intel: ${stockName(st)} (${st.code}) will go ${dirTxt} this month, only you can see this`)}">
    <div class="gi-kicker">🔮 ${L("股神專屬情報","GURU-ONLY INTEL")}
      <span class="gi-only">${L("只有你看得到","Only you can see this")}</span></div>
    <div class="gi-main">
      <span class="gi-stock">${esc(isEN()?stockName(st):st.name)} <span class="gi-code">${st.code}</span></span>
      <span class="gi-dir ${dirCls}">${dirArrow} ${L("本月將","This month")} ${dirTxt}</span>
    </div>
    <div class="gi-note">${G && G.mode==="online"
      ? L("其他玩家看不到這張情報，也看不到你的買賣；你的特殊行動會公開。喊盤／黑函／護盤可能改變結果。",
          "Other players cannot see this intel or your trades; your special action stays public. Hype / black letter / defend may change it.")
      : L("這張情報只有你能看。喊盤／黑函／護盤可能改變結果。",
          "Only you may look at this intel. Hype / black letter / defend may change it.")}</div>
  </div>`;
}
function renderGuruPrivacy(focusBtn){
  const p = cur();
  if(!guruPrivacyNeeded(p) || !p.intel
     || (G.privacyStage!=="mask" && G.privacyStage!=="reveal")){
    $("guruPrivacy").classList.add("hidden");
    return;
  }
  const reveal = G.privacyStage==="reveal";
  const st = stockByCode(p.intel.code);
  const dirCls = p.intel.dir==="漲" ? "up" : (p.intel.dir==="跌" ? "down" : "flat");
  const dirArrow = p.intel.dir==="漲" ? "▲" : (p.intel.dir==="跌" ? "▼" : "—");
  const dirTxt = isEN()
    ? (p.intel.dir==="漲" ? "UP" : (p.intel.dir==="跌" ? "DOWN" : "FLAT"))
    : "「"+p.intel.dir+"」";
  $("guruPrivacyImg").src = roleById(p.roleId).img;
  $("guruPrivacyKicker").textContent = L("股神看盤中","GURU PEEKING");
  $("guruPrivacyTitle").textContent = reveal
    ? L("股神情報","Guru Intel")
    : L("請大家迴避","Look Away, Everyone");
  $("guruPrivacyBody").innerHTML = reveal
    ? L(`只有 <b>${esc(p.name)}</b> 能看，記好就遮住。`, `For <b>${esc(p.name)}</b> only. Memorize, then hide.`)
    : L(`輪到 <b>${esc(p.name)}</b> 偷看情報，其他人迴避。`, `<b>${esc(p.name)}</b> peeks at intel — everyone else, look away.`);
  $("guruPrivacyIntel").innerHTML = reveal
    ? `<div class="guru-intel-big">${L(
        `偷看到 <b>${esc(st.name)}</b>（${st.code}）本月將 <span class="dir ${dirCls}">${dirArrow} ${dirTxt}</span>`,
        `<b>${esc(stockName(st))}</b> (${st.code}) will go <span class="dir ${dirCls}">${dirArrow} ${dirTxt}</span> this month`)}
        <div class="guru-intel-note">${L("喊盤／黑函／護盤可能改變結果。","Hype/black letter/defend may change it.")}</div></div>`
    : "";
  $("guruPrivacyBtn").textContent = reveal
    ? L("遮住，開始操作","Hide & Start")
    : L(`我是 ${p.name}，看情報`,`I'm ${p.name} — Show Intel`);
  $("guruPrivacy").classList.remove("hidden");
  if(focusBtn) $("guruPrivacyBtn").focus();
}
function syncGuruPrivacy(p){
  if(!guruPrivacyNeeded(p)){
    $("guruPrivacy").classList.add("hidden");
    return;
  }
  const key = guruPrivacyTag(p);
  if(G.privacyMaskTag!==key){
    G.privacyMaskTag = key;
    G.privacyStage = "mask";
    renderGuruPrivacy(true);
  } else {
    renderGuruPrivacy(false); /* 同回合重繪：更新語言／文字，不重跳、不搶焦點 */
  }
}

/* ---- Top turn bar: 新聞 / 交易 / 特殊行動 tabs + 操作完成 ----
   The three tabs sit at the top of the game screen; content below
   swaps per tab. News = guru intel card (guru's own screen only)
   + PTT/Reddit headline + my assets vs last month + standings.
   Trade = market list + selected-stock detail/amounts/buttons +
   positions. Special = special-action cards. The top-right slot
   is the 操作完成 (Done) button itself — the only finish control,
   two taps so a stray touch never locks the month (first tap arms
   it for 4s, second confirms). Spectator/TV and CPU turns keep
   the stacked public layout (no tabs). G.tab is per-device UI
   state (never synced), so simultaneous players browse
   independently. */
function newsAssetsHTML(){
  if(!G || !G.players) return "";
  if(G.mode==="online" && viewerSeat()==null) return ""; /* spectator: no "my" assets */
  const p = G.mode==="online" ? panelPlayer() : stocksOwner();
  if(!p) return "";
  const rows = positionRowsHTML(p);
  return `<div class="card news-assets">
    <h3>${L("我的資產","My Assets")} <span class="dim">${esc(p.name)}・${roleName(roleById(p.roleId))}</span></h3>
    ${kvHTML(p, momLocked(p))}
    <div class="holdings" style="margin-top:2px;border-top:none;padding-top:0">
      <h3 style="font-size:.95rem">${L("我的部位","My Positions")}</h3>
      ${rows?`<table>${rows}</table>`:`<div class="empty">${L("空手。看壞哪檔就做空它。","Flat. Bearish? Short it.")}</div>`}
    </div>
  </div>`;
}
function bindGuruPeekBtn(id, p){
  const btn = $(id);
  if(btn) btn.addEventListener("click",()=>{
    G.privacyMaskTag = guruPrivacyTag(p);
    G.privacyStage = "mask"; /* 再看也要先請全桌迴避 */
    renderGuruPrivacy(true);
  });
}
function layoutTurnTabs(){
  const tabsEl = $("turnTabs");
  if(!tabsEl || !G || !G.players) return;
  if(!["news","trade","special"].includes(G.tab)) G.tab = "news";
  const p = panelPlayer();
  const spectator = G.mode==="online" && viewerSeat()==null;
  const showTabs = !spectator && !p.isCPU;
  const vis = (el,on)=>{ if(el) el.classList.toggle("hidden", !on); };
  const grid = document.querySelector(".game-grid");
  const stocks = document.querySelector(".stocks-panel");
  tabsEl.classList.toggle("hidden", !showTabs);
  if(!showTabs){
    vis($("newsIntel"),true); vis($("newsCard"),true); vis($("newsAssets"),true);
    vis($("board"),true); vis($("orderBar"),true); vis(grid,true); vis(stocks,true);
    if(grid) grid.classList.remove("single");
    return;
  }
  const tab = G.tab, online = G.mode==="online";
  vis($("newsIntel"), tab==="news");
  vis($("newsCard"), tab==="news");
  vis($("newsAssets"), tab==="news");
  vis($("board"), tab==="news");
  vis($("orderBar"), tab==="news");
  vis(grid, tab!=="news");
  vis(stocks, tab==="trade");
  if(grid) grid.classList.toggle("single", tab!=="trade");
  const intelOwner = visibleIntelOwner();
  const defs = [
    ["news", L("新聞","News"),
      intelOwner ? L("🔮 股神情報","🔮 Guru intel") : L("本月頭條","Headline")],
    ["trade", L("交易","Trade"),
      p.specialUsed ? L("已鎖定","Locked")
        : L(`買 ${2-p.buys}・賣 ${2-p.sells}`, `Buy ${2-p.buys} · Sell ${2-p.sells}`)],
    ["special", L("特殊行動","Special"),
      onlyfansUnlocked(p) ? L("🔞 OnlyFans 解鎖","🔞 OnlyFans!")
        : p.specialUsed ? L("已使用","Used") : p.traded ? L("已鎖定","Locked") : L("每月 1 次","1 / month")],
  ];
  /* Top-right 操作完成: the month's only finish control. Online it
     submits the done move (locked, no take-backs); same-device it
     passes to the next player or settles. Already-done / sending
     states disable it and say what everyone is waiting for. */
  const pending = online && typeof window!=="undefined" && window.__onlinePending
    ? !!window.__onlinePending() : false;
  const doneCount = G.players.filter(x=>x.done).length;
  const last = G.turnIdx === G.players.length-1;
  const nextName = !online && !last
    ? esc(G.players[(G.order&&G.order.length)?G.order[G.turnIdx+1]:G.turnIdx+1].name) : "";
  const armed = !p.done && !pending && (G.confirmDoneUntil||0) > Date.now();
  const doneName = online && p.done ? L("✓ 已完成","✓ Done")
    : armed ? L("確定完成？","Confirm Done?")
    : L("操作完成","Done");
  const doneSub = online && p.done
    ? L(`等待結算・已完成 ${doneCount}/${G.players.length}`,
        `Waiting · ${doneCount}/${G.players.length} done`)
    : pending ? L("送出中…","Sending…")
    : armed ? L("再按一次・不能反悔","Tap again · no take-backs")
    : online ? L(`不能反悔・已完成 ${doneCount}/${G.players.length}`,
        `No take-backs · ${doneCount}/${G.players.length} done`)
    : last ? L("按了月底結算","Settles the month")
    : L(`換 ${nextName}`,`Next: ${nextName}`);
  tabsEl.innerHTML = defs.map(([id,name,sub])=>
    `<button type="button" class="turn-tab${tab===id?" active":""}" data-turn-tab="${id}" role="tab" aria-selected="${tab===id}"><span class="tt-name">${name}</span><span class="tt-sub">${sub}</span></button>`).join("")
    + `<button type="button" class="turn-tab done-btn${armed?" armed":""}${online&&p.done?" finished":""}" id="endTurnBtn"${(online&&(p.done||pending))?" disabled":""} aria-label="${doneName}：${doneSub}"><span class="tt-name">${doneName}</span><span class="tt-sub">${doneSub}</span></button>`;
  tabsEl.querySelectorAll("[data-turn-tab]").forEach(b=>b.addEventListener("click",()=>{
    if(G.tab===b.dataset.turnTab) return;
    G.tab = b.dataset.turnTab; G.confirmAction = null; G.confirmDoneUntil = 0;
    renderGame();
    const nb = document.querySelector(`[data-turn-tab="${G.tab}"]`);
    if(nb) nb.focus({preventScroll:true});
    tabsEl.scrollIntoView({block:"start", behavior:"smooth"});
  }));
  const doneBtn = $("endTurnBtn");
  if(doneBtn) doneBtn.addEventListener("click",()=>{
    if(online && (panelPlayer().done || pending)) return;
    if((G.confirmDoneUntil||0) <= Date.now()){
      /* First tap only arms: finishing is irreversible, so the
         button itself asks once more, up top where it lives. */
      G.confirmDoneUntil = Date.now() + 4000;
      layoutTurnTabs();
      const nb = $("endTurnBtn");
      if(nb) nb.focus({preventScroll:true});
      setTimeout(()=>{ if((G.confirmDoneUntil||0) <= Date.now()) layoutTurnTabs(); }, 4100);
      return;
    }
    G.confirmDoneUntil = 0;
    if(online && window.__onlineSubmitDone){
      if(!panelPlayer().done) window.__onlineSubmitDone();
    } else endTurn();
  });
}
function renderActionPanel(){
  if(G && G.mode==="multi" && cur() && !cur().isCPU
      && G.lastHumanIdx==null) G.lastHumanIdx = G.players.indexOf(cur());
  const p = panelPlayer(), r = roleById(p.roleId);
  const s = stockByCode(G.selectedCode);
  const h = p.holdings[s.code], sh = (p.shorts||{})[s.code];
  G.players.forEach(ensureGuruIntel);
  syncGuruPrivacy(p); /* 多人同台：股神回合先跳迴避遮罩 */
  /* Intel bar sits at the very top of the panel. Online it shows
     only on the guru's own device during the guru's own turn; on
     every other screen/turn visibleIntelOwner() is null and nothing
     renders. Same-device multiplayer shows only the masked
     placeholder. */
  const intelOwner = visibleIntelOwner();
  const intelBarHTML = intelOwner ? guruIntelHTML(intelOwner)
    : (guruPrivacyNeeded(p) && p.intel ? guruIntelHTML(p) : "");
  /* News tab copies: intel card above the headline, my assets
     below it. Same secrecy gate as the trade-tab strip. */
  const newsIntelEl = $("newsIntel"), newsAssetsEl = $("newsAssets");
  if(newsIntelEl) newsIntelEl.innerHTML = intelOwner ? guruIntelHTML(intelOwner)
    : (guruPrivacyNeeded(p) && p.intel ? guruIntelHTML(p, "guruPeekBtnNews") : "");
  if(newsAssetsEl) newsAssetsEl.innerHTML = newsAssetsHTML();
  const mom = momLocked(p);
  if(p.isCPU){
    const lv = CPU_LEVELS[G.cpuLevel];
    const cpuHoldings = positionRowsHTML(p);
    const statusLines = (G.cpuStatus && G.cpuStatus.length)
      ? G.cpuStatus.map(l=>`<div class="line">${tr(l)}</div>`).join("")
      : `<div class="line"><span class="cpu-thinking">${L("電腦思考中……","CPU thinking…")}</span></div>`;
    $("actionPanel").innerHTML = `
      ${intelBarHTML}
      <div class="turn-head">
        <div class="role-badge"><img src="${r.img}" alt="${r.name}仿真人頭像"></div>
        <div>
          <div class="turn-name" style="color:${p.color}">${L(`${esc(p.name)} 的回合`,`${esc(p.name)}'s Turn`)} <span class="chip">${L("電腦 CPU","CPU")}・${lv.stars}</span></div>
          <div class="turn-role">${roleName(r)}・${incomeDesc(p)}・${L("生活費","Living")} ${fmt(r.living)}/${L("月","mo")}</div>
        </div>
      </div>
      ${kvHTML(p, mom)}
      ${mom?`<div class="mom-banner">
        <div class="mom-badge" aria-hidden="true">媽</div>
        <div>
          <div class="mom-title">${L("媽媽管控","Mom Control")}</div>
          <div>${L("電腦淨資產 <5 萬：只能賣、回補、現金買 ETF、安全行動。",
            "CPU under NT$50k: sell, cover, cash-buy ETF, safe actions only.")}</div>
        </div>
      </div>`:""}
      <div class="cpu-status" aria-live="polite">${statusLines}</div>
      ${p.specialResult?`<div class="result-box"><b class="t">${L("電腦行動結果","CPU Action Result")}</b>${tr(p.specialResult)}</div>`:""}
      <button class="ghost-btn" id="cpuSkipBtn" style="width:100%" ${G.cpuFast?"disabled":""}>
        ${G.cpuFast?L("加速中…","Fast-forwarding…"):L("加速","Fast-forward")}</button>
      <div class="holdings">
        <h3 style="font-size:.95rem">${L("電腦部位","CPU Positions")}</h3>
        ${cpuHoldings?`<table>${cpuHoldings}</table>`:`<div class="empty">${L("電腦空手。","CPU is flat.")}</div>`}
      </div>
`;
    const skipBtn = $("cpuSkipBtn");
    if(skipBtn) skipBtn.addEventListener("click", ()=>{
      G.cpuFast = true;
      if(G.cpuWake) G.cpuWake();
      renderActionPanel();
    });
    layoutTurnTabs();
    return;
  }
  const online = G.mode==="online";
  const pending = online && typeof window!=="undefined" && window.__onlinePending
    ? !!window.__onlinePending() : false;
  const locked = online && (p.done || pending);
  const canTrade = !p.specialUsed && !locked;
  const canSpecial = !p.traded && !p.specialUsed && !locked;
  let tabHTML = "";
  if(G.tab==="trade"){
    const amtChips = [10,30,50].map(v=>
      `<button class="amt-btn" data-amt="${v*W}" aria-pressed="${G.amt===v*W}">${isEN()?fmt(v*W):v+"萬"}</button>`).join("")
      + `<button class="amt-btn" data-amt="custom" aria-pressed="${![10,30,50].includes(G.amt/W)}">${L("自訂","Custom")}</button>`
      + `<button class="amt-btn" data-amt="all" aria-pressed="false">${L("全押","All-in")}</button>`;
    tabHTML = `
      <div class="quota"><span class="quota-item"><span>${L("買入／回補","Buys/Covers")}</span><b class="${2-p.buys===0?"zero":""}">${L(`剩 ${2-p.buys} 次`,`${2-p.buys} left`)}</b></span><span class="quota-item"><span>${L("賣出／做空","Sells/Shorts")}</span><b class="${2-p.sells===0?"zero":""}">${L(`剩 ${2-p.sells} 次`,`${2-p.sells} left`)}</b></span></div>
      <div class="stock-picker" role="group" aria-label="${L("選股（點了直接在下方下單）","Pick a stock — order right below")}">
        ${G.stocks.map(x=>`<button type="button" class="pick-chip${x.code===s.code?" sel":""}" data-pick-stock="${x.code}" aria-pressed="${x.code===s.code}" aria-label="${L("選取","Select")} ${stockName(x)}">
          <span class="pc-name">${stockName(x)}${p.holdings[x.code]?`<span class="pc-pos long">${L("持","L")}</span>`:((p.shorts||{})[x.code]?`<span class="pc-pos short">${L("空","S")}</span>`:"")}${intelOwner && intelOwner.intel.code===x.code?`<span aria-hidden="true">🔮</span>`:""}</span>
          <span class="pc-price">${x.price.toFixed(x.price<100?1:0)}</span>
          <span class="pc-move ${x.lastMove>0?"up":(x.lastMove<0?"down":"dim")}">${x.lastMove!=null?pct(x.lastMove):"—"}</span>
        </button>`).join("")}
      </div>
      <div class="sel-line"><b>${s.code} ${stockName(s)}</b> <span class="mono">${L("現價","Price")} ${s.price.toFixed(s.price<100?1:0)}</span><span class="dim">${h?L(`・持有 ${fmt(h.shares*s.price)}`,` · Long ${fmt(h.shares*s.price)}`):sh?L(`・空單 ${fmt(sh.shares*s.price)}`,` · Short ${fmt(sh.shares*s.price)}`):L("・未持有"," · No position")}</span></div>
      <div class="amt-row">${amtChips}</div>
      <div class="amt-custom">${L("自訂金額（萬）","Custom amount (NT$10k)")}
        <input id="amtInput" type="number" min="1" step="0.01" value="${+(G.amt/W).toFixed(4)}" aria-label="${L("自訂金額，單位萬元","Custom amount in NT$10k")}">
        <span class="dim" id="amtExact">= ${fmtFull(G.amt)}<span class="amt-exact-note">${L("（整股取整，成交以確認窗為準）"," (whole shares; confirm window is exact)")}</span></span>
      </div>
      <div class="amt-hint${G.amt>maxBuyAmount(p)?" over":""}" id="amtHint" aria-live="polite">${amtHintHTML(p, G.amt)}</div>
      <div class="ol-error" id="amtError" role="alert"></div>
      <div class="trade-btns">
        <button class="buy-btn" id="buyBtn" ${(!canTrade||p.buys>=2||sh)?"disabled":""} title="${sh?L("有空單，先回補才能買入","Cover your short before buying"):""}">${L("買入","Buy")} ${fmt(G.amt)}</button>
        <button class="sell-btn" id="sellBtn" ${(!canTrade||p.sells>=2||!h)?"disabled":""} title="${!h?L("未持有，無法賣出","Nothing held to sell"):""}">${L("賣出","Sell")} ${fmt(G.amt)}</button>
        <button class="short-btn" id="shortBtn" ${(!canTrade||p.sells>=2||s.sector==="etf"||!G.margin||mom||h)?"disabled":""} title="${s.sector==="etf"?L("高股息ETF不可做空","Dividend ETF cannot be shorted"):h?L("持有多單，先全賣才能做空","Sell your long before shorting"):!G.margin?L("本局融資融券已關閉","Margin/shorting is off"):mom?L("媽媽管控：不能新做空","Mom control: no new shorts"):""}">${L("融券做空","Short")} ${fmt(G.amt)}</button>
        <button class="cover-btn" id="coverBtn" ${(!canTrade||p.buys>=2||!sh)?"disabled":""} title="${!sh?L("無空單，不用回補","No short to cover"):""}">${L("回補空單","Cover")} ${fmt(G.amt)}</button>
      </div>
      ${(!sh||s.sector==="etf")?`<div class="trade-note">${!sh?L("無空單：「回補空單」已禁用。","No short position: Cover is disabled."):""}${s.sector==="etf"?L("高股息ETF不可做空：「融券做空」已禁用。","Dividend ETF cannot be shorted: Short is disabled."):""}</div>`:""}
      <div class="sell-sub">
        ${sh
          ? `<button class="ghost-btn" id="coverHalfBtn" ${(!canTrade||p.buys>=2)?"disabled":""}>${L("回補一半","Cover Half")}</button>
             <button class="ghost-btn" id="coverAllBtn" ${(!canTrade||p.buys>=2)?"disabled":""}>${L("全部回補","Cover All")}</button>`
          : `<button class="ghost-btn" id="sellHalfBtn" ${(!canTrade||p.sells>=2||!h)?"disabled":""}>${L("賣一半","Sell Half")}</button>
             <button class="ghost-btn" id="sellAllBtn" ${(!canTrade||p.sells>=2||!h)?"disabled":""}>${L("全賣","Sell All")}</button>`}
      </div>
      <div class="sel-stock">
        <span class="nm">${s.code} ${stockName(s)}</span> <span class="dim">${sectorName(s)}</span>${intelOwner && intelOwner.intel.code===s.code?` <span class="intel-badge">🔮 ${L("股神情報","Guru Intel")} ${intelOwner.intel.dir==="漲"?"▲":(intelOwner.intel.dir==="跌"?"▼":"—")} ${isEN()?(intelOwner.intel.dir==="漲"?"UP":(intelOwner.intel.dir==="跌"?"DOWN":"FLAT")):intelOwner.intel.dir}</span>`:""}<br>
        <span class="mono">${L("現價","Price")} <b>${s.price.toFixed(s.price<100?1:0)}</b></span>
        ${h?`<span class="dim">${L(`・持有 ${Math.floor(h.shares).toLocaleString("zh-TW")} 股（均價 ${h.avg.toFixed(1)}，市值 ${fmt(h.shares*s.price)}）`,
            ` · Long ${Math.floor(h.shares).toLocaleString("en-US")} sh (avg ${h.avg.toFixed(1)}, value ${fmt(h.shares*s.price)})`)}</span>`
          : sh?`<span class="dim">${L(`・空單 ${Math.floor(sh.shares).toLocaleString("zh-TW")} 股（做空均價 ${sh.avg.toFixed(1)}，空單負債 ${fmt(sh.shares*s.price)}，未實現損益 <b class="${sh.avg>=s.price?"up":"down"}">${sh.avg>=s.price?"+":""}${fmt((sh.avg-s.price)*sh.shares)}</b>）`,
            ` · Short ${Math.floor(sh.shares).toLocaleString("en-US")} sh (short avg ${sh.avg.toFixed(1)}, liability ${fmt(sh.shares*s.price)}, unrealized <b class="${sh.avg>=s.price?"up":"down"}">${sh.avg>=s.price?"+":""}${fmt((sh.avg-s.price)*sh.shares)}</b>)`)}</span>`
          : `<span class="dim">${L("・未持有・無空單"," · No position")}</span>`}
        <div style="margin-top:5px">${trendBadgeHTML(s)}
          <span class="dim" style="font-size:.82rem">${L(`上月 ${s.lastMove!=null?pct(s.lastMove):"—"}・趨勢 ${pct(Math.round(trendOf(s)))}`,
            `Last ${s.lastMove!=null?pct(s.lastMove):"—"} · Trend ${pct(Math.round(trendOf(s)))}`)}</span></div>
        <div>${past3HTML(s, true)}</div>
        <div class="dim" style="font-size:.82rem">${stockNote(s)}${s.sector==="etf"?L(`・本月配息率 ${(G.etfRate*100).toFixed(0)}%`,` · Dividend ${(G.etfRate*100).toFixed(0)}%/mo`):""}${s.code==="2330"?L(`・目前佔大盤權重 <b>${Math.round((G.tsmcWeight||0.5)*100)}%</b>（40～60% 浮動，台積電越強權重越高）${G.marketLastMove!=null?`・上月大盤 ${pct(G.marketLastMove)}（台積電 ${pct(G.tsmcLastMove||0)}×權重＋其他股票 ${pct(G.restLastMove||0)}）`:""}`,
          ` · Index weight now <b>${Math.round((G.tsmcWeight||0.5)*100)}%</b> (floats 40–60%)${G.marketLastMove!=null?` · Index last mo ${pct(G.marketLastMove)} (TSMC ${pct(G.tsmcLastMove||0)} x weight + others ${pct(G.restLastMove||0)})`:""}`):""}</div>
        ${s.float?`<div style="margin-top:5px"><span class="chip-badge${concentration(s)>=0.5?" hot":""}">${L(`籌碼集中度 ${Math.round(concentration(s)*100)}%・剩 ${fmt(floatRoom(s))}`,
          `Concentration ${Math.round(concentration(s)*100)}% · left ${fmt(floatRoom(s))}`)}</span>
          <span class="dim" style="font-size:.82rem">${L("大買推價、大賣砸盤（≤6%/筆、≤10%/月）", "Big buys push up, sells smash (≤6%, ≤10%/mo)")}</span></div>`:""}
      </div>
      ${quotaBoxHTML(p, mom)}
      ${G.tradeMsg && (!online || G.tradeMsgSeat===viewerSeat())?`<div class="result-box" style="margin-top:11px">${tr(G.tradeMsg)}</div>`:""}
      ${mom
        ? `<div class="trade-note">${L(`<b style="color:var(--up)">媽媽管控</b>：現金買 <b>ETF</b>（現金 ${fmt(Math.max(0,p.cash))}），可賣／回補，<b>不能新做空</b>。交易後本月不能用特殊行動。`,
            `<b style="color:var(--up)">Mom control</b>: cash-buy <b>ETF</b> (${fmt(Math.max(0,p.cash))}), sell/cover OK, <b>no new shorts</b>. Trading locks special.`)}</div>`
        : G.margin
        ? `<div class="trade-note">${L(`上限：融資 1 倍、總部位 2 倍、空單 1 倍。做空<b>跌賺漲賠</b>；高股息ETF不可空。交易後本月不能用特殊行動。`,
            `Caps: margin 1x, gross 2x, shorts 1x. Shorts <b>profit on falls</b>; dividend ETF unshortable. Trading locks special.`)}</div>`
        : `<div class="trade-note">${L(`融資／做空關閉：可買 ${fmt(maxBuyAmount(p))}（僅現金），空單可回補。交易後本月不能用特殊行動。`,
            `Margin off: buy room ${fmt(maxBuyAmount(p))} cash only. Trading locks special.`)}</div>`}`;
  } else if(G.tab==="special") {
    tabHTML = onlyfansReminderHTML(p)
      + `<div class="trade-note" style="margin:0 0 10px">${p.specialUsed
        ? L("本月已使用特殊行動：不能反悔，已自動完成，不能交易。","Special used: no take-backs — auto-done, no trading.")
        : p.traded ? L("本月已交易，特殊行動鎖定。","Traded this month — special locked.")
        : L("交易與特殊行動二選一：特殊行動執行後不能反悔，本月自動完成、不能交易。","Trade or special, pick one: a special cannot be undone — it auto-completes your month and locks trading.")}</div>`
      + actionsFor(p).map(a=>{
      const momBlock = mom && !MOM_SAFE_ACTIONS.has(a.id);
      const dis = momBlock ? L("媽媽擋下：太冒險","Mom blocks: too risky") : a.disabled;
      const enAct = ACTION_EN[a.id];
      const aName = isEN() ? (a.enName || (enAct ? enAct[0] : tr(a.name))) : a.name;
      const aDesc = isEN() ? (a.enDesc || (enAct ? enAct[1] : tr(a.desc))) : a.desc;
      return `
      <div class="action-card ${G.confirmAction===a.id?"confirming":""}${a.id==="onlyfans"&&(!a.disabled||p.onlyfansActive)?" sprint":""}${a.id==="onlyfans"&&a.disabled&&!p.onlyfansActive?" locked":""}">
        <div class="a-name">${aName}${a.id==="onlyfans"&&p.onlyfansActive?` <span class="chip" style="border-color:#db2777;color:#db2777">${L("續拍中・被動收入","Auto-continuing · passive")}</span>`:a.id==="onlyfans"&&!a.disabled?` <span class="chip" style="border-color:#db2777;color:#db2777">${L("已解鎖","Unlocked")}</span>`:""}${mom?(momBlock
          ? ` <span class="chip" style="border-color:var(--up);color:var(--up)">${L("媽媽擋下","Mom blocks")}</span>`
          : ` <span class="chip" style="border-color:var(--down);color:var(--down)">${L("媽媽核准","Mom approves")}</span>`):""}</div>
        <div class="a-desc">${aDesc}</div>
        ${G.confirmAction===a.id
          ? `<div class="confirm-row">
               <button class="a-btn" data-confirm="${a.id}" ${momBlock?"disabled":""}>${L("確定執行（不能反悔・自動完成本月）","Confirm (no take-backs · auto-done)")}</button>
               <button class="ghost-btn" data-cancel="1">${L("取消","Cancel")}</button>
             </div>`
          : `<button class="a-btn" data-action="${a.id}" ${(!canSpecial||dis)?"disabled":""}>
               ${dis ? tr(dis) : L("使用","Use")}</button>`}
      </div>`;}).join("")
      + `<div class="trade-note">${L("每月 1 次，執行後不能反悔並自動完成本月。","1/mo; once executed it cannot be undone and auto-completes the month.")}${p.traded?L("已交易，鎖定。"," Traded — locked."):""}</div>`;
  } else {
    /* News tab: the headline + assets render above the grid; the
       panel itself stays hidden, this is only a fallback. */
    tabHTML = `<div class="trade-note">${L("看完新聞，去上方「交易」或「特殊行動」，最後按右上「操作完成」。","Read the news, then Trade or Special up top, and tap Done at the top right.")}</div>`;
  }
  const holdingsRows = positionRowsHTML(p);
  $("actionPanel").innerHTML = `
    ${intelBarHTML}
    <div class="turn-head">
      <div class="role-badge"><img src="${r.img}" alt="${r.name}仿真人頭像"></div>
      <div>
        <div class="turn-name" style="color:${p.color}">${online
          ? L(`${esc(p.name)}（你）・同時行動中`,`${esc(p.name)} (you) · simultaneous turns`)
          : L(`${esc(p.name)} 的回合`,`${esc(p.name)}'s Turn`)}</div>
        <div class="turn-role">${roleName(r)}・${incomeDesc(p)}・${L("生活費","Living")} ${fmt(r.living)}/${L("月","mo")}${p.luck>0?L(`・陰德加持 ${p.luck} 個月`,` · Karma +10% ${p.luck}mo`):""}${p.pending.length?L(`・待產中（第 ${p.pending[0].month} 個月出生）`,` · Baby due month ${p.pending[0].month}`):""}</div>
      </div>
    </div>
    ${G.tab==="trade" ? "" : kvHTML(p, mom)}
    ${mom?`<div class="mom-banner">
      <div class="mom-badge" aria-hidden="true">媽</div>
      <div>
        <div class="mom-title">${L("媽媽管控","Mom Control")}</div>
        <div>${L(`淨資產 ${fmt(netWorth(p))} &lt;5 萬：只能<b>賣、回補、現金買 ETF、安全行動</b>。回 5 萬解除。${p.cash<0 && grossValue(p)===0 ? `目前欠款 <b>${fmt(-p.cash)}</b>（非融資負債、<b>不收融資利息</b>）：靠薪水＋安全行動（如演講費）慢慢還；淨資產跌破 -100 萬會破產重置現金 10 萬。` : ""}`,
          `Net worth ${fmt(netWorth(p))} &lt;NT$50k: <b>sell, cover, cash-buy ETF, safe actions</b> only. Lifts at NT$50k.${p.cash<0 && grossValue(p)===0 ? ` Debt <b>${fmt(-p.cash)}</b> is not margin debt and charges <b>no margin interest</b>: repay from salary + safe actions (e.g. speaking fees); below -NT$1M, bankruptcy resets cash to NT$100k.` : ""}`)}</div>
      </div>
    </div>`:""}
    ${p.specialResult?`<div class="result-box"><b class="t">${L("行動結果","Action Result")}</b>${tr(p.specialResult)}
      <div class="dim" style="font-size:.85rem;margin-top:4px">${L("特殊行動不能反悔，已自動完成本月，不能再交易。","Special cannot be undone — month auto-completed, no more trading.")}</div></div>`:""}
    ${online && p.done?`<div class="result-box" style="border-color:#2fbf8f"><b class="t">${L("✓ 你已完成本月","✓ You're done this month")}</b>${p.specialUsed
      ? L("特殊行動已執行、不能反悔，本月自動完成，不用再按完成。等其他人完成或時間到；大家的交易與特殊行動排隊各播 3 秒，最後一個播完就結算。","Your special is executed and cannot be undone — the month auto-completed, no Done tap needed. Waiting for everyone else or the clock; trades and specials queue up, 3 seconds each, settlement after the last.")
      : L("已鎖定，不能反悔、不能再交易。等其他人完成或時間到；大家的交易與特殊行動排隊各播 3 秒，最後一個播完就結算。","Locked in — no take-backs, no more trading. Waiting for everyone else or the clock; trades and specials queue up, 3 seconds each, settlement after the last.")}</div>`:""}
    ${online && pending?`<div class="result-box"><b class="t">${L("送出中…","Sending…")}</b>${L("行動已送出排隊，依送達順序成交（籌碼衝擊照順序算），結果馬上回來。","Your action is queued and fills in arrival order (chip impact in that order); result incoming.")}</div>`:""}
    <div class="tab-panel ${G.tab}" id="tabPanel" role="tabpanel">${tabHTML}</div>
    ${G.tab==="trade" ? kvHTML(p, mom) : ""}
    <div class="holdings">
      <h3 style="font-size:.95rem">${(G.mode==="online" && viewerSeat()!==G.players.indexOf(p)) ? L(`${esc(p.name)} 的部位`,`${esc(p.name)}'s Positions`) : L("我的部位","My Positions")}</h3>
      ${holdingsRows?`<table>${holdingsRows}</table>`:`<div class="empty">${L("空手。看壞哪檔就做空它。","Flat. Bearish? Short it.")}</div>`}
    </div>`;
  /* bind (the top-right 操作完成 button binds in layoutTurnTabs) */
  bindGuruPeekBtn("guruPeekBtn", p);
  bindGuruPeekBtn("guruPeekBtnNews", p);
  layoutTurnTabs();
  if(G.tab==="trade"){
    /* Pick-and-order in one viewport: the 8-stock picker sits
       directly above the amount + buy/sell controls, so selecting
       never needs a scroll down to the market table and back up. */
    document.querySelectorAll("[data-pick-stock]").forEach(b=>b.addEventListener("click",()=>{
      if(G.selectedCode===b.dataset.pickStock) return;
      G.selectedCode = b.dataset.pickStock; G.tradeMsg="";
      renderStocks(); renderActionPanel();
    }));
    document.querySelectorAll("[data-amt]").forEach(b=>b.addEventListener("click",()=>{
      if(b.dataset.amt==="custom"){
        const inp = $("amtInput");
        if(inp){ inp.focus(); inp.select(); }
        return;
      }
      if(b.dataset.amt==="all"){
        /* under mom control, all-in means cash only (no margin) */
        G.amt = mom ? Math.max(0, Math.floor(p.cash))
                    : Math.max(W, Math.floor(Math.max(maxBuyAmount(p), maxShortAmount(p))));
      } else G.amt = +b.dataset.amt;
      G.tradeMsg=""; renderActionPanel();
    }));
    const amtError = msg => { const el=$("amtError"); if(el) el.textContent = msg; };
    const setTradeBtnsEnabled = on => {
      ["buyBtn","sellBtn","shortBtn","coverBtn","sellHalfBtn","sellAllBtn","coverHalfBtn","coverAllBtn"]
        .forEach(id=>{ const b=$(id); if(b && !on) b.disabled = true; });
      if(on) renderActionPanel();
    };
    $("amtInput").addEventListener("change",e=>{
      const v = parseFloat(e.target.value);
      if(v>=1){ G.amt = Math.round(v*W); amtError(""); renderActionPanel(); }
      else amtError(L("金額至少 1 萬，請輸入 1 以上的數字（單位：萬）。","Amount must be at least NT$10k (1 in the box)."));
    });
    $("amtInput").addEventListener("input",e=>{
      const v = parseFloat(e.target.value);
      const hint = $("amtHint");
      if(!(v>=1)){
        /* Invalid (negative / zero / tiny / blank): keep the old amount
           out of reach — trade buttons disable until a valid amount,
           so nobody transacts the stale amount by accident. */
        amtError(L("金額至少 1 萬，請輸入 1 以上的數字（單位：萬）。","Amount must be at least NT$10k (1 in the box)."));
        if(hint) hint.textContent = L("金額無效，交易按鈕已暫停，改好金額再下單。","Invalid amount — trading paused until fixed.");
        setTradeBtnsEnabled(false);
        return;
      }
      amtError("");
      const wasDisabled = $("buyBtn") && $("buyBtn").disabled && !sh && canTrade && p.buys<2;
      G.amt = Math.round(v*W);
      if(wasDisabled){ renderActionPanel();
        const inp=$("amtInput"); if(inp){ inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
        return; }
      if(hint){ hint.innerHTML = amtHintHTML(p, G.amt);
        hint.classList.toggle("over", G.amt>maxBuyAmount(p)); }
      const exactEl=$("amtExact");
      if(exactEl) exactEl.innerHTML = `= ${fmtFull(G.amt)}<span class="amt-exact-note">${L("（整股取整，成交以確認窗為準）"," (whole shares; confirm window is exact)")}</span>`;
      document.querySelectorAll("[data-amt]").forEach(b=>{
        b.setAttribute("aria-pressed", String(b.dataset.amt==="custom" || +b.dataset.amt===G.amt)); });
      const bb=$("buyBtn"), sb=$("sellBtn"), shb=$("shortBtn"), cb=$("coverBtn");
      if(bb) bb.textContent = `${L("買入","Buy")} ${fmt(G.amt)}`;
      if(sb) sb.textContent = `${L("賣出","Sell")} ${fmt(G.amt)}`;
      if(shb) shb.textContent = `${L("融券做空","Short")} ${fmt(G.amt)}`;
      if(cb) cb.textContent = `${L("回補空單","Cover")} ${fmt(G.amt)}`;
    });
    $("buyBtn").addEventListener("click",()=>requestTrade("buy",G.amt));
    $("sellBtn").addEventListener("click",()=>requestTrade("sell",G.amt));
    $("shortBtn").addEventListener("click",()=>requestTrade("short",G.amt));
    $("coverBtn").addEventListener("click",()=>requestTrade("cover",G.amt));
    const sellHalfBtn = $("sellHalfBtn"), sellAllBtn = $("sellAllBtn");
    if(sellHalfBtn) sellHalfBtn.addEventListener("click",()=>{
      const hh=p.holdings[G.selectedCode]; if(hh) requestTrade("sell",hh.shares*stockByCode(G.selectedCode).price/2);
    });
    if(sellAllBtn) sellAllBtn.addEventListener("click",()=>{
      const hh=p.holdings[G.selectedCode]; if(hh) requestTrade("sell",hh.shares*stockByCode(G.selectedCode).price,{all:true});
    });
    const coverHalfBtn = $("coverHalfBtn"), coverAllBtn = $("coverAllBtn");
    if(coverHalfBtn) coverHalfBtn.addEventListener("click",()=>{
      const hh=(p.shorts||{})[G.selectedCode]; if(hh) requestTrade("cover",hh.shares*stockByCode(G.selectedCode).price/2);
    });
    if(coverAllBtn) coverAllBtn.addEventListener("click",()=>{
      const hh=(p.shorts||{})[G.selectedCode]; if(hh) requestTrade("cover",hh.shares*stockByCode(G.selectedCode).price,{all:true});
    });
  } else if(G.tab==="special") {
    document.querySelectorAll("[data-action]").forEach(b=>b.addEventListener("click",()=>{
      G.confirmAction = b.dataset.action; renderActionPanel();
    }));
    document.querySelectorAll("[data-cancel]").forEach(b=>b.addEventListener("click",()=>{
      G.confirmAction = null; renderActionPanel();
    }));
    document.querySelectorAll("[data-confirm]").forEach(b=>b.addEventListener("click",()=>{
      if(G.mode==="online" && window.__onlineSubmitSpecial){
        window.__onlineSubmitSpecial(b.dataset.confirm);
      } else runAction(b.dataset.confirm);
    }));
  }
}
/* ================= trade popup ================= */
function showTradePopup(o, silent){
  /* Trade result popup is for the acting player only. Online, the
     public result reaches other devices and the spectator screen
     through the synced board + month log (logMsg in doBuy/doSell/
     doShort/doCover) — never as a popup on someone else's screen,
     and never replayed to a spectator who joins later. */
  lastTradePopup = o;
  if(!silent) playSfx(o.ok ? "trade" : "fail", false);
  const icon = $("tradePopupIcon");
  icon.className = "trade-popup-icon " + (o.ok ? o.side : "fail");
  icon.textContent = o.ok ? "✓" : "✕";
  $("tradePopupTitle").innerHTML = tr(o.title);
  $("tradePopupBody").innerHTML =
    (o.reason ? `<div class="trade-popup-reason">${tr(o.reason)}</div>` : "")
    + (o.rows && o.rows.length
      ? `<div class="trade-popup-rows">${o.rows.map(([k,v]) =>
          `<div><span>${tr(k)}</span><span>${tr(v)}</span></div>`).join("")}</div>` : "")
    + (o.note ? `<div class="dim" style="font-size:.88rem">${tr(o.note)}</div>` : "");
  $("tradePopup").classList.remove("hidden");
  $("tradePopupOk").focus();
}
function closeTradePopup(){ lastTradePopup = null; $("tradePopup").classList.add("hidden"); }
/* Trade confirmation: every human buy/sell/short/cover (incl.
   sell-half/all, cover-half/all, all-in amounts) first shows a
   preview — stock, shares, amount, cash-vs-margin split, chip-pool
   impact, and estimated P&L vs average cost for sells/covers.
   Confirm executes through the same do* functions (which
   re-validate); cancel changes nothing and costs no trade count.
   The CPU calls do* directly with silent:true and never sees this. */
let pendingTrade = null;
function requestTrade(side, amount, opts){
  opts = opts || {};
  const p=panelPlayer(), s=stockByCode(G.selectedCode);
  amount = Math.floor(amount);
  if(!(amount>=1)){
    showTradePopup({ok:false, side, title:L("金額無效","Invalid Amount"),
      reason:L("金額至少要大於 0（自訂金額至少 1 萬）。","Amount must be over 0 (custom amount at least NT$10k)."),
      rows:[["股票", L(`${s.code} ${s.name}`, `${s.code} ${stockName(s)}`)]]});
    return;
  }
  const h=p.holdings[s.code], sh=(p.shorts||{})[s.code];
  const pre=s.price;
  const rows=[["股票", L(`${s.code} ${s.name}（現價 ${pre.toFixed(1)}）`,
                         `${s.code} ${stockName(s)} (price ${pre.toFixed(1)})`)]];
  let title="", warn="", note="";
  const impactRow = exec => ["預估成交價", s.float
    ? L(`${exec.toFixed(1)}（籌碼衝擊 ${pct(Math.round((exec/pre-1)*1000)/10)}，單筆上限 6%・同月累計上限 10%）`,
        `${exec.toFixed(1)} (impact ${pct(Math.round((exec/pre-1)*1000)/10)}, cap 6%/trade, 10%/mo)`)
    : L(`${exec.toFixed(1)}（ETF 無籌碼衝擊）`, `${exec.toFixed(1)} (ETF, no impact)`)];
  if(side==="buy"){
    title=L("確認買入？","Confirm Buy?");
    const exec=impactExecPrice(s,amount,+1);
    const shares=Math.floor(amount/exec), actual=Math.floor(shares*exec);
    const cashUsed=Math.min(actual,Math.max(0,p.cash)), marginUsed=actual-cashUsed;
    rows.push(["買入金額", fmtFull(amount)],
      ["成交金額", L(`${fmtFull(actual)}（整股取整，未用 ${fmt(amount-actual)}）`,
                    `${fmtFull(actual)} (whole shares, ${fmt(amount-actual)} unused)`)],
      ["成交股數", L(`${shares.toLocaleString("zh-TW")} 股`, `${shares.toLocaleString("en-US")} shares`)],
      impactRow(exec),
      ["現金／融資拆分", marginUsed>0
        ? L(`現金 ${fmt(cashUsed)}＋融資 ${fmt(marginUsed)}（融資負債變 ${fmt(marginDebt(p)+marginUsed)}／上限 ${fmt(marginLimit(p))}，月息 2%）`,
            `Cash ${fmt(cashUsed)} + margin ${fmt(marginUsed)} (debt becomes ${fmt(marginDebt(p)+marginUsed)} / limit ${fmt(marginLimit(p))}, 2%/mo)`)
        : L(`全用現金 ${fmt(cashUsed)}，不用融資`, `All cash ${fmt(cashUsed)}, no margin`)],
      ["交易後現金", fmtFull(p.cash-actual)],
      ["本月買入／回補剩餘", L(`${2-p.buys} 次（確認後剩 ${Math.max(0,1-p.buys)} 次）`,
                              `${2-p.buys} left (${Math.max(0,1-p.buys)} after this)`)]);
    if(s.float) rows.push(["籌碼集中度", L(`${Math.round(concentration(s)*100)}%・剩餘可買約 ${fmt(floatRoom(s))}`,
                                          `${Math.round(concentration(s)*100)}% · ~${fmt(floatRoom(s))} left`)]);
    if(p.specialUsed) warn=L("本月已使用特殊行動，不能再交易。","Special used — no trading this month.");
    else if(p.buys>=2) warn=L("本月買入／回補次數已用完（每月最多 2 次）。","No buys/covers left (max 2/mo).");
    else if(sh) warn=L(`你還欠著 ${s.name} 的空單，不能同時買入做多，先回補空單。`,
                       `You owe a ${stockName(s)} short — cover it before buying long.`);
    else if(momLocked(p) && s.sector!=="etf") warn=L("媽媽管控中：只能用現金買高股息ETF，這筆會被擋下。",
                                                     "Mom control: cash-buy dividend ETF only — blocked.");
    else if(momLocked(p) && amount>p.cash) warn=L("媽媽管控中：不能融資買入，金額超過現金。",
                                                  "Mom control: no margin buying; amount exceeds cash.");
    else if(amount>maxBuyAmount(p) && !(momLocked(p) && s.sector==="etf")) warn=L(`超過可買額度 ${fmt(maxBuyAmount(p))}（總部位上限淨資產 2 倍），確認也會被擋下。`,
                                           `Exceeds buy room ${fmt(maxBuyAmount(p))} (gross cap 2x net worth) — blocked.`);
    else if(amount>floatRoom(s)) warn=L(`超過剩餘籌碼約 ${fmt(floatRoom(s))}，確認也會被擋下。`,
                                        `Exceeds remaining float ~${fmt(floatRoom(s))} — blocked.`);
    else if(shares<1) warn=L(`金額不足買 1 股（預估成交價 ${exec.toFixed(1)}）。`,
                             `Not enough for 1 share (est. price ${exec.toFixed(1)}).`);
    note=L("交易後本月不能用特殊行動。","Trading locks special this month.");
  } else if(side==="sell"){
    title=L("確認賣出？","Confirm Sell?");
    const target=h?Math.min(amount,Math.floor(h.shares*pre)):0;
    const exec=impactExecPrice(s,target,-1);
    const sharesSold=h?((opts.all||amount>=h.shares*pre)?Math.floor(h.shares)
      :Math.min(Math.floor(h.shares),Math.floor(target/pre+1e-9))):0;
    const proceeds=Math.floor(sharesSold*exec);
    const profit=h?Math.round(proceeds-sharesSold*h.avg):0;
    const profitPct=h&&h.avg? (exec/h.avg-1)*100 : 0;
    rows.push(["賣出金額", opts.all?L("全賣","Sell all")
      : (h && amount>target)
        ? L(`想賣 ${fmtFull(amount)}，超過持股市值 ${fmtFull(target)}，實際全賣`,
            `Want ${fmtFull(amount)} — above holding value ${fmtFull(target)}; selling all`)
        : fmtFull(amount)],
      ["成交金額（入帳）", L(`${fmtFull(proceeds)}（整股向下取整，不超過輸入額）`,
                            `${fmtFull(proceeds)} (whole shares, never above entered)`)],
      ["成交股數", L(`${sharesSold.toLocaleString("zh-TW")} 股${h&&sharesSold>=Math.floor(h.shares)?"（全數賣出）":""}`,
                    `${sharesSold.toLocaleString("en-US")} shares${h&&sharesSold>=Math.floor(h.shares)?" (all sold)":""}`)],
      impactRow(exec),
      ["持股均價", h?h.avg.toFixed(1):"—"],
      ["預估損益", `<span class="confirm-pl ${profit>=0?"up":"down"}">${profit>=0?"+":""}${fmt(profit)} (${pct(Math.round(profitPct*10)/10)})</span>`],
      ["交易後現金", fmtFull(p.cash+proceeds)],
      ["本月賣出／做空剩餘", L(`${2-p.sells} 次（確認後剩 ${Math.max(0,1-p.sells)} 次）`,
                              `${2-p.sells} left (${Math.max(0,1-p.sells)} after this)`)]);
    if(p.specialUsed) warn=L("本月已使用特殊行動，不能再交易。","Special used — no trading this month.");
    else if(p.sells>=2) warn=L("本月賣出／做空次數已用完（每月最多 2 次）。","No sells/shorts left (max 2/mo).");
    else if(!h) warn=sh?L(`你沒有持有 ${s.name} 多單，你欠的是空單——平倉請用「回補空單」。`,
                          `No ${stockName(s)} long — you owe a short. Use Cover to close it.`)
                       :L(`你沒有持有 ${s.name}，無法賣出。`,
                          `You don't hold ${stockName(s)} — nothing to sell.`);
    else if(sharesSold<1) warn=L(`金額不足賣 1 股（現價 ${pre.toFixed(1)}）。`,
                                 `Not enough to sell 1 share (price ${pre.toFixed(1)}).`);
    note=L("預估損益僅供參考。交易後本月不能用特殊行動。","Est. P&L is indicative. Trading locks special this month.");
  } else if(side==="short"){
    title=L("確認融券做空？","Confirm Short?");
    const exec=impactExecPrice(s,amount,-1);
    const shares=Math.floor(amount/exec), actual=Math.floor(shares*exec);
    rows.push(["做空金額", fmtFull(amount)],
      ["成交金額（收現金）", L(`${fmtFull(actual)}（整股向下取整，不超過輸入額）`,
                              `${fmtFull(actual)} (whole shares, never above entered)`)],
      ["借券股數", L(`${shares.toLocaleString("zh-TW")} 股`, `${shares.toLocaleString("en-US")} shares`)],
      impactRow(exec),
      ["交易後現金", fmtFull(p.cash+actual)],
      ["空單負債（交易後）", L(`${fmt(shortsValue(p)+actual)}／上限 ${fmt(shortLimit(p))}（淨資產 1 倍）`,
                              `${fmt(shortsValue(p)+actual)} / limit ${fmt(shortLimit(p))} (1x net worth)`)],
      ["借券費", L("每月 2%（以空單市值計，月底扣款）","2%/mo on short value, month-end")],
      ["本月賣出／做空剩餘", L(`${2-p.sells} 次（確認後剩 ${Math.max(0,1-p.sells)} 次）`,
                              `${2-p.sells} left (${Math.max(0,1-p.sells)} after this)`)]);
    if(p.specialUsed) warn=L("本月已使用特殊行動，不能再交易。","Special used — no trading this month.");
    else if(p.sells>=2) warn=L("本月賣出／做空次數已用完（每月最多 2 次）。","No sells/shorts left (max 2/mo).");
    else if(!G.margin) warn=L("本局融資融券已關閉，不能做空。","Margin/shorting is off this game.");
    else if(momLocked(p)) warn=L("媽媽管控中：不能新做空（可以回補既有空單）。",
                                 "Mom control: no new shorts (covering is allowed).");
    else if(s.sector==="etf") warn=L("高股息ETF不可做空。","Dividend ETF cannot be shorted.");
    else if(h) warn=L(`你還持有 ${s.name} 多單，不能同時做空，先全賣出。`,
                      `You hold ${stockName(s)} long — sell it all before shorting.`);
    else if(amount>maxShortAmount(p)) warn=L(`超過可做空額度 ${fmt(maxShortAmount(p))}（空單上限淨資產 1 倍），確認也會被擋下。`,
                                             `Exceeds short room ${fmt(maxShortAmount(p))} (short cap 1x net worth) — blocked.`);
    else if(shares<1) warn=L(`金額不足做空 1 股（預估成交價 ${exec.toFixed(1)}）。`,
                             `Not enough to short 1 share (est. price ${exec.toFixed(1)}).`);
    note=L("跌賺漲賠，漲太多強制回補。交易後本月不能用特殊行動。",
           "Profit on falls; big rallies force cover. Trading locks special this month.");
  } else { /* cover */
    title=L("確認回補空單？","Confirm Cover?");
    const target=sh?Math.min(amount,Math.floor(sh.shares*pre)):0;
    const exec=impactExecPrice(s,target,+1);
    const sharesCovered=sh?((opts.all||amount>=sh.shares*pre)?Math.floor(sh.shares)
      :Math.min(Math.floor(sh.shares),Math.floor(target/exec+1e-9))):0;
    const cost=Math.floor(sharesCovered*exec);
    const profit=sh?Math.round((sh.avg-exec)*sharesCovered):0;
    const profitPct=sh&&sh.avg? (sh.avg/exec-1)*100 : 0;
    rows.push(["回補金額", opts.all?L("全部回補","Cover all")
      : (sh && amount>target)
        ? L(`想回補 ${fmtFull(amount)}，超過空單負債 ${fmtFull(target)}，實際全數回補`,
            `Want ${fmtFull(amount)} — above short liability ${fmtFull(target)}; covering all`)
        : fmtFull(amount)],
      ["成交金額（支出）", L(`${fmtFull(cost)}（整股向下取整${opts.all?"":"，不超過輸入額"}）`,
                            `${fmtFull(cost)} (whole shares${opts.all?"":", never above entered"})`)],
      ["成交股數", L(`${sharesCovered.toLocaleString("zh-TW")} 股${sh&&sharesCovered>=Math.floor(sh.shares)?"（全數回補）":""}`,
                    `${sharesCovered.toLocaleString("en-US")} shares${sh&&sharesCovered>=Math.floor(sh.shares)?" (all covered)":""}`)],
      impactRow(exec),
      ["做空均價", sh?sh.avg.toFixed(1):"—"],
      ["預估損益", `<span class="confirm-pl ${profit>=0?"up":"down"}">${profit>=0?"+":""}${fmt(profit)} (${pct(Math.round(profitPct*10)/10)})</span>`],
      ["交易後現金", fmtFull(p.cash-cost)],
      ["本月買入／回補剩餘", L(`${2-p.buys} 次（確認後剩 ${Math.max(0,1-p.buys)} 次）`,
                              `${2-p.buys} left (${Math.max(0,1-p.buys)} after this)`)]);
    if(p.specialUsed) warn=L("本月已使用特殊行動，不能再交易。","Special used — no trading this month.");
    else if(p.buys>=2) warn=L("本月買入／回補次數已用完（每月最多 2 次）。","No buys/covers left (max 2/mo).");
    else if(!sh) warn=L(`你沒有 ${s.name} 的空單，不用回補。`,
                        `No ${stockName(s)} short — nothing to cover.`);
    else if(sharesCovered<1) warn=L(`金額不足回補 1 股（預估成交價 ${exec.toFixed(1)}）。`,
                                    `Not enough to cover 1 share (est. price ${exec.toFixed(1)}).`);
    note=L("預估損益僅供參考。交易後本月不能用特殊行動。","Est. P&L is indicative. Trading locks special this month.");
  }
  pendingTrade = {side, amount, all:!!opts.all};
  const icon=$("tradeConfirmIcon");
  icon.className="trade-popup-icon "+side;
  icon.textContent="?";
  $("tradeConfirmTitle").innerHTML=title;
  $("tradeConfirmBody").innerHTML =
    (warn?`<div class="confirm-warn">${tr(warn)}</div>`:"")
    + `<div class="trade-popup-rows">${rows.map(([k,v])=>
        `<div><span>${tr(k)}</span><span>${tr(v)}</span></div>`).join("")}</div>`
    + (note?`<div class="dim" style="font-size:.88rem;text-align:left">${tr(note)}</div>`:"");
  const okBtn=$("tradeConfirmOk");
  okBtn.disabled = !!warn;
  okBtn.textContent = warn ? L("無法執行","Cannot Execute") : L("確認執行","Confirm");
  $("tradeConfirmCancel").textContent = L("取消","Cancel");
  $("tradeConfirm").classList.remove("hidden");
  (warn?$("tradeConfirmCancel"):okBtn).focus();
}
function closeTradeConfirm(){ pendingTrade=null; $("tradeConfirm").classList.add("hidden"); }
function confirmPendingTrade(){
  if(!pendingTrade) return;
  const {side, amount, all} = pendingTrade;
  closeTradeConfirm();
  if(G.mode==="online" && window.__onlineSubmitTrade){
    window.__onlineSubmitTrade(side, amount, {code:G.selectedCode, all:!!all});
    return;
  }
  if(side==="buy") doBuy(amount);
  else if(side==="sell") doSell(amount, {all});
  else if(side==="short") doShort(amount);
  else doCover(amount, {all});
}
/* Online trade bookkeeping for the driver/feed: structured detail
   for the actor's result popup + live feed, and guru trade log
   lines marked secret (filtered on every other device). */
function tradeLog(p, html){
  logMsg((G.mode==="online" && p.roleId==="guru" ? GURU_LOG_MARK : "") + html);
}
function setTradeDetail(p, detail){
  G.tradeMsgSeat = G.players.indexOf(p);
  G.lastTradeDetail = detail;
}
function doBuy(amount, opts){
  opts = opts || {};
  const p=cur(), s=stockByCode(opts.code || G.selectedCode);
  if(!s){ /* unknown code (stale/malformed move): fail the
       trade, never crash the driver batch applying it; the event
       carries code:null so the recorded battle stays valid */
    G.tradeMsg = bi("找不到這檔股票，交易未成交。","Unknown stock — trade not filled.");
    G.lastTradeDetail = {ok:false, side:"buy", code:null,
      amount:Math.floor(amount)||0, reason:G.tradeMsg};
    renderGame();
    return false;
  }
  amount = Math.floor(amount);
  const fail = (reason, title) => {
    G.tradeMsg = reason;
    setTradeDetail(p, {ok:false, side:"buy", code:s.code, stockName:s.name, stockNameEn:STOCK_EN[s.code]||s.name, amount:Math.floor(amount)||0, reason});
    renderGame();
    if(opts.silent) return false;
    showTradePopup({ ok:false, side:"buy",
      title: title || bi(`買入失敗 <span class="en" lang="en">Buy Failed</span>`, "Buy Failed"),
      reason,
      rows:[["股票", bi(`${s.code} ${s.name}`, `${s.code} ${STOCK_EN[s.code]||s.name}`)],
            ["想買金額", fmtFull(amount)],
            ["現金", fmtFull(p.cash)],
            ["淨資產", fmt(netWorth(p))],
            ["融資額度", G.margin
              ? `上限 ${fmt(marginLimit(p))}（淨資產 1 倍）・已用 ${fmt(marginDebt(p))}・剩餘 ${fmt(Math.max(0,marginLimit(p)-marginDebt(p)))}`
              : "本局關閉（上限 0）"],
            ["總部位額度", G.margin
              ? `上限 ${fmt(grossLimit(p))}（淨資產 2 倍）・已用 ${fmt(grossValue(p))}・剩餘可開 ${fmt(maxBuyAmount(p))}`
              : "—"],
            ["可買額度", momLocked(p)
              ? fmtFull(Math.max(0,p.cash)) + "（媽媽管控：僅現金買高股息ETF）"
              : fmtFull(maxBuyAmount(p))]] });
  };
  if(p.specialUsed) return fail(bi("本月已使用特殊行動，不能再交易。","Special used — no trading this month."));
  if(p.buys>=2) return fail(bi("本月買入／回補次數已用完（每月最多 2 次）。","No buys/covers left (max 2/mo)."));
  if(!(amount>0)) return fail(bi("買入金額要大於 0。","Buy amount must be over 0."));
  if((p.shorts||{})[s.code])
    return fail(bi(`你還欠著 ${s.name} 的空單，不能同時買入做多。先<b>回補空單</b>，才能反手買入。`,
                   `You owe a ${STOCK_EN[s.code]||s.name} short — <b>cover it</b> before buying long.`));
  if(momLocked(p)){
    const momTitle = bi(`買入被媽媽擋下 <span class="en" lang="en">Blocked by Mom</span>`, "Blocked by Mom");
    if(s.sector!=="etf")
      return fail(bi(`媽媽擋下：資產低於 5 萬，${s.name} 單月震幅 17～51% 風險太高，可能造成負資產。只能用現金買低風險的<b>高股息ETF</b>，或賣股降風險。`,
             `Mom blocks: under NT$50k, ${STOCK_EN[s.code]||s.name} swings 17–51%/mo — too risky. Cash-buy the <b>dividend ETF</b> only, or sell to cut risk.`), momTitle);
    if(amount>p.cash)
      return fail(bi(`媽媽擋下：低資產不能融資買入。想買 ${fmtZh(amount)}，現金只有 ${fmtZh(Math.max(0,p.cash))}，最多用現金買這麼多高股息ETF。`,
                     `Mom blocks: no margin buying. You want ${fmtEn(amount)}, cash is ${fmtEn(Math.max(0,p.cash))} — that's your dividend-ETF max.`), momTitle);
  }
  if(amount > maxBuyAmount(p) && !(momLocked(p) && s.sector==="etf"))
    return fail(G.margin
      ? bi(`額度不足，被擋下：想買 ${fmtZh(amount)}，最多可買 ${fmtZh(maxBuyAmount(p))}。融資不是無限借錢——總部位上限＝淨資產 2 倍 ${fmtZh(grossLimit(p))}（已用 ${fmtZh(grossValue(p))}、剩餘 ${fmtZh(maxBuyAmount(p))}），融資負債上限＝淨資產 1 倍 ${fmtZh(marginLimit(p))}（已用 ${fmtZh(marginDebt(p))}）。現金餘額 ${fmtZh(p.cash)}。`,
           `Blocked: want ${fmtEn(amount)}, max buy ${fmtEn(maxBuyAmount(p))}. Gross cap 2x net worth ${fmtEn(grossLimit(p))} (used ${fmtEn(grossValue(p))}, room ${fmtEn(maxBuyAmount(p))}); margin cap 1x ${fmtEn(marginLimit(p))} (used ${fmtEn(marginDebt(p))}). Cash ${fmtEn(p.cash)}.`)
      : bi(`額度不足，被擋下：想買 ${fmtZh(amount)}，現金餘額只有 ${fmtZh(p.cash)}。本局融資融券已關閉，不能借錢買，只能用現金。`,
           `Blocked: want ${fmtEn(amount)}, cash only ${fmtEn(p.cash)}. Margin is off — cash only.`));
  if(amount > floatRoom(s))
    return fail(bi(`籌碼不足，被擋下：${s.name} 流通籌碼已被玩家買走 ${Math.round(concentration(s)*100)}%（籌碼集中度），市場上只剩約 ${fmtZh(floatRoom(s))} 可買，你想買 ${fmtZh(amount)}。想買更多，只能等別人賣出釋放籌碼。`,
                   `Blocked: players hold ${Math.round(concentration(s)*100)}% of ${STOCK_EN[s.code]||s.name}'s float; only ~${fmtEn(floatRoom(s))} left, you want ${fmtEn(amount)}. Wait for someone to sell.`));
  const prePrice = s.price;
  const execPrice = impactExecPrice(s, amount, +1);
  /* Whole shares only, rounded DOWN: actual spend never exceeds
     the entered amount (buy 50萬 -> at most 50萬 of whole shares). */
  const shares = Math.floor(amount/execPrice);
  if(shares<1) return fail(bi(`金額不足買 1 股：${s.name} 預估成交價 ${execPrice.toFixed(1)}，想買 ${fmtZh(amount)} 連 1 股都買不起。`,
                              `Not enough for 1 share of ${STOCK_EN[s.code]||s.name}: est. price ${execPrice.toFixed(1)}, you want ${fmtEn(amount)}.`));
  applyImpact(s, amount, +1); /* big buys push the price up */
  const impact = prePrice ? (execPrice/prePrice-1)*100 : 0;
  const actual = Math.floor(shares*execPrice);
  const h = p.holdings[s.code] || {shares:0, avg:0};
  h.avg = (h.avg*h.shares + actual)/(h.shares+shares);
  h.shares += shares; p.holdings[s.code]=h;
  p.cash -= actual; p.buys++; p.traded=true; p.stats.trades++;
  G.tradeMsg = bi(`買入 <b>${s.name}</b> ${shares.toLocaleString("zh-TW")} 股，實際成交 ${fmtZh(actual)}（輸入 ${fmtZh(amount)}，整股向下取整不超額）@ ${execPrice.toFixed(1)}${Math.abs(impact)>=0.05?`，大買推高股價 ${pct(Math.round(impact*10)/10)}`:""}。${p.cash<0?"現金為負，融資部位月底收 2% 利息。":""}`,
                  `Bought <b>${STOCK_EN[s.code]||s.name}</b> ${shares.toLocaleString("en-US")} shares for ${fmtEn(actual)} (entered ${fmtEn(amount)}, whole shares) @ ${execPrice.toFixed(1)}${Math.abs(impact)>=0.05?`, big buy pushed price ${pct(Math.round(impact*10)/10)}`:""}.${p.cash<0?" Cash negative — margin portion pays 2% at month-end.":""}`);
  setTradeDetail(p, {ok:true, side:"buy", code:s.code, stockName:s.name, stockNameEn:STOCK_EN[s.code]||s.name, amount, actual, shares, execPrice, impact, cash:p.cash, buysLeft:2-p.buys});
  tradeLog(p, bi(`<b style="color:${p.color}">${esc(p.name)}</b> 買入 ${s.name} ${fmtZh(actual)}（${shares.toLocaleString("zh-TW")} 股）${Math.abs(impact)>=0.5?`（推高股價 ${pct(Math.round(impact*10)/10)}，籌碼集中度 ${Math.round(concentration(s)*100)}%）`:""}`,
            `<b style="color:${p.color}">${esc(p.name)}</b> bought ${STOCK_EN[s.code]||s.name} ${fmtEn(actual)} (${shares.toLocaleString("en-US")} shares)${Math.abs(impact)>=0.5?` (pushed price ${pct(Math.round(impact*10)/10)}, concentration ${Math.round(concentration(s)*100)}%)`:""}`));
  renderGame();
  if(checkImmediateWin()){ if(!opts.silent) playWinAnim(); return true; }
  if(opts.silent) return true;
  showTradePopup({ ok:true, side:"buy",
    title:bi(`買入成功 <span class="en" lang="en">Buy Filled</span>`, "Buy Filled"),
    rows:[["股票", bi(`${s.code} ${s.name}`, `${s.code} ${STOCK_EN[s.code]||s.name}`)],
          ["買入金額", fmtFull(amount)],
          ["實際成交金額", `${fmtFull(actual)}（整股向下取整，未用 ${fmt(amount-actual)}）`],
          ["成交股數", `${shares.toLocaleString("zh-TW")} 股 @ ${execPrice.toFixed(1)}`],
          ["價格衝擊", s.float
            ? `${prePrice.toFixed(1)} → ${execPrice.toFixed(1)}（${pct(Math.round(impact*10)/10)}，單筆上限 6%・同月累計上限 10%）`
            : "ETF 無籌碼衝擊"],
          ["籌碼集中度", s.float ? bi(`玩家合計持有流通籌碼 ${Math.round(concentration(s)*100)}%，剩餘可買約 ${fmtZh(floatRoom(s))}`,
                                      `Players hold ${Math.round(concentration(s)*100)}% of float, ~${fmtEn(floatRoom(s))} left`) : "—"],
          ["剩餘現金", fmtFull(p.cash)],
          ["融資負債", `${fmt(marginDebt(p))}／上限 ${fmt(marginLimit(p))}（淨資產 1 倍）`],
          ["目前持有", `${Math.floor(h.shares).toLocaleString("zh-TW")} 股・市值 ${fmt(h.shares*s.price)}`],
          ["本月買入／回補剩餘", bi(`${2-p.buys} 次`, `${2-p.buys} left`)]],
    note: p.cash<0
      ? bi(`現金為負 ${fmtZh(-p.cash)}，融資部位月底收 2% 利息。`,
           `Cash negative ${fmtEn(-p.cash)}; margin portion pays 2% at month-end.`)
      : bi("已成交，月底結算股價漲跌。","Filled. Price settles at month-end.") });
  return true;
}
function doSell(amount, opts){
  opts = opts || {};
  const p=cur(), s=stockByCode(opts.code || G.selectedCode);
  if(!s){ /* unknown code (stale/malformed move): fail the
       trade, never crash the driver batch applying it; the event
       carries code:null so the recorded battle stays valid */
    G.tradeMsg = bi("找不到這檔股票，交易未成交。","Unknown stock — trade not filled.");
    G.lastTradeDetail = {ok:false, side:"sell", code:null,
      amount:Math.floor(amount)||0, reason:G.tradeMsg};
    renderGame();
    return false;
  }
  const h=p.holdings[s.code];
  const fail = reason => {
    G.tradeMsg = reason;
    setTradeDetail(p, {ok:false, side:"sell", code:s.code, stockName:s.name, stockNameEn:STOCK_EN[s.code]||s.name, amount:Math.floor(amount)||0, reason});
    renderGame();
    if(opts.silent) return false;
    showTradePopup({ ok:false, side:"sell",
      title:bi(`賣出失敗 <span class="en" lang="en">Sell Failed</span>`, "Sell Failed"),
      reason,
      rows:[["股票", bi(`${s.code} ${s.name}`, `${s.code} ${STOCK_EN[s.code]||s.name}`)],
            ["想賣金額", fmtFull(Math.floor(amount)||0)],
            ["目前持有", h ? `${Math.floor(h.shares).toLocaleString("zh-TW")} 股・市值 ${fmt(h.shares*s.price)}` : "未持有"],
            ["現金", fmtFull(p.cash)]] });
  };
  if(p.specialUsed) return fail(bi("本月已使用特殊行動，不能再交易。","Special used — no trading this month."));
  if(p.sells>=2) return fail(bi("本月賣出／做空次數已用完（每月最多 2 次）。","No sells/shorts left (max 2/mo)."));
  if(!h) return fail((p.shorts||{})[s.code]
      ? bi(`你沒有持有 ${s.name} 多單，你欠的是它的<b>空單</b>——想平倉請按「回補空單 Cover」。`,
           `No ${STOCK_EN[s.code]||s.name} long — you owe its <b>short</b>. Use Cover to close it.`)
      : bi(`你沒有持有 ${s.name}，無法賣出。先在上方選一檔你持有的股票，或看壞它就按「融券做空 Short」。`,
           `You don't hold ${STOCK_EN[s.code]||s.name} — nothing to sell. Pick a stock you hold, or Short it if bearish.`));
  const value = h.shares*s.price;
  const sellTarget = Math.min(Math.floor(amount), Math.floor(value));
  if(!(sellTarget>0)) return fail(bi("賣出金額太小，要大於 0。","Sell amount too small — must be over 0."));
  const capped = Math.floor(amount) > Math.floor(value);
  const prePrice = s.price;
  /* Whole shares, rounded down (sell-all sells every whole share) */
  const sharesSold = (opts.all || capped) ? Math.floor(h.shares)
    : Math.min(Math.floor(h.shares), Math.floor(sellTarget/prePrice+1e-9));
  if(sharesSold<1) return fail(bi(`金額不足賣 1 股：${s.name} 現價 ${prePrice.toFixed(1)}，想賣 ${fmtZh(Math.floor(amount))} 連 1 股都不到。`,
                                  `Not enough to sell 1 share of ${STOCK_EN[s.code]||s.name}: price ${prePrice.toFixed(1)}, you want ${fmtEn(Math.floor(amount))}.`));
  const execPrice = applyImpact(s, sellTarget, -1); /* big sells smash the price */
  const impact = prePrice ? (execPrice/prePrice-1)*100 : 0;
  const sellValue = Math.floor(sharesSold*execPrice);
  const cost = sharesSold*h.avg, profit = Math.round(sellValue-cost);
  h.shares -= sharesSold;
  if(h.shares < 1) delete p.holdings[s.code];
  p.cash += sellValue; p.sells++; p.traded=true; p.stats.trades++;
  G.tradeMsg = bi(`賣出 <b>${s.name}</b> ${sharesSold.toLocaleString("zh-TW")} 股，實際成交 ${fmtZh(sellValue)}（@ ${execPrice.toFixed(1)}${Math.abs(impact)>=0.05?`，大賣砸盤 ${pct(Math.round(impact*10)/10)}`:""}），實現損益 <b class="${profit>=0?"up":"down"}">${profit>=0?"+":""}${fmtZh(profit)}</b>。`,
                  `Sold <b>${STOCK_EN[s.code]||s.name}</b> ${sharesSold.toLocaleString("en-US")} shares for ${fmtEn(sellValue)} (@ ${execPrice.toFixed(1)}${Math.abs(impact)>=0.05?`, big sell smashed price ${pct(Math.round(impact*10)/10)}`:""}), realized P&L <b class="${profit>=0?"up":"down"}">${profit>=0?"+":""}${fmtEn(profit)}</b>.`);
  setTradeDetail(p, {ok:true, side:"sell", code:s.code, stockName:s.name, stockNameEn:STOCK_EN[s.code]||s.name, amount:Math.floor(amount), actual:sellValue, shares:sharesSold, execPrice, impact, profit, cash:p.cash, sellsLeft:2-p.sells});
  tradeLog(p, bi(`<b style="color:${p.color}">${esc(p.name)}</b> 賣出 ${s.name} ${fmtZh(sellValue)}（損益 ${profit>=0?"+":""}${fmtZh(profit)}${Math.abs(impact)>=0.5?`，砸盤 ${pct(Math.round(impact*10)/10)}`:""}）`,
            `<b style="color:${p.color}">${esc(p.name)}</b> sold ${STOCK_EN[s.code]||s.name} ${fmtEn(sellValue)} (P&L ${profit>=0?"+":""}${fmtEn(profit)}${Math.abs(impact)>=0.5?`, smashed price ${pct(Math.round(impact*10)/10)}`:""})`));
  renderGame();
  if(checkImmediateWin()){ if(!opts.silent) playWinAnim(); return true; }
  if(opts.silent) return true;
  const hAfter = p.holdings[s.code];
  showTradePopup({ ok:true, side:"sell",
    title:bi(`賣出成功 <span class="en" lang="en">Sell Filled</span>`, "Sell Filled"),
    rows:[["股票", bi(`${s.code} ${s.name}`, `${s.code} ${STOCK_EN[s.code]||s.name}`)],
          ["實際成交金額", fmtFull(sellValue)],
          ["賣出股數", `${sharesSold.toLocaleString("zh-TW")} 股 @ ${execPrice.toFixed(1)}`],
          ["價格衝擊", s.float
            ? `${prePrice.toFixed(1)} → ${execPrice.toFixed(1)}（${pct(Math.round(impact*10)/10)}，單筆上限 6%・同月累計上限 10%）`
            : "ETF 無籌碼衝擊"],
          ["實現損益", `${profit>=0?"+":""}${fmt(profit)}`],
          ["剩餘現金", fmtFull(p.cash)],
          ["剩餘持股", hAfter
            ? `${Math.floor(hAfter.shares).toLocaleString("zh-TW")} 股・市值 ${fmt(hAfter.shares*s.price)}`
            : "已全數賣出"],
          ["本月賣出／做空剩餘", bi(`${2-p.sells} 次`, `${2-p.sells} left`)]],
    note: capped ? bi("想賣金額超過持股市值，已全數賣出。","Amount exceeded holding value — all sold.")
                 : bi("已成交，現金已入帳。","Filled. Cash received.") });
  return true;
}
function doShort(amount, opts){
  opts = opts || {};
  const p=cur(), s=stockByCode(opts.code || G.selectedCode);
  if(!s){ /* unknown code (stale/malformed move): fail the
       trade, never crash the driver batch applying it; the event
       carries code:null so the recorded battle stays valid */
    G.tradeMsg = bi("找不到這檔股票，交易未成交。","Unknown stock — trade not filled.");
    G.lastTradeDetail = {ok:false, side:"short", code:null,
      amount:Math.floor(amount)||0, reason:G.tradeMsg};
    renderGame();
    return false;
  }
  amount = Math.floor(amount);
  const fail = (reason, title) => {
    G.tradeMsg = reason;
    setTradeDetail(p, {ok:false, side:"short", code:s.code, stockName:s.name, stockNameEn:STOCK_EN[s.code]||s.name, amount:Math.floor(amount)||0, reason});
    renderGame();
    if(opts.silent) return false;
    showTradePopup({ ok:false, side:"short",
      title: title || bi(`做空失敗 <span class="en" lang="en">Short Failed</span>`, "Short Failed"),
      reason,
      rows:[["股票", bi(`${s.code} ${s.name}`, `${s.code} ${STOCK_EN[s.code]||s.name}`)],
            ["想做空金額", fmtFull(amount)],
            ["現金", fmtFull(p.cash)],
            ["淨資產", fmt(netWorth(p))],
            ["做空額度", G.margin
              ? `上限 ${fmt(shortLimit(p))}（空單最多淨資產 1 倍）・已用空單 ${fmt(shortsValue(p))}・剩餘 ${fmt(maxShortAmount(p))}`
              : "本局關閉（上限 0）"],
            ["總部位額度", G.margin
              ? `上限 ${fmt(grossLimit(p))}（淨資產 2 倍）・已用 ${fmt(grossValue(p))}`
              : "—"],
            ["可做空額度", !G.margin ? "0（融資融券已關閉）"
              : momLocked(p) ? "0（媽媽管控：不能新做空）"
              : fmtFull(maxShortAmount(p))]] });
  };
  if(p.specialUsed) return fail(bi("本月已使用特殊行動，不能再交易。","Special used — no trading this month."));
  if(p.sells>=2) return fail(bi("本月賣出／做空次數已用完（每月最多 2 次）。","No sells/shorts left (max 2/mo)."));
  if(!(amount>0)) return fail(bi("做空金額要大於 0。","Short amount must be over 0."));
  if(!G.margin)
    return fail(bi("本局設定關閉了融資融券，不能做空。想做空要在開局設定把「融資融券槓桿（含做空）」開啟。",
                   "Margin/shorting is off this game. Enable it in setup to short."));
  if(momLocked(p))
    return fail(bi(`媽媽擋下：資產低於 5 萬不能新做空，${s.name} 若大漲回補可能造成負資產。可以回補既有空單降風險，或用現金買高股息ETF。`,
                   `Mom blocks: under NT$50k, no new shorts — a ${STOCK_EN[s.code]||s.name} rally could wipe you out. Cover existing shorts or cash-buy the dividend ETF.`),
      bi(`做空被媽媽擋下 <span class="en" lang="en">Blocked by Mom</span>`, "Blocked by Mom"));
  if(s.sector==="etf")
    return fail(bi("高股息ETF券源不足，本遊戲不可做空 ETF。挑一檔看壞的個股做空吧。",
                   "Dividend ETF cannot be shorted. Pick a stock you're bearish on."));
  if(p.holdings[s.code])
    return fail(bi(`你還持有 ${s.name} 多單，不能同時做空同一檔。先全賣出，才能反手融券做空。`,
                   `You hold ${STOCK_EN[s.code]||s.name} long — sell it all before shorting.`));
  if(amount > maxShortAmount(p))
    return fail(bi(`額度不足，被擋下：想做空 ${fmtZh(amount)}，最多可做空 ${fmtZh(maxShortAmount(p))}。做空有上限——空單總額上限＝淨資產 1 倍 ${fmtZh(shortLimit(p))}（已用空單 ${fmtZh(shortsValue(p))}），且總部位上限＝淨資產 2 倍 ${fmtZh(grossLimit(p))}（已用 ${fmtZh(grossValue(p))}）。`,
                   `Blocked: want to short ${fmtEn(amount)}, max ${fmtEn(maxShortAmount(p))}. Short cap 1x net worth ${fmtEn(shortLimit(p))} (shorts ${fmtEn(shortsValue(p))}); gross cap 2x ${fmtEn(grossLimit(p))} (used ${fmtEn(grossValue(p))}).`));
  const prePrice = s.price;
  const execPrice = impactExecPrice(s, amount, -1);
  const shares = Math.floor(amount/execPrice); /* whole shares, proceeds <= entered amount */
  if(shares<1) return fail(bi(`金額不足做空 1 股：${s.name} 預估成交價 ${execPrice.toFixed(1)}，想做空 ${fmtZh(amount)} 連 1 股都不到。`,
                              `Not enough to short 1 share of ${STOCK_EN[s.code]||s.name}: est. price ${execPrice.toFixed(1)}, you want ${fmtEn(amount)}.`));
  applyImpact(s, amount, -1); /* big shorts smash the price */
  const impact = prePrice ? (execPrice/prePrice-1)*100 : 0;
  const actual = Math.floor(shares*execPrice);
  if(!p.shorts) p.shorts = {};
  const sh = p.shorts[s.code] || {shares:0, avg:0};
  sh.avg = (sh.avg*sh.shares + actual)/(sh.shares+shares);
  sh.shares += shares; p.shorts[s.code]=sh;
  p.cash += actual; p.sells++; p.traded=true; p.stats.trades++; p.stats.shorts++;
  G.tradeMsg = bi(`融券做空 <b>${s.name}</b> ${shares.toLocaleString("zh-TW")} 股，實際成交 ${fmtZh(actual)}（輸入 ${fmtZh(amount)}，整股向下取整不超額）@ ${execPrice.toFixed(1)}${Math.abs(impact)>=0.05?`，大空砸盤 ${pct(Math.round(impact*10)/10)}`:""}，現金先入帳，但欠下空單負債 ${fmtZh(sh.shares*s.price)}。股價跌了回補賺價差，漲了回補賠錢；月底收 2% 借券費。`,
                  `Shorted <b>${STOCK_EN[s.code]||s.name}</b> ${shares.toLocaleString("en-US")} shares for ${fmtEn(actual)} (entered ${fmtEn(amount)}, whole shares) @ ${execPrice.toFixed(1)}${Math.abs(impact)>=0.05?`, big short smashed price ${pct(Math.round(impact*10)/10)}`:""}. Cash in now, short liability ${fmtEn(sh.shares*s.price)}. Cover lower to profit; 2%/mo borrow fee.`);
  setTradeDetail(p, {ok:true, side:"short", code:s.code, stockName:s.name, stockNameEn:STOCK_EN[s.code]||s.name, amount, actual, shares, execPrice, impact, cash:p.cash, sellsLeft:2-p.sells});
  tradeLog(p, bi(`<b style="color:${p.color}">${esc(p.name)}</b> 融券做空 ${s.name} ${fmtZh(actual)}（${shares.toLocaleString("zh-TW")} 股）${Math.abs(impact)>=0.5?`（砸盤 ${pct(Math.round(impact*10)/10)}）`:""}`,
            `<b style="color:${p.color}">${esc(p.name)}</b> shorted ${STOCK_EN[s.code]||s.name} ${fmtEn(actual)} (${shares.toLocaleString("en-US")} shares)${Math.abs(impact)>=0.5?` (smashed price ${pct(Math.round(impact*10)/10)})`:""}`));
  renderGame();
  if(checkImmediateWin()){ if(!opts.silent) playWinAnim(); return true; }
  if(opts.silent) return true;
  showTradePopup({ ok:true, side:"short",
    title:bi(`做空成功 <span class="en" lang="en">Short Filled</span>`, "Short Filled"),
    rows:[["股票", bi(`${s.code} ${s.name}`, `${s.code} ${STOCK_EN[s.code]||s.name}`)],
          ["做空金額", fmtFull(amount)],
          ["實際成交金額", `${fmtFull(actual)}（整股向下取整）`],
          ["借券股數", `${shares.toLocaleString("zh-TW")} 股 @ ${execPrice.toFixed(1)}`],
          ["價格衝擊", s.float
            ? `${prePrice.toFixed(1)} → ${execPrice.toFixed(1)}（${pct(Math.round(impact*10)/10)}，單筆上限 6%・同月累計上限 10%）`
            : "ETF 無籌碼衝擊"],
          ["現金（賣得款項入帳）", fmtFull(p.cash)],
          ["目前空單負債", `${Math.floor(sh.shares).toLocaleString("zh-TW")} 股・${fmt(sh.shares*s.price)}`],
          ["做空額度", `已用空單 ${fmt(shortsValue(p))}／上限 ${fmt(shortLimit(p))}（淨資產 1 倍）・剩餘 ${fmt(maxShortAmount(p))}`],
          ["本月賣出／做空剩餘", bi(`${2-p.sells} 次`, `${2-p.sells} left`)]],
    note:bi("空單不是免費的錢：月底結算股價，跌了便宜回補賺價差，漲了回補賠錢，還要付 2% 借券費。漲太多可能被強制回補甚至爆倉。",
            "Shorts aren't free money: cover lower to profit, higher to lose, plus 2%/mo borrow fee. A big rally can force cover or blow you up.") });
  return true;
}
function doCover(amount, opts){
  opts = opts || {};
  const p=cur(), s=stockByCode(opts.code || G.selectedCode);
  if(!s){ /* unknown code (stale/malformed move): fail the
       trade, never crash the driver batch applying it; the event
       carries code:null so the recorded battle stays valid */
    G.tradeMsg = bi("找不到這檔股票，交易未成交。","Unknown stock — trade not filled.");
    G.lastTradeDetail = {ok:false, side:"cover", code:null,
      amount:Math.floor(amount)||0, reason:G.tradeMsg};
    renderGame();
    return false;
  }
  const sh=(p.shorts||{})[s.code];
  const fail = reason => {
    G.tradeMsg = reason;
    setTradeDetail(p, {ok:false, side:"cover", code:s.code, stockName:s.name, stockNameEn:STOCK_EN[s.code]||s.name, amount:Math.floor(amount)||0, reason});
    renderGame();
    if(opts.silent) return false;
    showTradePopup({ ok:false, side:"cover",
      title:bi(`回補失敗 <span class="en" lang="en">Cover Failed</span>`, "Cover Failed"),
      reason,
      rows:[["股票", bi(`${s.code} ${s.name}`, `${s.code} ${STOCK_EN[s.code]||s.name}`)],
            ["想回補金額", fmtFull(Math.floor(amount)||0)],
            ["目前空單", sh ? `${Math.floor(sh.shares).toLocaleString("zh-TW")} 股・負債 ${fmt(sh.shares*s.price)}` : "無空單"],
            ["現金", fmtFull(p.cash)]] });
  };
  if(p.specialUsed) return fail(bi("本月已使用特殊行動，不能再交易。","Special used — no trading this month."));
  if(p.buys>=2) return fail(bi("本月買入／回補次數已用完（每月最多 2 次）。","No buys/covers left (max 2/mo)."));
  if(!sh) return fail(bi(`你沒有 ${s.name} 的空單，不用回補。看壞它可以按「融券做空 Short」，看好它直接買入。`,
                         `No ${STOCK_EN[s.code]||s.name} short — nothing to cover. Short it if bearish, buy if bullish.`));
  const value = sh.shares*s.price;
  const coverTarget = Math.min(Math.floor(amount), Math.floor(value));
  if(!(coverTarget>0)) return fail(bi("回補金額太小，要大於 0。","Cover amount too small — must be over 0."));
  const capped = Math.floor(amount) > Math.floor(value);
  const prePrice = s.price;
  const execPrice = impactExecPrice(s, coverTarget, +1);
  /* Whole shares, rounded down so cost never exceeds the entered
     amount (cover-all covers every whole share owed). */
  const sharesCovered = (opts.all || capped) ? Math.floor(sh.shares)
    : Math.min(Math.floor(sh.shares), Math.floor(coverTarget/execPrice+1e-9));
  if(sharesCovered<1) return fail(bi(`金額不足回補 1 股：${s.name} 預估成交價 ${execPrice.toFixed(1)}，想回補 ${fmtZh(Math.floor(amount))} 連 1 股都不到。`,
                                     `Not enough to cover 1 share of ${STOCK_EN[s.code]||s.name}: est. price ${execPrice.toFixed(1)}, you want ${fmtEn(Math.floor(amount))}.`));
  applyImpact(s, coverTarget, +1); /* covering bids the price up (squeeze) */
  const impact = prePrice ? (execPrice/prePrice-1)*100 : 0;
  const coverValue = Math.floor(sharesCovered*execPrice);
  const profit = Math.round((sh.avg - execPrice)*sharesCovered);
  sh.shares -= sharesCovered;
  if(sh.shares < 1) delete p.shorts[s.code];
  p.cash -= coverValue; p.buys++; p.traded=true; p.stats.trades++;
  G.tradeMsg = bi(`回補 <b>${s.name}</b> 空單 ${sharesCovered.toLocaleString("zh-TW")} 股，實際成交 ${fmtZh(coverValue)}（@ ${execPrice.toFixed(1)}${Math.abs(impact)>=0.05?`，回補買盤推高股價 ${pct(Math.round(impact*10)/10)}`:""}），實現損益 <b class="${profit>=0?"up":"down"}">${profit>=0?"+":""}${fmtZh(profit)}</b>。`,
                  `Covered <b>${STOCK_EN[s.code]||s.name}</b> short ${sharesCovered.toLocaleString("en-US")} shares for ${fmtEn(coverValue)} (@ ${execPrice.toFixed(1)}${Math.abs(impact)>=0.05?`, covering pushed price ${pct(Math.round(impact*10)/10)}`:""}), realized P&L <b class="${profit>=0?"up":"down"}">${profit>=0?"+":""}${fmtEn(profit)}</b>.`);
  setTradeDetail(p, {ok:true, side:"cover", code:s.code, stockName:s.name, stockNameEn:STOCK_EN[s.code]||s.name, amount:Math.floor(amount), actual:coverValue, shares:sharesCovered, execPrice, impact, profit, cash:p.cash, buysLeft:2-p.buys});
  tradeLog(p, bi(`<b style="color:${p.color}">${esc(p.name)}</b> 回補 ${s.name} 空單 ${fmtZh(coverValue)}（損益 ${profit>=0?"+":""}${fmtZh(profit)}${Math.abs(impact)>=0.5?`，推高股價 ${pct(Math.round(impact*10)/10)}`:""}）`,
            `<b style="color:${p.color}">${esc(p.name)}</b> covered ${STOCK_EN[s.code]||s.name} short ${fmtEn(coverValue)} (P&L ${profit>=0?"+":""}${fmtEn(profit)}${Math.abs(impact)>=0.5?`, pushed price ${pct(Math.round(impact*10)/10)}`:""})`));
  renderGame();
  if(checkImmediateWin()){ if(!opts.silent) playWinAnim(); return true; }
  if(opts.silent) return true;
  const shAfter = (p.shorts||{})[s.code];
  showTradePopup({ ok:true, side:"cover",
    title:bi(`回補成功 <span class="en" lang="en">Cover Filled</span>`, "Cover Filled"),
    rows:[["股票", bi(`${s.code} ${s.name}`, `${s.code} ${STOCK_EN[s.code]||s.name}`)],
          ["實際成交金額", fmtFull(coverValue)],
          ["回補股數", `${sharesCovered.toLocaleString("zh-TW")} 股 @ ${execPrice.toFixed(1)}`],
          ["價格衝擊", s.float
            ? `${prePrice.toFixed(1)} → ${execPrice.toFixed(1)}（${pct(Math.round(impact*10)/10)}，單筆上限 6%・同月累計上限 10%）`
            : "ETF 無籌碼衝擊"],
          ["實現損益", `${profit>=0?"+":""}${fmt(profit)}`],
          ["剩餘現金", fmtFull(p.cash)],
          ["剩餘空單", shAfter
            ? `${Math.floor(shAfter.shares).toLocaleString("zh-TW")} 股・負債 ${fmt(shAfter.shares*s.price)}`
            : "空單已全數回補"],
          ["本月買入／回補剩餘", bi(`${2-p.buys} 次`, `${2-p.buys} left`)]],
    note: capped ? bi("想回補金額超過空單負債，已全數回補。","Amount exceeded short liability — all covered.")
                 : bi("已成交，借來的股票已買回還給券商。","Filled. Borrowed shares bought back.") });
  return true;
}
function endTurn(){
  if(G.mode==="online") return; /* simultaneous: Done moves, no turn passing */
  if(checkImmediateWin()){ playWinAnim(); return; }
  G.tradeMsg=""; G.confirmAction=null; G.confirmDoneUntil=0;
  if(G.turnIdx >= G.players.length-1){
    if(G.mode==="online" && !(window.__onlineCanSettle && window.__onlineCanSettle() && G.moves)){
      /* Settler device may not hold the planned moves yet (redacted
         battle; revealed at pendingSettle). Settling without them
         crashes mid-settle and corrupts cash/holdings — wait for
         the reveal, online layer settles then. */
      G.pendingSettle = true; renderGame(); return; /* host device settles */
    }
    settleMonth(); return;
  }
  /* next player follows this month's snake / lagging-first order */
  G.turnIdx++; G.tab="news";
  G.cpuStatus = [];
  renderGame();
  window.scrollTo({top:0, behavior:"smooth"});
  if(cur().isCPU && G.mode!=="online") cpuTakeTurn();
}

/* ================= special actions ================= */
/* Corruption odds (%) by heat level: fail = nobody cooperates,
   clean = success uncaught, caught = success but fined. Sums to 100
   at every heat level (heat 5+: 45/15/40). */
function bribeOdds(heat){
  const fail = Math.min(45, 25+heat*5);
  const caught = Math.min(40, 15+heat*5);
  return {fail, caught, clean:100-fail-caught};
}
/* Per-mode balance (2026-12-22 sims): civil servant won ~19% in the
   NT$20M long game (flat salary, capped envelopes) vs ~23-27% in
   NT$12M, so the long game raises the envelope cap 72->76萬. */
const bribeCap = () => (G && G.goal>1200*W) ? 76 : 72;
/* Every role has exactly 4 special actions (synced with the
   offline game 2026-12-23): 2 low-risk, 1 high-risk, 1 sex
   (partner / sugar daddy / husband). Black letters, hype posts,
   defend and the generic scratch/charity/course actions were
   removed to keep the structure uniform. Cards are tagged and
   sorted low -> high -> sex; descriptions stay short with the
   risk odds up front. */
const ACTION_RISK = {
  overtime:0, jobhop:0, leetcode:1,                    /* engineer */
  sidejob:0, promote:0, bribe:1,                       /* civil */
  dad:0, carshop:0, crypto:1,                          /* rich */
  subs:0, lecture:0, daytrade:1,                       /* guru */
  branch:0, recipe:0, contest:1,                       /* chicken */
  "subs-push":0, sponsor:0, onlyfans:1,                /* busty */
  gig:0, "viral-dance":0, tender:1,                    /* dance */
  date:2, sugar:2, "spouse-date":2,                    /* sex */
};
const RISK_TAG = [["低風險","Low risk"],["高風險","High risk"],["做愛","Sex"]];
function actionsFor(p){
  const list = [];
  const add = (id,name,desc,run,disabled,en) => {
    const risk = ACTION_RISK[id] ?? 0;
    list.push({id, risk,
      name: name + " · " + RISK_TAG[risk][0],
      desc, run, disabled:disabled||null,
      enName: ((en && en[0]) || (ACTION_EN[id] && ACTION_EN[id][0]) || name)
        + " · " + RISK_TAG[risk][1],
      enDesc: en && en[1]});
  };
  if(p.roleId==="engineer"){
    add("overtime","接外包",
      "<b>+10～18 萬</b>（多數 10～14 萬）。20% 過勞掛急診，-6 萬。",
      ()=>{ const gain=skewInt(10,18,1.8)*W; p.cash+=gain;
        if(Math.random()<0.20){ p.cash-=6*W; return bi(`外包案入帳 ${fmtZh(gain)}，但半夜胸悶掛急診，醫藥費 -6 萬。肝表示抗議。`,
                                                       `Freelance paid ${fmtEn(gain)}, but ER visit at midnight: -NT$60k. Liver protests.`); }
        return bi(`外包案順利交付，入帳 <b>${fmtZh(gain)}</b>。加班到 9 點還能接案，你是鐵打的。`,
                  `Freelance delivered: <b>${fmtEn(gain)}</b>. Work till 9pm, still freelancing. Iron liver.`); });
    add("leetcode","刷題面外商",
      `<b>${FOREIGN.chance}% 上岸</b>，月薪 <b>${FOREIGN.salary} 萬</b>（無分紅）。風險：半年 ${FOREIGN.layoffChance}% 被裁（降回台商頂薪 12～14 萬＋季分紅，跳槽鎖定）；失敗冷卻 ${FOREIGN.failCd} 月。`,
      ()=>{ p.leetcodeTries++;
        if(chance(FOREIGN.chance/100,p)){
          p.career="foreign"; p.foreignMonths=0;
          return bi(`上岸了！！外商 offer 到手，月薪 <b>${FOREIGN.salary} 萬</b>、無分紅，當月就開始領。職場社群換新頭銜，前同事紛紛按讚——但記住，外商每半年裁員一次（${FOREIGN.layoffChance}%），被裁就自動降回台商頂薪（月薪 12～14 萬＋季分紅 29～47 萬，台商跳槽鎖定、但可再面外商）。先把薪水滾進股市再說。`,
                    `Landed it! Foreign offer: <b>${fmtEn(FOREIGN.salary*W)}/mo</b>, no bonus, starts now. Layoff risk ${FOREIGN.layoffChance}% every 6 mo; laid off = back at top Taiwan salary NT$120–140k/mo + NT$290–470k quarterly, Taiwan hops locked but re-interview allowed. Invest the salary fast.`); }
        p.leetcodeCd=FOREIGN.failCd+1; /* +1: startMonth ticks it down, leaving failCd full months */
        const failMsg = pick([
          [`面試倒在 system design：面試官問「如何設計一個限流服務」，你答到一半卡住。感謝函寄來，凍結期 ${FOREIGN.failCd} 個月，回家繼續刷題。`,
           `Failed system design: froze mid-answer on the rate limiter. Rejection + ${FOREIGN.failCd}-mo freeze. Back to grinding.`],
          [`刷題刷了三百題，面試偏偏考沒刷過的那題，DP 寫到一半時間到。凍結期 ${FOREIGN.failCd} 個月，台商主管還不知道你想跑。`,
           `Ground 300 coding problems; they asked the one you skipped. DP unfinished, time up. ${FOREIGN.failCd}-mo freeze.`],
          [`行為面試被問「你最大的缺點」，你太誠實說「不太會刷題」。感謝函＋凍結期 ${FOREIGN.failCd} 個月，下次先練好故事再來。`,
           `Asked your biggest weakness, you honestly said "bad at coding interviews." Rejection + ${FOREIGN.failCd}-mo freeze.`]]);
        return bi(failMsg[0], failMsg[1]); },
      p.career==="foreign" ? "已在外商任職，被裁員回台商後才能再面"
        : (p.leetcodeCd>0 ? `外商凍結期冷卻中（剩 ${p.leetcodeCd} 個月）` : null));
    const hopChance = JOBHOP.chances[Math.min(p.jobHops||0, JOBHOP.max-1)];
    add("jobhop","跳槽面試（最多3次）",
      `${hopChance}% 成功，<b>月薪永久 +1～2.5 萬</b>（多數 +1～1.8 萬）；失敗沒事。已成功跳槽 <b>${p.jobHops||0}/3</b> 次，現在月薪 ${fmtZh(6*W+p.salaryUp)}。`,
      ()=>{ if(chance(hopChance/100,p)){ const raise=skewInt(JOBHOP.raise[0],JOBHOP.raise[1],1.5)*1000;
          p.salaryUp+=raise; p.jobHops=(p.jobHops||0)+1;
          const topped = p.jobHops>=JOBHOP.max;
          return bi(`跳槽成功！新公司月薪 +${fmtZh(raise)}（永久），現在月薪 <b>${fmtZh(6*W+p.salaryUp)}</b>（跳槽 ${p.jobHops}/3${topped?"，台商薪水到頂":""}）。前主管在群組已讀不回。`,
                    `Job hop done! +${fmtEn(raise)}/mo forever, salary now <b>${fmtEn(6*W+p.salaryUp)}/mo</b> (hops ${p.jobHops}/3${topped?", Taiwan salary topped out":""}). Ex-boss left you on read.`); }
        return bi(`面試被問倒在白板題，跳槽失敗。回家繼續加班到 9 點。`,
                  `Whiteboard question killed you. Hop failed — back to 9pm overtime.`); },
      p.career==="foreign" ? "已在外商領 25 萬，台商跳槽先緩緩"
        : p.career==="tw2" ? "回台商已是頂薪，台商跳槽鎖定（可再面外商）"
        : (p.jobHops||0)>=JOBHOP.max ? "已跳槽成功 3 次，台商薪水到頂" : null);
  }
  if(p.roleId==="civil"){
    /* Corruption has three outcomes, balanced by probability (salary
       stays 9萬): nobody cooperates / clean success / caught & fined.
       Heat 0: 25% fail, 60% clean, 15% caught. Each heat level shifts
       5% from clean to fail and 5% from clean to caught, so repeat
       corruption collapses fast and cooling off (heat -1 in a month
       without corrupting) is mandatory. EV at heat 0 is about +4萬
       (0.60*46.0 + 0.15*(46.0-207); envelope cap trimmed 80->72萬 in
       the 2026-12-22 rebalance, civil was at 28-30%), below the safe
       sidejob's ~+5萬 — the CPU still bribes when behind for the
       catch-up variance (see cpuPlan), heat 1+ EV turns negative. */
    const odds = bribeOdds(p.heat);
    add("bribe","貪汙",
      `風聲 ${p.heat} 級：<b>${odds.fail}% 貪不到</b>；<b>${odds.clean}% 成功</b>，紅包 <b>+35～${bribeCap()} 萬</b>；<b>${odds.caught}% 被抓</b>，罰 180 萬＋停職 3 月。風聲每升 1 級，成功 -10%；不貪退 1 級。`,
      ()=>{ p.corruptThisMonth=true; p.stats.corrupt++;
        const roll = Math.random()*100;
        if(roll < odds.fail){
          const failMsg = pick([
            [`沒人配合：廠商臨陣退縮，紅包縮了回去，說最近風聲太緊。這個月白忙了——沒貪到，也沒被抓，風聲維持 ${p.heat} 級。`,
             `No takers: vendor chickened out, envelope withdrawn. Nothing gained, not caught. Heat stays ${p.heat}.`],
            [`貪不到：標案流標，根本沒有油水可撈。你在辦公室枯坐一個月，什麼都沒發生，風聲維持 ${p.heat} 級。`,
             `No bribe: tender failed, no money to skim. Sat in office a month. Heat stays ${p.heat}.`],
            [`沒人配合：仲介突然失聯，廠商改走正規程序。這次貪污胎死腹中，白忙一個月，風聲維持 ${p.heat} 級。`,
             `No takers: middleman vanished, vendor went legit. Bribe dead. Heat stays ${p.heat}.`],
            [`貪不到：長官這陣子盯得特別緊，沒人敢塞紅包。你只能假裝認真上班，風聲維持 ${p.heat} 級。`,
             `No bribe: boss watching closely, nobody dares pay. Pretend to work. Heat stays ${p.heat}.`]]);
          return bi(failMsg[0], failMsg[1]);
        }
        const gain=skewInt(35,bribeCap(),2.4)*W; p.cash+=gain;
        if(roll < odds.fail+odds.caught){ p.cash-=180*W; p.suspended=3; p.heat=0;
          return bi(`<b>被抓了！</b>紅包 ${fmtZh(gain)} 入袋，但廉政署上門：罰款 180 萬、停職 3 個月沒薪水。本月淨賠 <b>${fmtZh(180*W-gain)}</b>（還沒算少領的薪水），現金餘額 <b>${fmtZh(p.cash)}</b>${p.cash<0?"（現金已變負數，媽媽管控接管：只能賣股／回補／現金買高股息ETF／安全行動）":""}。新聞標題：「高階公務員收賄，鄉民：難怪買得起房」。`,
                    `<b>Caught!</b> Envelope ${fmtEn(gain)} in, but the anti-corruption agency arrived: NT$1.8M fine + 3 mo suspended. Net loss this month <b>${fmtEn(180*W-gain)}</b> (before lost salary); cash now <b>${fmtEn(p.cash)}</b>${p.cash<0?" (cash negative — mom control: sell / cover / cash-buy dividend ETF / safe actions only)":""}. Headline: "Official took bribes — no wonder he can afford a house."`); }
        p.heat++;
        return bi(`貪污成功沒被抓，紅包入袋 <b>${fmtZh(gain)}</b>……但風聲變緊了（${p.heat} 級），下次沒人配合與被抓的機率都上升，先停手等風聲退吧。`,
                  `Clean bribe: <b>${fmtEn(gain)}</b> pocketed. Heat now ${p.heat} — next time is riskier. Cool off.`); },
      p.suspended>0 ? "停職中，沒位置蓋章，廠商不塞紅包" : null);
    add("sidejob","演講費",
      "穩定 <b>+4～7 萬</b>，零風險。",
      ()=>{ const gain=skewInt(4,7,1.5)*W; p.cash+=gain;
        return bi(`演講與評審費 ${fmtZh(gain)} 入帳。台上講三句話，帳戶數字很療癒。`,
                  `Speaking fees ${fmtEn(gain)} in. Three sentences on stage, lovely numbers.`); });
    /* Promotion ladder (max 3 successes, real titles — see
       CIVIL_LADDER): each step names the next title, never repeats
       one, and the card locks once 簡任處長 is reached. */
    const promo = p.civilPromotions||0;
    const nextTitle = CIVIL_LADDER[Math.min(3, promo+1)];
    add("promote", promo>=3 ? "升等（已到頂）" : `升等：${nextTitle.zh}`,
      promo>=3
        ? `已升滿 3 次到<b>簡任處長</b>，仕途到頂。`
        : `${nextTitle.chance}% 升<b>${nextTitle.zh}</b>，<b>月薪永久 +${nextTitle.raise} 萬</b>（已升 ${promo}/3，最多 3 次）。風險：失敗下月再拚，不扣次數。`,
      ()=>{ const step = CIVIL_LADDER[(p.civilPromotions||0)+1];
        if(!step) return bi(`已是簡任處長，升等到頂了。`,
                            `Already Director — topped out.`);
        if(chance(step.chance/100,p)){
          p.civilPromotions = (p.civilPromotions||0)+1;
          p.salaryUp += step.raise*W;
          const tailZh = p.civilPromotions>=3
            ? `升等 3 次用滿，公務員生涯到頂，再上去只能等政務任命了。`
            : `下一個位子是${CIVIL_LADDER[p.civilPromotions+1].zh}（升等還剩 ${3-p.civilPromotions} 次）。`;
          const tailEn = p.civilPromotions>=3
            ? `All 3 promotions used — career topped out; above this is political appointment only.`
            : `Next rung: ${CIVIL_LADDER[p.civilPromotions+1].en} (${3-p.civilPromotions} promotion(s) left).`;
          return bi(`升等成功！人事令下來：升任<b>${step.zh}</b>（${step.gradeZh}），月薪永久 +${step.raise} 萬，現在月薪 ${fmtZh(9*W+p.salaryUp)}。${tailZh}`,
                    `Promoted to <b>${step.en}</b>! +NT$${Math.round(step.raise*10)}k/mo forever, salary now ${fmtEn(9*W+p.salaryUp)}/mo. ${tailEn}`); }
        return bi(`這次沒你的份，${step.zh}的位子給了別人。長官安慰你：「下次還有機會。」（目前還是${civilTitle(p).zh}，升等次數不扣。）`,
                  `Passed over — the ${step.en} post went to someone else. Boss: "Next time." (Still ${civilTitle(p).en}; no promotion spent.)`); },
      promo>=3 ? "已達簡任處長，升等上限 3 次" : null,
      [promo>=3 ? "Promotion (topped out)" : `Promotion: ${nextTitle.en}`,
       promo>=3
         ? `Already <b>Director</b> (senior grade 12) — all 3 promotions used. Above this is political appointment, not an exam.`
         : `Now <b>${civilTitle(p).en}</b>. ${nextTitle.chance}% to become <b>${nextTitle.en}</b>, <b>+NT$${Math.round(nextTitle.raise*10)}k/mo</b> forever. Max 3 promotions (${promo} used): Section Chief → Senior Specialist → Deputy Director → Director.`]);
  }
  if(p.roleId==="rich"){
    const dadChance = Math.max(20, 61-p.dadAsks*15);
    add("dad","跟爸伸手",
      `${dadChance}% 爸爸心軟給 <b>60～120 萬</b>；失敗扣 10 萬。每年重置耐心。`,
      ()=>{ p.dadAsks++;
        if(chance(dadChance/100,p)){ const gain=skewInt(60,120,2.4)*W; p.cash+=gain;
          return bi(`爸爸嘆了口氣，匯了 <b>${fmtZh(gain)}</b>：「省著點花。」你轉頭就去看超跑。`,
                    `Dad sighed and wired <b>${fmtEn(gain)}</b>: "Spend wisely." You went supercar shopping.`); }
        p.cash-=10*W; return bi(`爸爸震怒：「你上個月才拿過！」零用錢被扣 10 萬，還被唸了兩小時。`,
                                `Dad furious: "You just got money last month!" Allowance -NT$100k, 2-hour lecture.`); });
    add("crypto","幣圈梭哈",
      "50 萬買迷因幣：38% 變 <b>150 萬</b>、22% 變 75 萬、40% 歸零。",
      ()=>{ p.cash-=50*W; const roll=Math.random();
        if(roll<0.38){ p.cash+=150*W; return bi(`迷因幣暴漲 3 倍！150 萬入帳，你在限動發了「眼光」兩個字。`,
                                                `Memecoin 3x! NT$1.5M in. Posted "vision" on your story.`); }
        if(roll<0.60){ p.cash+=75*W; return bi(`小賺出場，75 萬入帳。朋友說下次還有更猛的。`,
                                               `Cashed out NT$750k. Friend promises a wilder one next.`); }
        return bi(`幣圈跑路，50 萬歸零。朋友已讀不回，頭貼換成空白。`,
                  `Rug pull. NT$500k gone. Friend ghosted you.`); },
      p.cash<50*W ? "現金不足 50 萬" : null);
    add("carshop","超跑出租店",
      `花 120 萬，<b>每月 +11 萬</b>（上限 2 間，目前 ${p.stores} 間）。`,
      ()=>{ p.cash-=120*W; p.stores++; p.shopIncome+=11*W;
        return bi(`超跑出租店開幕！每月穩定收入 +11 萬，爸爸難得點頭。`,
                  `Supercar rental open! +NT$110k/mo. Dad actually nodded.`); },
      p.stores>=2 ? "已開滿 2 間" : (p.cash<120*W ? "現金不足 120 萬" : null));
  }
  if(p.roleId==="guru"){
    add("subs","訂閱群",
      "<b>+4～10 萬</b>，被動收入 +0.5 萬/月（上限 3 次）。零風險。",
      ()=>{ const gain=skewInt(4,10,1.4)*W; p.cash+=gain;
        p.subUses=(p.subUses||0)+1; if(p.subUses<=3) p.salaryUp+=0.5*W;
        return bi(`訂閱群人數暴增，收入 ${fmtZh(gain)}，每月被動收入再 +0.5 萬。老師好！`,
                  `Tip group exploded: ${fmtEn(gain)} in, +NT$5k/mo passive. Yes, guru!`); });
    add("lecture","開課賣講義",
      "<b>+6～11 萬</b>。風險：15% 被學員檢舉無照投顧，-6 萬。",
      ()=>{ const gain=skewInt(6,11,1.6)*W; p.cash+=gain;
        if(Math.random()<0.15){ p.cash-=6*W;
          return bi(`講義賣了 ${fmtZh(gain)}，但學員賠錢後檢舉你無照投顧，罰款 -6 萬。老師的話，聽聽就好。`,
                    `Notes sold for ${fmtEn(gain)}, but a losing student reported you for unlicensed advice: -NT$60k fine.`); }
        return bi(`開課賣講義入帳 <b>${fmtZh(gain)}</b>。學員筆記抄好抄滿，股票自己負責。`,
                  `Lecture notes sold: <b>${fmtEn(gain)}</b> in. Students take notes; losses are their own.`); });
    add("daytrade","槓桿當沖",
      "55% 賺 <b>+50 萬</b>。風險：45% 賠 <b>-40 萬</b>。需現金 20 萬當保證金。",
      ()=>{ if(chance(0.55,p)){ p.cash+=50*W; return bi(`槓桿當沖大獲全勝，+50 萬！股版推文：少年股神名不虛傳。`,
                                                        `Leveraged day trade win: +NT$500k! Board posts: guru is real.`); }
        p.cash-=40*W; return bi(`槓桿當沖被主力修理，-40 萬。沒賣就不算賠……但你被斷頭了。`,
                                `Whales schooled you: -NT$400k. "Not a loss till you sell" — margin call sold for you.`); },
      p.cash<20*W ? "現金不足 20 萬，保證金不夠" : null);
  }
  if(p.roleId==="chicken"){
    add("branch","開分店",
      `花 35 萬，<b>每月 +4.5 萬</b>（上限 3 間，目前 ${p.branches} 間）。`,
      ()=>{ p.cash-=35*W; p.branches++;
        return bi(`分店開幕，排隊人潮不輸本店！每月收入 +4.5 萬。`,
                  `Branch open, queue as long as the original! +NT$45k/mo.`); },
      p.branches>=3 ? "已開滿 3 間分店" : (p.cash<35*W ? "現金不足 35 萬" : null));
    add("recipe","新口味",
      "55% 爆紅 <b>+44 萬</b>；45% 滯銷 -8 萬。",
      ()=>{ if(chance(0.55,p)){ p.cash+=44*W; return bi(`新口味爆紅！部落客狂推，營收 +44 萬。`,
                                                        `New flavor viral! Bloggers raving, revenue +NT$380k.`); }
        p.cash-=8*W; return bi(`新口味沒人買，食材全丟了，-8 萬。還是原味最穩。`,
                               `Nobody bought it. Ingredients trashed: -NT$80k. Original wins.`); });
    /* Contest balance: it used to be spammable every month with a
       stacking permanent +1.5萬/month champion buff, which sims showed
       pushed the chicken king to ~57-64% win rate. Now entering sets a
       3-month cooldown (next entry 4 months later, like a seasonal
       contest) and the champion-banner buff is one-time only — repeat
       wins pay the prize but never stack the monthly bonus. */
    add("contest","夜市王比賽",
      `38% 奪冠 <b>+55 萬</b>${p.contestChamp?"（布條已掛，不疊加）":"，首冠另 +1.5 萬/月布條"}；其餘 2 萬。冷卻 3 月。`,
      ()=>{ p.contestCd=4;
        if(chance(0.38,p)){ p.cash+=55*W;
          if(!p.contestChamp){ p.contestChamp=true; p.salaryUp+=1.5*W;
            return bi(`夜市王冠軍！獎金 55 萬，攤位掛上冠軍布條，每月收入 +1.5 萬（布條只有一條，不可疊加）。比賽冷卻 3 個月，下次再戰。`,
                      `Night-Market King champion! NT$500k prize + banner +NT$15k/mo (once only). 3-mo cooldown.`); }
          return bi(`衛冕成功！獎金 55 萬入袋，冠軍布條本來就掛著，每月 +1.5 萬不疊加。比賽冷卻 3 個月。`,
                    `Title defended! NT$500k prize; banner bonus doesn't stack. 3-mo cooldown.`); }
        p.cash+=2*W; return bi(`止步八強，安慰獎 2 萬。評審說雞排很好吃，只是別人更好吃。比賽冷卻 3 個月，練好再來。`,
                               `Quarterfinal exit, NT$20k consolation. Judge: tasty, others tastier. 3-mo cooldown.`); },
      p.contestCd>0 ? `夜市王比賽冷卻中（剩 ${p.contestCd} 個月）` : null);
  }
  if(p.roleId==="influencer-busty"){
    add("subs-push","訂閱衝刺",
      "穩定 <b>+13～19 萬</b>，零風險。",
      ()=>{ const gain=skewInt(13,19,1.8)*W; p.cash+=gain;
        const f=pickFlavor(SUBS_PUSH);
        return bi(`${f[0]}專屬內容收入 <b>${fmtZh(gain)}</b> 入帳。`,
                  `${f[1]} Exclusive-content income <b>${fmtEn(gain)}</b> in.`); });
    add("sponsor","美妝業配",
      "<b>+14～26 萬</b>。風險：15% 被抓包沒標廣告，-16 萬。",
      ()=>{ const gain=skewInt(14,26,2.0)*W; p.cash+=gain;
        if(Math.random()<0.15){ p.cash-=16*W;
          const f=pickFlavor(SPONSOR_FAIL);
          return bi(`業配入帳 ${fmtZh(gain)}，但${f[0]}退費 -16 萬。`,
                    `Brand deal ${fmtEn(gain)} in, but ${f[1]} -NT$160k refund.`); }
        const f=pickFlavor(SPONSOR_OK);
        return bi(`${f[0]}業配入帳 <b>${fmtZh(gain)}</b>。`,
                  `${f[1]} Brand deal <b>${fmtEn(gain)}</b> in.`); });
    /* Final sprint: press once to open while another player is in
       the finals circle (>=73% of the goal); from next month it
       auto-continues as passive income at settlement (see
       runOnlyfansMonth). While continuing, this card is a status
       display only — disabled, special action and trading free. */
    const rival = sprintRival(p);
    const topRivalNW = Math.max(...G.players.map(netWorth));
    const odds = onlyfansOdds(p);
    const ofActive = !!p.onlyfansActive;
    const ofPause = !ofActive && (p.onlyfansResumeMonth||0) > G.month;
    const ofPregnant = !ofActive && !!(p.pending && p.pending.length);
    add("onlyfans", ofActive ? "OnlyFans 續拍中" : "OnlyFans 衝刺",
      ofActive
        ? `<b>自動續拍中</b>（已拍 ${p.onlyfansUses||0} 次）：月底被動入帳 <b>50～150 萬</b>，不用也不能再按、不佔特殊行動。風險：<b>${odds.preg}% 懷孕</b>、<b>${odds.fam}% 被家人發現</b>，中了本月照領、下月停拍（結算動畫揭曉）。`
        : (rival
            ? `<b>${esc(rival.name)}</b> 已達目標 73%，已解鎖！按一次開拍，月入 <b>50～150 萬</b>，之後自動續拍被動入帳、不佔特殊行動。`
            : `任一玩家（含本人）達目標 73%（${fmt(G.goal*SPRINT_RATIO)}）才解鎖，目前最高 ${fmt(topRivalNW)}。按一次開拍，月入 <b>50～150 萬</b>，之後自動續拍。`)
          + `風險：<b>${odds.preg}% 懷孕</b>（-17 萬＋出生尾款 48 萬）、<b>${odds.fam}% 被家人發現</b>（支持 +10 萬停拍 1 月可再開／心疼 +20 萬永久停拍）；每拍 2 次機率上升（上限 24%／36%），結算動畫揭曉。`,
      ()=>{ const r = runOnlyfansMonth(p, false);
        p.cash += r.net;
        /* Outcome (pregnancy / family discovery) is NOT shown now:
           it is revealed to everyone at this month's settlement
           with an animation. Only the income lands visibly. */
        const suspenseZh = `本月淨入帳 <b>${fmtZh(r.net)}</b>。有沒有懷孕、有沒有被家人發現——<b>月底結算時動畫揭曉</b>，全場一起看。`;
        const suspenseEn = `Net <b>${fmtEn(r.net)}</b> this month. Pregnant? Family found out? <b>Revealed by animation at this month's settlement</b>, in front of everyone.`;
        return bi([r.headZh, r.eventsZh[0], suspenseZh].join("<br>"),
                  [r.headEn, r.eventsEn[0], suspenseEn].join("<br>")); },
      p.onlyfansBanned ? bi("家人給了 20 萬要求停拍，無法再開 OnlyFans","Family paid NT$200k to stop; OnlyFans is over")
        : ofActive ? bi("續拍中：月底自動入帳，不用也不能再按","Auto-continuing: paid at month end — no need, and no way, to press again")
        : ofPregnant ? bi(`懷孕停拍中：寶寶第 ${p.pending[0].month} 個月出生，出生後才能再開`,
                          `Pregnancy pause: baby due month ${p.pending[0].month}; reopen after the birth`)
        : ofPause ? bi(`被家人發現，先停拍避風頭：第 ${p.onlyfansResumeMonth} 個月才能再開`,
                       `Family found out — laying low: reopen from month ${p.onlyfansResumeMonth}`)
        : (!rival ? bi(`尚未解鎖：任一玩家（含本人）達 ${fmt(G.goal*SPRINT_RATIO)}（門檻 73%，只差 27%）才可開`,
                       `Locked: unlocks when any player (including herself) reaches ${fmt(G.goal*SPRINT_RATIO)} (73% of goal)`) : null),
      [ofActive ? "OnlyFans Auto-Continuing" : "OnlyFans Sprint",
       ofActive
         ? `<b>Auto-continuing</b> (${p.onlyfansUses||0} filmed): <b>NT$500k–1.5M</b> passive at month end, no pressing, special stays free. Risk: <b>${odds.preg}% pregnancy</b>, <b>${odds.fam}% family finds out</b> — pays this month, stops next (settlement reveal).`
         : (rival ? `<b>${esc(rival.name)}</b> hit 73% — unlocked! Press once: <b>NT$500k–1.5M/mo</b>, then auto-continuing passive income, special stays free.`
                  : `Unlocks when any player hits 73% (${fmt(G.goal*SPRINT_RATIO)}); best now ${fmt(topRivalNW)}. Press once: <b>NT$500k–1.5M/mo</b>, then auto-continues.`)
           + ` Risk: <b>${odds.preg}% pregnancy</b> (-NT$170k + NT$480k at birth), <b>${odds.fam}% family finds out</b> (support +NT$100k, pause 1 mo / pity +NT$200k, stop forever); odds rise every 2 uses (caps 24%/36%), revealed at settlement.`]);
  }
  if(p.roleId==="influencer-dance"){
    add("tender","政府標案",
      "<b>27% 中標 100～170 萬</b>；73% 落標 -5 萬。冷卻 1 月。",
      ()=>{ p.tenderCd=2;
        if(chance(0.27,p)){ const gain=skewInt(100,170,1.6)*W; p.cash+=gain;
          return bi(`中標了！！政府宣傳案到手，<b>${fmtZh(gain)}</b> 入帳。跳舞型的一波流，訂閱少沒關係，標案賺回來！`,
                    `Won the tender! Gov promo deal: <b>${fmtEn(gain)}</b> in. Small subs, big tender.`); }
        p.cash-=5*W;
        return bi(`落標。評審說舞跳得很好，但另一家報價更低。標書成本 -5 萬，冷卻 1 個月後再戰。`,
                  `Lost the bid — rival quoted lower. Bid cost -NT$50k, retry in 1 mo.`); },
      p.tenderCd>0 ? `標案冷卻中（剩 ${p.tenderCd} 個月）` : null);
    add("gig","商演",
      "<b>+8～18 萬</b>；12% 扭傷 -8 萬。",
      ()=>{ const gain=skewInt(8,18,1.5)*W; p.cash+=gain;
        if(Math.random()<0.12){ p.cash-=8*W;
          const f=pickFlavor(GIG_HURT);
          return bi(`商演入帳 ${fmtZh(gain)}，但${f[0]}醫藥費 -8 萬。`,
                    `Gig paid ${fmtEn(gain)}, but ${f[1]} -NT$80k medical.`); }
        const f=pickFlavor(GIG_OK);
        return bi(`${f[0]}商演入帳 <b>${fmtZh(gain)}</b>。`,
                  `${f[1]} Gig <b>${fmtEn(gain)}</b> in.`); });
    add("viral-dance","爆紅舞蹈",
      "25% 爆紅 <b>+60 萬</b>、訂閱 +2 萬/月；其餘 1 萬。",
      ()=>{ if(chance(0.25,p)){ p.cash+=60*W; p.salaryUp+=2*W;
          const f=pickFlavor(VIRAL_DANCE_OK);
          return bi(`${f[0]}廣告與抖內 +60 萬，訂閱月收永久 +2 萬。`,
                    `${f[1]} Ads + tips +NT$600k, subs +NT$20k/mo forever.`); }
        p.cash+=1*W; const f=pickFlavor(VIRAL_DANCE_FAIL);
        return bi(`${f[0]}流量費 1 萬。`,
                  `${f[1]} NT$10k traffic money.`); });
  }
  /* ---- sex action (all roles) ---- */
  /* Streamers: 金主暈船 is the repeatable money action — a new
     patron every month falls hard ("等我離婚就娶你，先匯安家費");
     12% he really divorces and marries her (one-time dowry +
     spouse allowance, sugar locks forever, replaced by
     跟老公上床). Costs capped so the action alone never creates
     negative net worth; mom control blocks both. */
  if(p.roleId==="influencer-busty" || p.roleId==="influencer-dance"){
    const payCost = cost => { const pay=Math.min(cost, Math.max(0, netWorth(p)-1*W));
      p.cash-=pay; return pay; };
    if(!p.married){
      add("sugar","金主暈船",
        `${SUGAR.transfer}% 暈船轉帳 <b>+10～24 萬</b>；${SUGAR.marry}% 真的離婚娶你（聘金 <b>+45～90 萬</b>＋零用錢 ${SUGAR.allowance} 萬/月，婚後金主封鎖）。風險：${SUGAR.sober}% 翻臉 <b>-8～18 萬</b>；${SUGAR.caught}% 被正宮抓包 <b>-12～28 萬</b>。可重複（已用 ${p.dateUses||0} 次），扣款封頂，下月職業病 -30%。`,
        ()=>{ p.dateUses=(p.dateUses||0)+1; p.lastSexMonth=G.month;
          const roll=Math.random()*100;
          const tailZh=`<br>身心舒緩：下月職業病風險 -30%。`;
          const tailEn=`<br>Relaxed: next month occupational-illness risk -30%.`;
          if(roll<SUGAR.marry){
            p.married=true; p.spouseAllowance=SUGAR.allowance*W;
            const g=skewInt(45,90,2.0)*W; p.cash+=g;
            const f=pickFlavor(MARRY_OK);
            return bi(`${f[0]}金主真的辦完離婚娶你，聘金＋紅包 <b>${fmtZh(g)}</b> 入帳，配偶零用錢 <b>${SUGAR.allowance} 萬/月</b>月底入帳。代價：<b>金主暈船從此封鎖</b>，之後改「跟老公上床」。`+tailZh,
                      `${f[1]} He actually divorced and married you: dowry + envelopes <b>${fmtEn(g)}</b> in, spouse allowance <b>NT$25k/mo</b> at month end. <b>Sugar locks forever</b> — from now, sex with husband.`+tailEn); }
          if(roll<SUGAR.marry+SUGAR.transfer){ const g=skewInt(10,24,2.0)*W; p.cash+=g;
            const f=pickFlavor(SUGAR_BIG.concat(
              p.roleId==="influencer-dance" ? SUGAR_BIG_DANCE : SUGAR_BIG_BUSTY));
            return bi(`${f[0]}安家費 <b>${fmtZh(g)}</b> 入袋。承諾下個月換一位還能再聽一次。`+tailZh,
                      `${f[1]} Settlement money <b>${fmtEn(g)}</b> in. Next month a new patron can say the same line.`+tailEn); }
          if(roll<SUGAR.marry+SUGAR.transfer+SUGAR.sober){
            const cost=skewInt(8,18,1.6)*W, pay=payCost(cost);
            const f=pickFlavor(SUGAR_SOBER);
            return bi(`${f[0]}翻臉花費 -${fmtZh(pay)}${pay<cost?"（封頂，剩餘分期）":""}。暈船的人，醒得也快。`+tailZh,
                      `${f[1]} Cost of the flip: -${fmtEn(pay)}${pay<cost?" (capped)":""}. Infatuation fades fast.`+tailEn); }
          const cost=skewInt(12,28,1.6)*W, pay=payCost(cost);
          const f=pickFlavor(SUGAR_CAUGHT);
          return bi(`${f[0]}退錢＋公關費 -${fmtZh(pay)}${pay<cost?"（封頂，剩餘分期）":""}。金主立刻封鎖你，裝不認識。`+tailZh,
                    `${f[1]} Refunds + PR: -${fmtEn(pay)}${pay<cost?" (capped)":""}. The patron blocked you instantly.`+tailEn); },
        null,
        ["Sugar Daddy",
         `${SUGAR.transfer}% wire <b>+NT$100–240k</b>; ${SUGAR.marry}% he divorces & marries you (dowry <b>+NT$450–900k</b> + NT$25k/mo, sugar locks). Risk: ${SUGAR.sober}% sobers up <b>-NT$80–180k</b>; ${SUGAR.caught}% wife catches you <b>-NT$120–280k</b>. Repeatable (${p.dateUses||0} so far), capped, illness -30% next month.`]);
    } else {
      add("spouse-date","跟老公上床",
        `已婚，零用錢 ${SUGAR.allowance} 萬/月自動入帳。35% 合體直播 <b>+10～20 萬</b>；35% 抖內 <b>+4～9 萬</b>。風險：15% 吵架 <b>-5～12 萬</b>；15% 性病 <b>-12～30 萬</b>。扣款封頂，下月職業病 -30%。`,
        ()=>{ p.lastSexMonth=G.month; const roll=Math.random();
          const tailZh=`<br>身心舒緩：下月職業病風險 -30%。`;
          const tailEn=`<br>Relaxed: next month occupational-illness risk -30%.`;
          if(roll<0.35){ const g=skewInt(10,20,1.6)*W; p.cash+=g;
            return bi(`夫妻合體直播，老公入鏡分紅，入帳 <b>${fmtZh(g)}</b>。愛情事業兩得意，配偶零用錢照領。`+tailZh,
                      `Couple livestream with husband: <b>${fmtEn(g)}</b> in. Love, money, and the allowance keeps paying.`+tailEn); }
          if(roll<0.70){ const g=skewInt(4,9,1.4)*W; p.cash+=g;
            return bi(`感情升溫，夫妻限動爆讚，粉絲抖內 <b>${fmtZh(g)}</b>。`+tailZh,
                      `Heating up: couple stories blew up, tips <b>${fmtEn(g)}</b>.`+tailEn); }
          if(roll<0.85){ const cost=skewInt(5,12,1.6)*W, pay=payCost(cost);
            return bi(`吵架冷戰，停播療傷又買禮物求和，-${fmtZh(pay)}${pay<cost?"（封頂）":""}。婚都結了，金主暈船也回不去了。`+tailZh,
                      `Fight and cold war: days off plus peace gifts -${fmtEn(pay)}${pay<cost?" (capped)":""}. No going back to patrons.`+tailEn); }
          const cost=skewInt(12,30,1.6)*W, pay=payCost(cost);
          return bi(`感染性病了……跑醫院治療，醫藥費 -${fmtZh(pay)}${pay<cost?"（封頂）":""}。上床有風險，防護要做好。`+tailZh,
                    `STI. Hospital treatment -${fmtEn(pay)}${pay<cost?" (capped)":""}. Use protection.`+tailEn); },
        null,
        ["Sex with Husband",
         `Married, NT$25k/mo allowance auto-pays. 35% couple livestream <b>+NT$100–200k</b>; 35% tips <b>+NT$40–90k</b>. Risk: 15% fight <b>-NT$50–120k</b>; 15% STI <b>-NT$120–300k</b>. Capped, illness -30% next month.`]);
    }
  } else {
    const dOdds = dateOdds(p);
    add("date","跟女友上床",
      `${dOdds.dad}% 岳父投資 <b>+25～55 萬</b>；${dOdds.env}% 紅包 3 萬。風險：<b>${dOdds.preg}% 懷孕</b>（訂金 -2 萬，10 月後出生尾款 -48 萬；首月 10%、每次 +5%、上限 40%，已上床 ${p.dateUses||0} 次）。下月職業病 -30%。`,
      ()=>{ const odds = dateOdds(p); p.dateUses = (p.dateUses||0)+1; p.lastSexMonth = G.month;
        const nx = dateOdds(p);
        const tailZh = `<br>已上床 ${p.dateUses} 次：下次懷孕 ${nx.preg}%（每次 +5%，上限 40%）。身心舒緩：下月職業病風險 -30%。`;
        const tailEn = `<br>${p.dateUses}x so far: next time ${nx.preg}% pregnancy (+5% per use, cap 40%). Relaxed: next month occupational-illness risk -30%.`;
        const roll=Math.random()*100;
        const scene=pickFlavor(DATE_SCENE[p.roleId] || DATE_SCENE.engineer);
        if(roll<odds.dad){ const g=skewInt(25,55,2.0)*W; p.cash+=g;
          const f=pickFlavor(DATE_DAD);
          return bi(`${scene[0]}${f[0]}<b>+${fmtZh(g)}</b> 入帳。`+tailZh,
                    `${scene[1]} ${f[1]} <b>+${fmtEn(g)}</b> in.`+tailEn); }
        if(roll<odds.dad+odds.env){ p.cash+=3*W;
          const f=pickFlavor(DATE_ENVELOPE);
          return bi(`${scene[0]}${f[0]}紅包 <b>+3 萬</b> 入帳。`+tailZh,
                    `${scene[1]} ${f[1]} Envelope <b>+NT$30k</b> in.`+tailEn); }
        p.pending.push({month:G.month+10, kind:"baby"});
        const deposit = Math.min(2*W, Math.max(0, netWorth(p)-1*W)); p.cash -= deposit;
        const f=pickFlavor(DATE_PREG);
        return bi(`${scene[0]}${f[0]}預產期在第 ${G.month+10} 個月。先付月子中心訂金 ${fmtZh(deposit)}，尾款 48 萬出生時再付——先存好。`+tailZh,
                  `${scene[1]} ${f[1]} Due month ${G.month+10}. Postpartum deposit ${fmtEn(deposit)} paid now; NT$480k balance due at birth.`+tailEn); },
      null,
      ["Sex with Girlfriend",
       `${dOdds.dad}% her dad invests <b>+NT$250–550k</b>; ${dOdds.env}% +NT$30k. Risk: <b>${dOdds.preg}% pregnant</b> (NT$20k deposit, NT$480k at birth in 10 mo; 10% first, +5% per use, cap 40%). Illness -30% next month.`]);
  }
  list.sort((a,b)=>a.risk-b.risk); /* stable: low, low, high, sex */
  return list;
}

/* Per-action 1-3s animation shown before the result is revealed.
   motion = prop animation class; dur = ms on stage. */
const ACTION_ANIM = {
  "overtime":    {props:["💻","⌨️","☕","🌙"], motion:"type",   dur:1900, cap:"接案敲鍵盤，咖啡第三杯……"},
  "jobhop":      {props:["💼","🤝","📄","✨"], motion:"pulse",  dur:1900, cap:"面試中：白板題、談薪水……"},
  "leetcode":    {props:["💻","🧩","⏱️","🌍"], motion:"type",   dur:2400, cap:"狂刷題，面外商中……"},
  "bribe":       {props:["👀","🧧","💵","🤫"], motion:"sneak",  dur:2400, cap:"紅包塞口袋……噓。"},
  "sidejob":     {props:["🛵","🍱","💰"],       motion:"ride",  dur:1800, cap:"演講評審跑場中……"},
  "promote":     {props:["📖","✍️","🏢","📈"], motion:"type",   dur:2000, cap:"升等審查中……"},
  "dad":         {props:["📱","🙏","💸","💸"], motion:"rain",   dur:2100, cap:"打給老爸伸手……"},
  "crypto":      {props:["🪙","🚀","📈","📉"], motion:"spin",   dur:2300, cap:"迷因幣上火箭……"},
  "carshop":     {props:["🏎️","🔑","🏪","🎉"], motion:"ride",  dur:2000, cap:"超跑店剪綵開幕……"},
  "subs":        {props:["👥","💬","🔔","💰"], motion:"float",  dur:1800, cap:"訂閱群人數狂漲……"},
  "daytrade":    {props:["📈","⚡","📉","💦"], motion:"shake",  dur:2100, cap:"槓桿當沖進出中，手汗直流……"},
  "branch":      {props:["🍗","🏪","✂️","🎀"], motion:"bounce", dur:2000, cap:"分店開幕，排隊繞一圈……"},
  "recipe":      {props:["🍗","🧂","🔥","🍳"], motion:"shake",  dur:2000, cap:"研發新口味，油鍋滋滋……"},
  "contest":     {props:["👨‍🍳","🍗","🏆","✨"], motion:"pulse",  dur:2400, cap:"夜市王決賽，評審試吃……"},
  "subs-push":   {props:["📱","❤️","🔔","💰"], motion:"float",  dur:1900, cap:"訂閱續費跳不停……"},
  "sponsor":     {props:["💄","📸","✨","📱"], motion:"pulse",  dur:1900, cap:"業配拍攝中……"},
  "onlyfans":    {props:["📱","🔞","💸","❤️","🔔"], motion:"float", dur:2600, cap:"OnlyFans 開張，訂閱狂跳……"},
  "tender":      {props:["📋","✉️","🏛️","🤞"], motion:"sneak",  dur:2600, cap:"標書送出，拜託中標……"},
  "gig":         {props:["🎤","💃","🎶","✨"], motion:"bounce", dur:2000, cap:"商演開始，全場尖叫……"},
  "viral-dance": {props:["💃","📱","🔥","🎶"], motion:"bounce", dur:2400, cap:"舞蹈挑戰發布中……"},
  "date":        {props:["🌹","🍽️","❤️","🥂"], motion:"float",  dur:3000, cap:"跟女友上床中……❤️"},
  "sugar":      {props:["💸","❤️","📱","🥂"], motion:"float", dur:3000, cap:"金主暈船，轉帳中……❤️"},
  "lecture":    {props:["🎓","📖","💬","💰"], motion:"type",  dur:2000, cap:"開課賣講義，學員抄筆記……"},
  "spouse-date":{props:["💍","❤️","🥂","🏠"], motion:"pulse", dur:3000, cap:"跟老公上床中……❤️"},
};
/* Event-specific stage art: photorealistic dedicated image per
   special action, each role/event with its own unified palette
   frame (streamer subs purple-pink, sponsor pink-white, viral
   red-orange, OnlyFans dark purple-gold, sugar-daddy wine-red-
   gold, wedding white-gold, gig white-pink, tender teal, rich
   gold-black, guru chart green, chicken night-market orange,
   date warm rose). Stockings appear only in the stage-gig art.
   Images are injected by the host page via setEventImgs; without
   them the prop animation (and the cartoon date scene) below
   still plays. Engineer/civil specials keep the prop animation
   until their photo sheet can be generated. */
let EVENT_IMGS = {};
const EVENT_STAGE = {
  "influencer-busty:subs-push":  {img:"busty-subs",    cls:"ev-subs"},
  "influencer-busty:sponsor":    {img:"busty-sponsor", cls:"ev-sponsor"},
  "influencer-busty:onlyfans":   {img:"busty-onlyfans",cls:"ev-onlyfans"},
  "influencer-busty:sugar":{img:"busty-sugar",   cls:"ev-sugar"},
  "influencer-busty:spouse-date":{img:"busty-marry",   cls:"ev-wedding"},
  "influencer-dance:gig":        {img:"dance-gig",     cls:"ev-gig"},
  "influencer-dance:tender":     {img:"dance-tender",  cls:"ev-tender"},
  "influencer-dance:viral-dance":{img:"dance-viral",   cls:"ev-viral"},
  "influencer-dance:sugar":{img:"dance-sugar",   cls:"ev-sugar"},
  "influencer-dance:spouse-date":{img:"dance-marry",   cls:"ev-wedding"},
  "rich:dad":     {img:"rich-dad",     cls:"ev-party"},
  "rich:crypto":  {img:"rich-crypto",  cls:"ev-party"},
  "rich:carshop": {img:"rich-carshop", cls:"ev-party"},
  "guru:subs":    {img:"guru-subs",    cls:"ev-guru"},
  "guru:lecture": {img:"guru-lecture", cls:"ev-guru"},
  "guru:daytrade":{img:"guru-daytrade",cls:"ev-guru"},
  "chicken:branch": {img:"chicken-branch", cls:"ev-chicken"},
  "chicken:recipe": {img:"chicken-recipe", cls:"ev-chicken"},
  "chicken:contest":{img:"chicken-contest",cls:"ev-chicken"},
  "engineer:date":{img:"date-engineer",cls:"ev-date"},
  "civil:date":   {img:"date-civil",   cls:"ev-date"},
  "rich:date":    {img:"date-rich",    cls:"ev-date"},
  "guru:date":    {img:"date-guru",    cls:"ev-date"},
  "chicken:date": {img:"date-chicken", cls:"ev-date"},
};
function eventStageImg(p, a){
  const e = EVENT_STAGE[p.roleId + ":" + a.id];
  if(!e) return null;
  const src = e.roleImg ? roleById(p.roleId).img : EVENT_IMGS[e.img];
  if(!src) return null;
  /* Date photos keep the per-role flavor caption pool the cartoon
     scene used, in both languages. */
  const capPair = a.id==="date" ? pickFlavor(DATE_CAP[p.roleId] || DATE_CAP.engineer) : null;
  return {src, cls:e.cls, cap:capPair && capPair[0], capEn:capPair && capPair[1]};
}
/* 「上床」專屬蓋棉被場景（手繪 SVG 卡通）：男主體態依角色而定
   （工程師瘦、公務員福態、富二代刺青金項鍊、股神圓潤、雞排王粗臂），
   配比基尼妹妹；兩位網紅則配金主——抖奶妹穿紅色豹紋比基尼、
   胸圍加大，跳舞妹穿比基尼配瑜伽褲、翹臀外露。棉被會上下彈動，
   滑下來時露出更多服裝，愛心往上飄。 */
function dateScene(p){
  const MALE = {
    engineer:{skin:"#f3cda6",hair:"#23272e",style:"neat",  half:33,belly:0, arm:11,glasses:true,
      cap:"工程師準時下班，跟女友上床……❤️"},
    civil:   {skin:"#eebd93",hair:"#9aa3ab",style:"grey",  half:45,belly:15,arm:14,mustache:true,
      cap:"公務員下班不蓋章，跟女友上床……❤️"},
    rich:    {skin:"#e8b184",hair:"#1d1d22",style:"spiky", half:47,belly:0, arm:17,tattoo:true,chain:true,shades:true,abs:true,
      cap:"富二代金項鍊不離身，上床中……❤️"},
    guru:    {skin:"#f6d3ae",hair:"#2b2118",style:"messy", half:50,belly:22,arm:14,glasses:true,
      cap:"股神放下手機，跟女友上床……❤️"},
    chicken: {skin:"#dfa06f",hair:"#241a12",style:"short", half:47,belly:9, arm:19,headband:true,
      cap:"雞排王跟女友上床……❤️"},
    coach:   {skin:"#d99a68",hair:"#191919",style:"buzz",  half:53,belly:0, arm:21,beard:true,abs:true,cap:""},
  };
  const heart = (x,y,s,c,d)=>
    `<g transform="translate(${x} ${y}) scale(${s})"><g class="scene-heart" style="animation-delay:${d}s">`+
    `<path d="M0 5C-1 1-6-3-10 0C-15 4-10 11 0 17C10 11 15 4 10 0C6-3 1 1 0 5Z" fill="${c}"/></g></g>`;
  const label = (cx,text)=>{
    const w = text.length*13.5 + 22;
    return `<g><rect x="${cx-w/2}" y="5" width="${w}" height="25" rx="12.5" fill="rgba(10,6,20,.74)" stroke="#f5b942" stroke-width="1.2"/>`+
      `<text x="${cx}" y="22.5" text-anchor="middle" font-size="13" font-weight="900" fill="#ffe9b8">${text}</text></g>`;
  };
  const face = (cx,skin,female)=>{
    let s = `<circle cx="${cx-31}" cy="87" r="8" fill="${skin}"/><circle cx="${cx+31}" cy="87" r="8" fill="${skin}"/>`+
      `<ellipse cx="${cx}" cy="82" rx="31" ry="34" fill="${skin}"/>`+
      `<path d="M${cx-20} 74q6-4 12-1M${cx+8} 73q6-3 12 1" stroke="#4a2c1a" stroke-width="2.6" fill="none" stroke-linecap="round"/>`+
      `<path d="M${cx-19} 86q5-6 11 0M${cx+8} 86q5-6 11 0" stroke="#26201c" stroke-width="3.2" fill="none" stroke-linecap="round"/>`+
      `<path d="M${cx} 88q3 5 0 8" stroke="rgba(120,60,20,.5)" stroke-width="2.2" fill="none" stroke-linecap="round"/>`+
      `<ellipse cx="${cx-21}" cy="97" rx="7.5" ry="4.5" fill="#fb7185" opacity=".55"/>`+
      `<ellipse cx="${cx+21}" cy="97" rx="7.5" ry="4.5" fill="#fb7185" opacity=".55"/>`;
    if(female){
      s += `<path d="M${cx-21} 83l-4-3M${cx+21} 83l4-3" stroke="#26201c" stroke-width="2.4" stroke-linecap="round"/>`+
        `<ellipse cx="${cx}" cy="104" rx="7" ry="4.6" fill="#e11d63"/>`+
        `<path d="M${cx-7} 103q7 4 14 0" stroke="#fff" stroke-width="2" fill="none"/>`;
    } else {
      s += `<path d="M${cx-9} 103q9 8 18 0" stroke="#7c3f21" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
    }
    return s;
  };
  function male(cx,cfg,dir){
    const h = cfg.half, o = -dir; /* o = outer side, dir = toward partner */
    let s = "";
    /* arms (behind torso, dark under-stroke so they read against skin/pillow) */
    const armO = `M${cx+o*(h-4)} 130Q${cx+o*(h+17)} 158 ${cx+o*(h+9)} 187`;
    const armI = `M${cx+dir*(h-4)} 130Q${cx+dir*(h+19)} 150 ${cx+dir*(h+11)} 179`;
    s += `<path d="${armO}" stroke="rgba(90,45,15,.35)" stroke-width="${cfg.arm+3.5}" fill="none" stroke-linecap="round"/>`+
         `<path d="${armI}" stroke="rgba(90,45,15,.35)" stroke-width="${cfg.arm+3.5}" fill="none" stroke-linecap="round"/>`+
         `<path d="${armO}" stroke="${cfg.skin}" stroke-width="${cfg.arm}" fill="none" stroke-linecap="round"/>`+
         `<path d="${armI}" stroke="${cfg.skin}" stroke-width="${cfg.arm}" fill="none" stroke-linecap="round"/>`+
         `<circle cx="${cx+o*(h+9)}" cy="189" r="${cfg.arm*0.44}" fill="${cfg.skin}"/>`+
         `<circle cx="${cx+dir*(h+11)}" cy="181" r="${cfg.arm*0.44}" fill="${cfg.skin}"/>`;
    if(cfg.tattoo)
      s += `<path d="M${cx+o*(h+2)} 140q${o*10} 8 ${o*8} 20q${o*-8} 6 ${o*-4} 16" stroke="#2f3b4c" stroke-width="4.5" fill="none" stroke-linecap="round"/>`+
           `<circle cx="${cx+o*(h+8)}" cy="152" r="5" fill="none" stroke="#2f3b4c" stroke-width="3"/>`;
    /* neck + torso: width/belly encode the body type */
    s += `<rect x="${cx-11}" y="100" width="22" height="24" rx="8" fill="${cfg.skin}"/>`+
      `<path d="M${cx-h} 122Q${cx-h-5} 162 ${cx-h+7} 198L${cx+h-7} 198Q${cx+h+5} 162 ${cx+h} 122Q${cx} 107 ${cx-h} 122Z" fill="${cfg.skin}"/>`;
    if(cfg.belly)
      s += `<ellipse cx="${cx}" cy="176" rx="${h-9}" ry="${17+cfg.belly}" fill="#ffffff" opacity=".16"/>`+
           `<circle cx="${cx}" cy="180" r="2.6" fill="rgba(120,60,20,.55)"/>`;
    s += `<path d="M${cx-h+13} 145Q${cx-h/2} 156 ${cx-5} 146M${cx+5} 146Q${cx+h/2} 156 ${cx+h-13} 145" stroke="rgba(120,60,20,.38)" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    if(cfg.abs)
      s += `<path d="M${cx} 152L${cx} 192M${cx-15} 166L${cx+15} 166M${cx-14} 180L${cx+14} 180" stroke="rgba(120,60,20,.4)" stroke-width="2.6" stroke-linecap="round"/>`;
    if(cfg.chain)
      s += `<path d="M${cx-21} 116Q${cx} 148 ${cx+21} 116" stroke="#f5b942" stroke-width="6" fill="none" stroke-linecap="round"/>`+
           `<path d="M${cx} 140l9 10-9 12-9-12Z" fill="#fde68a" stroke="#b97a0a" stroke-width="2"/>`;
    s += face(cx,cfg.skin,false);
    /* hair by role */
    const hair = cfg.hair;
    if(cfg.style==="neat")
      s += `<path d="M${cx-31} 79Q${cx-30} 43 ${cx} 43Q${cx+31} 45 ${cx+31} 79Q${cx+18} 59 ${cx} 61Q${cx-20} 57 ${cx-31} 79Z" fill="${hair}"/>`;
    else if(cfg.style==="grey")
      s += `<ellipse cx="${cx-28}" cy="70" rx="9" ry="21" fill="${hair}"/><ellipse cx="${cx+28}" cy="70" rx="9" ry="21" fill="${hair}"/>`+
           `<path d="M${cx-26} 58Q${cx} 40 ${cx+26} 58Q${cx} 50 ${cx-26} 58Z" fill="${hair}"/>`;
    else if(cfg.style==="spiky")
      s += `<path d="M${cx-32} 77L${cx-37} 49L${cx-20} 58L${cx-18} 37L${cx-4} 52L${cx+4} 33L${cx+12} 50L${cx+25} 37L${cx+26} 56L${cx+37} 47L${cx+32} 77Q${cx} 57 ${cx-32} 77Z" fill="${hair}"/>`;
    else if(cfg.style==="messy")
      s += `<path d="M${cx-32} 78L${cx-34} 54L${cx-19} 60L${cx-13} 44L${cx-2} 56L${cx+8} 42L${cx+15} 56L${cx+28} 48L${cx+32} 78Q${cx} 60 ${cx-32} 78Z" fill="${hair}"/>`;
    else if(cfg.style==="buzz")
      s += `<path d="M${cx-30} 69Q${cx-26} 45 ${cx} 44Q${cx+27} 45 ${cx+30} 69Q${cx} 55 ${cx-30} 69Z" fill="${hair}"/>`;
    else /* short */
      s += `<path d="M${cx-31} 75Q${cx-28} 45 ${cx} 44Q${cx+29} 45 ${cx+31} 75Q${cx} 59 ${cx-31} 75Z" fill="${hair}"/>`;
    if(cfg.headband)
      s += `<path d="M${cx-31} 65Q${cx} 52 ${cx+31} 65L${cx+31} 76Q${cx} 63 ${cx-31} 76Z" fill="#d92d20"/>`+
           `<circle cx="${cx+31}" cy="70" r="5" fill="#b91c1c"/>`;
    if(cfg.shades)
      s += `<g transform="rotate(-6 ${cx} 48)"><rect x="${cx-28}" y="40" width="25" height="16" rx="6" fill="#111827" stroke="#f5b942" stroke-width="2"/>`+
           `<rect x="${cx+3}" y="40" width="25" height="16" rx="6" fill="#111827" stroke="#f5b942" stroke-width="2"/>`+
           `<path d="M${cx-3} 46L${cx+3} 46" stroke="#f5b942" stroke-width="3"/></g>`;
    if(cfg.glasses)
      s += `<circle cx="${cx-14}" cy="85" r="12.5" fill="rgba(255,255,255,.1)" stroke="#1f2937" stroke-width="3"/>`+
           `<circle cx="${cx+14}" cy="85" r="12.5" fill="rgba(255,255,255,.1)" stroke="#1f2937" stroke-width="3"/>`+
           `<path d="M${cx-2} 83L${cx+2} 83M${cx-26} 82L${cx-32} 80M${cx+26} 82L${cx+32} 80" stroke="#1f2937" stroke-width="3"/>`;
    if(cfg.mustache)
      s += `<path d="M${cx-15} 101Q${cx-5} 94 ${cx} 100Q${cx+5} 94 ${cx+15} 101Q${cx+7} 109 ${cx} 105Q${cx-7} 109 ${cx-15} 101Z" fill="${cfg.hair}"/>`;
    if(cfg.beard)
      s += `<path d="M${cx-27} 90Q${cx-25} 119 ${cx} 119Q${cx+25} 119 ${cx+27} 90Q${cx+17} 109 ${cx} 109Q${cx-17} 109 ${cx-27} 90Z" fill="#22252b" opacity=".88"/>`+
           `<path d="M${cx-9} 104q9 8 18 0" stroke="#f3cda6" stroke-width="3.2" fill="none" stroke-linecap="round"/>`;
    return s;
  }
  function female(cx,cfg,dir){
    const o = -dir, b = cfg.bust;
    let s = "";
    /* hair behind body */
    if(cfg.style==="ponytail"){
      s += `<path d="M${cx+o*14} 46Q${cx+o*76} 58 ${cx+o*72} 140Q${cx+o*60} 166 ${cx+o*48} 134Q${cx+o*42} 82 ${cx+o*8} 60Z" fill="${cfg.hair}"/>`;
    } else {
      s += `<path d="M${cx-36} 84Q${cx-38} 38 ${cx} 38Q${cx+38} 38 ${cx+36} 84Q${cx+43} 152 ${cx+28} 186Q${cx+15} 158 ${cx+18} 126L${cx-18} 126Q${cx-15} 158 ${cx-28} 186Q${cx-43} 152 ${cx-36} 84Z" fill="${cfg.hair}"/>`;
      if(cfg.style==="wavy")
        s += [96,124,152].map(y=>
          `<circle cx="${cx-37}" cy="${y}" r="11" fill="${cfg.hair}"/><circle cx="${cx+37}" cy="${y}" r="11" fill="${cfg.hair}"/>`).join("");
    }
    /* slim arms */
    const armO = `M${cx+o*25} 130Q${cx+o*42} 156 ${cx+o*36} 186`;
    const armI = `M${cx+dir*25} 130Q${cx+dir*44} 150 ${cx+dir*38} 178`;
    s += `<path d="${armO}" stroke="rgba(90,45,15,.35)" stroke-width="14.5" fill="none" stroke-linecap="round"/>`+
         `<path d="${armI}" stroke="rgba(90,45,15,.35)" stroke-width="14.5" fill="none" stroke-linecap="round"/>`+
         `<path d="${armO}" stroke="${cfg.skin}" stroke-width="11" fill="none" stroke-linecap="round"/>`+
         `<path d="${armI}" stroke="${cfg.skin}" stroke-width="11" fill="none" stroke-linecap="round"/>`+
         `<circle cx="${cx+o*36}" cy="188" r="6" fill="${cfg.skin}"/><circle cx="${cx+dir*38}" cy="180" r="6" fill="${cfg.skin}"/>`;
    /* torso with a narrow waist */
    s += `<rect x="${cx-10}" y="100" width="20" height="24" rx="8" fill="${cfg.skin}"/>`+
      `<path d="M${cx-30} 122Q${cx-24} 150 ${cx-21} 168Q${cx-26} 188 ${cx-29} 200L${cx+29} 200Q${cx+26} 188 ${cx+21} 168Q${cx+24} 150 ${cx+30} 122Q${cx} 108 ${cx-30} 122Z" fill="${cfg.skin}"/>`;
    if(cfg.yoga){
      /* 翹臀 + 瑜伽褲腰頭：棉被滑下來時整顆露出來 */
      s += `<ellipse cx="${cx+o*35}" cy="188" rx="26" ry="21" transform="rotate(${o*-16} ${cx+o*35} 188)" fill="#3b2a6d"/>`+
           `<path d="M${cx+o*52} 176Q${cx+o*58} 190 ${cx+o*46} 202" stroke="#a78bfa" stroke-width="4" fill="none" stroke-linecap="round"/>`+
           `<path d="M${cx-27} 169Q${cx} 180 ${cx+27} 169L${cx+30} 202L${cx-30} 202Z" fill="#3b2a6d"/>`+
           `<path d="M${cx-27} 174Q${cx} 185 ${cx+27} 174" stroke="#f472b6" stroke-width="4" fill="none"/>`;
    }
    /* bikini top: cup size = cfg.bust （抖奶妹加大） */
    s += `<path d="M${cx-b*0.55} 130L${cx-9} 109M${cx+b*0.55} 130L${cx+9} 109" stroke="${cfg.topStroke}" stroke-width="5" stroke-linecap="round"/>`+
      `<ellipse cx="${cx-b*0.6}" cy="145" rx="${b}" ry="${b*0.84}" transform="rotate(-12 ${cx-b*0.6} 145)" fill="${cfg.topFill}" stroke="${cfg.topStroke}" stroke-width="2.2"/>`+
      `<ellipse cx="${cx+b*0.6}" cy="145" rx="${b}" ry="${b*0.84}" transform="rotate(12 ${cx+b*0.6} 145)" fill="${cfg.topFill}" stroke="${cfg.topStroke}" stroke-width="2.2"/>`+
      /* skin cleavage wedge so the two cups read as a bikini, not a vest */
      `<path d="M${cx-b*0.36} 126Q${cx} 140 ${cx+b*0.36} 126Q${cx+b*0.16} 156 ${cx} 163Q${cx-b*0.16} 156 ${cx-b*0.36} 126Z" fill="${cfg.skin}"/>`+
      `<ellipse cx="${cx-b*0.72}" cy="${145-b*0.34}" rx="${b*0.34}" ry="${b*0.2}" fill="#ffffff" opacity=".28"/>`+
      `<ellipse cx="${cx+b*0.72}" cy="${145-b*0.34}" rx="${b*0.34}" ry="${b*0.2}" fill="#ffffff" opacity=".28"/>`+
      `<circle cx="${cx}" cy="150" r="5.5" fill="${cfg.topStroke}"/>`+
      `<path d="M${cx-b*1.35} 158Q${cx} ${158+b*0.55} ${cx+b*1.35} 158" stroke="${cfg.topStroke}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
    if(cfg.necklace)
      s += `<path d="M${cx-14} 112Q${cx} 128 ${cx+14} 112" stroke="#f5b942" stroke-width="2.6" fill="none"/>`+
           `<circle cx="${cx}" cy="124" r="3.4" fill="#fde68a"/>`;
    s += face(cx,cfg.skin,true);
    /* fringe + front hair strands */
    if(cfg.style==="ponytail"){
      s += `<path d="M${cx-31} 80Q${cx-29} 44 ${cx} 43Q${cx+30} 44 ${cx+31} 80Q${cx+16} 58 ${cx-2} 60Q${cx-22} 58 ${cx-31} 80Z" fill="${cfg.hair}"/>`+
           `<circle cx="${cx+o*17}" cy="50" r="7" fill="#ec4899"/>`;
    } else {
      s += `<path d="M${cx-32} 82Q${cx-30} 42 ${cx} 42Q${cx+31} 43 ${cx+32} 82Q${cx+18} 56 ${cx-4} 59Q${cx-24} 58 ${cx-32} 82Z" fill="${cfg.hair}"/>`+
           `<path d="M${cx-31} 72Q${cx-38} 132 ${cx-27} 172Q${cx-18} 130 ${cx-20} 84Z" fill="${cfg.hair}"/>`+
           `<path d="M${cx+31} 72Q${cx+38} 132 ${cx+27} 172Q${cx+18} 130 ${cx+20} 84Z" fill="${cfg.hair}"/>`;
    }
    s += `<circle cx="${cx-30}" cy="97" r="3.6" fill="#fde68a"/><circle cx="${cx+30}" cy="97" r="3.6" fill="#fde68a"/>`;
    return s;
  }
  /* 跳舞妹伸出棉被外的瑜伽褲腿（畫在棉被之上，跟著彈） */
  const danceLeg = cx =>
    `<g class="scene-leg">`+
    `<path d="M${cx-4} 207Q${cx-50} 209 ${cx-62} 174Q${cx-68} 202 ${cx-44} 222" stroke="#3b2a6d" stroke-width="27" fill="none" stroke-linecap="round"/>`+
    `<path d="M${cx-6} 196Q${cx-46} 197 ${cx-56} 170" stroke="#f472b6" stroke-width="4.5" fill="none" stroke-linecap="round"/>`+
    `<ellipse cx="${cx-38}" cy="224" rx="14" ry="8.5" transform="rotate(24 ${cx-38} 224)" fill="#f3cda6"/>`+
    `<path d="M${cx-50} 217q8 8 20 6" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round"/></g>`;

  let left, right, leftLabel, rightLabel, cap, capEn = "", overlay = "";
  if(p.roleId==="influencer-busty"){
    left = female(132,{skin:"#f6d3ae",hair:"#4a2417",style:"wavy",bust:26,
      topFill:"url(#leopardRed)",topStroke:"#7f1d1d",necklace:true},1);
    right = male(308,MALE.coach,-1);
    leftLabel = isEN() ? "Busty streamer" : "抖奶妹";
    rightLabel = isEN() ? "Sugar daddy" : "金主";
    const capPair = pickFlavor(DATE_CAP["influencer-busty"]);
    cap = capPair[0]; capEn = capPair[1];
  } else if(p.roleId==="influencer-dance"){
    left = female(132,{skin:"#f3cda6",hair:"#14161c",style:"ponytail",bust:18,
      topFill:"#ec4899",topStroke:"#9d174d",yoga:true},1);
    right = male(308,MALE.coach,-1);
    leftLabel = isEN() ? "Dance streamer" : "跳舞妹";
    rightLabel = isEN() ? "Sugar daddy" : "金主";
    const capPair = pickFlavor(DATE_CAP["influencer-dance"]);
    cap = capPair[0]; capEn = capPair[1];
    overlay = danceLeg(132);
  } else {
    const cfg = MALE[p.roleId] || MALE.engineer;
    left = male(132,cfg,1);
    right = female(308,{skin:"#f6d3ae",hair:"#6b3a22",style:"long",bust:17,
      topFill:"#0ea5a4",topStroke:"#0f766e"},-1);
    leftLabel = roleName(roleById(p.roleId)); rightLabel = isEN() ? "Girlfriend" : "女友";
    const capPair = pickFlavor(DATE_CAP[p.roleId] || DATE_CAP.engineer);
    cap = capPair[0]; capEn = capPair[1];
  }

  const svg =
  `<svg class="scene-svg" viewBox="0 0 440 252" aria-hidden="true">`+
  `<defs>`+
    `<linearGradient id="blanketGrad" x1="0" y1="0" x2="0" y2="1">`+
      `<stop offset="0" stop-color="#f43f5e"/><stop offset="1" stop-color="#9d174d"/></linearGradient>`+
    `<pattern id="leopardRed" width="26" height="26" patternUnits="userSpaceOnUse">`+
      `<rect width="26" height="26" fill="#dc2626"/>`+
      `<circle cx="6" cy="7" r="4" fill="#1f1111"/><ellipse cx="18" cy="16" rx="5.5" ry="3.6" fill="#7c2d12" stroke="#1f1111" stroke-width="1.6"/>`+
      `<circle cx="21" cy="4" r="2.6" fill="#1f1111"/><ellipse cx="8" cy="21" rx="4.2" ry="3" fill="#1f1111"/></pattern>`+
  `</defs>`+
  `<circle cx="34" cy="56" r="30" fill="#f5b942" opacity=".13"/><circle cx="406" cy="56" r="30" fill="#f5b942" opacity=".13"/>`+
  /* bed: headboard, pillows, mattress */
  `<rect x="18" y="34" width="404" height="122" rx="20" fill="#5b3a2a"/>`+
  `<rect x="34" y="48" width="372" height="94" rx="14" fill="none" stroke="#7a4f36" stroke-width="4"/>`+
  `<rect x="52" y="72" width="160" height="72" rx="20" transform="rotate(-3 132 108)" fill="#ede9fe"/>`+
  `<rect x="228" y="72" width="160" height="72" rx="20" transform="rotate(3 308 108)" fill="#ede9fe"/>`+
  `<rect x="14" y="182" width="412" height="62" rx="16" fill="#e8e2f5"/>`+
  `<g class="scene-person-l">${left}</g><g class="scene-person-r">${right}</g>`+
  /* the blanket: bounces down to reveal the outfits, then covers back up */
  `<g class="scene-blanket">`+
    `<path d="M14 197Q72 172 132 189Q192 172 252 189Q332 170 426 195L426 238Q426 250 414 250L26 250Q14 250 14 238Z" fill="url(#blanketGrad)"/>`+
    `<ellipse cx="132" cy="196" rx="56" ry="17" fill="#ffffff" opacity=".16"/>`+
    `<ellipse cx="308" cy="196" rx="56" ry="17" fill="#ffffff" opacity=".16"/>`+
    `<path d="M14 197Q72 172 132 189Q192 172 252 189Q332 170 426 195" stroke="#fda4af" stroke-width="8" fill="none" stroke-linecap="round"/>`+
    `<path d="M60 222q30 12 62 2M196 226q34 12 68 0M322 222q32 10 62-2" stroke="#881337" stroke-width="4" fill="none" opacity=".55" stroke-linecap="round"/>`+
    [70,150,230,310,385].map(x=>`<circle cx="${x}" cy="234" r="4" fill="#ffffff" opacity=".22"/>`).join("")+
  `</g>`+
  overlay+
  `<rect x="10" y="240" width="420" height="12" rx="6" fill="#4a2c1e"/>`+
  /* negative delays: hearts are already floating when the scene opens */
  heart(220,52,1.15,"#fb7185",-.45)+heart(192,84,.8,"#f43f5e",-.95)+
  heart(250,88,.85,"#fda4af",-1.35)+heart(220,116,.65,"#e11d63",-.15)+
  label(132,leftLabel)+label(308,rightLabel)+
  `</svg>`;
  return {svg, cap, capEn};
}
/* Two phases in the same overlay card: the action animation, then the
   result shown right where the animation played for 3 seconds (tap to
   skip the animation straight to the result; tap again to close early).
   reveal() runs when the animation ends and returns the result HTML;
   done() runs after the result is dismissed. */
const ANIM_CAP_EN = {
  overtime:"Freelance typing, third coffee…",
  jobhop:"Interviewing: whiteboard, salary…",
  leetcode:"Grinding coding problems, interviewing…",
  cert:"Studying for certification…",
  bribe:"Envelope in pocket… shh.",
  lottery:"Draw in progress…",
  sidejob:"Speaking gigs, back to back…",
  promote:"Promotion review…",
  dad:"Calling dad for cash…",
  crypto:"Memecoin on a rocket…",
  carshop:"Supercar shop opening…",
  party:"Party: scouting investors…",
  hype:"Hype post exploding…",
  subs:"Subscribers climbing…",
  daytrade:"Day-trading, palms sweating…",
  branch:"Branch opening, queue outside…",
  recipe:"New flavor, oil sizzling…",
  contest:"Contest final, judge tasting…",
  "subs-push":"Simps renewing…",
  sponsor:"Brand shoot…",
  viral:"Video up, views vertical…",
  onlyfans:"OnlyFans open, subs exploding…",
  tender:"Bid sent — please win…",
  gig:"Showtime, crowd screams…",
  "viral-dance":"Dance challenge posted…",
  date:"In bed with girlfriend…",
  "sugar":"Sugar daddy falling hard…",
  lecture:"Lecture notes selling…",
  "spouse-date":"In bed with husband…",
  scratch:"Scratching the whole book…",
  charity:"Donating, karma +1…",
  course:"Binge-watching investing videos…",
  blackletter:"Hit piece sent, spreading…",
  defend:"Defend orders rolling in…"};
function animResultHTML(html, isCPU){
  return `<div class="anim-result-box"><b class="t">${isCPU?L("電腦行動結果","CPU Action Result"):L("行動結果","Action Result")}</b>${tr(html)}`
    + `<div class="note">${L("本月不能再交易。","No trading this month.")}</div></div>`;
}
function playActionAnim(p, a, reveal, done, opts){
  playActionSfx(a.id, p.isCPU && G.cpuFast);
  const anim = ACTION_ANIM[a.id] || ACTION_ANIM[String(a.id).split("-")[0]] || {props:["✨","💰","✨"], motion:"bounce", dur:1800, cap:"行動進行中……"};
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* Online queue mode (opts.totalMs): animation + result together
     take exactly that long (3s), so several players' actions that
     land close together play one after another, each a full 3s
     slot, and settlement waits for the last slot. Offline keeps
     the per-action duration + 3s result hold. Reduced motion
     shortens the moving part and gives the result the rest. */
  const totalMs = opts && opts.totalMs ? opts.totalMs : 0;
  const dur = totalMs ? (reduced ? 600 : 1400) : (reduced ? 500 : anim.dur);
  const r = roleById(p.roleId);
  const img = $("actionAnimImg");
  img.src = r.img; img.alt = roleName(r);
  const whoEl = $("actionAnimWho"), ttlEl = $("actionAnimTitle");
  whoEl.dataset.zh = p.name + "・" + r.name;
  whoEl.dataset.en = localizeDefaultName(p.name) + " · " + r.en;
  whoEl.textContent = isEN() ? whoEl.dataset.en : whoEl.dataset.zh;
  ttlEl.dataset.zh = a.name;
  ttlEl.dataset.en = a.enName || (ACTION_EN[a.id]||[])[0] || tr(a.name);
  ttlEl.textContent = isEN() ? ttlEl.dataset.en : ttlEl.dataset.zh;
  /* 事件專屬圖優先（抖奶/跳舞/富二代各事件一張、配色框統一）；
     上床播蓋棉被場景（依角色體態／服裝），其餘行動維持道具動畫 */
  const evImg = eventStageImg(p, a);
  const scene = !evImg && (a.id==="date" || a.id==="sugar" || a.id==="spouse-date") ? dateScene(p) : null;
  const stage = $("animStage"), caption = $("animCaption"),
        resultBox = $("animResult"), skip = $("animSkip"), fill = $("animBarFill");
  stage.className = "anim-stage" + (scene ? " scene" : "")
    + (evImg ? " event " + evImg.cls : "");
  const propsHtml = anim.props.map((pr,i)=>
    `<span class="prop m-${anim.motion}" style="animation-delay:${(i*0.16).toFixed(2)}s">${pr}</span>`).join("");
  stage.innerHTML = scene ? scene.svg
    : evImg ? `<img class="event-img" src="${evImg.src}" alt="${esc(roleName(r))}・${esc(a.name)}">`
        + `<div class="event-props" aria-hidden="true">${propsHtml}</div>`
    : propsHtml;
  caption.dataset.zh = scene ? scene.cap : (evImg && evImg.cap) || anim.cap;
  caption.dataset.en = scene ? (scene.capEn || tr(scene.cap))
    : (evImg && evImg.cap) ? (evImg.capEn || tr(evImg.cap))
    : (ANIM_CAP_EN[a.id] || ANIM_CAP_EN[String(a.id).split("-")[0]] || tr(anim.cap));
  caption.textContent = isEN() ? caption.dataset.en : caption.dataset.zh;
  stage.classList.remove("hidden");
  caption.classList.remove("hidden");
  resultBox.classList.add("hidden");
  resultBox.innerHTML = "";
  skip.dataset.zh = "動畫播放中……點擊可跳過";
  skip.dataset.en = "Playing… Tap to skip";
  skip.innerHTML = isEN() ? skip.dataset.en : skip.dataset.zh;
  const restartBar = ms=>{
    fill.style.animation = "none"; void fill.offsetWidth; /* restart progress bar */
    fill.style.animation = "";
    fill.style.animationDuration = ms + "ms";
  };
  restartBar(dur);
  const overlay = $("actionAnim");
  overlay.classList.remove("hidden");
  let phase = "anim", timer = null;
  const showResult = ()=>{
    if(phase!=="anim") return;
    const html = reveal(); /* outcome decided after the animation */
    if(html==null){ /* online: result still in flight, keep animating */
      clearTimeout(timer);
      timer = setTimeout(showResult, 300);
      return;
    }
    phase = "result";
    clearTimeout(timer);
    resultBox._rawHtml = html; resultBox._isCPU = !!p.isCPU;
    resultBox.innerHTML = animResultHTML(html, p.isCPU);
    stage.classList.add("hidden");
    caption.classList.add("hidden");
    resultBox.classList.remove("hidden");
    /* 結果在動畫的位置停留 3 秒；電腦加速模式只閃一下，點擊隨時可關。
       連線佇列模式：動畫＋結果合計 3 秒，結果占剩下的時間。 */
    const holdMs = totalMs ? Math.max(800, totalMs - dur)
      : (p.isCPU && G.cpuFast) ? 800 : 3000;
    skip.dataset.zh = totalMs
      ? "結果顯示中……播完換下一個操作，點擊可關閉"
      : `結果顯示中……${holdMs>=3000?"3 秒後自動關閉，":""}點擊可關閉`;
    skip.dataset.en = totalMs
      ? "Showing result… next action when done, tap to close"
      : `Showing result… ${holdMs>=3000?"auto-closes in 3s, ":""}tap to close`;
    skip.innerHTML = isEN() ? skip.dataset.en : skip.dataset.zh;
    restartBar(holdMs);
    timer = setTimeout(close, holdMs);
  };
  const close = ()=>{
    if(phase==="done") return;
    phase = "done";
    clearTimeout(timer);
    overlay.classList.add("hidden");
    overlay.removeEventListener("click", advance);
    document.removeEventListener("keydown", onKey);
    done();
  };
  const advance = ()=>{ if(phase==="anim") showResult(); else close(); };
  const onKey = e=>{
    if(e.key==="Escape" || e.key==="Enter" || e.key===" "){
      e.preventDefault(); advance();
    }
  };
  timer = setTimeout(showResult, dur);
  overlay.addEventListener("click", advance); /* tap: skip anim → result → close */
  document.addEventListener("keydown", onKey);
}
/* Execute a special action for the current actor right now (no
   animation): the online driver applies queued specials this way
   and broadcasts the result as a feed event; offline play wraps it
   in the animation below. Specials are public for every role,
   guru included. */
function executeSpecial(id){
  /* In-flight rooms from before the 2026-12-23 trim may still queue
     old ids: sugar-daddy/marry map onto the merged sugar action;
     removed actions simply find nothing and are rejected. */
  if(id==="sugar-daddy" || id==="marry") id = "sugar";
  const p = cur();
  if(momLocked(p) && !MOM_SAFE_ACTIONS.has(id)) return null;
  const a = actionsFor(p).find(x=>x.id===id);
  if(!a || p.specialUsed || p.traded || p.done) return null;
  if(a.disabled) return null;
  const cashBefore = p.cash;
  let result = a.run();
  const TALISMAN_NO_REFUND = ["branch","carshop","sponsor"];
  if(talismanActive(p) && p.cash < cashBefore
      && !TALISMAN_NO_REFUND.includes(a.id)){
    const refund = Math.round((cashBefore - p.cash)/2);
    if(refund>0){
      p.cash += refund;
      result += bi(`<br>🧿 <b>護身符發威</b>：這次淨虧損減半，退回 <b>${fmtZh(refund)}</b>。`,
                   `<br>🧿 <b>Talisman!</b> Net loss halved — <b>${fmtEn(refund)}</b> refunded.`);
    }
  }
  p.specialUsed = true; p.stats.specials++;
  /* Executed = locked in: the month auto-completes, no Done tap
     and Done can never be taken back afterwards (online driver
     ignores stale cancel moves). A rejected / never-sent special
     never reaches here, so that player can still act. */
  p.done = true;
  p.specialResult = result;
  G.tradeMsg = ""; G.tradeMsgSeat = null;
  logMsg(bi(`<b style="color:${p.color}">${esc(p.name)}</b> 使用特殊行動「${a.name}」`,
            `<b style="color:${p.color}">${esc(p.name)}</b> used special "${a.enName || (ACTION_EN[a.id]||[])[0] || a.name}"`));
  return {actionId:a.id, actionName:a.name,
    actionNameEn:a.enName || (ACTION_EN[a.id]||[])[0] || a.name,
    resultText:result};
}
function runAction(id, onDone){
  const p = cur();
  if(momLocked(p) && !MOM_SAFE_ACTIONS.has(id)){ if(onDone) onDone(false); return; }
  const a = actionsFor(p).find(x=>x.id===id);
  if(!a || p.specialUsed || p.traded || G.animating){ if(onDone) onDone(false); return; }
  G.animating = true;
  G.confirmAction = null;
  playActionAnim(p, a,
    ()=>{ /* animation finished: decide the outcome, show it in the card */
      const ev = executeSpecial(id);
      return ev ? ev.resultText : "";
    },
    ()=>{ /* result dismissed (3s up or tapped): back to the panel */
      G.animating = false;
      if(!p.isCPU && p.specialUsed) G.tab = "news";
      renderGame();
      if(checkImmediateWin()) playWinAnim(); /* 達標當下立即結算 */
      else if(!p.isCPU && p.specialUsed && G.mode!=="online"){
        /* Special executed: auto-complete — next player / settle
           with no extra tap. CPU keeps its own endTurn flow. */
        endTurn();
      }
      if(onDone) onDone(true);
    });
}

/* ================= online simultaneous application =================
   The elected driver device applies queued player actions to the
   shared state in server timestamp order, so chip-pool impact
   follows action order exactly as sequential play did. Each call
   returns feed events for every device (trade / special / done /
   timeout / cpu); guru trade events are redacted server-side for
   everyone but the guru. */
function applyOnlineMove(seat, kind, fields){
  const p = G.players[seat];
  if(!p) return [];
  onlineActorSeat = seat;
  try{
    if(kind==="undone"){
      /* Done is final: a stale cancel move (old client / queued
         before this rule) never reopens the month. */
      return [];
    }
    if(kind==="done"){
      p.done = true;
      renderGame();
      return [{type:kind, seat}];
    }
    if(kind==="interact"){
      const ev = resolveInteract(seat,
        fields.interactTargetSeat==null ? null : fields.interactTargetSeat);
      if(!ev) return [{type:"rejected", seat, kind,
        reason:bi("互動卡選擇無效（已選過／對象不符合條件）。",
                  "Interaction choice invalid (already chosen / target ineligible).")}];
      return [ev];
    }
    if(p.done) return [{type:"rejected", seat, kind, ok:false,
      side:fields.tradeSide,
      code:(fields.stockCode && stockByCode(fields.stockCode))
        ? fields.stockCode : null,
      reason:bi("本月已完成行動，不能再操作（完成不能反悔）。",
                "Already done this month — no more actions (Done is final).")}];
    if(kind==="trade"){
      const side = fields.tradeSide, code = fields.stockCode;
      const amount = Math.floor(fields.tradeAmountNtd)||0;
      let ok = false;
      G.lastTradeDetail = null;
      if(side==="buy") ok = doBuy(amount, {code, silent:true});
      else if(side==="sell") ok = doSell(amount, {code, silent:true, all:!!fields.closeAll});
      else if(side==="short") ok = doShort(amount, {code, silent:true});
      else if(side==="cover") ok = doCover(amount, {code, silent:true, all:!!fields.closeAll});
      const detail = G.lastTradeDetail || {ok:!!ok, side, code, amount};
      checkImmediateWin();
      return [{type:"trade", seat, ...detail}];
    }
    if(kind==="special"){
      const ev = executeSpecial(fields.specialActionId);
      if(!ev) return [{type:"rejected", seat, kind,
        reason:bi("特殊行動無法使用（已交易／已使用／條件不符）。",
                  "Special unavailable (already traded/used, or conditions not met).")}];
      renderGame();
      checkImmediateWin();
      return [{type:"special", seat, ...ev}];
    }
    return [];
  } finally {
    onlineActorSeat = null;
  }
}
/* Month clock expired with this player unfinished: auto-buy the
   dividend ETF with 10% of cash (same eligibility as the old
   90-second turn timeout), then mark done. */
function applyOnlineTimeout(seat){
  const p = G.players[seat];
  if(!p || p.done) return [];
  onlineActorSeat = seat;
  try{
    const amount = Math.max(0, Math.floor(p.cash*0.1));
    let bought = false;
    if(amount>0 && !p.specialUsed && p.buys<2){
      bought = doBuy(amount, {code:"00988", silent:true});
    }
    const amtTxt = `NT$${amount.toLocaleString("en-US")}`;
    const mark = p.roleId==="guru" ? GURU_LOG_MARK : "";
    logMsg(mark + bi(
      `<b>${esc(p.name)}</b> 本月逾時（2 分鐘），系統自動買入高股息ETF${bought && p.roleId!=="guru" ? ` ${amtTxt}（現金 10%）` : bought ? "" : "（未買入）"}，本月完成。`,
      `<b>${esc(p.name)}</b> ran out of time (2 min) — auto-bought dividend ETF${bought && p.roleId!=="guru" ? ` ${amtTxt} (10% cash)` : bought ? "" : " (no buy)"}; month done.`));
    p.done = true;
    renderGame();
    checkImmediateWin();
    return [{type:"timeout", seat, bought:!!bought,
      amount: p.roleId==="guru" ? null : amount}];
  } finally {
    onlineActorSeat = null;
  }
}
/* Offline / left seat: medium CPU with high-risk sizing plays the
   whole month at once on the driver device, then marks done. Its
   trades and special broadcast like anyone else's (guru CPU trades
   stay secret). */
function cpuDriveOnline(seat){
  const p = G.players[seat];
  if(!p || p.done) return [];
  onlineActorSeat = seat;
  G.onlineTakeoverSeat = seat;
  const events = [];
  try{
    logMsg(bi(`<b>${esc(p.name)}</b> 離線，電腦代打本月（中等智力、高風險操作）。`,
              `<b>${esc(p.name)}</b> is offline — CPU drives this month (medium brain, high-risk sizing).`));
    const plan = cpuPlan(p);
    if(plan.kind==="special"){
      const ev = executeSpecial(plan.actionId);
      if(ev) events.push({type:"special", seat, ...ev, cpu:true});
    } else {
      for(const step of (plan.steps||[])){
        const s = stockByCode(step.code);
        if(!s) continue;
        G.lastTradeDetail = null;
        let ok = false;
        if(step.side==="sell"){
          const h = p.holdings[step.code];
          if(!h) continue;
          ok = doSell(h.shares*s.price*step.fraction,
            {code:step.code, silent:true, all:step.fraction>=1});
        } else if(step.side==="cover"){
          const sh = (p.shorts||{})[step.code];
          if(!sh) continue;
          ok = doCover(sh.shares*s.price*step.fraction,
            {code:step.code, silent:true, all:step.fraction>=1});
        } else if(step.side==="short"){
          const amt = Math.min(step.amount, maxShortAmount(p));
          if(amt<1*W) continue;
          ok = doShort(amt, {code:step.code, silent:true});
        } else {
          let amt = step.amount;
          amt = momLocked(p) ? Math.min(amt, Math.max(0,p.cash))
                             : Math.min(amt, maxBuyAmount(p), floatRoom(s));
          if(amt<1*W) continue;
          ok = doBuy(amt, {code:step.code, silent:true});
        }
        if(ok && G.lastTradeDetail)
          events.push({type:"trade", seat, ...G.lastTradeDetail, cpu:true});
        if(checkImmediateWin()) break;
      }
    }
    p.done = true;
    events.push({type:"done", seat, cpu:true});
    renderGame();
    checkImmediateWin();
    return events;
  } finally {
    G.onlineTakeoverSeat = null;
    onlineActorSeat = null;
  }
}

/* ================= CPU opponent (1v1) ================= */
function cpuSleep(ms){
  const g = G;
  return new Promise(res=>{
    if(!g || g.cpuFast){ res(); return; }
    const t = setTimeout(()=>{ if(g.cpuWake) g.cpuWake=null; res(); }, ms);
    g.cpuWake = ()=>{ clearTimeout(t); g.cpuWake=null; res(); };
  });
}
/* Expected monthly move (%) from public information: the headline
   (75% true / 25% reversed at 0.8x, expected tilt factor
   0.75-0.25*0.8=0.55) plus trend continuation — the same trend
   strength shown in the market table, so the CPU rides trends like
   a human would instead of fighting them. The CPU never peeks at
   the actual pre-rolled moves (guru intel aside). */
function cpuStockScore(p, s){
  if(s.sector==="etf") return G.etfRate*100 + 1 + trendOf(s)*0.2; /* dividend + drift */
  const tilt = (G.news.fx[s.sector]||0) + (G.news.fx.market||0);
  const tsmcScore = (G.month<=12)
    ? TSMC_DRIFT + ((G.news.fx.semi||0)+(G.news.fx.market||0))*0.121
      + trendOf(stockByCode("2330"))*0.18   /* early TSMC: stable, muted news */
    : ((G.news.fx.semi||0)+(G.news.fx.market||0))*0.9*0.55
      + trendOf(stockByCode("2330"))*0.32 + (G.marketTrend||0)*0.2;
  let score = (s.code==="2330" && G.month<=12)
    ? tsmcScore
    : tilt * s.sens * 0.55 + trendOf(s)*0.32 + (G.marketTrend||0)*0.2;
  /* Price-target classics: the CPU reads the headline price like a
     human would (expected move = planned move x 0.55), so it piles
     into Yageo's surge and TSMC's 2,800 month, and runs from the
     crash-back-to-300 month instead of holding through it. */
  if(G.news.target && G.news.target.code===s.code){
    const t = G.news.target;
    score = clamp((t.price/s.price-1)*100, t.min, t.max) * 0.55;
  }
  if(p.intel && p.intel.code===s.code)
    score += p.intel.dir==="漲" ? 16 : (p.intel.dir==="跌" ? -16 : 0);
  return score;
}
/* Expected total game length (months) by goal, from balance
   simulations (4 players, all hard AI, immediate-win rule):
   1,200萬 avg ~12.3 months, 2,000萬 avg ~15.0 months. Used so the
   CPU values long-term income over the months actually left instead
   of the 36-month cap. */
function expectedTotalMonths(){
  const g = G.goal/W;
  if(g<=1200) return 12;
  return 15;
}
/* Rough expected value (in 萬) of a special action, incl. long-term income.
   Payout means use the skewed distributions (not range midpoints):
   overtime ~12.8, bribe ~46.0, sidejob ~5.2, dad ~80.5, guru subs ~6.1,
   subs-push ~11.1, sponsor ~15.3, tender ~127, gig ~12, date ~8.5 decaying to -5.3 (escalating pregnancy, dateOdds),
   onlyfans ~82 gross/mo, ~79 net/mo of pregnancy/family outcomes,
   auto-continuing after the opening press until pregnancy/discovery. */
function cpuActionEV(p, a, remaining){
  let ev;
  switch(a.id){
    case "overtime": ev = 12.8 - 0.2*6; break;
    case "jobhop": ev = JOBHOP.chances[Math.min(p.jobHops||0,JOBHOP.max-1)]/100 * 1.6 * remaining; break; /* mean raise ~1.6萬 */
    case "leetcode": { /* permanent comp upgrade: blended foreign/tw2
                        ~24萬/month vs current average comp, valued
                        over the months realistically left (a 1,000萬
                        game ends ~month 13, so a month-10 interview
                        only pays for ~3 months, not 12); from tw2
                        the delta is tiny, so the CPU rarely re-faces
                        the interview freeze for it */
      const horizon = clamp(expectedTotalMonths()-G.month+1, 1, 16);
      ev = FOREIGN.chance/100 * Math.max(0, 24.7-engineerAvgComp(p)) * horizon;
      break; }
    case "bribe": { const o = bribeOdds(p.heat);
      const bm = bribeCap()===76 ? 47.1 : 46.0;
      ev = (o.clean/100)*bm + (o.caught/100)*(bm-(180+27)); break; }
      /* three outcomes: fail 25% / clean 60% / caught 15% at heat 0
         (caught keeps the ~46.0萬 bribe, pays 180萬 fine + 27萬 lost
         salary); EV ~+4 at heat 0, negative from heat 1, so the CPU
         corrupts once then cools off instead of chaining */
    case "sidejob": ev = 5.2; break;
    case "promote": { const step = CIVIL_LADDER[(p.civilPromotions||0)+1];
      ev = step ? step.chance/100*step.raise*Math.min(remaining,10) : 0; break; }
      /* drip income capped at 3 promotions: a 1,200萬 game ends
         ~month 12, so a 36-month horizon wildly overvalued this */
    case "dad": { const c = Math.max(20,61-p.dadAsks*15)/100;
      ev = c*77.5 - (1-c)*10; break; }
    case "crypto": ev = -50 + 0.38*150 + 0.22*75; break;
    case "carshop": ev = -120 + 11*remaining; break;
    case "subs": ev = 6.1 + 0.5*remaining; break;
    case "lecture": ev = 7.9 - 0.15*6; break;
    case "daytrade": ev = 0.55*50 - 0.45*40; break;
    case "branch": ev = -35 + 4*Math.min(remaining,15); break; /* cap horizon: games end well before month 36 */
    case "recipe": ev = 0.55*44 - 0.45*8; break;
    case "contest": ev = 0.38*55 + 0.62*2 + (p.contestChamp?0:0.38*1.5*Math.min(remaining,12)); break; /* banner buff is one-time, no stacking */
    case "subs-push": ev = 15.1; break;
    case "sponsor": ev = 18.1 - 0.15*16; break;
    case "viral-dance":
      ev = 0.25*60 + 0.75*1 + 0.25*2*remaining; break;
    case "tender": ev = 0.27*127 - 0.73*5; break;
    case "onlyfans": ev = 115; break; /* opening press buys the auto-continue passive stream (~79 net first month + discounted continuation, special/trading free after); discounted hard because the 73% rival may end the game soon */
    case "gig": ev = 12 - 0.12*8; break;
    case "date": { const o = dateOdds(p);
      /* Pregnancy net: -2萬 deposit now, -48萬+18萬 at birth in 10 mo.
         Early on the birth lands in-game (~-30萬); near the expected
         end it may land after settlement, so the cost fades to the
         deposit — late dates stay tempting, farming early does not. */
      const remExp = Math.max(0, expectedTotalMonths()-G.month);
      const pregNet = -(2 + 30*clamp(remExp/12,0,1));
      ev = o.dad/100*35 + o.env/100*3 + o.preg/100*pregNet + sexReliefValue(p); break; }
    case "sugar": { /* transfer mean 15.6 / marry dowry mean 62.9
                        + allowance 2.5/mo over realistic horizon;
                        sober 11.8 / caught 18.4; marriage also
                        unlocks spouse-date afterwards */
      const horizon = clamp(expectedTotalMonths()-G.month+1, 1, 12);
      ev = SUGAR.transfer/100*15.6
        + SUGAR.marry/100*(62.9 + SUGAR.allowance*horizon)
        - SUGAR.sober/100*11.8 - SUGAR.caught/100*18.4
        + sexReliefValue(p);
      break; }
    case "spouse-date":
      ev = 0.35*14.2 + 0.35*6.1 - 0.15*8.1 - 0.15*19.4 + sexReliefValue(p);
      break;
    default: ev = 0;
  }
  return ev;
}
const CPU_RISKY_ACTIONS = new Set(["bribe","crypto","tender","date","sugar","spouse-date","leetcode",
  "daytrade","recipe","gig","sponsor","viral-dance","contest","onlyfans"]);
function cpuPlan(p){
  const level = G.cpuLevel;
  const nw = netWorth(p);
  const oppNW = Math.max(nw, ...G.players.filter(x=>x!==p).map(netWorth)); /* leader among rivals (the only rival in 1v1) */
  const ratio = oppNW>0 ? nw/oppNW : 1;
  const progress = nw/G.goal;
  /* NOTE: action-EV coefficients below were tuned in simulations
     with remaining = 36-month; switching it to the expected game
     length (~19) made instant-cash actions (rich kid asking dad)
     dominate and broke role balance (rich win rate 61% in sims),
     so keep the 36-month horizon here. Only the coding-interview action
     uses expectedTotalMonths(). */
  const remaining = Math.max(0, 36-G.month);
  const mom = momLocked(p);
  const behindLate = ratio<0.75 && G.month>=18;
  const aheadSafe = progress>0.65 && ratio>1.15;
  const deRisk = nw>=G.goal*0.92 && level!=="easy";
  const scores = {}, adj = {};
  for(const s of G.stocks){
    scores[s.code] = cpuStockScore(p,s);
    adj[s.code] = scores[s.code]
      + (behindLate && s.sector!=="etf" ? s.stars*1.6 : 0)   /* variance-seeking when behind */
      - (aheadSafe && s.sector!=="etf" ? s.stars*1.8 : 0);   /* protect a lead */
  }
  const etfStock = stockByCode("00988");
  const etfVal = p.holdings["00988"] ? p.holdings["00988"].shares*etfStock.price : 0;
  const etfThreshold = 40*W/Math.max(G.etfRate,0.001); /* dividend cap point */
  const etfGap = Math.max(0, etfThreshold - etfVal);
  const bestStockScore = Math.max(...G.stocks.filter(s=>s.sector!=="etf").map(s=>adj[s.code]));

  /* ---- sell decisions ---- */
  const sellThreshold = level==="easy" ? -14 : (level==="normal" ? -8 : -1);
  const held = Object.entries(p.holdings).map(([code,hh])=>{
    const s = stockByCode(code);
    return {code, s, value:hh.shares*s.price, score:scores[code]};
  });
  let sellCands = held.filter(h=>{
    if(h.s.sector==="etf") return false;
    if(mom) return h.score<6;
    if(deRisk) return h.s.stars>=3;
    return h.score<sellThreshold || (level==="easy" && Math.random()<0.15);
  }).sort((a,b)=>a.score-b.score);
  const sellSteps = sellCands.slice(0,2).map(h=>({
    side:"sell", code:h.code,
    fraction:(level==="easy" && !mom && Math.random()<0.4) ? 0.5 : 1,
    value:h.value, score:h.score,
  }));
  if(!mom && level!=="easy" && sellSteps.length<2
     && etfVal>etfThreshold*1.35 && bestStockScore>16){
    sellSteps.push({side:"sell", code:"00988",
      fraction:(etfVal-etfThreshold)/etfVal, value:etfVal, score:scores["00988"]});
  }
  const sellProceeds = sellSteps.reduce((a,st)=>a+st.value*st.fraction,0);
  const avoidedLossWan = sellSteps.reduce((a,st)=>
    a + (st.score<0 ? st.value*st.fraction/W*(-st.score)/100 : 0), 0);

  /* ---- cover decisions: buy back shorts whose stock now looks
     likely to rise (score = expected move %); mom control and
     near-goal de-risking cover everything. Covering uses the
     buy-side quota, like a human. ---- */
  const coverThreshold = level==="easy" ? 16 : (level==="normal" ? 7 : 2);
  const shortHeld = Object.entries(p.shorts||{}).map(([code,hh])=>{
    const st = stockByCode(code);
    return {code, s:st, value:hh.shares*st.price, score:scores[code]};
  });
  const coverSteps = shortHeld.filter(h=>{
    if(mom || deRisk) return true;
    return h.score>coverThreshold || (level==="easy" && Math.random()<0.10);
  }).sort((a,b)=>b.score-a.score).slice(0,2).map(h=>({
    side:"cover", code:h.code,
    fraction:(level==="easy" && !mom && !deRisk && Math.random()<0.4) ? 0.5 : 1,
    value:h.value, score:h.score,
  }));
  const coverCost = coverSteps.reduce((a,st)=>a+st.value*st.fraction,0);
  const coverAvoidedWan = coverSteps.reduce((a,st)=>
    a + st.value*st.fraction/W*((st.score>0?st.score:0)/100 + SHORT_FEE), 0);
  const cashEst = p.cash + sellProceeds - coverCost;
  const holdVal = holdingsValue(p);
  const grossEst = holdVal - sellProceeds + shortsValue(p) - coverCost;
  /* Room for new positions (longs + shorts share the 2x gross cap) */
  let maxBuyEst = mom || !G.margin
    ? Math.max(0,cashEst)
    : Math.max(0, 2*nw - grossEst);

  /* ---- buy / short candidates & sizing ----
     Longs rank by expected move; shorts rank by expected fall
     minus the 1% borrow fee. Shorting needs a strongly negative
     score (bad headline + downtrend), never under mom control,
     never when protecting a lead or de-risking near the goal,
     and the rookie CPU only rarely shorts at all. A stock being
     sold out / covered this month can be flipped the other way. */
  const soldOut = new Set(sellSteps.filter(st=>st.fraction>=1).map(st=>st.code));
  const coveredOut = new Set(coverSteps.filter(st=>st.fraction>=1).map(st=>st.code));
  let cands = G.stocks.map(s=>({s, side:"buy", score:adj[s.code], edge:adj[s.code]})).filter(c=>{
    if((p.shorts||{})[c.s.code] && !coveredOut.has(c.s.code)) return false;
    if(deRisk) return c.s.sector==="etf" && etfGap>5*W;
    if(mom) return c.s.sector==="etf" && etfGap>0;
    if(c.s.sector==="etf") return etfGap>5*W && (G.etfRate>=0.06 || c.score>4);
    return c.score > (level==="easy" ? -8 : (level==="normal" ? 3 : 2));
  });
  const shortThreshold = (level==="easy" ? -18 : (level==="normal" ? -11 : -7))
    + (behindLate ? 2 : 0);
  if(G.margin && !mom && !deRisk && !aheadSafe
     && (level!=="easy" || Math.random()<0.35)){
    for(const s of G.stocks){
      if(s.sector==="etf") continue;
      if(p.holdings[s.code] && !soldOut.has(s.code)) continue;
      const score = scores[s.code];
      if(score < shortThreshold)
        cands.push({s, side:"short", score, edge:-score - SHORT_FEE*100});
    }
  }
  cands.sort((a,b)=>b.edge-a.edge);
  if(level==="easy" && cands.length && cands[0].side==="buy" && Math.random()<0.55 && !mom){
    /* rookie mistake: chase a random stock instead of the news */
    const rnd = pick(G.stocks.filter(s=>s.sector!=="etf" && !(p.shorts||{})[s.code]));
    cands = [{s:rnd, side:"buy", score:adj[rnd.code], edge:adj[rnd.code]},
             ...cands.filter(c=>c.s.code!==rnd.code)];
  } else if(level==="normal" && cands.length>1 && Math.random()<0.25){
    [cands[0],cands[1]] = [cands[1],cands[0]];
  }
  const topScore = cands.length ? cands[0].edge : 0;
  let frac = level==="easy" ? 0.32 : (level==="normal" ? 0.58 : 0.95);
  if(G.onlineTakeoverSeat!=null) frac = 0.85; /* disconnect takeover: not too smart, bets big */
  frac *= clamp(0.6 + topScore/28, 0.62, 1.12);
  if(ratio<0.75) frac *= level==="hard" ? 1.18 : 1.08;
  if(aheadSafe) frac *= 0.62;
  let budget = maxBuyEst * Math.min(frac,1);
  if(level==="easy" && Math.random()<0.8) budget = Math.min(budget, Math.max(0,cashEst)*0.9);
  if(aheadSafe && level!=="easy") budget = Math.min(budget, Math.max(0,cashEst)*1.25);
  if(mom) budget = Math.min(budget, Math.max(0,cashEst));
  const alloc = [];
  let remainingBudget = budget;
  /* Quotas: covers eat buy-side slots, sells eat sell-side slots */
  let buyQuota = 2 - coverSteps.length, sellQuota = 2 - sellSteps.length;
  let shortRoomEst = Math.max(0, nw - (shortsValue(p) - coverCost)); /* total shorts <= 1x net worth */
  for(const c of cands){
    if(remainingBudget<5*W) break;
    if(c.side==="buy" && buyQuota<=0) continue;
    if(c.side==="short" && sellQuota<=0) continue;
    const share = (alloc.length===0 && cands.length>1 && cands[1].edge>3)
      ? (level==="hard" ? 0.68 : 0.6) : 1;
    let amt = remainingBudget*share;
    if(c.s.sector==="etf") amt = Math.min(amt, etfGap);
    if(c.side==="short") amt = Math.min(amt, shortRoomEst);
    if(amt<5*W) continue;
    alloc.push({side:c.side, code:c.s.code, amount:Math.floor(amt), score:c.score, edge:c.edge});
    if(c.side==="buy") buyQuota--; else { sellQuota--; shortRoomEst -= amt; }
    remainingBudget -= amt;
  }
  const deployWan = alloc.reduce((a,x)=>a+x.amount,0)/W;
  const weightedEdge = deployWan>0
    ? alloc.reduce((a,x)=>a+x.amount*x.edge,0)/alloc.reduce((a,x)=>a+x.amount,0) : 0;
  let evTrade = deployWan*Math.max(0,weightedEdge)/100 + avoidedLossWan + coverAvoidedWan;
  if(deRisk) evTrade += 20; /* locking in near the goal beats gambling */

  /* ---- special action vs trade ---- */
  const noise = level==="easy" ? 35 : (level==="normal" ? 14 : 2);
  const acts = actionsFor(p)
    .filter(a=>!a.disabled && (!mom || MOM_SAFE_ACTIONS.has(a.id)))
    .map(a=>{
      let ev = cpuActionEV(p,a,remaining) + rand(-noise,noise);
      if(CPU_RISKY_ACTIONS.has(a.id)){
        if(progress>0.75) ev -= 6;
        if(behindLate) ev += 6;
      }
      /* Finals circle: the rival may win at this month's settlement,
         so the guaranteed 50-150萬 sprint is worth more than its raw
         EV — the window can close before next month. */
      if(a.id==="onlyfans") ev += 25;
      /* Reasonable corruption: at heat 0 the bribe's raw EV (~+7萬)
         sits below date/lottery, so a pure-EV CPU never corrupted.
         But instant cash compounds into stocks and its upside is
         catch-up variance, while the caught tail is exactly what a
         leader must not risk — so value it up when behind/level at
         heat 0, and down when protecting a lead. Heat 1+ EV is
         already negative, so the CPU cools off instead of chaining. */
      if(a.id==="bribe"){
        if(p.heat===0 && !aheadSafe && progress<=0.75) ev += ratio<0.85 ? 5 : 2;
        if(aheadSafe || progress>0.75) ev -= 8;
      }
      return {a, ev};
    }).sort((x,y)=>y.ev-x.ev);
  const best = acts[0];
  let chooseSpecial = false;
  if(best){
    if(mom) chooseSpecial = best.ev > Math.max(0,cashEst)/W*G.etfRate + 3 && best.ev>4;
    else if(level==="easy" && Math.random()<0.30) chooseSpecial = true;
    else chooseSpecial = best.ev > evTrade*1.05 + 2 && best.ev>3;
    if(!alloc.length && !sellSteps.length && !coverSteps.length && best.ev>0) chooseSpecial = true;
    if(deRisk) chooseSpecial = false;
  }
  const name = esc(p.name);
  if(chooseSpecial){
    return {kind:"special", actionId:best.a.id, actionName:best.a.name,
      actionNameEn:best.a.enName || (ACTION_EN[best.a.id]||[])[0] || best.a.name,
      reason:bi(`<b>${name}</b> 判斷：這個月先搞特殊行動「${best.a.name}」，股票先放著${mom?"（媽媽管控中，只做安全行動）":""}。`,
                `<b>${name}</b>: special first this month — "${best.a.enName || (ACTION_EN[best.a.id]||[])[0] || best.a.name}", stocks wait${mom?" (mom control, safe actions only)":""}.`)};
  }
  const steps = [...coverSteps, ...sellSteps, ...alloc];
  let reason;
  if(!steps.length){
    reason = bi(`<b>${name}</b> 看完新聞決定空手觀望，保留現金${mom?"（媽媽管控中）":""}。`,
                `<b>${name}</b> read the news, sitting out, keeping cash${mom?" (mom control)":""}.`);
  } else if(alloc.length && alloc[0].side==="short"){
    const top = stockByCode(alloc[0].code), topEn = STOCK_EN[top.code]||top.name;
    const mood = ratio<0.75 ? "目前落後，決定做空拚逆轉" : "照新聞方向下單";
    const moodEn = ratio<0.75 ? "behind, shorting for a comeback" : "following the headline";
    reason = level==="easy"
      ? bi(`<b>${name}</b> 滑了滑 PTT 推文，決定跟著感覺融券做空 <b>${top.name}</b>。`,
           `<b>${name}</b> scrolled the posts, vibes say short <b>${topEn}</b>.`)
      : bi(`<b>${name}</b> 判斷：<b>${top.name}</b> 利空強勢又偏空趨勢，決定融券做空，${mood}（空單借券費 2%/月）。`,
           `<b>${name}</b>: <b>${topEn}</b> bearish news + downtrend — shorting, ${moodEn} (2%/mo borrow fee).`);
  } else if(alloc.length){
    const top = stockByCode(alloc[0].code), topEn = STOCK_EN[top.code]||top.name;
    const mood = ratio<0.75 ? "目前落後，決定加碼拚逆轉"
      : (aheadSafe ? "目前領先，穩健操作守成" : "照新聞方向下單");
    const moodEn = ratio<0.75 ? "behind, sizing up for a comeback"
      : (aheadSafe ? "ahead, playing it safe" : "following the headline");
    reason = level==="easy"
      ? bi(`<b>${name}</b> 滑了滑 PTT 推文，決定跟著感覺買 <b>${top.name}</b>。`,
           `<b>${name}</b> scrolled the posts, vibes say buy <b>${topEn}</b>.`)
      : bi(`<b>${name}</b> 判斷：<b>${top.name}</b> 方向${alloc[0].score>8?"強勢利多":(alloc[0].score>2?"偏多":"相對抗跌")}，${mood}${p.cash<0||budget>Math.max(0,cashEst)?"（含融資）":""}。`,
           `<b>${name}</b>: <b>${topEn}</b> ${alloc[0].score>8?"strong bullish":(alloc[0].score>2?"bullish":"relatively resilient")}, ${moodEn}${p.cash<0||budget>Math.max(0,cashEst)?" (on margin)":""}.`);
  } else if(coverSteps.length && sellSteps.length){
    reason = bi(`<b>${name}</b> 決定先回補空單、賣出弱勢持股降風險，現金留著下個月再戰。`,
                `<b>${name}</b>: cover shorts, sell weak holdings, keep cash for next month.`);
  } else if(coverSteps.length){
    reason = bi(`<b>${name}</b> 判斷空單標的可能反彈，決定先回補空單落袋／停損。`,
                `<b>${name}</b>: short may bounce — covering to lock in / stop loss.`);
  } else {
    reason = bi(`<b>${name}</b> 決定先賣出弱勢持股降風險，現金留著下個月再戰。`,
                `<b>${name}</b>: sell weak holdings, keep cash for next month.`);
  }
  return {kind:"trade", steps, reason};
}
async function cpuTakeTurn(){
  const g = G;
  if(!g || !cur() || !cur().isCPU || g.cpuRunning) return;
  const generation = ++g.cpuGeneration;
  g.cpuRunning = true; g.cpuFast = false; g.cpuStatus = [];
  const p = cur();
  const alive = ()=> G===g && g.cpuGeneration===generation && cur()===p
    && !$("screen-game").classList.contains("hidden");
  const say = html=>{ g.cpuStatus.push(html); renderGame(); };
  const abort = ()=>{ g.cpuRunning=false; };
  say(bi(`<span class="cpu-thinking">${esc(p.name)} 思考中……</span>看新聞、看多空部位、看你的資產。`,
         `<span class="cpu-thinking">${esc(p.name)} thinking…</span> Reading news, positions, your assets.`));
  await cpuSleep(1050); if(!alive()) return abort();
  const plan = cpuPlan(p);
  say(plan.reason);
  await cpuSleep(950); if(!alive()) return abort();
  if(plan.kind==="special"){
    say(bi(`使用特殊行動「${plan.actionName}」……`,
           `Using special "${plan.actionNameEn || plan.actionName}"…`));
    await new Promise(res=>runAction(plan.actionId, ()=>res()));
    if(g.winner){ playWinAnim(); return abort(); }
    if(!alive()) return abort();
    say(bi(`特殊行動完成。`, `Special done.`));
    await cpuSleep(900); if(!alive()) return abort(); /* 結果已在動畫卡片顯示 3 秒 */
  } else if(plan.steps.length){
    for(const step of plan.steps){
      if(!alive()) return abort();
      const s = stockByCode(step.code);
      if(step.side==="sell"){
        const h = p.holdings[step.code];
        if(!h) continue;
        const amt = h.shares*s.price*step.fraction;
        const ok = doSell(amt, {code:step.code, silent:true, all:step.fraction>=1});
        say(ok ? bi(`賣出 <b>${s.name}</b> ${fmtZh(Math.min(amt,h.shares*s.price))}，現金 ${fmtZh(p.cash)}。`,
                    `Sold <b>${STOCK_EN[s.code]||s.name}</b> ${fmtEn(Math.min(amt,h.shares*s.price))}, cash ${fmtEn(p.cash)}.`)
               : bi(`想賣 ${s.name} 但沒成功：${biSide(g.tradeMsg||"","zh")}`,
                    `Tried to sell ${STOCK_EN[s.code]||s.name} but failed: ${biSide(g.tradeMsg||"","en")}`));
      } else if(step.side==="cover"){
        const sh = (p.shorts||{})[step.code];
        if(!sh) continue;
        const amt = sh.shares*s.price*step.fraction;
        const ok = doCover(amt, {code:step.code, silent:true, all:step.fraction>=1});
        say(ok ? bi(`回補 <b>${s.name}</b> 空單 ${fmtZh(Math.min(amt,sh.shares*s.price))}，現金 ${fmtZh(p.cash)}，淨資產 ${fmtZh(netWorth(p))}。`,
                    `Covered <b>${STOCK_EN[s.code]||s.name}</b> short ${fmtEn(Math.min(amt,sh.shares*s.price))}, cash ${fmtEn(p.cash)}, net worth ${fmtEn(netWorth(p))}.`)
               : bi(`想回補 ${s.name} 空單但沒成功：${biSide(g.tradeMsg||"","zh")}`,
                    `Tried to cover ${STOCK_EN[s.code]||s.name} short but failed: ${biSide(g.tradeMsg||"","en")}`));
      } else if(step.side==="short"){
        const amt = Math.min(step.amount, maxShortAmount(p));
        if(amt<1*W){ say(bi(`想做空 ${s.name}，但額度不足，先保留現金。`,
                            `Wanted to short ${STOCK_EN[s.code]||s.name}, not enough room — keeping cash.`)); }
        else {
          const ok = doShort(amt, {code:step.code, silent:true});
          say(ok ? bi(`融券做空 <b>${s.name}</b> ${fmtZh(amt)}，現金 ${fmtZh(p.cash)}，空單負債 ${fmtZh(shortsValue(p))}，淨資產 ${fmtZh(netWorth(p))}。`,
                      `Shorted <b>${STOCK_EN[s.code]||s.name}</b> ${fmtEn(amt)}, cash ${fmtEn(p.cash)}, shorts ${fmtEn(shortsValue(p))}, net worth ${fmtEn(netWorth(p))}.`)
                 : bi(`想做空 ${s.name} 但被擋下：${biSide(g.tradeMsg||"","zh")}`,
                      `Tried to short ${STOCK_EN[s.code]||s.name} but blocked: ${biSide(g.tradeMsg||"","en")}`));
        }
      } else {
        let amt = step.amount;
        amt = momLocked(p) ? Math.min(amt, Math.max(0,p.cash))
                           : Math.min(amt, maxBuyAmount(p), floatRoom(s));
        if(amt<1*W){ say(bi(`想買 ${s.name}，但額度不足，先保留現金。`,
                            `Wanted to buy ${STOCK_EN[s.code]||s.name}, not enough room — keeping cash.`)); }
        else {
          const ok = doBuy(amt, {code:step.code, silent:true});
          say(ok ? bi(`買入 <b>${s.name}</b> ${fmtZh(amt)}${p.cash<0?"（動用融資）":""}，現金 ${fmtZh(p.cash)}，淨資產 ${fmtZh(netWorth(p))}。`,
                      `Bought <b>${STOCK_EN[s.code]||s.name}</b> ${fmtEn(amt)}${p.cash<0?" (on margin)":""}, cash ${fmtEn(p.cash)}, net worth ${fmtEn(netWorth(p))}.`)
                 : bi(`想買 ${s.name} 但被擋下：${biSide(g.tradeMsg||"","zh")}`,
                      `Tried to buy ${STOCK_EN[s.code]||s.name} but blocked: ${biSide(g.tradeMsg||"","en")}`));
        }
      }
      if(g.winner){ playWinAnim(); g.cpuRunning=false; return; }
      await cpuSleep(1050); if(!alive()) return abort();
    }
  } else {
    say(bi(`本月不交易，保留現金。`, `No trades this month, keeping cash.`));
    await cpuSleep(800); if(!alive()) return abort();
  }
  if(checkImmediateWin()){ playWinAnim(); g.cpuRunning=false; return; }
  say(g.turnIdx>=g.players.length-1
    ? bi(`電腦操作完畢，月底結算開獎。`, `CPU done — month-end settlement.`)
    : bi(`電腦結束回合，換你操作。`, `CPU done — your turn.`));
  await cpuSleep(750); if(!alive()) return abort();
  g.cpuRunning = false;
  endTurn();
}

/* ================= settlement ================= */
const RANDOM_EVENTS = [
  {label:"發票中獎", amt:[2,2]},
  {label:"尾牙抽中現金獎", amt:[5,5]},
  {label:"朋友終於還錢了", amt:[4,4]},
  {label:"機車拋錨大修", amt:[-3,-2]},
  {label:"手機摔壞換新機", amt:[-3,-3]},
  {label:"牙齒治療自費", amt:[-4,-4]},
  {label:"收到詐騙簡訊被騙", amt:[-6,-6]},
  {label:"主管請客兼發獎金", amt:[3,3], roles:["engineer"]},
  {label:"考績獎金入帳", amt:[3,3], roles:["civil"]},
  {label:"粉絲抖內", amt:[4,4], roles:["influencer-busty","influencer-dance","guru"]},
  {label:"原物料漲價，成本暴增", amt:[-4,-4], roles:["chicken"]},
  {label:"攤位被美食節目採訪，排隊爆滿", amt:[6,6], roles:["chicken"]},
  {label:"超跑被刮傷，維修費驚人", amt:[-8,-5], roles:["rich"]},
];
function monthlyIncomeLines(p){
  const lines = [];
  let main = null;
  switch(p.roleId){
    case "engineer":
      if(p.career==="foreign") main = ["外商月薪（無分紅）", FOREIGN.salary*W];
      else if(p.career==="tw2") main = ["月薪（台商頂薪）", p.twBaseSalary*W+p.salaryUp];
      else main = ["月薪", 6*W+p.salaryUp];
      break;
    case "civil": main = p.suspended>0 ? ["停職無薪",0] : ["月薪", 9*W+p.salaryUp]; break;
    case "rich": main = null; break;
    case "guru": main = ["兼職＋訂閱收入", 4.5*W+p.salaryUp]; break;
    case "chicken": {
      /* right-skewed stall profit 4-12萬: most months 4-8萬,
         9萬+ queue-out-the-door months ~27% (mean ~7.4萬);
         buffed again 2026-12-22 (chicken was 22% in both modes)
         buffed after sims showed chicken king at 11% win rate */
      const base = tierInt([[0.35,4,6],[0.38,7,8],[0.20,9,11],[0.07,12,12]]);
      main = [`攤位淨利（${base>=9?"排隊旺月":base>=7?"穩定月":"常態月"}）`,
        base*W + p.branches*4.5*W + p.salaryUp]; break; }
    case "influencer-busty": {
      /* right-skewed subscription income 3-20萬: ~62% of months land
         3-6萬, 10萬+ hot months ~15%, 15-20萬 viral months ~4%
         (mean ~7.0萬) — 十幾萬不是常態 */
      const base = tierInt([[0.46,3,6],[0.33,6,9],[0.15,10,14],[0.06,15,20]]);
      main = [`訂閱收入（${base>=15?"爆紅月！":base>=10?"旺月":base>=7?"穩定月":"常態月"}）`,
        base*W + p.salaryUp]; break; }
    case "influencer-dance": {
      /* lower, right-skewed subscription income 2-7萬: most months
         2-4萬, 5萬+ only ~18% (mean ~3.6萬); buffed after sims
         showed dance streamer at 14.6% — the government tender
         (25%, 1-month cooldown) is still the payday */
      const base = tierInt([[0.45,2,3],[0.35,4,5],[0.15,5,6],[0.05,7,8]]);
      main = [`訂閱收入（${base>=5?"旺月":base>=4?"穩定月":"常態月"}）`,
        base*W + p.salaryUp]; break; }
  }
  if(main && main[1]!==0) lines.push(main);
  if(main && main[1]===0) lines.push(main);
  if(p.shopIncome>0) lines.push(["店面收入", p.shopIncome]);
  if(p.married && p.spouseAllowance>0)
    lines.push([bi("配偶零用錢","Spouse allowance"), p.spouseAllowance]);
  if(p.babies>0) lines.push([`育兒津貼（${p.babies} 個寶寶）`, p.babies*1*W]);
  return lines;
}
/* ================= interaction cards （互動卡） =================
   Drawn at settlement every three months from month 3 when 4+
   players are in the game (2 draws at 4-6 players, 3 at 7+).
   Holders choose on the settlement screen before the next month
   can start: same-device holders take turns on the one device;
   online holders choose simultaneously on their own devices
   (typed interact turn moves, driver applies, 60s server clock,
   offline/idle holders auto-resolved by the driver). Every draw
   reveal and every resolution plays a 4.5-second animation. */
const INTERACT_ANIM_MS = 4500;
function interactPending(){
  return !!(G && G.interact && G.interact.month===G.month && !G.winner
    && G.interact.draws.some(d=>!d.resolved));
}
function interactCardNameZh(card){
  return card==="talisman" ? "🧿 護身符"
    : card==="expo-travel" ? "✈️ 玉石俱焚・旅遊展" : "🎪 玉石俱焚・成人展";
}
function interactCardNameEn(card){
  return card==="talisman" ? "🧿 Talisman"
    : card==="expo-travel" ? "✈️ Mutual Destruction · Travel Expo"
    : "🎪 Mutual Destruction · Adult Expo";
}
const expoRate = card => card==="expo-travel" ? 0.15 : 0.2;
function drawInteractCards(){
  if(!G || G.winner || !isInteractMonth(G.month)) return false;
  const count = interactDrawCount(G.players.length);
  if(!count) return false;
  if(G.interact && G.interact.month===G.month) return false;
  const seats = G.players.map((_,i)=>i);
  for(let i=seats.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [seats[i],seats[j]] = [seats[j],seats[i]];
  }
  /* Three equally likely cases (1/3 each): talisman, Mutual
     Destruction adult expo (20%), travel expo (15%). */
  const draws = seats.slice(0,count).map(seat=>{
    const roll = Math.random();
    return {
      seat, card: roll<1/3 ? "talisman"
        : roll<2/3 ? "expo" : "expo-travel",
      resolved:false, targetSeat:null,
    };
  });
  G.interact = {month:G.month, deadlineAt:null, draws};
  G.interactDrawShown = false;
  const descZh = draws.map(d=>
    `<b style="color:${G.players[d.seat].color}">${esc(G.players[d.seat].name)}</b> 抽到「${interactCardNameZh(d.card)}」`).join("、");
  const descEn = draws.map(d=>
    `<b style="color:${G.players[d.seat].color}">${esc(G.players[d.seat].name)}</b> drew "${interactCardNameEn(d.card)}"`).join(", ");
  logMsg(bi(`<b>🎴 互動卡環節！</b>${descZh}。選完才能進下個月。`,
            `<b>🎴 Interaction cards!</b> ${descEn}. Choose before next month.`));
  return true;
}
function addSettleLine(seat, label, amt){
  const cards = G.settleDisplay && G.settleDisplay.playerCards;
  if(!cards) return;
  const card = cards.find(c=>G.players.indexOf(c.p)===seat);
  if(card && card.lines.length<38) card.lines.push([label, amt]);
}
/* Expo spending: adult expo 20% of assets, travel expo 15% —
   positive cash and long shares shrink by that rate; negative
   cash is unchanged. Net worth at or below zero spends nothing
   （運氣好）. Shorts are owed shares, not holdings, not cut. */
function expoSpend(p, rate){
  rate = rate || 0.2;
  if(netWorth(p)<=0) return {cash:0, stock:0, skipped:true};
  const cashSpent = p.cash>0 ? Math.round(p.cash*rate) : 0;
  p.cash -= cashSpent;
  let stockSpent = 0;
  for(const code in p.holdings){
    const h = p.holdings[code], st = stockByCode(code);
    if(!st) continue;
    const before = h.shares*st.price;
    h.shares = Math.round(h.shares*(1-rate)*10000)/10000;
    if(h.shares*st.price<100) delete p.holdings[code];
    stockSpent += before - (p.holdings[code] ? h.shares*st.price : 0);
  }
  return {cash:cashSpent, stock:Math.round(stockSpent), skipped:false};
}
function resolveInteract(seat, targetSeat, opts){
  opts = opts || {};
  if(!G || !G.interact || G.interact.month!==G.month) return null;
  const draw = G.interact.draws.find(d=>d.seat===seat && !d.resolved);
  const holder = G.players[seat];
  if(!draw || !holder) return null;
  const target = targetSeat==null ? null : G.players[targetSeat];
  if(targetSeat!=null && (!target || targetSeat===seat)) return null;
  let resultText = "", amount = null;
  if(draw.card==="talisman"){
    if(target==null){
      const already = holder.talismanMonth===G.month+1;
      holder.talismanMonth = G.month+1;
      resultText = bi(
        `<b style="color:${holder.color}">${esc(holder.name)}</b> 把🧿護身符戴在自己身上：第 ${G.month+1} 個月壞事件機率減半、損失減半。${already?"（本來就有一張，不疊加）":""}`,
        `<b style="color:${holder.color}">${esc(holder.name)}</b> wears the 🧿 talisman: month ${G.month+1} bad-event odds and losses halved.${already?" (already had one — no stacking)":""}`);
      addSettleLine(seat, bi("🧿 互動卡・護身符（自己戴，下月生效）",
                             "🧿 Interaction card · Talisman (kept, next month)"), null);
    } else {
      if(target.cash < TALISMAN_BUYER_CASH) return null;
      const already = target.talismanMonth===G.month+1;
      target.cash -= TALISMAN_PRICE;
      holder.cash += TALISMAN_PRICE;
      target.talismanMonth = G.month+1;
      amount = TALISMAN_PRICE;
      resultText = bi(
        `<b style="color:${holder.color}">${esc(holder.name)}</b> 把🧿護身符以 <b>10 萬</b>硬賣給 <b style="color:${target.color}">${esc(target.name)}</b>，不得拒絕！${esc(target.name)} 第 ${G.month+1} 個月壞事件機率減半、損失減半。${already?"（本來就有一張，不疊加）":""}`,
        `<b style="color:${holder.color}">${esc(holder.name)}</b> force-sells the 🧿 talisman to <b style="color:${target.color}">${esc(target.name)}</b> for <b>NT$100k</b> — no refusing! ${esc(target.name)} gets halved bad-event odds and losses in month ${G.month+1}.${already?" (already had one — no stacking)":""}`);
      addSettleLine(seat, bi(`🧿 互動卡・護身符賣給 ${esc(target.name)}`,
                             `🧿 Interaction card · Talisman sold to ${esc(target.name)}`), TALISMAN_PRICE);
      addSettleLine(targetSeat, bi(`🧿 互動卡・被迫買下 ${esc(holder.name)} 的護身符（下月生效）`,
                                   `🧿 Interaction card · Forced to buy ${esc(holder.name)}'s talisman (next month)`), -TALISMAN_PRICE);
    }
  } else {
    if(!target) return null;
    const rate = expoRate(draw.card), pct = Math.round(rate*100);
    const mine = expoSpend(holder, rate), theirs = expoSpend(target, rate);
    holder.expoShieldUntil = Math.max(holder.expoShieldUntil||0, G.month+2);
    target.expoShieldUntil = Math.max(target.expoShieldUntil||0, G.month+2);
    amount = mine.cash+mine.stock;
    const spendTxt = (p,r)=> r.skipped
      ? [`${esc(p.name)} 負資產，運氣好不扣錢`, `${esc(p.name)} is at/below zero — spends nothing, lucky`]
      : [`${esc(p.name)} 消費 <b>${fmtZh(r.cash+r.stock)}</b>（現金 -${fmtZh(r.cash)}、持股縮水 ${fmtZh(r.stock)}）`,
         `${esc(p.name)} spends <b>${fmtEn(r.cash+r.stock)}</b> (cash -${fmtEn(r.cash)}, holdings cut ${fmtEn(r.stock)})`];
    const mineTxt = spendTxt(holder,mine), theirsTxt = spendTxt(target,theirs);
    const travel = draw.card==="expo-travel";
    resultText = bi(
      `<b style="color:${holder.color}">${esc(holder.name)}</b> 邀請 <b style="color:${target.color}">${esc(target.name)}</b> 一起去看${travel?"✈️旅遊展":"🎪成人展"}，不得拒絕！兩人各消費資產 ${pct}%（現金與股數變 ${(1-rate).toFixed(2)}）：${mineTxt[0]}；${theirsTxt[0]}。接下來兩個月（第 ${G.month+1}、${G.month+2} 月）兩人都不會發職業病。`,
      `<b style="color:${holder.color}">${esc(holder.name)}</b> drags <b style="color:${target.color}">${esc(target.name)}</b> to the ${travel?"✈️ travel expo":"🎪 adult expo"} — no refusing! Both spend ${pct}% of assets (cash and shares x${(1-rate).toFixed(2)}): ${mineTxt[1]}; ${theirsTxt[1]}. No occupational illness for either in months ${G.month+1} and ${G.month+2}.`);
    addSettleLine(seat, bi(`${travel?"✈️":"🎪"} 互動卡・玉石俱焚${travel?"旅遊展":"成人展"}（邀 ${esc(target.name)}，資產 -${pct}%）`,
                           `${travel?"✈️":"🎪"} Interaction card · ${travel?"Travel expo":"Expo"} with ${esc(target.name)} (-${pct}% assets)`),
      mine.skipped ? null : -(mine.cash+mine.stock));
    addSettleLine(targetSeat, bi(`${travel?"✈️":"🎪"} 互動卡・被 ${esc(holder.name)} 拉去${travel?"旅遊展":"成人展"}（資產 -${pct}%）`,
                                 `${travel?"✈️":"🎪"} Interaction card · Dragged to ${travel?"travel expo":"expo"} by ${esc(holder.name)} (-${pct}% assets)`),
      theirs.skipped ? null : -(theirs.cash+theirs.stock));
  }
  draw.resolved = true;
  draw.targetSeat = targetSeat;
  logMsg(resultText);
  checkImmediateWin();
  return {type:"interact", seat, targetSeat: targetSeat==null?null:targetSeat,
    actionId:draw.card,
    actionName: draw.card==="talisman" ? "護身符"
      : draw.card==="expo-travel" ? "玉石俱焚・旅遊展" : "玉石俱焚・成人展",
    actionNameEn: draw.card==="talisman" ? "Talisman"
      : draw.card==="expo-travel" ? "Mutual Destruction · Travel Expo"
      : "Mutual Destruction · Adult Expo",
    resultText, amount, cpu: opts.cpu ? true : undefined};
}
/* Automatic choice for CPU-driven / offline / idle holders.
   CPU (medium, high-risk): sell the talisman to the richest
   eligible buyer for cash now; invite the richest other player
   to the expo. Deadline default for a human who never chose:
   keep the talisman; expo still invites the richest other. */
function autoInteractTarget(seat, cpuStyle){
  const draw = G.interact && G.interact.draws.find(d=>d.seat===seat && !d.resolved);
  if(!draw) return undefined;
  const others = G.players.map((p,i)=>({p,i})).filter(x=>x.i!==seat);
  if(draw.card==="talisman"){
    if(!cpuStyle) return null; /* idle human keeps it */
    const eligible = others.filter(x=>x.p.cash>=TALISMAN_BUYER_CASH)
      .sort((a,b)=>b.p.cash-a.p.cash);
    return eligible.length ? eligible[0].i : null;
  }
  const richest = others.sort((a,b)=>netWorth(b.p)-netWorth(a.p));
  return richest.length ? richest[0].i : null;
}
function cpuResolveInteract(seat){
  const target = autoInteractTarget(seat, true);
  if(target===undefined) return null;
  return resolveInteract(seat, target, {cpu:true});
}
/* ---- 4.5-second interaction animation ---- */
let interactAnimTimer = null;
function interactOverlay(){
  let el = $("interactAnim");
  if(!el){
    el = document.createElement("div");
    el.id = "interactAnim";
    el.className = "interact-anim hidden";
    el.setAttribute("role","alertdialog");
    el.setAttribute("aria-modal","true");
    document.body.appendChild(el);
  }
  return el;
}
let EXPO_POSTER_IMG = "";
let TRAVEL_POSTER_IMG = "";
function expoPosterHTML(){
  /* Expo stage: the supplied adult-expo poster as the main visual;
     streamer-portrait frames only if no poster was provided. */
  const visual = EXPO_POSTER_IMG
    ? `<img class="expo-poster-img" src="${EXPO_POSTER_IMG}" alt="">`
    : `<div class="expo-frames">${[roleById("influencer-busty"), roleById("influencer-dance"),
        roleById("influencer-busty"), roleById("influencer-dance")].map((r,i)=>
        `<figure class="expo-frame f${i}"><img src="${r.img}" alt="${esc(roleName(r))}"></figure>`).join("")}</div>`;
  return `<div class="expo-poster" aria-hidden="true">
    ${visual}
    <div class="expo-poster-title">${L("成人展","ADULT EXPO")}</div>
    <div class="expo-poster-sub">${L("女優陣容・不得拒絕","Headline lineup · no refusing")}</div>
  </div>`;
}
function travelPosterHTML(){
  /* Travel-expo stage: teal poster with the travel illustration. */
  const visual = TRAVEL_POSTER_IMG
    ? `<img class="expo-poster-img" src="${TRAVEL_POSTER_IMG}" alt="">`
    : `<div class="travel-emoji" aria-hidden="true">✈️🧳🗺️</div>`;
  return `<div class="expo-poster travel-poster" aria-hidden="true">
    ${visual}
    <div class="expo-poster-title">${L("旅遊展","TRAVEL EXPO")}</div>
    <div class="expo-poster-sub">${L("機票住宿一起燒錢・不得拒絕","Flights and hotels burn cash · no refusing")}</div>
  </div>`;
}
function playInteractAnim(kind, titleHtml, bodyHtml, done){
  const el = interactOverlay();
  const stage = kind==="onlyfans"
      ? `<div class="talisman-stage" aria-hidden="true"><span class="talisman-glow">📣</span><span class="talisman-spark s1">🤰</span><span class="talisman-spark s2">👀</span><span class="talisman-spark s3">💰</span></div>`
    : kind==="expo" ? expoPosterHTML()
    : kind==="expo-travel" ? travelPosterHTML()
    : kind==="talisman"
      ? `<div class="talisman-stage" aria-hidden="true"><span class="talisman-glow">🧿</span><span class="talisman-spark s1">✨</span><span class="talisman-spark s2">✨</span><span class="talisman-spark s3">💰</span></div>`
      : `<div class="interact-draw-stage" aria-hidden="true"><span class="interact-cardback c1">🎴</span><span class="interact-cardback c2">🧿</span><span class="interact-cardback c3">🎪</span></div>`;
  el.innerHTML = `<div class="interact-anim-card">
    <div class="interact-anim-title">${titleHtml}</div>
    ${stage}
    <div class="interact-anim-body">${bodyHtml}</div>
    <div class="anim-bar"><i id="interactBarFill"></i></div>
    <div class="anim-skip">${L("動畫播放中……點擊可跳過","Playing… tap to skip")}</div>
  </div>`;
  el.classList.remove("hidden");
  playSfx(kind==="expo" || kind==="expo-travel" ? "trade" : "cash", false);
  const fill = $("interactBarFill");
  if(fill){ fill.style.animation="none"; void fill.offsetWidth;
    fill.style.animation=""; fill.style.animationDuration=INTERACT_ANIM_MS+"ms"; }
  let finished = false;
  const finish = ()=>{
    if(finished) return;
    finished = true;
    clearTimeout(interactAnimTimer);
    el.classList.add("hidden");
    el.removeEventListener("click", finish);
    if(done) done();
  };
  el.addEventListener("click", finish);
  clearTimeout(interactAnimTimer);
  interactAnimTimer = setTimeout(finish, INTERACT_ANIM_MS);
}
/* OnlyFans settlement reveal: pregnancy / family discovery from
   this month (opening press or passive continuation) plays as a
   4.5s animation for everyone on the settlement screen, before
   the interaction-card draw. Once per month per device. */
function playOnlyfansRevealAnim(done){
  const reveals = (G && Array.isArray(G.onlyfansReveals))
    ? G.onlyfansReveals.filter(r=>r.month===G.month) : [];
  if(!G || !reveals.length || G.onlyfansRevealShownMonth===G.month){
    if(done) done(); return;
  }
  G.onlyfansRevealShownMonth = G.month;
  const busty = roleById("influencer-busty");
  let i = 0;
  const next = ()=>{
    if(i>=reveals.length){ if(done) done(); return; }
    const r = reveals[i++];
    const holder = G.players[r.seat];
    playInteractAnim("onlyfans",
      L("📣 OnlyFans 揭曉","📣 OnlyFans Reveal")
        + (holder ? ` — <span style="color:${holder.color}">${esc(holder.name)}</span>` : ""),
      `<div class="onlyfans-reveal-img"><img src="${EVENT_IMGS["busty-onlyfans"] || busty.img}" alt="${esc(roleName(busty))}"></div>`
        + tr(r.text || ""),
      next);
  };
  next();
}
function playInteractDrawAnim(done){
  if(!G || !G.interact || G.interactDrawShown){ if(done) done(); return; }
  G.interactDrawShown = true;
  const rows = G.interact.draws.map(d=>{
    const p = G.players[d.seat], r = roleById(p.roleId);
    return `<div class="interact-draw-row">
      <img src="${r.img}" alt="${esc(roleName(r))}">
      <span><b style="color:${p.color}">${esc(p.name)}</b> ${L("抽到","drew")}
      <b>${L(interactCardNameZh(d.card), interactCardNameEn(d.card))}</b></span></div>`;
  }).join("");
  playInteractAnim("draw",
    L("🎴 互動卡環節！","🎴 Interaction Cards!"),
    rows + `<div class="interact-anim-note">${L(
      "護身符：下月壞事件機率與損失減半，或 10 萬硬賣給現金 20 萬以上的人。玉石俱焚：拉一人看成人展（資產 -20%）或旅遊展（資產 -15%），兩個月不發職業病。",
      "Talisman: next month bad odds/losses halved, or force-sell for NT$100k to someone holding NT$200k+ cash. Mutual Destruction: drag one player to the adult expo (-20% assets) or travel expo (-15%), two illness-free months.")}</div>`,
    done);
}
function playInteractEventAnim(ev, done){
  const holder = G && G.players[ev.seat];
  const title = ev.actionId==="expo"
    ? L("🎪 玉石俱焚・成人展","🎪 Mutual Destruction · Adult Expo")
    : ev.actionId==="expo-travel"
      ? L("✈️ 玉石俱焚・旅遊展","✈️ Mutual Destruction · Travel Expo")
      : L("🧿 護身符","🧿 Talisman");
  playInteractAnim(ev.actionId==="expo" || ev.actionId==="expo-travel"
      ? ev.actionId : "talisman",
    title + (holder ? ` — <span style="color:${holder.color}">${esc(holder.name)}</span>` : ""),
    tr(ev.resultText || ""), done);
}
/* ---- settlement choice panel ---- */
function interactChoiceHTML(draw){
  const holder = G.players[draw.seat];
  const others = G.players.map((p,i)=>({p,i})).filter(x=>x.i!==draw.seat);
  if(draw.card==="talisman"){
    const sellBtns = others.map(({p,i})=>{
      const ok = p.cash>=TALISMAN_BUYER_CASH;
      return `<button type="button" class="ghost-btn interact-target" data-interact-target="${i}" ${ok?"":"disabled"}
        aria-label="${L(`把護身符賣給 ${esc(p.name)}`,`Sell talisman to ${esc(p.name)}`)}">
        ${L(`10 萬硬賣給 <b style="color:${p.color}">${esc(p.name)}</b>（現金 ${fmt(p.cash)}）`,
            `Force-sell to <b style="color:${p.color}">${esc(p.name)}</b> for NT$100k (cash ${fmt(p.cash)})`)}
        ${ok?"":L("・現金未滿 20 萬不能賣"," · under NT$200k cash")}</button>`;
    }).join("");
    return `<div class="interact-choice">
      <div class="interact-choice-head">${L(
        `<b style="color:${holder.color}">${esc(holder.name)}</b>，你的🧿護身符怎麼用？自己戴：第 ${G.month+1} 個月壞事件機率減半、損失減半。硬賣：對方不得拒絕、效果歸對方。`,
        `<b style="color:${holder.color}">${esc(holder.name)}</b>, your 🧿 talisman: wear it (month ${G.month+1} bad odds/losses halved) or force-sell it (buyer cannot refuse, effect goes to them).`)}</div>
      <button type="button" class="big-btn interact-keep" data-interact-target=""
        aria-label="${L("自己戴護身符","Wear the talisman yourself")}">${L("🧿 自己戴（下月生效）","🧿 Wear it myself (next month)")}</button>
      <div class="interact-targets">${sellBtns}</div></div>`;
  }
  const travel = draw.card==="expo-travel";
  const rate = expoRate(draw.card), pct = Math.round(rate*100);
  const inviteBtns = others.map(({p,i})=>{
    const spend = netWorth(p)>0 ? Math.round((Math.max(0,p.cash)+holdingsValue(p))*rate) : 0;
    return `<button type="button" class="ghost-btn interact-target" data-interact-target="${i}"
      aria-label="${L(`邀請 ${esc(p.name)} 去${travel?"旅遊展":"成人展"}`,`Invite ${esc(p.name)} to the ${travel?"travel expo":"expo"}`)}">
      ${L(`${travel?"✈️":"🎪"} 拉 <b style="color:${p.color}">${esc(p.name)}</b> 一起去（淨資產 ${fmt(netWorth(p))}，約消費 ${fmt(spend)}）`,
          `${travel?"✈️":"🎪"} Drag <b style="color:${p.color}">${esc(p.name)}</b> along (net worth ${fmt(netWorth(p))}, spends ~${fmt(spend)})`)}</button>`;
  }).join("");
  const mySpend = netWorth(holder)>0
    ? Math.round((Math.max(0,holder.cash)+holdingsValue(holder))*rate) : 0;
  return `<div class="interact-choice">
    <div class="interact-choice-head">${L(
      `<b style="color:${holder.color}">${esc(holder.name)}</b>，選一個人一起去${travel?"✈️旅遊展":"🎪成人展"}（不得拒絕）：兩人各消費資產 ${pct}%（你約 ${fmt(mySpend)}，現金與股數變 ${(1-rate).toFixed(2)}；負資產不扣），接下來兩個月都不發職業病。`,
      `<b style="color:${holder.color}">${esc(holder.name)}</b>, pick one player for the ${travel?"✈️ travel expo":"🎪 adult expo"} (no refusing): both spend ${pct}% of assets (you ~${fmt(mySpend)}; cash/shares x${(1-rate).toFixed(2)}; at/below zero spends nothing), two illness-free months for both.`)}</div>
    <div class="interact-targets">${inviteBtns}</div></div>`;
}
function renderInteractPanel(){
  let panel = $("interactPanel");
  const nextBtn = $("nextMonthBtn");
  if(!panel){
    if(!nextBtn) return;
    panel = document.createElement("div");
    panel.id = "interactPanel";
    panel.className = "interact-panel hidden";
    nextBtn.parentElement.insertBefore(panel, nextBtn);
  }
  const active = !!(G && G.interact && G.interact.month===G.month && !G.winner);
  if(!active){
    panel.classList.add("hidden");
    panel.innerHTML = "";
    if(nextBtn && G && !G.winner) nextBtn.disabled = false;
    return;
  }
  panel.classList.remove("hidden");
  const online = G.mode==="online";
  const mySeat = online && typeof window!=="undefined" && window.__onlineMySeat
    ? window.__onlineMySeat() : null;
  const rows = G.interact.draws.map(d=>{
    const p = G.players[d.seat];
    const cardName = L(interactCardNameZh(d.card), interactCardNameEn(d.card));
    const status = d.resolved
      ? (d.targetSeat!=null
          ? L(`已選 <b style="color:${G.players[d.targetSeat].color}">${esc(G.players[d.targetSeat].name)}</b>`,
              `picked <b style="color:${G.players[d.targetSeat].color}">${esc(G.players[d.targetSeat].name)}</b>`)
          : L("自己戴","kept it"))
      : L("⏳ 選擇中…","⏳ choosing…");
    return `<div class="interact-row"><span><b style="color:${p.color}">${esc(p.name)}</b>・${cardName}</span><span>${status}</span></div>`;
  }).join("");
  let choice = "";
  const pending = G.interact.draws.filter(d=>!d.resolved);
  if(pending.length){
    if(online){
      const mine = mySeat==null ? null : pending.find(d=>d.seat===mySeat);
      choice = mine ? interactChoiceHTML(mine)
        : `<div class="interact-wait">${L("等抽到互動卡的人選擇…（60 秒內沒選會自動處理）",
            "Waiting for the card holders to choose… (auto-resolved after 60s)")}</div>`;
    } else {
      choice = interactChoiceHTML(pending[0]);
    }
  } else {
    choice = `<div class="interact-wait">${L("✅ 互動卡環節結束，可以進下個月。",
      "✅ Interaction cards done — on to next month.")}</div>`;
  }
  panel.innerHTML = `<h3>${L("🎴 互動卡環節","🎴 Interaction Cards")}
      <span class="interact-countdown" id="interactCountdown"></span></h3>
    <div class="interact-rows">${rows}</div>${choice}`;
  if(nextBtn) nextBtn.disabled = pending.length>0;
  panel.querySelectorAll("[data-interact-target]").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      const raw = btn.getAttribute("data-interact-target");
      const targetSeat = raw==="" || raw==null ? null : Number(raw);
      if(G.mode==="online"){
        if(window.__onlineSubmitInteract) window.__onlineSubmitInteract(targetSeat);
        panel.querySelectorAll("button").forEach(b=>{ b.disabled = true; });
        return;
      }
      const draw = G.interact.draws.find(d=>!d.resolved);
      if(!draw) return;
      const ev = resolveInteract(draw.seat, targetSeat);
      if(!ev) return;
      playInteractEventAnim(ev, ()=>{
        if(G.settleDisplay) renderSettleScreen(G.settleDisplay.moveRows, G.settleDisplay.playerCards);
        if(G.winner) playWinAnim();
      });
      renderInteractPanel();
    });
  });
  updateInteractCountdown();
}
function updateInteractCountdown(){
  const el = $("interactCountdown");
  if(!el || !G || !G.interact || !G.interact.deadlineAt) return;
  const sec = Math.max(0, Math.ceil((G.interact.deadlineAt-Date.now())/1000));
  el.textContent = interactPending()
    ? L(`・剩 ${sec} 秒自動處理`,` · auto in ${sec}s`) : "";
}
setInterval(updateInteractCountdown, 500);

function settleMonth(){
  if(G.mode==="online" && !G.moves){ G.pendingSettle = true; return; }
  /* Idempotent per month: a settle race (host + elected settler,
     queue-drain + poll both firing, final-settle retry) must
     never move prices or pay income twice for the same month. */
  if(G.settledForMonth===G.month){
    if(G.settleDisplay) renderSettleScreen(G.settleDisplay.moveRows, G.settleDisplay.playerCards);
    showScreen("screen-settle");
    return;
  }
  /* Online redaction strips marketMove/restMove from snapshots other
     devices push back; if this device lost them, rebuild the index
     display from the planned moves (TSMC weight + rest-of-market
     average) instead of settling with undefined -> "大盤 NaN%". */
  if(G.moves && (!isFinite(G.marketMove) || !isFinite(G.restMove))){
    const w = G.tsmcWeight || 0.5;
    const others = G.stocks.filter(x=>x.code!=="2330" && x.sector!=="etf"
      && isFinite(G.moves[x.code]));
    const restAvg = others.length
      ? others.reduce((a,x)=>a+G.moves[x.code],0)/others.length : 0;
    if(!isFinite(G.restMove)) G.restMove = Math.round(restAvg*10)/10;
    if(!isFinite(G.marketMove) && isFinite(G.moves["2330"]))
      G.marketMove = Math.round(clamp(w*G.moves["2330"] + (1-w)*G.restMove, -25, 25)*10)/10;
  }
  if(G.onlineMoveAdj && G.moves){
    for(const code in G.onlineMoveAdj) adjustPlannedMove(code, G.onlineMoveAdj[code]);
    G.onlineMoveAdj = {};
  }
  G.pendingSettle = false;
  const moveRows = [];
  G.settleBankrupt = [];
  for(const s of G.stocks){
    const planned = G.moves[s.code], old = s.price;
    s.price = Math.max(1, Math.round(old*(1+planned/100)*10)/10);
    /* Monthly % is close-to-close: previous month-end close (last
       history point) to this close, so it includes intra-month
       chip-pool impact and always matches the past-3-months last
       segment, the 上月 column, the ticker and the settlement row. */
    const prevClose = (s.history && s.history.length)
      ? s.history[s.history.length-1] : old;
    const mv = Math.round((s.price/prevClose-1)*1000)/10;
    s.lastMove = mv; s.history.push(s.price);
    updateTrend(s, mv); /* this month's move feeds next month's trend */
    moveRows.push({s, mv, old: prevClose});
  }
  /* Shared market trend for next month: mostly this month's average
     individual-stock move, decaying — bull/bear runs instead of
     re-rolls. The dividend ETF is excluded: it barely moves. */
  const nonEtf = moveRows.filter(r=>r.s.sector!=="etf");
  const avgMove = nonEtf.reduce((a,r)=>a+r.mv,0)/Math.max(1,nonEtf.length);
  G.marketTrend = clamp((G.marketTrend||0)*0.45 + avgMove*0.55, -14, 14);
  G.marketLastMove = G.marketMove; /* shown next month in the trade panel */
  G.restLastMove = G.restMove;
  const tsmcRow = moveRows.find(r=>r.s.code==="2330");
  G.tsmcLastMove = tsmcRow ? tsmcRow.mv : 0;
  /* TSMC index weight drifts with relative performance (damped,
     clamped 40-60%): the stronger the mountain, the more of the
     index it is — exactly like the real TAIEX/Taiwan-50. */
  const w0 = G.tsmcWeight || 0.5;
  const implied = w0*(1+G.tsmcLastMove/100)
    / Math.max(0.01, w0*(1+G.tsmcLastMove/100) + (1-w0)*(1+(G.restMove||0)/100));
  G.tsmcWeight = clamp(w0 + 0.35*(implied-w0), 0.40, 0.60);
  /* Running news record (directional headlines only), shown on the
     news card and at settlement so the 75% is checkable in-game. */
  const directional = Object.keys(G.news.fx).length>0 || !!G.news.target;
  if(directional && !G.newsCounted){
    G.newsCounted = true;
    if(!G.newsStats) G.newsStats = {trueCount:0,total:0};
    G.newsStats.total++;
    if(G.newsTrue) G.newsStats.trueCount++;
  }
  const playerCards = G.players.map((p,seat)=>{
    const r = roleById(p.roleId), lines = [];
    const addLine = (label, amt)=>{ if(amt!==0 || label==="停職無薪"){ lines.push([label,amt]); p.cash+=amt; } };
    monthlyIncomeLines(p).forEach(([label,amt])=>addLine(label,amt));
    /* OnlyFans auto-continuation: unstable passive income paid at
       settlement. Pregnancy / family discovery this month still
       pays, then filming stops from next month (runOnlyfansMonth
       flips onlyfansActive). Does not consume the special action. */
    if(p.onlyfansActive){
      const r = runOnlyfansMonth(p, true);
      addLine(bi("OnlyFans 被動收入（自動續拍）","OnlyFans passive income (auto-continue)"), r.gain);
      if(r.pay) addLine(bi("OnlyFans 懷孕產檢＋月子中心訂金","OnlyFans pregnancy care + postpartum deposit"), -r.pay);
      if(r.bonus) addLine(bi(r.family==="support" ? "家人支持紅包" : "家人心疼紅包",
                             r.family==="support" ? "Family support envelope" : "Family pity envelope"), r.bonus);
      const flavorZh = [...r.eventsZh, r.tailZh].join("<br>");
      const flavorEn = [...r.eventsEn, r.tailEn].join("<br>");
      lines.push([bi(flavorZh, flavorEn), null]);
    }
    /* TSMC-style quarterly bonus: paid in Mar/Jun/Sep/Dec (every 3rd
       month), NT$230k-320k each, right-skewed like other income so
       most quarters land at 23-27萬 and 32萬 is a peak-season payout
       (mean ~26.5萬/quarter, ~106萬/year; trimmed 2026-12-22). Paying
       quarterly also fixes the old problem: in a ~12-month game the
       second half-year bonus often arrived after the winner was set. */
    if(p.roleId==="engineer" && p.career!=="foreign" && G.month%3===0)
      addLine(p.career==="tw2" ? "季分紅（外商資歷・29～47 萬）" : "季分紅（台積電模式）",
        p.career==="tw2" ? skewInt(FOREIGN.twBonus[0],FOREIGN.twBonus[1],1.7)*W
                         : skewInt(23,32,1.6)*W);
    /* Foreign-company layoff roll: every 6 months in the job, 40%
       chance of being laid off and auto-returning to a Taiwanese
       company at the top Taiwan salary band 12-14萬/month total
       (right-skewed; earlier hop/cert raises fold into the total
       instead of stacking) plus 29-47萬 quarterly bonus from next
       month. Taiwan hops stay locked from then on; foreign
       interviews reopen. The foreign salary for this month was
       already paid above. */
    if(p.roleId==="engineer" && p.career==="foreign"){
      p.foreignMonths++;
      if(p.foreignMonths%FOREIGN.layoffEvery===0){
        if(Math.random()<FOREIGN.layoffChance/100*(talismanActive(p)?0.5:1)){
          p.career="tw2"; p.foreignMonths=0;
          const topWan=skewInt(FOREIGN.twSalary[0]*10,FOREIGN.twSalary[1]*10,1.6)/10;
          p.twBaseSalary=Math.max(0, topWan - p.salaryUp/W);
          const totalWan=(p.twBaseSalary*W+p.salaryUp)/W;
          lines.push([`外商裁員！組織重整，你被 layoff 了——自動降回台商頂薪，月薪 ${totalWan.toFixed(1)} 萬＋季分紅 29～47 萬，下個月起生效。台商跳槽就此鎖定，想再衝只能再面外商。職場社群默默把頭銜改回來。`, null]);
        } else {
          lines.push([`外商半年績效／裁員名單公布，你安全過關（下次半年後再擲 ${FOREIGN.layoffChance}%）。月薪 ${FOREIGN.salary} 萬繼續領，低調做人。`, null]);
        }
      }
    }
    addLine("生活費", -r.living);
    const etf = p.holdings["00988"];
    if(etf){
      const rawDiv = etf.shares*stockByCode("00988").price*G.etfRate;
      addLine(`ETF 配息（${(G.etfRate*100).toFixed(0)}%${rawDiv>40*W?"，已達上限 40 萬":""}）`,
        Math.round(Math.min(rawDiv, 40*W)));
    }
    if(marginDebt(p)>0) addLine(bi(`融資利息（融資負債 ${fmtFull(marginDebt(p))} × 2% = ${fmtFull(Math.round(marginDebt(p)*0.02))}）`,
        `Margin interest (margin debt ${fmtFull(marginDebt(p))} x 2% = ${fmtFull(Math.round(marginDebt(p)*0.02))})`),
      -Math.round(marginDebt(p)*0.02));
    /* Borrow fee on open shorts: 1% of short market value after this
       month's price move, mirroring margin interest on longs. */
    if(shortsValue(p)>0)
      addLine(bi(`融券借券費（空單市值 ${fmtFull(shortsValue(p))} × 2% = ${fmtFull(Math.round(shortsValue(p)*SHORT_FEE))}）`,
          `Borrow fee (shorts ${fmtFull(shortsValue(p))} x 2% = ${fmtFull(Math.round(shortsValue(p)*SHORT_FEE))})`),
        -Math.round(shortsValue(p)*SHORT_FEE));
    /* pending babies */
    p.pending = p.pending.filter(ev=>{
      if(ev.month<=G.month && ev.kind==="baby"){
        addLine("寶寶出生・月子中心尾款", -48*W); /* 2萬 deposit paid at pregnancy */
        addLine("親友紅包", 18*W);
        p.babies++;
        lines.push([`恭喜寶寶出生！之後每月育兒津貼 +1 萬`, null]);
        return false;
      }
      return true;
    });
    /* Poor-player protection snapshot (see SAFE_ASSETS_LIMIT):
       total assets at or below NT$1.5M — no illness, no sudden
       accident this month. Taken once here so a lucky event below
       cannot switch protection off mid-settlement. */
    const protectedPoor = disasterProtected(p);
    /* Occupational illness (all roles, OCC_ILLNESS): monthly risk
       themed to the job; partner sex last month cuts it 30% relative
       (sexReliefActive). Insurance caps the out-of-pocket share so
       this alone never pushes net worth negative (leaves at least
       NT$10k when possible); under NT$50k, mom control next month. */
    let severeIllness = false;
    const occ = OCC_ILLNESS[p.roleId];
    if(!protectedPoor && occ && Math.random() < occRisk(p)/100){
      severeIllness = true;
      const relief = sexReliefActive(p);
      /* bill is skewed too: most stays near the low end, top rare */
      const rawBill = skewInt(occ.bill[0],occ.bill[1],1.4)*W;
      const bill = talismanActive(p) ? Math.round(rawBill/2) : rawBill;
      const pay = Math.min(bill, Math.max(0, netWorth(p)-1*W));
      addLine(bi(`職業病・${occ.zh} 醫藥費${relief?"（身心舒緩已降風險，還是中獎）":""}${talismanActive(p)?"（🧿護身符：機率與損失減半）":""}`,
                 `Occupational illness (${occ.en}) medical bill${relief?" (relaxed discount applied, still hit)":""}${talismanActive(p)?" (🧿 talisman: odds & bill halved)":""}`), -bill);
      if(bill>pay) addLine(bi(p.roleId==="engineer" ? "公司團保／健保理賠（避免負資產）" : "健保／保險理賠（避免負資產）",
                              "Health insurance payout (no negative net worth)"), bill-pay);
      lines.push([netWorth(p)<MOM_LIMIT
        ? bi("休養中，資產見底——下個月媽媽管控把關，先賣股或買高股息ETF降風險",
             "Recovering with assets drained — mom control next month; sell or buy the dividend ETF")
        : bi(occ.flavorZh, occ.flavorEn), null]);
    }
    /* random personal event (skipped in a severe-illness month);
       for protected players a drawn accident is simply waved off
       (no bill, no re-draw — lucky odds stay exactly as they were) */
    if(!severeIllness && Math.random()<0.18){
      const pool = RANDOM_EVENTS.filter(e=>!e.roles || e.roles.includes(p.roleId));
      const ev = pick(pool);
      const talisman = talismanActive(p);
      if(protectedPoor && ev.amt[0]<0){
        /* too broke for sudden accidents: nothing happens */
      } else if(talisman && ev.amt[0]<0 && Math.random()<0.5){
        /* talisman: half the bad draws simply do not happen */
        lines.push([bi("🧿 護身符擋下了一次突發意外，什麼事都沒發生。",
                       "🧿 The talisman warded off a sudden mishap — nothing happened."), null]);
      } else if(!protectedPoor && p.roleId==="rich" && Math.random()<0.35 && p.cash>50*W){
        const rawAmt = Math.min(30*W, Math.round(p.cash*0.03));
        addLine(bi(`朋友借錢不還（人間蒸發）${talisman?"（🧿護身符損失減半）":""}`,
                   `Friend borrowed and vanished${talisman?" (🧿 talisman halved it)":""}`),
          -(talisman ? Math.round(rawAmt/2) : rawAmt));
      } else {
        /* skewed toward the small end too: big losses/payouts are rarer */
        const rawAmt = (ev.amt[0]<0
          ? -skewInt(-ev.amt[1],-ev.amt[0],1.5)
          : skewInt(ev.amt[0],ev.amt[1],1.5))*W;
        addLine(ev.label, (talisman && rawAmt<0) ? Math.round(rawAmt/2) : rawAmt);
      }
    }
    /* Role-specific life risk (~4%/mo, skipped in an illness month):
       right-skewed bill, capped so it alone never creates negative
       net worth; the remainder is installments/insurance. */
    if(!protectedPoor && !severeIllness
        && Math.random()<LIFE_RISK_P*(talismanActive(p)?0.5:1)){
      const pool = LIFE_RISKS[p.roleId] || [];
      if(pool.length){
        const ev = pick(pool);
        const rawBill = skewInt(ev.bill[0], ev.bill[1], 1.8)*W;
        const bill = talismanActive(p) ? Math.round(rawBill/2) : rawBill;
        const pay = Math.min(bill, Math.max(0, netWorth(p)-1*W));
        addLine(bi(`生活風險・${ev.zh}${talismanActive(p)?"（🧿護身符：機率與損失減半）":""}`,
                   `Life risk · ${ev.en}${talismanActive(p)?" (🧿 talisman: odds & bill halved)":""}`), -bill);
        if(bill>pay) addLine(bi("保險／分期吸收（避免負資產）",
          "Insurance/installments cover the rest (no negative net worth)"), bill-pay);
        const evFlavor = ev.flavors ? pickFlavor(ev.flavors) : [ev.flavorZh, ev.flavorEn];
        lines.push([bi(evFlavor[0], evFlavor[1]), null]);
      }
    }
    if(p.suspended>0) p.suspended--;
    if(!p.corruptThisMonth && p.heat>0) p.heat--;
    if(G.month%12===0) p.dadAsks=0;
    if(p.luck>0) p.luck--;
    /* margin call / short squeeze / bankruptcy: never carry
       negative net worth. Maintenance is on gross exposure
       (longs + shorts): forced deleveraging sells half the longs
       and covers half the shorts. */
    const gross = grossValue(p), eq = netWorth(p);
    if(eq < BANKRUPT_LIMIT){
      /* bankruptcy settlement: wipe everything, restart NT$100k */
      G.settleBankrupt.push({seat, name:p.name, color:p.color, roleId:p.roleId, isCPU:p.isCPU,
        eq, longVal:holdingsValue(p), shortVal:shortsValue(p), cashBefore:p.cash});
      p.bankruptCount = (p.bankruptCount||0)+1;
      p.holdings={}; p.shorts={}; p.cash=10*W; p.blackHit=null;
      lines.push([`💥 破產！淨資產 ${fmt(eq)} 跌破 -100 萬，全部持股與空單強制平倉歸零，現金重置 10 萬重新開始`, null]);
    } else if(gross>0 && eq < gross*0.15){
      let proceeds=0, coverCost=0;
      for(const code in p.holdings){
        const hh=p.holdings[code], st=stockByCode(code);
        const sellShares=Math.ceil(hh.shares/2);
        proceeds += sellShares*st.price; hh.shares-=sellShares;
        if(hh.shares*st.price<100) delete p.holdings[code];
      }
      for(const code in (p.shorts||{})){
        const hh=p.shorts[code], st=stockByCode(code);
        const coverShares=Math.ceil(hh.shares/2);
        coverCost += coverShares*st.price; hh.shares-=coverShares;
        if(hh.shares*st.price<100) delete p.shorts[code];
      }
      p.cash+=Math.round(proceeds-coverCost);
      lines.push([`融資融券維持率不足，強制去槓桿：賣出一半多單（${fmt(proceeds)}）`
        + (coverCost>0 ? `、回補一半空單（花 ${fmt(coverCost)}）` : ""), null]);
    }
    if(shortsValue(p)>0)
      lines.push([`空單負債 ${fmt(shortsValue(p))}（回補才實現損益，記得每月 2% 借券費）`, null]);
    return {p, lines};
  });
  /* Record month-end net worth for the trend chart / rank change. */
  if(!Array.isArray(G.history)) G.history = [];
  const histEntry = {month:G.month,
    values:G.players.map(p=>Math.round(netWorth(p)))};
  const histIdx = G.history.findIndex(h=>h.month===G.month);
  if(histIdx>=0) G.history[histIdx] = histEntry; else G.history.push(histEntry);
  /* winner check */
  const sorted = [...G.players].sort((a,b)=>netWorth(b)-netWorth(a));
  const reached = sorted.filter(p=>netWorth(p)>=G.goal);
  G.winner = reached.length ? reached[0] : (G.month>=36 ? sorted[0] : null);
  /* Interaction cards pop at this settlement (draw months only,
     4+ players, game not already won). Choices happen on the
     settlement screen; the next month waits for them. */
  const drewInteract = drawInteractCards();
  G.settledForMonth = G.month;
  G.settleDisplay = {moveRows, playerCards};
  renderSettleScreen(moveRows, playerCards);
  renderTicker();
  showScreen("screen-settle");
  if(G.mode!=="online")
    playOnlyfansRevealAnim(()=>{ if(drewInteract) playInteractDrawAnim(); });
}
/* Settlement trend: every player's net worth by month (line chart)
   plus rank change and month delta — the at-a-glance summary. */
function trendHTML(){
  const hist = Array.isArray(G.history) ? G.history : [];
  if(hist.length<2) return "";
  const Wd=640, Ht=220, padL=8, padR=8, padT=14, padB=22;
  let lo=Infinity, hi=-Infinity;
  for(const h of hist) for(const v of h.values){ lo=Math.min(lo,v); hi=Math.max(hi,v); }
  lo=Math.min(lo,0);
  /* Goal line only once someone is within sight of it, else it
     flattens every early-month line against the axis. */
  const showGoal = G.goal <= hi*1.35;
  if(showGoal) hi=Math.max(hi, G.goal);
  if(hi-lo<100*W){ hi+=50*W; lo-=50*W; }
  const x=i=>padL+(Wd-padL-padR)*(hist.length===1?0:i/(hist.length-1));
  const y=v=>padT+(Ht-padT-padB)*(1-(v-lo)/(hi-lo));
  const lines=G.players.map((p,seat)=>{
    const pts=hist.map((h,i)=>`${x(i).toFixed(1)},${y(h.values[seat]??0).toFixed(1)}`).join(" ");
    const last=hist[hist.length-1].values[seat]??0;
    return `<polyline points="${pts}" fill="none" stroke="${p.color}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`
      +`<circle cx="${x(hist.length-1).toFixed(1)}" cy="${y(last).toFixed(1)}" r="4.5" fill="${p.color}"/>`;
  }).join("");
  const prev=hist[hist.length-2], curH=hist[hist.length-1];
  const rankIn=h=>{ const order=h.values.map((v,i)=>[v,i]).sort((a,b)=>b[0]-a[0]);
    const r={}; order.forEach(([,i],idx)=>{ r[i]=idx+1; }); return r; };
  const prevRank=rankIn(prev), curRank=rankIn(curH);
  const rows=G.players.map((p,seat)=>({p,seat}))
    .sort((a,b)=>curRank[a.seat]-curRank[b.seat]).map(({p,seat})=>{
      const delta=(curH.values[seat]??0)-(prev.values[seat]??0);
      const pctv=prev.values[seat]?delta/Math.abs(prev.values[seat])*100:0;
      const move=prevRank[seat]-curRank[seat];
      const arrow=move>0?`<span class="up">▲${move}</span>`
        :move<0?`<span class="down">▼${-move}</span>`:`<span class="dim">—</span>`;
      return `<div class="trend-row"><span class="rank-badge">#${curRank[seat]}</span>`
        +`<span class="trend-dot" style="background:${p.color}"></span>`
        +`<b>${esc(p.name)}</b><span class="trend-arrow">${arrow}</span>`
        +`<span class="trend-nw">${fmt(curH.values[seat]??0)}</span>`
        +`<span class="${delta>=0?"up":"down"}">${delta>=0?"+":""}${fmt(delta)} (${delta>=0?"+":""}${pctv.toFixed(1)}%)</span></div>`;
    }).join("");
  return `<div class="trend-box"><h3>📈 ${L("資產走勢與排行","Net-Worth Trend & Ranks")}</h3>`
    +`<svg class="trend-chart" viewBox="0 0 ${Wd} ${Ht}" role="img" aria-label="${L("各玩家淨資產走勢圖","Net worth trend chart")}">`
    +(showGoal?`<line x1="${padL}" x2="${Wd-padR}" y1="${y(G.goal).toFixed(1)}" y2="${y(G.goal).toFixed(1)}" stroke="currentColor" stroke-dasharray="5 5" opacity=".45"/>`
    +`<text x="${padL+2}" y="${(y(G.goal)-4).toFixed(1)}" class="trend-goal">${L("目標","Goal")} ${fmt(G.goal)}</text>`:"")
    +lines
    +`<text x="${padL}" y="${Ht-6}" class="trend-axis">${L("開局","Start")}</text>`
    +`<text x="${Wd-padR}" y="${Ht-6}" text-anchor="end" class="trend-axis">${L(`第 ${curH.month} 月`,`Month ${curH.month}`)}</text>`
    +`</svg><div class="trend-rows">${rows}</div></div>`;
}
function renderSettleScreen(moveRows, playerCards){
  $("settleTitle").textContent = `${monthLabel()}${L("・月底結算"," · Month-End Settlement")}`;
  const hasFx = Object.keys(G.news.fx).length>0 || !!G.news.target;
  const ns = G.newsStats || {trueCount:0,total:0};
  const recordLine = ns.total>0
    ? L(`本局成真 ${ns.trueCount}/${ns.total}（${Math.round(ns.trueCount/ns.total*100)}%）`,
        `True so far ${ns.trueCount}/${ns.total} (${Math.round(ns.trueCount/ns.total*100)}%)`)
    : "";
  const bankruptHTML = (G.settleBankrupt||[]).map(b=>{
    const br = roleById(b.roleId);
    return `<div class="bankrupt-banner" role="alert">
      <div class="bb-title">💥 ${L("破產","BANKRUPTCY")} 💥</div>
      <div class="bb-who"><span class="dot" style="background:${b.color};display:inline-grid;vertical-align:-6px;margin-right:6px">${br.char}</span>${esc(b.name)}${b.isCPU?L("（電腦）"," (CPU)"):""}・${roleName(br)}</div>
      <div class="bb-lines">
        <div><span>${L("破產淨資產","Net worth")}</span><b class="down">${fmt(b.eq)}</b></div>
        <div><span>${L("平倉多單","Longs closed")}</span><b>${fmt(b.longVal)} → 0</b></div>
        <div><span>${L("平倉空單","Shorts closed")}</span><b>${fmt(b.shortVal)} → 0</b></div>
        <div><span>${L("現金重置","Cash reset")}</span><b>${fmt(10*W)}</b></div>
      </div>
      <div class="bb-note">${L("跌破 -100 萬：全平倉、債務勾銷、現金重置 10 萬。媽媽管控中。",
        "Below -NT$1M: all closed, debts wiped, cash reset NT$100k. Mom control.")}</div>
    </div>`;
  }).join("");
  $("settleNews").innerHTML = bankruptHTML + `
    <div class="dim" style="font-weight:700">${L("本月新聞：","Headline: ")}${isEN()?esc(G.news.en||G.news.t):esc(G.news.t)}</div>
    ${isEN()?"":`<div class="dim" lang="en" style="font-size:.88rem">EN: ${esc(G.news.en||"")}</div>`}
    ${hasFx
      ? `<span class="verdict ${G.newsTrue?"true":"fake"}">${G.newsTrue
          ? L("✓ 成真（75%）","✓ True (75%)")
          : L("✗ 反轉（25%）","✗ Reversed (25%)")}</span>
         <span class="verdict-detail">${recordLine}${L("・單檔仍受趨勢與波動影響。", " · Trend/volatility still apply.")}</span>`
      : `<span class="verdict fake">${L("無方向新聞 — 看趨勢與波動","No direction — trend/volatility")}</span>
         <span class="verdict-detail">${recordLine}</span>`}
    ${G.pendingNews?`<div class="intel" style="margin-top:12px">${L("<b>下月新聞：「國巨崩回 300」</b>（75% 成真）。抱著的先想好跑不跑。",
      "<b>Next headline: 'Yageo crashes to 300'</b> (75% true). Holding? Run or bet reversal.")}</div>`:""}
    ${G.month===12?`<div class="intel" style="margin-top:12px">${L("下月起<b>後期市場</b>：台積電大漲大跌。", "Next month: <b>late market</b> — TSMC swings hard.")}</div>`:""}`;
  $("settleMoves").innerHTML = moveRows.sort((a,b)=>b.mv-a.mv).map(({s,mv,old})=>{
    const tilt = (G.news.fx[s.sector]||0) + (G.news.fx.market||0);
    const tag = s.code==="2330"
      ? `<span class="move-tag ${G.marketMove>0?"good":(G.marketMove<0?"bad":"")}">${L(`大盤指數 ${pct(G.marketMove)}（台積電 ${pct(G.tsmcLastMove||0)}×權重 ${Math.round((G.tsmcWeight||0.5)*100)}%＋其他 ${pct(G.restLastMove||0)}，純顯示）`,
          `Index ${pct(G.marketMove)} (TSMC ${pct(G.tsmcLastMove||0)} x ${Math.round((G.tsmcWeight||0.5)*100)}% + others ${pct(G.restLastMove||0)}, display only)`)}</span>`
      : (G.news.target && G.news.target.code===s.code)
      ? `<span class="move-tag ${G.news.target.min>0?"good":"bad"}">${L("目標價","Target")}</span>`
      : tilt>0 ? `<span class="move-tag good">${L("利多","Bullish")}</span>`
      : tilt<0 ? `<span class="move-tag bad">${L("利空","Bearish")}</span>` : "";
    return `<div class="move-row"><span class="nm">${s.code} ${stockName(s)}${tag}<br>${trendBadgeHTML(s)}</span>
     <span>${old.toFixed(old<100?1:0)} → <b>${s.price.toFixed(s.price<100?1:0)}</b>
     <b class="${mv>0?"up":(mv<0?"down":"dim")}">${pct(mv)}</b></span></div>`;
  }).join("");
  const trendEl = $("settleTrend");
  if(trendEl) trendEl.innerHTML = trendHTML();
  const rankOf = new Map([...G.players]
    .sort((a,b)=>netWorth(b)-netWorth(a)).map((p,i)=>[p,i+1]));
  $("settlePlayers").innerHTML = [...playerCards]
    .sort((a,b)=>netWorth(b.p)-netWorth(a.p)).map(({p,lines})=>{
    const r=roleById(p.roleId);
    return `<div class="settle-player">
      <div class="who"><span class="rank-badge">#${rankOf.get(p)}</span><span class="dot" style="background:${p.color}">${r.char}</span>${esc(p.name)}${p.isCPU?` <span class="chip">${L("電腦 CPU","CPU")}</span>`:""}
        <span class="dim" style="font-size:.85rem">${roleName(r)}</span></div>
      <ul>
        ${lines.map(([label,amt])=>`<li><span>${tr(label)}</span>
          ${amt===null?"":`<span class="mono ${amt>=0?"up":"down"}">${amt>=0?"+":""}${fmt(amt)}</span>`}</li>`).join("")}
        <li class="total"><span>${L("淨資產","Net Worth")}</span><span class="mono">${fmt(netWorth(p))}</span></li>
      </ul></div>`;
  }).join("");
  $("nextMonthBtn").textContent = G.winner ? L("看結果","Results")
    : interactPending() ? L("🎴 先完成互動卡選擇","🎴 Finish interaction cards first")
    : L(`第 ${G.month+1} 個月 →`,`Month ${G.month+1} →`);
  renderInteractPanel();
}
/* ---- 即時勝利結算 ----
   任一玩家淨資產一達到財富自由目標就立即結算，不等該月其他人
   跑完：交易成交（籌碼衝擊推價也算）、特殊行動入帳、回合結束
   都檢查全場（你的交易把對手持股推過門檻，對手當場獲勝）。
   月底結算的股價與收入是全場同時發生，維持結算後判定。 */
function checkImmediateWin(){
  if(!G || G.winner) return !!G?.winner;
  const reached = G.players.filter(p=>netWorth(p)>=G.goal)
    .sort((a,b)=>netWorth(b)-netWorth(a));
  if(!reached.length) return false;
  G.winner = reached[0];
  G.winMonth = G.month;
  return true;
}
let winAnimTimer = null;
function playWinAnim(){
  const w = G && G.winner;
  if(!w){ showWin(); return; }
  if(!$("winAnim").classList.contains("hidden")) return; /* already playing */
  const r = roleById(w.roleId);
  $("winPlaneAvatar").src = r.img;
  $("winBanner").textContent = (G.timeoutFinal && netWorth(w)<G.goal)
    ? L("時間到結算！","TIME'S UP!")
    : L("財富自由！","FINANCIALLY FREE!");
  $("winAnimTitle").textContent = L(
    `${w.name} 飛去海島退休！`,
    `${w.name} retires on an island!`);
  $("winAnimSub").textContent = G.timeoutFinal
    ? L(`${r.name}・第 ${G.month} 月 ${fmt(netWorth(w))}，時間到直接結算，淨資產最高獲勝！`,
        `${r.en} · ${fmt(netWorth(w))} in month ${G.month} — time's up, highest net worth wins!`)
    : L(`${r.name}・第 ${G.month} 月 ${fmt(netWorth(w))}，達標結算！`,
        `${r.en} · ${fmt(netWorth(w))} in month ${G.month} — goal reached!`);
  $("winSkip").textContent = L("點擊跳過","Tap to skip");
  const overlay = $("winAnim");
  overlay.classList.remove("hidden");
  playSfx("trade", false);
  const finish = ()=>{
    if(overlay.classList.contains("hidden")) return;
    clearTimeout(winAnimTimer);
    overlay.classList.add("hidden");
    overlay.removeEventListener("click", finish);
    document.removeEventListener("keydown", onKey);
    showWin();
  };
  const onKey = e=>{
    if(e.key==="Escape" || e.key==="Enter" || e.key===" "){
      e.preventDefault(); finish();
    }
  };
  overlay.addEventListener("click", finish);
  document.addEventListener("keydown", onKey);
  clearTimeout(winAnimTimer);
  winAnimTimer = setTimeout(finish, 4200); /* 3–5 秒動畫 */
}
function showWin(confetti=true){
  const w = G.winner, r = roleById(w.roleId);
  const sorted = [...G.players].sort((a,b)=>netWorth(b)-netWorth(a));
  const reached = netWorth(w)>=G.goal;
  const cpuMatch = G.mode==="cpu";
  const winTitle = cpuMatch
    ? (w.isCPU ? L(`電腦 <span style="color:${w.color}">${esc(w.name)}</span> 獲勝！`,
                   `CPU <span style="color:${w.color}">${esc(w.name)}</span> Wins!`)
               : L(`你贏了！<span style="color:${w.color}">${esc(w.name)}</span> 財富自由！`,
                   `You win — <span style="color:${w.color}">${esc(w.name)}</span> is financially free!`))
    : (G.timeoutFinal && !reached)
      ? L(`時間到！<span style="color:${w.color}">${esc(w.name)}</span> 獲勝！`,
          `Time's Up — <span style="color:${w.color}">${esc(w.name)}</span> Wins!`)
      : L(`<span style="color:${w.color}">${esc(w.name)}</span> 財富自由！`,
          `<span style="color:${w.color}">${esc(w.name)}</span> Is Financially Free!`);
  const winDesc = cpuMatch
    ? (reached
        ? (w.isCPU
            ? L(`電腦（${r.name}）第 ${G.month} 月達 <b>${fmt(netWorth(w))}</b> 先達標。再挑戰一次！`,
                `CPU (${r.en}) hit <b>${fmt(netWorth(w))}</b> in month ${G.month}. Run it back!`)
            : L(`你（${r.name}）第 ${G.month} 月達 <b>${fmt(netWorth(w))}</b>，擊敗${CPU_LEVELS[G.cpuLevel].name}！挑戰更高難度？`,
                `You (${r.en}) hit <b>${fmt(netWorth(w))}</b> in month ${G.month}, beating the ${CPU_LEVELS[G.cpuLevel].en}! Harder level?`))
        : L(`36 月無人達標，<b>${esc(w.name)}</b>（${r.name}）以 ${fmt(netWorth(w))} 最高獲勝。`,
            `36 months, no goal — <b>${esc(w.name)}</b> (${r.en}) wins with ${fmt(netWorth(w))}.`))
    : G.timeoutFinal
      ? L(`2 小時到，直接結算：<b>${esc(w.name)}</b>（${r.name}）第 ${G.month} 月以 ${fmt(netWorth(w))} 淨資產最高獲勝。`,
          `2 hours up — settled on the spot: <b>${esc(w.name)}</b> (${r.en}) wins with the highest net worth, ${fmt(netWorth(w))}, in month ${G.month}.`)
      : (reached
        ? L(`${r.name}・第 ${G.month} 月達 <b>${fmt(netWorth(w))}</b>。其他人請發畢業文。`,
            `${r.en} · <b>${fmt(netWorth(w))}</b> in month ${G.month}. Everyone else: post your loss porn.`)
        : L(`36 月無人達標，<b>${esc(w.name)}</b>（${r.name}）以 ${fmt(netWorth(w))} 最高獲勝。`,
            `36 months, no goal — <b>${esc(w.name)}</b> (${r.en}) wins with ${fmt(netWorth(w))}.`));
  $("winBox").innerHTML = `
    <div class="trophy" aria-hidden="true">🏆</div>
    <h2>${winTitle}</h2>
    <p class="dim" style="max-width:560px;margin:0 auto">${winDesc}</p>
    <div class="standings">
      ${sorted.map((p,i)=>{
        const pr=roleById(p.roleId);
        return `<div class="move-row">
          <span class="nm">#${i+1} <span class="dot" style="background:${p.color};display:inline-grid;vertical-align:-6px;margin-right:5px">${pr.char}</span>${esc(p.name)}${p.isCPU?` <span class="chip">${L("電腦 CPU","CPU")}</span>`:""}
            <span class="dim" style="font-size:.82rem">${roleName(pr)}${L(`・交易 ${p.stats.trades} 次・特殊行動 ${p.stats.specials} 次`,` · ${p.stats.trades} trades · ${p.stats.specials} specials`)}${p.stats.corrupt?L(`・貪汙 ${p.stats.corrupt} 次`,` · ${p.stats.corrupt} bribes`):""}${p.onlyfansUses?L(`・OnlyFans ${p.onlyfansUses} 次`,` · OnlyFans x${p.onlyfansUses}`):""}${p.stats.shorts?L(`・做空 ${p.stats.shorts} 次`,` · ${p.stats.shorts} shorts`):""}${p.bankruptCount?L(`・破產 ${p.bankruptCount} 次`,` · bankrupt x${p.bankruptCount}`):""}${p.married?L("・已婚"," · married"):""}${p.roleId==="civil"?L("・"+civilTitle(p).zh," · "+civilTitle(p).en):""}${p.leetcodeTries?L(`・刷題面外商 ${p.leetcodeTries} 次${p.career==="foreign"?"（外商任職中）":p.career==="tw2"?"（外商資歷回台商）":""}`,
              ` · ${p.leetcodeTries} foreign interviews${p.career==="foreign"?" (at foreign co)":p.career==="tw2"?" (back at TW co)":""}`):""}</span></span>
          <b>${fmt(netWorth(p))}</b></div>`;
      }).join("")}
    </div>
    <div class="btn-row">
      <button class="big-btn" id="rematchBtn">${cpuMatch
        ? (cpuRoleMode==="pick" ? L("再戰（沿用角色）","Rematch (keep role)") : L("再戰（重抽）","Rematch (redraw)"))
        : L("再玩一局","Play Again")}</button>
      <button class="ghost-btn" id="backSetupBtn">${L("回設定","Setup")}</button>
    </div>`;
  showScreen("screen-win");
  $("rematchBtn").addEventListener("click", startDraw);
  $("backSetupBtn").addEventListener("click", ()=>showScreen("screen-setup"));
  if(!confetti) return;
  /* confetti */
  const box = $("winBox"), colors=["#ff5a52","#f5b942","#2fbf8f","#4db2ff","#db2777"];
  for(let i=0;i<70;i++){
    const c=document.createElement("div"); c.className="confetti";
    c.style.left = Math.random()*100+"%";
    c.style.background = pick(colors);
    c.style.animationDuration = rand(2.2,4.2)+"s";
    c.style.animationDelay = rand(0,0.9)+"s";
    box.appendChild(c);
    setTimeout(()=>c.remove(), 6000);
  }
}

/* ================= bindings & init ================= */
$("modeMultiBtn").addEventListener("click", ()=>{ keepNames(); setupMode="multi"; renderSetup(); });
$("modeCpuBtn").addEventListener("click", ()=>{ keepNames(); setupMode="cpu"; renderSetup(); });
$("roleModePickBtn").addEventListener("click", ()=>{ keepNames(); cpuRoleMode="pick"; renderSetup(); });
$("roleModeRandomBtn").addEventListener("click", ()=>{ keepNames(); cpuRoleMode="random"; renderSetup(); });
$("startBtn").addEventListener("click", startDraw);
$("drawBtn").addEventListener("click", doDraw);
$("drawAllBtn").addEventListener("click", drawAll);
$("drawExitBtn").addEventListener("click", exitDrawToSetup);
$("nextMonthBtn").addEventListener("click", ()=>{
  if(G.winner){ playWinAnim(); return; }
  if(interactPending()){ renderInteractPanel(); return; }
  if(G.mode==="online" && window.__onlineCanAdvanceMonth &&
     !window.__onlineCanAdvanceMonth()) return;
  G.month++; startMonth(); showScreen("screen-game");
});
let settleLeaveArmed = false, settleLeaveTimer = null;
$("settleLeaveBtn").addEventListener("click", e=>{
  if(G && G.mode==="online" && window.__onlineLeaveGame){ window.__onlineLeaveGame(); return; }
  if(!settleLeaveArmed){
    settleLeaveArmed = true;
    e.target.textContent = L("確定離開？再按一次","Leave? Tap again to confirm");
    settleLeaveTimer = setTimeout(()=>{ settleLeaveArmed=false;
      e.target.innerHTML = '<span class="zh-only">離開遊戲</span><span class="en-only">Leave Game</span>'; }, 3500);
  } else {
    clearTimeout(settleLeaveTimer); settleLeaveArmed=false;
    if(G){ G.cpuGeneration++; G.drawGeneration++; clearTimeout(G.cpuDrawTimer);
           G.cpuRunning=false; if(G.cpuWake) G.cpuWake(); }
    showScreen("screen-setup"); renderSetup(); renderGallery(); renderTicker();
  }
});
$("rulesBtn").addEventListener("click", ()=>$("rulesDialog").showModal());
$("rulesClose").addEventListener("click", ()=>$("rulesDialog").close());
$("tradePopupOk").addEventListener("click", closeTradePopup);
$("guruPrivacyBtn").addEventListener("click", ()=>{
  if(!G) return;
  if(G.privacyStage==="mask"){
    G.privacyStage = "reveal";
    renderGuruPrivacy(true);
  } else if(G.privacyStage==="reveal"){
    G.privacyStage = "done";
    $("guruPrivacy").classList.add("hidden");
    if(G.tab==="news"){ G.tab = "trade"; renderGame(); }
    const next = document.querySelector('[data-turn-tab="trade"]') || $("endTurnBtn");
    if(next) next.focus({preventScroll:true});
  }
});
$("tradeConfirmOk").addEventListener("click", confirmPendingTrade);
$("tradeConfirmCancel").addEventListener("click", closeTradeConfirm);
$("tradeConfirm").addEventListener("click", e=>{ if(e.target===$("tradeConfirm")) closeTradeConfirm(); });
$("tradePopup").addEventListener("click", e=>{ if(e.target===$("tradePopup")) closeTradePopup(); });
document.addEventListener("keydown", e=>{
  if(e.key==="Escape" && !$("tradeConfirm").classList.contains("hidden")) closeTradeConfirm();
  else if(e.key==="Escape" && !$("tradePopup").classList.contains("hidden")) closeTradePopup();
});
let restartArmed = false, restartTimer = null;
$("restartBtn").addEventListener("click", e=>{
  if(!restartArmed){
    restartArmed = true; e.target.textContent = "確定重新開始？再按一次 Confirm Restart?";
    restartTimer = setTimeout(()=>{ restartArmed=false; e.target.textContent="重新開始 Restart"; }, 3500);
  } else {
    clearTimeout(restartTimer); restartArmed=false; e.target.textContent="重新開始 Restart";
    if(G){ G.cpuGeneration++; G.drawGeneration++; clearTimeout(G.cpuDrawTimer);
           G.cpuRunning=false; if(G.cpuWake) G.cpuWake(); }
    showScreen("screen-setup");
  }
});
$("sfxBtn").addEventListener("click", ()=>{
  SFX_ON = !SFX_ON;
  $("sfxBtn").setAttribute("aria-pressed", SFX_ON);
  $("sfxBtn").firstChild.textContent = SFX_ON ? "🔊 " : "🔇 ";
  if(SFX_ON) playSfx("trade", true);
});
$("rolePrevBtn").addEventListener("click", ()=>stepRoleGallery(-1));
$("roleNextBtn").addEventListener("click", ()=>stepRoleGallery(1));
$("langZhBtn").addEventListener("click", ()=>setLang("zh"));
$("langEnBtn").addEventListener("click", ()=>setLang("en"));
renderSetup();
renderGallery();
renderTicker();
/* ================= online bridge exports =================
   The engine above is the original same-device game, verbatim except
   the small online patches marked in comments. This bridge exposes
   internals to the online sync layer (client/src/online.ts). */
export const __game = {
  get G(){ return G; },
  set G(v){ G = v; },
  get setupMode(){ return setupMode; },
  ROLES, newsById, stockDefByCode,
  newPlayer, initGame, startMonth, settleMonth, renderGame,
  renderSettleScreen, renderSetup, renderGallery, renderTicker, renderDraw,
  showScreen, playWinAnim, showWin, cpuTakeTurn, endTurn, cur,
  netWorth, roleById, isEN, setLang, tr, playActionAnim, actionsFor,
  showTradePopup, closeTradePopup, doBuy, applyOnlineMove,
  resolveInteract, cpuResolveInteract, autoInteractTarget,
  interactPending, playInteractDrawAnim, playInteractEventAnim, playOnlyfansRevealAnim,
  renderInteractPanel, isInteractMonth, interactDrawCount,
  applyOnlineTimeout, cpuDriveOnline, panelPlayer, viewerSeat, fmt,
  sfx(name){ playSfx(name, false); },
  setSetupMode(m){ setupMode = m; },
  setExpoPosterImg(img){ EXPO_POSTER_IMG = img || ""; },
  setTravelPosterImg(img){ TRAVEL_POSTER_IMG = img || ""; },
  setEventImgs(map){ EVENT_IMGS = map || {}; },
};
