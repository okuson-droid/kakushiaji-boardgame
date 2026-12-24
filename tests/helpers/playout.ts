// 乱択のプレイアウトで確かめる性質
import { expect } from 'vitest';
import { CARD_KEYS, DISH_KEYS, type PlayerCount } from '../../src/data';
import {
  applyMove,
  createGame,
  finalScores,
  getOptions,
  isGameOver,
  replay,
  scoreBreakdown,
  viewFor,
  type GameState,
} from '../../src/game';
import { createRng, randomInt } from '../../src/game/rng';
import { testData } from './state';

const MAX_MOVES = 5000;
const SORTED_CARDS = [...CARD_KEYS].sort().join();
const CUSTOMER_TOTAL = DISH_KEYS.map((dish) => testData.dishes[dish].customerCards).join();

const checkInvariants = (s: GameState): void => {
  const cards = [
    ...s.undealt,
    ...s.retired,
    ...s.shelf.map((x) => x.card),
    ...s.players.flatMap((pl) => [
      ...pl.hand,
      ...pl.rejected,
      ...pl.secrets.map((x) => x.card),
      ...pl.specialties.map((x) => x.card),
    ]),
  ];
  const customers = [...s.customerRow, ...s.customerDeck, ...s.customerDiscard];
  const counts = DISH_KEYS.map((dish) => customers.filter((c) => c === dish).length);
  const placedBy = Object.values(s.placed).flat();
  const { rules } = s.data;
  const problems = [
    cards.sort().join() !== SORTED_CARDS && 'カード44枚の所在',
    counts.join() !== CUSTOMER_TOTAL && '客カード48枚の所在',
    s.shelf.length > s.shelfSlots && '定番棚の枠数',
    Object.values(s.piles).some((n) => n < 0) && '溜まりが負',
    ...s.players.flatMap((pl, seat) => [
      pl.coins < 0 && '金が負',
      Object.values(pl.goods).some((n) => n < 0) && '品物が負',
      Object.values(pl.dishes).some((n) => n < 0) && '料理が負',
      pl.unplaced + placedBy.filter((x) => x === seat).length + Number(pl.kitchenUsed) !==
        pl.workers && '奉公人の数',
      pl.workers + pl.joining > Math.min(pl.seats, rules.maxWorkers) && '雇った人数',
      pl.seats > rules.maxSeats && '席の上限',
      pl.stoves > rules.maxStoves && 'かまどの上限',
      pl.served > pl.seats && '迎えた客の数',
      pl.secrets.length > rules.maxSecrets && '秘伝の枚数',
      pl.specialties.length > rules.maxSpecialties && '名物の枚数',
    ]),
  ].filter(Boolean);
  if (problems.length > 0) throw new Error(problems.join('、'));
};

/** 他の席の非公開のカードが、席ごとの局面に含まれない。 */
const checkSecrecy = (s: GameState): void => {
  for (let seat = -1; seat < s.playerCount; seat += 1) {
    const { data: _data, ...view } = viewFor(s, seat);
    const json = JSON.stringify(view);
    const hidden = [
      ...s.undealt,
      ...s.players.flatMap((pl, i) => (i === seat ? [] : [...pl.hand, ...pl.rejected])),
    ];
    for (const card of hidden) {
      if (new RegExp(`[":]${card}[":]`).test(json)) throw new Error(`席${seat}に見える: ${card}`);
    }
  }
};

const freeze = (value: unknown): void => {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return;
  Object.freeze(value);
  Object.values(value).forEach(freeze);
};

/** 1局を最後まで打つ。異常があれば、シードと手の列を添えて落ちる。 */
export const checkPlayout = (players: PlayerCount, seed: number): void => {
  const rng = createRng(seed + 1_000_000);
  const moves: string[] = [];
  try {
    let state = createGame({ players }, seed, testData);
    checkInvariants(state);
    while (!isGameOver(state)) {
      const options = getOptions(state);
      if (options.length < 2) throw new Error('選択待ちの候補が2つ未満');
      if (new Set(options.map((o) => o.id)).size !== options.length) {
        throw new Error('選択肢 ID の重複');
      }
      if (moves.length >= MAX_MOVES) throw new Error('終局しない');
      const move = options[randomInt(rng, options.length)]?.id ?? '';
      moves.push(move);
      // 凍結した state に書き込むと例外になるので、引数を変えないことを確かめられる。
      freeze(state);
      state = applyMove(state, move);
      checkInvariants(state);
      if (moves.length % 25 === 0) {
        checkSecrecy(state);
        state = JSON.parse(JSON.stringify(state)) as GameState;
      }
    }
    expect(state.round).toBe(12);
    expect(getOptions(state)).toEqual([]);
    state.players.forEach((_, seat) => {
      const { total, ...parts } = scoreBreakdown(state, seat);
      expect(Object.values(parts).reduce((a, b) => a + b, 0)).toBe(total);
      expect(finalScores(state)[seat]).toBe(total);
    });
    // 途中で JSON にして読み戻した対局が、通しの再現と一致する。
    expect(replay({ players }, seed, moves, testData)).toEqual(state);
  } catch (error) {
    throw new Error(`${players}人 シード${seed}: ${String(error)}\n手の列: ${moves.join(' ')}`);
  }
};
