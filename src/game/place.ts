// 奉公人を置ける条件と、置くときに組み込んで使うカード(6章、Q-027・Q-030・Q-041)
import type { SpaceKey } from '../data';
import { amountOf, cookableDishes, playerAt } from './helpers';
import { combinationsOf, findEffect, isChosen, sourceCoins, sourcesAt } from './sources';
import { capacityOf, effectiveSeats, spaceCoins } from './town';
import type { GameState, PlayerState, Source } from './types';

/** 上限まで増やしていない設備 */
export const buildable = (state: GameState, player: PlayerState): ('seat' | 'stove')[] => {
  const { maxSeats, maxStoves } = state.data.rules;
  const result: ('seat' | 'stove')[] = [];
  if (player.seats < maxSeats) result.push('seat');
  if (player.stoves < maxStoves) result.push('stove');
  return result;
};

/** 他の席の縄張りの札 */
export const claimOn = (state: GameState, seat: number, space: SpaceKey) =>
  state.claims.find((claim) => claim.space === space && claim.seat !== seat);

/** 「相乗り」で、そのマスへ最初に置いた席に払う金。自分なら払わない(Q-030)。 */
export const shareCoins = (
  state: GameState,
  seat: number,
  space: SpaceKey,
  source: Source,
): number => {
  if (space === 'kitchen' || source.via !== 'staple' || state.placed[space][0] === seat) return 0;
  return state.data.cards[source.card].staple.cost.reduce(
    (n, c) =>
      n + (c.type === 'coins' && c.to === 'first_placer' ? amountOf(state.data, c.amount) : 0),
    0,
  );
};

/** マスの費用。払わないカードを使うときは0。 */
export const costWith = (state: GameState, space: SpaceKey, sources: readonly Source[]): number =>
  sources.some((x) => findEffect(state, x, 'change_space_cost')?.change.op === 'waive')
    ? 0
    : spaceCoins(state, space);

const totalCoins = (
  state: GameState,
  seat: number,
  space: SpaceKey,
  sources: readonly Source[],
): number =>
  costWith(state, space, sources) +
  (claimOn(state, seat, space)?.toll ?? 0) +
  sources.reduce((n, x) => n + sourceCoins(state, x) + shareCoins(state, seat, space, x), 0);

/** 費用や得る数を変えるために、使ってもよいカード */
const discounts = (state: GameState, seat: number, space: SpaceKey): Source[] => {
  const timing = space === 'peddler' ? 'peddler' : 'build_or_hire';
  return sourcesAt(state, seat, timing).filter(
    (x) => isChosen(state, x) && findEffect(state, x, 'change_space_cost')?.spaces.includes(space),
  );
};

export type PlaceCheck =
  | { ok: true; ways: Source[][] }
  | {
      ok: false;
      reason: 'closed' | 'used' | 'occupied' | 'coins' | 'full' | 'seats' | 'max' | 'hand' | 'dish';
      coins: number;
    };

/** そのマスへの置き方(組み込むカードの組)の一覧。置けないときは、その理由。 */
export const checkPlace = (
  state: GameState,
  seat: number,
  space: SpaceKey,
  budget: number = playerAt(state, seat).coins,
): PlaceCheck => {
  const def = state.data.spaces[space];
  const player = playerAt(state, seat);
  const no = (reason: Extract<PlaceCheck, { ok: false }>['reason'], coins = 0): PlaceCheck => ({
    ok: false,
    reason,
    coins,
  });
  if (state.round < def.opensAtRound) return no('closed');
  if (space === 'kitchen' && player.kitchenUsed) return no('used');

  const needed: Source[] = [];
  if (space !== 'kitchen' && state.placed[space].length >= capacityOf(state, space)) {
    const shared = state.placed[space].some((x) => x !== seat)
      ? sourcesAt(state, seat, 'place').find((x) => findEffect(state, x, 'allow_occupied_space'))
      : undefined;
    if (!shared) return no('occupied');
    needed.push(shared);
  }

  const hired = player.workers + player.joining;
  for (const block of def.blocks) {
    if (block.type === 'seats_and_stoves_full' && buildable(state, player).length === 0) {
      return no('full');
    }
    if (block.type === 'hired_at_max' && hired >= state.data.rules.maxWorkers) return no('max');
    if (block.type === 'hand_empty' && player.hand.length === 0) return no('hand');
    if (block.type === 'no_cookable_dish' && cookableDishes(state.data, player).length === 0) {
      return no('dish');
    }
    if (block.type === 'hired_at_least_seats' && hired >= effectiveSeats(state, player, 'hire')) {
      const attic = sourcesAt(state, seat, 'place').find((x) =>
        findEffect(state, x, 'ignore_hire_seat_limit'),
      );
      if (!attic) return no('seats');
      needed.push(attic);
    }
  }

  const all = [...needed, ...(def.cost.length > 0 ? discounts(state, seat, space) : [])].sort(
    (a, b) => state.data.cards[a.card].no - state.data.cards[b.card].no,
  );
  const ways = combinationsOf(all).filter((set) => needed.every((x) => set.includes(x)));
  const payable = ways.filter((set) => totalCoins(state, seat, space, set) <= budget);
  if (payable.length > 0) return { ok: true, ways: payable };
  if (ways.length === 0) return no('occupied');
  return no('coins', Math.min(...ways.map((set) => totalCoins(state, seat, space, set))));
};

export const placeWays = (
  state: GameState,
  seat: number,
  space: SpaceKey,
  budget?: number,
): Source[][] => {
  const check = checkPlace(state, seat, space, budget);
  return check.ok ? check.ways : [];
};

/** 奉公人を置かずに、マスの効果を解決するときのやり方(段取り、夜なべ) */
export const resolveWays = (
  state: GameState,
  seat: number,
  space: SpaceKey,
  budget: number,
): Source[][] => {
  const { cost } = state.data.spaces[space];
  return combinationsOf(cost.length > 0 ? discounts(state, seat, space) : []).filter(
    (set) =>
      costWith(state, space, set) + set.reduce((n, x) => n + sourceCoins(state, x), 0) <= budget,
  );
};
