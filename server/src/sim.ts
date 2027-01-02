/* Server-side online battle: the shared engine generates each
   month, applies queued player operations, and settles. Same-device
   play still runs the engine only on the device. The engine keeps
   one live game object, so every room takes turns on it. */

import { installDomStub } from "./dom-stub";
/* Static import after dom-stub: the stub installs on import, so the
   engine's top-level DOM wiring runs against it. */
import { __game } from "../../client/src/game/engine.js";
import {
  restoreEngineBattle, serializeEngineBattle, type EngineState,
} from "./battle-codec";
import type { Battle } from "./battle";

type EngineMove = {
  id: number;
  seat: number;
  month: number;
  kind: "trade" | "special" | "done" | "undone" | "interact";
  tradeSide: "buy" | "sell" | "short" | "cover" | null;
  stockCode: string | null;
  tradeAmountNtd: number | null;
  closeAll: boolean;
  specialActionId: string | null;
  interactTargetSeat: number | null;
};

type EnginePlayerView = {
  seat: number;
  left: boolean;
  online: boolean;
};

type GameBridge = {
  G: EngineState | null;
  newPlayer(name: string, i: number): EngineState["players"][number];
  initGame(): void;
  startMonth(): void;
  settleMonth(): void;
  newsById(id: string): EngineState["news"];
  stockDefByCode(code: string): EngineState["stocks"][number];
  applyOnlineMove(seat: number, kind: string, fields: {
    tradeSide?: string; stockCode?: string; tradeAmountNtd?: number;
    closeAll?: boolean; specialActionId?: string;
    interactTargetSeat?: number | null;
  }): Array<Record<string, unknown>>;
  applyOnlineTimeout(seat: number): Array<Record<string, unknown>>;
  cpuDriveOnline(seat: number): Array<Record<string, unknown>>;
  cpuResolveInteract(seat: number): Record<string, unknown> | null;
  autoInteractTarget(seat: number, cpuStyle: boolean): number | null | undefined;
  resolveInteract(seat: number, targetSeat: number | null): Record<string, unknown> | null;
  interactPending(): boolean;
  netWorth(p: EngineState["players"][number]): number;
};

let simChain: Promise<unknown> = Promise.resolve();
let game: GameBridge | null = null;

function withSim<T>(fn: () => T | Promise<T>): Promise<T> {
  const run = simChain.then(fn, fn);
  simChain = run.then(() => undefined, () => undefined);
  return run;
}

async function loadGame(): Promise<GameBridge> {
  if (game) return game;
  installDomStub();
  game = __game as unknown as GameBridge;
  return game;
}

function precomputeGuruIntel(g: EngineState): void {
  if (!g.moves) return;
  for (const p of g.players) {
    if (p.roleId !== "guru" || p.intel) continue;
    const cands = g.stocks.filter((s) => (s as { sector?: string }).sector !== "etf");
    const cand = cands[Math.floor(Math.random() * cands.length)];
    if (!cand) continue;
    const mv = g.moves[cand.code];
    if (mv == null) continue;
    p.intel = { code: cand.code, dir: mv > 3 ? "漲" : mv < -3 ? "跌" : "盤整" };
  }
}

function stampEvents(
  g: EngineState,
  events: Array<Record<string, unknown>>,
  now: number,
): void {
  const stamped = events.map((ev, i) => ({
    ...ev,
    id: `ev-${now}-${i}-${Math.random().toString(36).slice(2, 8)}`,
    ts: now,
  }));
  g.onlineEvents = [...(g.onlineEvents ?? []), ...stamped as EngineState["onlineEvents"] & object]
    .slice(-40) as EngineState["onlineEvents"];
}

function snapshot(engine: GameBridge): Battle | null {
  return serializeEngineBattle(engine.G);
}

