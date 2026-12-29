// 単独の選択肢で使うカードの対象。空の配列は、使っても何も起こらず使えないことを表す(Q-034・Q-040)。
import { DISH_KEYS, GOOD_KEYS, MARKET_KEYS, SPACE_KEYS, type GoodKey, type Timing } from '../data';
import { matchesFilter, playerAt } from './helpers';
import { cookWays, customersFor, plainServes, servableCooks, type CookWay } from './kitchen';
import { placeWays, resolveWays } from './place';
import {
  effectsOf,
  flavorTargets,
  isAutomatic,
  isChosen,
  retireTargets,
  sourceCoins,
  sourcesAt,
  suffix,
} from './sources';
import type { GameState, Option, Source, Target, WindowContext } from './types';

/** 出せる客のいる小皿などが、空席と関係なくあるか(立ち食いの秘伝) */
const canStand = (state: GameState, seat: number, source: Source): boolean => {
  const effect = effectsOf(state, source).find((e) => e.type === 'ignore_seats');
  if (effect?.type !== 'ignore_seats') return false;
  const player = playerAt(state, seat);
  const swap = sourcesAt(state, seat, 'serve').some(
    (x) =>
      x.id !== source.id &&
      effectsOf(state, x).some((e) => e.type === 'allow_other_dish') &&
      oneSteal(state, player.coins, [source, x]),
  );
  return customersFor(state, seat).some(
    ({ order }) =>
      matchesFilter(state.data, effect.order, order) &&
      DISH_KEYS.some((dish) => player.dishes[dish] > 0 && (dish === order || swap)),
  );
};

/** 節季の残りの人数分 */
const mealsLeft = (state: GameState, seat: number): number => {
  const task = state.tasks.find((t) => t.type === 'meal' && t.seat === seat);
  return task?.type === 'meal' ? task.remaining : 0;
};

/** カードを使うときの対象の一覧。対象を選ばないカードは [null]。 */
export const targetsOf = (
  state: GameState,
  seat: number,
  source: Source,
  context: WindowContext,
): (Target | null)[] => {
  const player = playerAt(state, seat);
  const budget = player.coins - sourceCoins(state, source);
  const when = (condition: boolean): null[] => (condition ? [null] : []);
  /** このカードと合わせて使えるか */
  const joins = (others: readonly Source[]) => oneSteal(state, player.coins, [source, ...others]);
  const effects = effectsOf(state, source);
  const [effect] = effects;
  if (!effect) return [];
  switch (effect.type) {
    case 'gain_goods':
    case 'gain_coins':
    case 'gain_reputation':
    case 'gain_coins_per_served':
      return [null];
    case 'exchange_goods':
      return when(GOOD_KEYS.some((good) => player.goods[good] > 0));
    case 'take_from_other_market':
      return MARKET_KEYS.filter((market) => market !== context.market).flatMap((market) => {
        const most = Math.min(effect.max, state.piles[market]);
        const counts = Array.from({ length: Math.max(0, most - effect.min + 1) }, (_, i) => i);
        return counts.map((i): Target => ({ type: 'market', market, count: effect.min + i }));
      });
    case 'resolve_space':
      return effect.spaces.flatMap((space) =>
        resolveWays(state, seat, space, budget)
          .filter(joins)
          .map((ways): Target => ({
            type: 'space',
            space,
            with: ways,
          })),
      );
    case 'place_worker_on_market':
      if (player.unplaced === 0) return [];
      return MARKET_KEYS.flatMap((space) =>
        placeWays(state, seat, space, budget)
          .filter(joins)
          .map((ways): Target => ({
            type: 'space',
            space,
            with: ways,
          })),
      );
    case 'place_claim':
      return SPACE_KEYS.filter((space) => {
        const { capacity, opensAtRound } = state.data.spaces[space];
        return (
          capacity === 'one' &&
          opensAtRound <= state.round &&
          !state.claims.some((claim) => claim.space === space)
        );
      }).map((space): Target => ({ type: 'space', space, with: [] }));
    case 'reserve_customer':
      return customersFor(state, seat)
        .filter(({ from }) => from === 'row')
        .map(({ order }): Target => ({ type: 'customer', order }));
    case 'hold_customer': {
      if (effect.from === 'deck') {
        return when(state.customerDeck.length + state.customerDiscard.length > 0);
      }
      const orders = customersFor(state, seat).filter(({ from }) => from !== 'own');
      return [...new Set(orders.map((x) => x.order))].map((order): Target => ({
        type: 'customer',
        order,
      }));
    }
    case 'peek_customers':
      return when(state.customerDeck.length + state.customerDiscard.length > 0);
    case 'keep_fish':
      // 氷室の秘伝は、魚がなくても続けて魚を1個得る。
      return when(effects.length > 1 || (player.goods.fish > 0 && player.keptFish !== 'all'));
    case 'keep_dishes':
      return when(
        DISH_KEYS.reduce((n, dish) => n + player.dishes[dish], 0) > player.keptDishes.length,
      );
    case 'halve_meals':
      return when(Math.ceil(mealsLeft(state, seat) / 2) < mealsLeft(state, seat));
    case 'subtract_meals':
      return when(mealsLeft(state, seat) > effect.atLeast);
    case 'learn_card':
      return when(player.hand.length > 0 && budget >= (context.learnCost ?? 0));
    case 'add_flavor_to_other_secret':
      return flavorTargets(state, seat, source).map((card): Target => ({ type: 'card', card }));
    case 'change_retire_candidate':
      return retireTargets(state, context).map((card): Target => ({ type: 'card', card }));
    case 'sell_dish':
      return DISH_KEYS.filter((dish) => player.dishes[dish] > 0).map((dish): Target => ({
        type: 'dish',
        dish,
      }));
    case 'serve_dish':
      return when(plainServes(state, seat).length > 0);
    case 'cook_dish': {
      if (state.cooking === null) {
        return servableCooks(state, seat, effect.dish).map((dish): Target => ({
          type: 'dish',
          dish,
        }));
      }
      const free: CookWay[] = DISH_KEYS.filter((dish) =>
        matchesFilter(state.data, effect.dish, dish),
      ).map((dish) => ({ dish, pay: [], with: [] }));
      const ways = effect.payIngredients
        ? cookWays(state, seat, effect.dish).filter((way) => joins(way.with))
        : free;
      return ways.map((way): Target => ({ type: 'cook', ...way }));
    }
    case 'waive_ingredient': {
      if (effect.amount !== 'all') return [];
      // 薪を払わずに作れる料理のうち、いま作れて、薪を使うものがあるか。
      const usable = cookWays(state, seat, { by: 'any' }, [
        ...(state.cooking?.waived ?? []),
        effect.good,
      ]).some((way) => state.data.dishes[way.dish].ingredients[effect.good] && joins(way.with));
      return when(usable && !state.cooking?.waived.includes(effect.good));
    }
    case 'add_cook_limit':
      return when(cookWays(state, seat).some((way) => joins(way.with)));
    case 'ignore_seats':
      return when(effect.customers === 'all' && canStand(state, seat, source));
    default:
      // マス・料理・客の選択肢に組み込んで使うカード
      return [];
  }
};

