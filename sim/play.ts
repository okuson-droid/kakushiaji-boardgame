// 1局を打って、計測の記録を作る(指示書 sim-00 の5章と、指示書 sim-00b の5章)
import { DISH_KEYS, SPACE_KEYS, type DishKey, type SpaceKey } from '../src/data';
import {
  applyMove,
  createGame,
  getOptions,
  isGameOver,
  scoreBreakdown,
  type GameState,
  type ScoreBreakdown,
} from '../src/game';
import { cardAgent, greedyAgent, randomAgent } from './agents';
import { applySetup } from './card-setup';
import { cardObserver, type CardRecord } from './cards';
import { WEIGHTS, WEIGHTS_V2 } from './evaluate';
import type { AgentSpec, Batch } from './experiments';
import { createRandom } from './rng';
import { BUILDERS, variantData } from './variants';

const MAX_CHOICES = 5000;

export type SeatRecord = ScoreBreakdown & {
  /** 第1ラウンドの手番順(0 が1番手) */
  order: number;
  /** 評判の内訳 */
  reputationServe: number;
  reputationMeal: number;
  reputationFestival: number;
};
/** ラウンドの中の手番順ごとの記録(sim-00b) */
export type PositionRecord = {
  /** 客から得た金と評判(仕出しを含む) */
  coins: number;
  reputation: number;
  /** 何番目に調理したか。1から数え、調理しなければ0 */
  cooked: number;
} & Record<(typeof BUILDERS)[number], number>;

/** cooks は、そのラウンドに調理した順の記録 */
export type RoundRecord = {
  choices: number;
  options: number;
  added: number;
  served: number;
  /** ラウンド終了時の、全席の合計 */
  capacity: number;
  seats: number;
  stoves: number;
  workers: number;
  coins: number;
  unpaidMeals: number;
  cooks: { dishes: number; coins: number; reputation: number }[];
  /** スタートプレイヤーの席 */
  start: number;
  positions: PositionRecord[];
  /** 一番鶏に置いた席の手番順(0から)と、ラウンド全体で何番目の配置か(1から) */
  rooster: { position: number; nth: number }[];
};
export type GameRecord = {
  experiment: string;
  focus: number | null;
  seed: number;
  /** 異常があったときだけ、内容と手の列 */
  anomaly: { reason: string; moves: string[] } | null;
  choices: number;
  turns: number;
  seats: SeatRecord[];
  rounds: RoundRecord[];
  servedDishes: Record<DishKey, number>;
  lostCustomers: Record<DishKey, number>;
  discardedFish: number;
  discardedDishes: number;
  /** 節ごとの、マスの使用回数 */
  spaces: Record<SpaceKey, number>[];
  /** 節ごとの、奉公人を置いた回数と、そのとき開いている「1人まで」のマス(師匠の家を除く)がすべて埋まっていた回数 */
  placements: number[];
  allFull: number[];
  startChanges: number;
  /** カードありの対局だけ */
  cards?: CardRecord;
};

const zero = <K extends string>(keys: readonly K[]) =>
  Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
const at = <T>(items: T[], i: number): T => {
  const item = items[i];
  if (item === undefined) throw new Error(`範囲外: ${i}`);
  return item;
};

const agentOf = (spec: AgentSpec) => {
  switch (spec.type) {
    case 'random':
      return randomAgent;
    case 'greedy':
      return greedyAgent({ ...WEIGHTS, turnOrder: spec.turnOrder ?? WEIGHTS.turnOrder });
    case 'greedy2': {
      const beforeCookingPerRival = spec.haste ?? WEIGHTS_V2.beforeCookingPerRival;
      const { turnOrder, risk: startRisk = 0 } = spec;
      return greedyAgent({ ...WEIGHTS_V2, turnOrder, beforeCookingPerRival, startRisk }, 2);
    }
    case 'greedy3':
      return cardAgent(spec.weights, spec.rule);
  }
};