export async function startServerMonth1(input: {
  players: Array<{ seat: number; name: string; roleId: string | null }>;
  settings: { goal: number; etfRate: number; margin: boolean };
}): Promise<Battle | null> {
  return withSim(async () => {
    const engine = await loadGame();
    const players = [...input.players]
      .sort((a, b) => a.seat - b.seat)
      .map((rp) => {
        const p = engine.newPlayer(rp.name, rp.seat);
        p.roleId = rp.roleId;
        return p;
      });
    engine.G = {
      players,
      mode: "online",
      cpuLevel: "normal",
      cpuRoleMode: "random",
      goal: input.settings.goal,
      etfRate: input.settings.etfRate,
      margin: input.settings.margin,
      month: 1,
      /* No stocks field: initGame generates the opening board only
         when G.stocks is unset. */
      news: null,
      newsTrue: true,
      moves: {},
      turnIdx: 0,
      order: players.map((_, i) => i),
      winner: null,
      log: [],
      selectedCode: "2330",
      amt: 500000,
      tab: "news",
      confirmAction: null,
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
      onlineEvents: [],
      monthDeadline: null,
      onlineMoveAdj: {},
      pendingSettle: false,
    } as unknown as EngineState;
    engine.initGame();
    if (engine.G) precomputeGuruIntel(engine.G);
    return snapshot(engine);
  });
}