/** 同じ「盗み食い」を2回使わず、金が足りるか */
const oneSteal = (state: GameState, coins: number, sources: readonly Source[]): boolean =>
  sources.filter((x) => x.via === 'steal' || x.via === 'staple_steal').length <= 1 &&
  sources.reduce((n, x) => n + sourceCoins(state, x), 0) <= coins;

export const payText = (pay: readonly GoodKey[]): string =>
  pay.length > 0 ? pay.join('+') : 'none';

/** 標準の材料と違う払い方か(余熱で減った分は、標準とみなす) */
export const isSpecialPay = (state: GameState, sources: readonly Source[]): boolean =>
  sources.some((x) => effectsOf(state, x).some((e) => e.type === 'substitute_food'));

const chosenSuffix = (state: GameState, sources: readonly Source[]): string =>
  suffix(sources.filter((x) => !isAutomatic(state, x)));

export const cookId = (state: GameState, way: CookWay): string =>
  `${way.dish}${isSpecialPay(state, way.with) ? `:pay:${payText(way.pay)}` : ''}${chosenSuffix(state, way.with)}`;

export const serveSuffix = chosenSuffix;

const targetId = (state: GameState, target: Target | null): string => {
  switch (target?.type) {
    case undefined:
      return '';
    case 'space':
      return `:${target.space}${suffix(target.with)}`;
    case 'market':
      return `:${target.market}:${target.count}`;
    case 'customer':
      return `:${target.order}`;
    case 'card':
      return `:${target.card}`;
    case 'dish':
      return `:${target.dish}`;
    case 'cook':
      return `:${cookId(state, target)}`;
  }
};

/** その時機に使えるカードの選択肢と、自動で行うもの、必ず行うもの */
export const usesAt = (
  state: GameState,
  seat: number,
  timing: Timing,
  context: WindowContext,
  done: readonly string[] = [],
): { auto: Source | null; mandatory: boolean; options: Option[] } => {
  let mandatory = false;
  const options: Option[] = [];
  for (const source of sourcesAt(state, seat, timing, context)) {
    if (done.includes(source.id)) continue;
    const targets = targetsOf(state, seat, source, context);
    if (targets.length === 0) continue;
    if (isAutomatic(state, source)) return { auto: source, mandatory: false, options: [] };
    if (!isChosen(state, source)) mandatory = true;
    for (const target of targets) {
      const id = `use:${source.id}${targetId(state, target)}`;
      options.push({ id, kind: 'use', source, target });
    }
  }
  return { auto: null, mandatory, options };
};

export const USE_DONE: Option = { id: 'use:done', kind: 'use', source: null };