export const playGame = (batch: Batch, index: number): GameRecord => {
  const { players, experiment, focus } = batch;
  const seed = batch.seed + index;
  const agents = batch.agents.map(agentOf);
  const randoms = agents.map((_, seat) => createRandom(seed * 8 + seat + 1));
  let state = createGame(
    batch.cards ? { players } : { players, fixed: { staples: [], hands: agents.map(() => []) } },
    batch.gameSeed ?? seed,
    variantData(batch.variant, batch.relax),
  );
  // カードを置く席は、局ごとに替える(指示書 sim-01 の S1-D)。
  const placedSeat = index % players;
  const { setup } = batch;
  if (setup) state = applySetup(state, setup, placedSeat);
  const cards = batch.cards
    ? cardObserver(state, setup ? { setup, seat: placedSeat } : undefined)
    : null;
  const { rules, spaces: spaceDefs, dishes } = state.data;
  // 師匠の家は、カードなしでは誰も置けないので、「すべて埋まっていた」の判定から除く。
  const singles = SPACE_KEYS.filter(
    (key) => key !== 'kitchen' && key !== 'master' && spaceDefs[key].capacity === 'one',
  );
  const seasonOf = (round: number) => rules.seasons.findIndex((s) => round <= s.lastRound);

  const moves: string[] = [];
  const firstStart = state.startPlayer;
  const reputation = agents.map(() => ({ serve: 0, meal: 0, festival: 0 }));
  const record: GameRecord = {
    experiment,
    focus,
    seed,
    anomaly: null,
    choices: 0,
    turns: 0,
    seats: [],
    rounds: [],
    servedDishes: zero(DISH_KEYS),
    lostCustomers: zero(DISH_KEYS),
    discardedFish: 0,
    discardedDishes: 0,
    spaces: rules.seasons.map(() => zero(SPACE_KEYS)),
    placements: rules.seasons.map(() => 0),
    allFull: rules.seasons.map(() => 0),
    startChanges: 0,
    ...(cards ? { cards: cards.record } : {}),
  };

  const closeRound = (s: GameState) => {
    const round = at(record.rounds, record.rounds.length - 1);
    for (const p of s.players) {
      round.capacity += Math.min(p.seats, p.stoves);
      round.seats += p.seats;
      round.stoves += p.stoves;
      round.coins += p.coins;
    }
  };
  const observe = (s: GameState) => {
    for (const e of s.events) {
      if (e.type === 'round_started') {
        if (record.rounds.length > 0) closeRound(s);
        record.rounds.push({
          ...{ choices: 0, options: 0, added: 0, served: 0, capacity: 0, seats: 0, stoves: 0 },
          ...{ workers: 0, coins: 0, unpaidMeals: 0, cooks: [] },
          start: s.startPlayer,
          positions: agents.map(() => ({
            ...{ coins: 0, reputation: 0, cooked: 0, carpenter: 0, plasterer: 0, agency: 0 },
          })),
          rooster: [],
        });
        continue;
      }
      if (record.rounds.length === 0) continue;
      const round = at(record.rounds, record.rounds.length - 1);
      const season = seasonOf(record.rounds.length);
      const positionOf = (seat: number) => (seat - round.start + players) % players;
      switch (e.type) {
        case 'customers_added':
          round.added += e.orders.length;
          break;
        case 'customers_discarded':
          for (const order of e.orders) record.lostCustomers[order] += 1;
          break;
        case 'worker_placed':
          record.turns += 1;
          // 全員が全員分を置くので、置いた回数が奉公人の数になる。
          round.workers += 1;
          at(record.spaces, season)[e.space] += 1;
          if (e.space === 'kitchen') {
            round.cooks.push({ dishes: 0, coins: 0, reputation: 0 });
            at(round.positions, positionOf(e.seat)).cooked = round.cooks.length;
          } else if (e.space === 'rooster') {
            round.rooster.push({ position: positionOf(e.seat), nth: round.workers });
          }
          for (const key of BUILDERS) {
            if (e.space === key) at(round.positions, positionOf(e.seat))[key] += 1;
          }
          break;
        case 'coins_changed':
          if (e.reason === 'serve') at(round.positions, positionOf(e.seat)).coins += e.delta;
          break;
        case 'customer_served':
          round.served += 1;
          record.servedDishes[e.dish] += 1;
          if (e.at === 'kitchen') {
            const cook = at(round.cooks, round.cooks.length - 1);
            cook.dishes += 1;
            cook.coins += dishes[e.dish].coins;
            cook.reputation += dishes[e.dish].reputation;
          }
          break;
        case 'reputation_changed':
          if (e.reason === 'serve' || e.reason === 'meal' || e.reason === 'festival') {
            at(reputation, e.seat)[e.reason] += e.delta;
          }
          if (e.reason === 'serve') at(round.positions, positionOf(e.seat)).reputation += e.delta;
          break;
        case 'meal_unpaid':
          round.unpaidMeals += e.count;
          break;
        case 'dishes_discarded':
          record.discardedDishes += e.dishes.length;
          break;
        case 'fish_discarded':
          record.discardedFish += e.count;
          break;
        case 'start_player_changed':
          record.startChanges += 1;
          break;
        case 'game_ended':
          closeRound(s);
          break;
      }
    }
  };

  observe(state);
  try {
    while (!isGameOver(state)) {
      const { pending } = state;
      if (!pending) throw new Error('選択待ちがない');
      const options = getOptions(state);
      // 準備の選択(手札を除く)は、ラウンドの記録に数えない。
      const round = record.rounds[state.round - 1];
      if (round) {
        round.choices += 1;
        round.options += options.length;
      }
      if (pending.kind === 'place') {
        const season = seasonOf(state.round);
        record.placements[season] = at(record.placements, season) + 1;
        const { placed } = state;
        const full = singles.every(
          (key) =>
            state.round < spaceDefs[key].opensAtRound ||
            (key !== 'kitchen' && placed[key].length > 0),
        );
        if (full) record.allFull[season] = at(record.allFull, season) + 1;
      }
      if (moves.length >= MAX_CHOICES) throw new Error('選択数が上限を超えた');
      const move = at(agents, pending.player)(state, at(randoms, pending.player));
      moves.push(move);
      state = applyMove(state, move);
      observe(state);
      cards?.observe(state);
    }
  } catch (error) {
    record.anomaly = { reason: String(error), moves };
  }
  record.choices = moves.length;
  record.seats = agents.map((_, seat) => ({
    ...scoreBreakdown(state, seat),
    order: (seat - firstStart + players) % players,
    reputationServe: at(reputation, seat).serve,
    reputationMeal: at(reputation, seat).meal,
    reputationFestival: at(reputation, seat).festival,
  }));
  return record;
};
