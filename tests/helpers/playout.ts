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
  shelfSlotsOf,
  viewFor,
  type GameState,
} from '../../src/game';
import { cookableDishes } from '../../src/game/helpers';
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
    // 定番棚か秘伝に置く前の処理で、ほかのカードの選択が入っている間
    ...s.tasks.flatMap((t) => (t.type === 'shelve' || t.type === 'enter_secret' ? [t.card] : [])),
    ...s.players.flatMap((pl) => [
      ...pl.hand,
      ...pl.rejected,
      ...pl.secrets.map((x) => x.card),
      ...pl.specialties.map((x) => x.card),
    ]),
  ];
  const customers = [
    ...s.customerRow,
    ...s.customerDeck,
    ...s.customerDiscard,
    ...s.tomorrow,
    ...s.players.flatMap((pl) => pl.front.map((c) => c.order)),
    // 「引き札」で見ている間の客
    ...s.tasks.flatMap((t) => (t.type === 'peek' || t.type === 'put_back' ? t.cards : [])),
    ...s.tasks.flatMap((t) => (t.type === 'put_back' ? t.ordered : [])),
  ];
  const counts = DISH_KEYS.map((dish) => customers.filter((c) => c === dish).length);
  const placedBy = Object.values(s.placed).flat();
  const { rules } = s.data;
  const problems = [
    cards.sort().join() !== SORTED_CARDS && 'カード44枚の所在',
    counts.join() !== CUSTOMER_TOTAL && '客カード48枚の所在',
    // 廃れる処理は、定番を置いたあとの選択待ちを挟む。
    s.shelf.length > shelfSlotsOf(s) + 1 && '定番棚の枠数',
    s.reservations.some((r) => !s.customerRow.includes(r.order)) && '予約の札の客がいない',
    Object.values(s.piles).some((n) => n < 0) && '溜まりが負',
    ...s.players.flatMap((pl, seat) => [
      pl.coins < 0 && '金が負',
      Object.values(pl.goods).some((n) => n < 0) && '品物が負',
      Object.values(pl.dishes).some((n) => n < 0) && '料理が負',
      pl.unplaced + placedBy.filter((x) => x === seat).length + Number(pl.kitchenUsed) !==
        pl.workers && '奉公人の数',
      pl.workers + pl.joining > rules.maxWorkers && '雇った人数',
      pl.seats > rules.maxSeats && '席の上限',
      pl.stoves > rules.maxStoves && 'かまどの上限',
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

/** カードの使われ方。秘伝・名物・定番のどれとして効いたか。 */
export type Seen = Set<string>;

const recordUses = (seen: Seen, s: GameState): void => {
  for (const { card } of s.shelf) {
    // ずっと効く定番は、棚にあることで数える。
    if (s.data.cards[card].staple.timing === 'always') seen.add(`staple:${card}`);
  }
  for (const e of s.events) {
    if (e.type !== 'card_used') continue;
    const { card, via } = e.source;
    if (via === 'staple') seen.add(`staple:${card}`);
    if (via === 'staple_steal') seen.add('staple:nusumigui');
    const own = via === 'own' ? card : via === 'steal' ? 'nusumigui' : null;
    if (own === null) continue;
    const isSpecialty = s.players[e.seat]?.specialties.some((x) => x.card === own);
    seen.add(`${isSpecialty ? 'specialty' : 'secret'}:${own}`);
  }
};

export const allUses = CARD_KEYS.flatMap((card) => [
  `secret:${card}`,
  `specialty:${card}`,
  `staple:${card}`,
]).sort();

/**
 * 一様な乱択では、3皿以上出す、常連を5種類集めるなどの条件にほとんど届かない。
 * 奇数のシードでは、「終える」を避け、かまどを増やして料理を出す手に寄せる。
 */
const eager = (state: GameState, moves: string[]): string[] => {
  const me = state.players[state.pending?.player ?? 0];
  const canCook = me !== undefined && cookableDishes(state.data, me).length > 1;
  const useful = moves.filter((id) => !id.endsWith(':done') && (canCook || id !== 'place:kitchen'));
  const builds = useful.filter((id) =>
    /^place:(carpenter:stove|plasterer:stove|kitchen|master)|^serve:/.test(id),
  );
  return builds.length > 0
    ? [...builds, ...builds, ...builds, ...useful.filter((id) => !id.startsWith('serve:'))]
    : useful;
};

/** 1局を最後まで打つ。異常があれば、シードと手の列を添えて落ちる。 */
export const checkPlayout = (players: PlayerCount, seed: number, seen: Seen): void => {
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
      const candidates =
        seed % 2 === 1
          ? eager(
              state,
              options.map((o) => o.id),
            )
          : options.map((o) => o.id);
      const move = candidates[randomInt(rng, candidates.length)] ?? '';
      moves.push(move);
      // 凍結した state に書き込むと例外になるので、引数を変えないことを確かめられる。
      freeze(state);
      if (moves.length % 40 === 0) {
        // 選ばなかったものも含めて、出した選択肢はすべて適用できる。
        for (const option of options) checkInvariants(applyMove(state, option.id));
      }
      state = applyMove(state, move);
      checkInvariants(state);
      recordUses(seen, state);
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
