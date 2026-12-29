// 料理を作る・客に出すやり方と、そこに組み込んで使うカード(8章、Q-023)
import {
  DISH_KEYS,
  GOOD_KEYS,
  type Cost,
  type DishFilter,
  type DishKey,
  type Effect,
  type GoodKey,
} from '../data';
import {
  amountOf,
  cookableDishes,
  hasGoods,
  ingredientsOf,
  matchesFilter,
  playerAt,
} from './helpers';
import {
  combinationsOf,
  effectsOf,
  findEffect,
  isAutomatic,
  sourceCoins,
  sourcesAt,
} from './sources';
import { effectiveSeats } from './town';
import type { CustomerFrom, GameState, PlayerState, Source } from './types';

export type CookWay = { dish: DishKey; pay: GoodKey[]; with: Source[] };
export type Customer = { order: DishKey; from: CustomerFrom };
export type ServeWay = Customer & { dish: DishKey; with: Source[] };

/** goods から removed を1個ずつ除く。 */
const without = (goods: readonly GoodKey[], removed: readonly GoodKey[]): GoodKey[] => {
  const rest = goods.slice();
  for (const good of removed) {
    const i = rest.indexOf(good);
    if (i >= 0) rest.splice(i, 1);
  }
  return rest;
};

const sorted = (goods: readonly GoodKey[]): GoodKey[] =>
  GOOD_KEYS.flatMap((good) => goods.filter((g) => g === good));

/** 「代用」での払い方。同じ品物で多く払うだけの、損しかしない払い方は出さない。 */
const substitutions = (
  state: GameState,
  pay: readonly GoodKey[],
  effect: Extract<Effect, { type: 'substitute_food' }>,
): GoodKey[][] => {
  const foods = GOOD_KEYS.filter((good) => state.data.goods[good].isFood);
  const found = new Map<string, GoodKey[]>();
  for (const replaced of new Set(pay.filter((good) => state.data.goods[good].isFood))) {
    const others = foods.filter((good) => good !== replaced);
    let sets: GoodKey[][] = [[]];
    for (let i = 0; i < effect.payEach; i += 1) {
      sets = sets.flatMap((set) => others.map((good) => [...set, good]));
    }
    for (const set of sets) {
      const next = sorted([...without(pay, [replaced]), ...set]);
      found.set(next.join('+'), next);
    }
  }
  return [...found.values()];
};

/** 厨房で料理を1皿作るやり方。材料を払えるものだけを返す。 */
export const cookWays = (
  state: GameState,
  seat: number,
  filter: DishFilter = { by: 'any' },
  waived: readonly GoodKey[] = state.cooking?.waived ?? [],
): CookWay[] => {
  const { data } = state;
  const player = playerAt(state, seat);
  const sources = sourcesAt(state, seat, 'cook');
  const ways: CookWay[] = [];
  for (const dish of DISH_KEYS) {
    if (!matchesFilter(data, filter, dish)) continue;
    let pay = ingredientsOf(data, dish).filter((good) => !waived.includes(good));
    const auto: Source[] = [];
    for (const source of sources) {
      const effect = findEffect(state, source, 'waive_ingredient');
      if (!effect || effect.amount === 'all' || !pay.includes(effect.good)) continue;
      pay = without(pay, Array<GoodKey>(effect.amount).fill(effect.good));
      auto.push(source);
    }
    if (hasGoods(player, pay)) ways.push({ dish, pay, with: auto });
    for (const source of sources) {
      const free = findEffect(state, source, 'waive_dish_ingredients');
      if (free && matchesFilter(data, free.dish, dish))
        ways.push({ dish, pay: [], with: [source] });
      const substitute = findEffect(state, source, 'substitute_food');
      if (!substitute) continue;
      for (const goods of substitutions(state, pay, substitute)) {
        if (hasGoods(player, goods)) ways.push({ dish, pay: goods, with: [...auto, source] });
      }
    }
  }
  return ways;
};

/** 自分が迎えてよい客(8.2 の空席と料理の条件を除く)。同じ注文と場所の客は1つにまとめる。 */
export const customersFor = (state: GameState, seat: number): Customer[] => {
  const { front } = playerAt(state, seat);
  return DISH_KEYS.flatMap((order): Customer[] => {
    const found: Customer[] = [];
    const tagged = state.reservations.filter((r) => r.order === order);
    if (state.customerRow.filter((x) => x === order).length > tagged.length) {
      found.push({ order, from: 'row' });
    }
    if (tagged.some((r) => r.seat === seat)) found.push({ order, from: 'reserved' });
    if (front.some((x) => x.order === order)) found.push({ order, from: 'own' });
    return found;
  });
};

const holds = (player: PlayerState, dish: DishKey) => player.dishes[dish] > 0;