export async function tickServerBattle(input: {
  battle: Battle;
  settings: { goal: number; etfRate: number; margin: boolean };
  moves: EngineMove[];
  players: EnginePlayerView[];
  now: number;
  monthDeadlineAt: number | null;
  battleExpiresAt: number;
}): Promise<{
  battle: Battle;
  appliedMoveIds: number[];
  gameEndedMoveIds: number[];
  changed: boolean;
} | null> {
  return withSim(async () => {
    const engine = await loadGame();
    engine.G = restoreEngineBattle(engine, input.battle, input.settings);
    const g = engine.G;
    if (!g) return null;
    let mutated = false;
    const appliedMoveIds: number[] = [];
    const gameEndedMoveIds: number[] = [];
    const newEvents: Array<Record<string, unknown>> = [];
    const monthMoves = input.moves
      .filter((m) => m.month === g.month)
      .sort((a, b) => a.id - b.id);

    /* A winning move ends execution, but moves already accepted
       behind it in the queue must not strand: each gets a
       terminal game_ended outcome (a rejected feed event for its
       sender, outcome stamped by the publish batch) instead of
       being executed, deleted, or blocking the winning board
       behind the month-closure guard forever. */
    const terminalizeRemaining = (): void => {
      for (const move of monthMoves) {
        if (appliedMoveIds.includes(move.id) ||
            gameEndedMoveIds.includes(move.id)) {
          continue;
        }
        gameEndedMoveIds.push(move.id);
        newEvents.push({
          type: "rejected",
          seat: move.seat,
          kind: move.kind,
          moveId: move.id,
          ok: false,
          side: move.tradeSide ?? undefined,
          code: move.stockCode ?? undefined,
          reason: "\u0001遊戲已結束，這個行動未執行。" +
            "\u0002Game ended — this move was not executed.\u0003",
        });
        mutated = true;
      }
    };

    if (g.winner) {
      terminalizeRemaining();
      if (newEvents.length) stampEvents(g, newEvents, input.now);
      return {
        battle: snapshot(engine)!,
        appliedMoveIds,
        gameEndedMoveIds,
        changed: mutated,
      };
    }

    const onSettle = g.settledForMonth === g.month && !g.winner;
    if (onSettle) {
      const interactMoves = monthMoves.filter((m) => m.kind === "interact");
      for (const move of interactMoves) {
        const evs = engine.applyOnlineMove(move.seat, "interact", {
          interactTargetSeat: move.interactTargetSeat,
        });
        for (const ev of evs) {
          ev.moveId = move.id;
          newEvents.push(ev);
        }
        appliedMoveIds.push(move.id);
        mutated = true;
      }
      if (g.interact) {
        const deadlinePassed = g.interact.deadlineAt != null &&
          input.now > g.interact.deadlineAt;
        for (const draw of g.interact.draws.filter((d) => !d.resolved)) {
          const rp = input.players.find((p) => p.seat === draw.seat);
          const queued = interactMoves.some((m) => m.seat === draw.seat);
          if (queued) continue;
          if (rp && (rp.left || !rp.online)) {
            const ev = engine.cpuResolveInteract(draw.seat);
            if (ev) {
              newEvents.push(ev);
              mutated = true;
            }
          } else if (deadlinePassed) {
            const target = engine.autoInteractTarget(draw.seat, false);
            if (target === undefined) continue;
            const ev = engine.resolveInteract(draw.seat, target);
            if (ev) {
              newEvents.push(ev);
              mutated = true;
            }
          }
        }
      }
    } else if (!g.pendingSettle) {
      const playMoves = monthMoves.filter((m) => m.kind !== "interact");
      for (const move of playMoves) {
        const evs = engine.applyOnlineMove(move.seat, move.kind, {
          tradeSide: move.tradeSide ?? undefined,
          stockCode: move.stockCode ?? undefined,
          tradeAmountNtd: move.tradeAmountNtd ?? undefined,
          closeAll: move.closeAll,
          specialActionId: move.specialActionId ?? undefined,
          interactTargetSeat: move.interactTargetSeat,
        });
        for (const ev of evs) {
          ev.moveId = move.id;
          newEvents.push(ev);
        }
        appliedMoveIds.push(move.id);
        mutated = true;
        if (engine.G?.winner) break;
      }
      const live = engine.G;
      if (live && !live.winner) {
        const expired = input.monthDeadlineAt != null &&
          input.now > input.monthDeadlineAt;
        if (expired) {
          for (let seat = 0; seat < live.players.length; seat++) {
            newEvents.push(...engine.applyOnlineTimeout(seat) as Array<Record<string, unknown>>);
            mutated = true;
            if (engine.G?.winner) break;
          }
        } else {
          const offlineSeats = input.players.filter((rp) => {
            const p = live.players[rp.seat];
            return p && !p.done && (rp.left || !rp.online) &&
              !playMoves.some((m) => m.seat === rp.seat);
          }).map((rp) => rp.seat);
          for (const seat of offlineSeats) {
            newEvents.push(...engine.cpuDriveOnline(seat) as Array<Record<string, unknown>>);
            mutated = true;
            if (engine.G?.winner) break;
          }
        }
      }
      if (engine.G && !engine.G.winner &&
          engine.G.players.every((p) => p.done)) {
        engine.G.pendingSettle = true;
        engine.settleMonth();
        mutated = true;
      }
    } else if (g.pendingSettle && g.settledForMonth !== g.month) {
      engine.settleMonth();
      mutated = true;
    }

    const afterPlay = engine.G;
    if (afterPlay && !afterPlay.winner &&
        input.battleExpiresAt - input.now <= 10_000 &&
        !afterPlay.finalSettled) {
      if (afterPlay.settledForMonth !== afterPlay.month) engine.settleMonth();
      const sorted = [...(engine.G?.players ?? [])]
        .sort((a, b) => engine.netWorth(b) - engine.netWorth(a));
      if (engine.G) {
        engine.G.winner = sorted[0] ?? null;
        engine.G.timeoutFinal = true;
        engine.G.finalSettled = true;
        engine.G.pendingSettle = false;
        mutated = true;
      }
    }

    /* Winner from any path above (a queued move, timeout/CPU
       drive, settlement, or the final force-settle): stop
       executing and terminalize whatever accepted moves remain. */
    if (engine.G?.winner) terminalizeRemaining();

    if (engine.G && newEvents.length) stampEvents(engine.G, newEvents, input.now);
    const battle = snapshot(engine);
    if (!battle) return null;
    return { battle, appliedMoveIds, gameEndedMoveIds, changed: mutated };
  });
}

export async function advanceServerMonth(input: {
  battle: Battle;
  settings: { goal: number; etfRate: number; margin: boolean };
}): Promise<Battle | null> {
  return withSim(async () => {
    const engine = await loadGame();
    engine.G = restoreEngineBattle(engine, input.battle, input.settings);
    const g = engine.G;
    if (!g || g.winner) return snapshot(engine);
    if (g.settledForMonth !== g.month) return null;
    if (engine.interactPending()) return null;
    g.month += 1;
    engine.startMonth();
    if (engine.G) precomputeGuruIntel(engine.G);
    return snapshot(engine);
  });
}
