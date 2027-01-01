# taiex-tycoon

Taiex Tycoon is a bilingual Taiwan stock board game for the browser. Play
same-device with two to eight players, challenge the CPU, or battle online
with a four-digit room code. Read monthly news, trade eight Taiwan stocks,
use role skills, and race to NT$12 million first.

支配台股：讀新聞、炒股票、用技能，先衝到一千兩百萬的人獲勝！

**Play:** https://muse.ai/s/dominate-tw-stock-online-xrxe7exkxs202sn/yxPacVb_wgWr4ng2PeCYL2yDo-1t-i0v3XHcptonlhY

## Layout

- `client/src/` — React UI, game engine (`game/engine.js`), online room client (`online.ts`)
- `server/src/` — room/battle actions, typed battle state, DB schema
- `drizzle/` — DB migrations
- `CONNECTION-ARCHITECTURE.md` — online connection design
- `CODE-REVIEW.md` — online-start code review and repair plan

## Build

```bash
bun install
bun run typecheck
bun run build
```

Note: role/event images in `client/src/assets/` are not in this repo yet
(binary files); see `client/src/assets/README.md` for the file list.
The hosted version above is the playable one.