/** 空席と関係なく、注文どおりの料理を出せる組(仕出し、屋台) */
export const plainServes = (
  state: GameState,
  seat: number,
  only: DishKey | null = null,
): ServeWay[] =>
  customersFor(state, seat)
    .filter(({ order }) => holds(playerAt(state, seat), order) && (only ?? order) === order)
    .map((customer) => ({ ...customer, dish: customer.order, with: [] }));

/** 材料を払って作り、すぐ出せる料理(屋台) */
export const servableCooks = (state: GameState, seat: number, filter: DishFilter): DishKey[] => {
  const orders = customersFor(state, seat).map((c) => c.order);
  return cookableDishes(state.data, playerAt(state, seat), filter).filter((dish) =>
    orders.includes(dish),
  );
};

export const hasServableCook = (state: GameState, seat: number, filter: DishFilter): boolean =>
  servableCooks(state, seat, filter).length > 0;

type PriceEffect = Extract<Effect, { type: 'add_price' }>;

/** 代金を増やす効果と、そのために払う品物(炙り) */
export const priceOf = (
  state: GameState,
  source: Source,
): { effect: PriceEffect; cost: Cost[] } | null => {
  const cost = source.via === 'staple' ? state.data.cards[source.card].staple.cost : [];
  for (const effect of effectsOf(state, source)) {
    if (effect.type === 'add_price') return { effect, cost };
    if (effect.type !== 'optional') continue;
    const inner = effect.effects.find((e): e is PriceEffect => e.type === 'add_price');
    if (inner) return { effect: inner, cost: [...cost, ...effect.cost] };
  }
  return null;
};

const canPayGoods = (state: GameState, player: PlayerState, costs: readonly Cost[]): boolean =>
  costs.every((c) => c.type === 'coins' || player.goods[c.good] >= amountOf(state.data, c.amount));

/** 空席の条件を無視し、数にも数えない客か(立ち食いの秘伝を使ったあと) */
const isStanding = (state: GameState, order: DishKey): boolean =>
  state.cooking?.standing.some((filter) => matchesFilter(state.data, filter, order)) ?? false;

/** 厨房で客に出すやり方(8.2 と、出すときのカード) */
export const serveWays = (state: GameState, seat: number): ServeWay[] => {
  const { data } = state;
  const player = playerAt(state, seat);
  const free = player.served < effectiveSeats(state, player, 'serve');
  const sources = sourcesAt(state, seat, 'serve');
  const seating = sources.flatMap((source) => {
    const effect = findEffect(state, source, 'ignore_seats');
    return effect && effect.customers !== 'all' ? [{ source, effect }] : [];
  });
  const swaps = sources.flatMap((source) => {
    const effect = findEffect(state, source, 'allow_other_dish');
    return effect ? [{ source, effect }] : [];
  });
  const prices = sources.flatMap((source) => {
    const price = priceOf(state, source);
    return price && canPayGoods(state, player, price.cost) ? [{ source, ...price }] : [];
  });

  const ways: ServeWay[] = [];
  for (const customer of customersFor(state, seat)) {
    const { order } = customer;
    // 席の扱い: 空席を使う、空席がないときに迎える(相席)、数えずに迎える(立ち食い)
    const seats: Source[][] = free || isStanding(state, order) ? [[]] : [];
    if (!isStanding(state, order)) {
      for (const { source, effect } of seating) {
        if (!matchesFilter(data, effect.order, order)) continue;
        if (!free || !effect.countsAsServed) seats.push([source]);
      }
    }
    if (seats.length === 0) continue;
    for (const dish of DISH_KEYS) {
      if (!holds(player, dish)) continue;
      const exact: { with: Source[]; priced: boolean }[] =
        dish === order
          ? [{ with: [], priced: true }]
          : swaps.map(({ source, effect }) => ({
              with: [source],
              priced: effect.priceChangesApply,
            }));
      for (const { with: swap, priced } of exact) {
        const usable = priced
          ? prices.filter(({ effect }) => matchesFilter(data, effect.dish, dish))
          : [];
        const auto = usable.map((x) => x.source).filter((x) => isAutomatic(state, x));
        const chosen = usable.map((x) => x.source).filter((x) => !isAutomatic(state, x));
        for (const seatWay of seats) {
          for (const extra of combinationsOf([...swap, ...seatWay, ...chosen])) {
            const required = [...swap, ...seatWay];
            if (!required.every((x) => extra.includes(x))) continue;
            const coins = extra.reduce((n, x) => n + sourceCoins(state, x), 0);
            if (coins > player.coins) continue;
            const used = [...extra, ...auto].sort(
              (a, b) => data.cards[a.card].no - data.cards[b.card].no,
            );
            ways.push({ ...customer, dish, with: used });
          }
        }
      }
    }
  }
  return ways.sort((a, b) => DISH_KEYS.indexOf(a.dish) - DISH_KEYS.indexOf(b.dish));
};
