// 定番棚にある間ずっと効く定番(9.3)を反映した、町の決まりの値。
// 局面に写しを持たず、読むたびに定番棚から求める。
import type { Effect, EffectType, SpaceKey } from '../data';
import { amountOf } from './helpers';
import type { GameState, PlayerState } from './types';

type Shelf = Pick<GameState, 'data' | 'shelf'>;
type EffectOf<T extends EffectType> = Extract<Effect, { type: T }>;

const activeEffects = <T extends EffectType>({ data, shelf }: Shelf, type: T): EffectOf<T>[] =>
  shelf.flatMap(({ card }) => {
    const { timing, effects } = data.cards[card].staple;
    if (timing !== 'always') return [];
    return effects.filter((effect): effect is EffectOf<T> => effect.type === type);
  });

const sum = (numbers: number[]): number => numbers.reduce((a, b) => a + b, 0);

/** 定番棚の枠数(「老舗」の分を含む) */
export const shelfSlotsOf = (s: Shelf & Pick<GameState, 'shelfSlots'>): number =>
  s.shelfSlots + sum(activeEffects(s, 'add_shelf_slots').map((e) => e.amount));

/** 条件で使う席の数。serve: 客を迎える、hire: 奉公人を雇う */
export const effectiveSeats = (
  s: Shelf,
  player: Pick<PlayerState, 'seats'>,
  purpose: 'serve' | 'hire',
): number =>
  player.seats +
  sum(activeEffects(s, 'add_effective_seats').map((e) => (e.purpose === purpose ? e.amount : 0)));

/** マスの費用の金(縄張りや相乗りの支払いを含まない) */
export const spaceCoins = (s: Shelf, space: SpaceKey): number => {
  const base = sum(
    s.data.spaces[space].cost.map((c) => (c.type === 'coins' ? amountOf(s.data, c.amount) : 0)),
  );
  const cut = activeEffects(s, 'change_space_cost').map((e) =>
    e.change.op === 'subtract' && e.spaces.includes(space) ? e.change.amount : 0,
  );
  return Math.max(0, base - sum(cut));
};

/** 普通に置ける人数。「何人でも」は Infinity。 */
export const capacityOf = (s: Shelf, space: SpaceKey): number => {
  if (s.data.spaces[space].capacity !== 'one') return Infinity;
  const changed = activeEffects(s, 'set_space_capacity').filter((e) => e.space === space);
  return Math.max(1, ...changed.map((e) => e.workers));
};

export const extraRefill = (s: Shelf, space: SpaceKey): number =>
  sum(activeEffects(s, 'add_market_refill').map((e) => (e.space === space ? e.amount : 0)));

export const extraCustomers = (s: Shelf): number =>
  sum(activeEffects(s, 'add_customer_refill').map((e) => e.amount));

export const tomorrowCount = (s: Shelf): number =>
  sum(activeEffects(s, 'reveal_tomorrow_customers').map((e) => e.amount));

export const extraFlavor = (s: Shelf): number =>
  sum(activeEffects(s, 'add_initial_flavor').map((e) => e.amount));

export const keepsCustomerRow = (s: Shelf): boolean =>
  activeEffects(s, 'keep_customer_row').length > 0;

export const passesStartPlayer = (s: Shelf): boolean =>
  activeEffects(s, 'pass_start_player_left').length > 0;
