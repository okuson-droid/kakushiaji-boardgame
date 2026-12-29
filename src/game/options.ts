// 選択肢の一覧。選択が要るタスクに対して、合法な回答をすべて返す。
import {
  DISH_KEYS,
  GOOD_KEYS,
  SPACE_KEYS,
  type CardKey,
  type DishKey,
  type SpaceKey,
} from '../data';
import { cookableDishes, ingredientsOf, playerAt, turnOrder } from './helpers';
import { cookWays, plainServes, serveWays, type CookWay, type ServeWay } from './kitchen';
import { buildable, placeWays } from './place';
import { effectsOf, suffix } from './sources';
import { effectiveSeats } from './town';
import type { GameState, Option, Task } from './types';
import { cookId, serveSuffix, USE_DONE, usesAt } from './uses';

/** そのマスに置けるか(rules.md v0.2 6.1)。カードを組み込む置き方を含む。 */
export const canPlace = (state: GameState, seat: number, space: SpaceKey): boolean =>
  placeWays(state, seat, space).length > 0;

const placeOptions = (state: GameState, seat: number): Option[] =>
  SPACE_KEYS.flatMap((space) => {
    const ways = placeWays(state, seat, space);
    if (ways.length === 0) return [];
    const choosesBuild = state.data.spaces[space].effects.some((e) => e.type === 'choose_one');
    const builds = choosesBuild ? buildable(state, playerAt(state, seat)) : [null];
    return builds.flatMap((build) =>
      ways.map((sources): Option => ({
        id: `place:${space}${build === null ? '' : `:${build}`}${suffix(sources)}`,
        kind: 'place',
        space,
        build,
        with: sources,
      })),
    );
  });

const learnOptions = (state: GameState, task: Extract<Task, { type: 'learn' }>): Option[] => {
  const player = playerAt(state, task.seat);
  const { maxSecrets, maxSpecialties } = state.data.rules;
  const options: Option[] = [];
  if (player.coins >= task.cost) {
    for (const card of player.hand) {
      const base = { kind: 'learn', card } as const;
      if (player.secrets.length < maxSecrets) {
        options.push({ ...base, id: `learn:${card}:secret`, as: 'secret', teach: null });
      } else {
        for (const { card: teach } of player.secrets) {
          options.push({ ...base, id: `learn:${card}:secret:${teach}`, as: 'secret', teach });
        }
      }
      if (player.specialtiesPlayed < maxSpecialties) {
        options.push({ ...base, id: `learn:${card}:specialty`, as: 'specialty', teach: null });
      }
    }
  }
  if (task.optional) {
    options.push({ id: 'learn:none', kind: 'learn', card: null, as: 'secret', teach: null });
  }
  return options;
};

const cookOption = (state: GameState, way: CookWay): Option => ({
  id: `cook:${cookId(state, way)}`,
  kind: 'cook',
  ...way,
});

const COOK_DONE: Option = { id: 'cook:done', kind: 'cook', dish: null };
const SERVE_DONE: Option = { id: 'serve:done', kind: 'serve', dish: null, order: null };

const serveOption = (state: GameState, way: ServeWay): Option => ({
  id: `serve:${way.dish}:${way.order}${way.from === 'row' ? '' : `:${way.from}`}${serveSuffix(state, way.with)}`,
  kind: 'serve',
  ...way,
});

const cookOptions = (
  state: GameState,
  { seat, made }: Extract<Task, { type: 'cook' }>,
): Option[] => {
  const limit = playerAt(state, seat).stoves + (state.cooking?.extraLimit ?? 0);
  // 皿数を増やすカードは上限に達したときだけ、薪を払わないカードはまだ作れるときだけ使える。
  const uses = usesAt(state, seat, 'cook', {}).options.filter((option) => {
    if (option.kind !== 'use' || option.source === null) return true;
    const types = effectsOf(state, option.source).map((e) => e.type);
    if (types.includes('add_cook_limit')) return made >= limit;
    return !types.includes('waive_ingredient') || made < limit;
  });
  if (made >= limit && uses.length === 0) return [];
  const ways = made < limit ? cookWays(state, seat) : [];
  return [...ways.map((way) => cookOption(state, way)), ...uses, COOK_DONE];
};

const serveOptions = (state: GameState, seat: number): Option[] => {
  const player = playerAt(state, seat);
  const options = [
    ...serveWays(state, seat).map((way) => serveOption(state, way)),
    ...usesAt(state, seat, 'serve', {}).options,
  ];
  if (options.length === 0 && player.served >= effectiveSeats(state, player, 'serve')) return [];
  return [...options, SERVE_DONE];
};

const distinct = (dishes: readonly DishKey[]): DishKey[] =>
  DISH_KEYS.filter((dish) => dishes.includes(dish));

/** 定番になるのを待っている秘伝のうち、次に処理する席の分(Q-026) */
export const nextRipe = (state: GameState, scope: 'now' | 'space'): CardKey[] => {
  const cards = state.ripe.filter((x) => x.inSpace === (scope === 'space')).map((x) => x.card);
  for (const seat of turnOrder(state)) {
    const own = playerAt(state, seat).secrets.filter((x) => cards.includes(x.card));
    if (own.length > 0) return own.map((x) => x.card);
  }
  return [];
};

/** 持っている数の範囲で、size 個を選ぶ組み合わせ(種類の重複を許す)。keys の順に並べる。 */
const combinations = <K extends string>(
  keys: readonly K[],
  owned: Record<K, number>,
  size: number,
): K[][] => {
  if (size === 0) return [[]];
  return keys.flatMap((key, i) =>
    owned[key] > 0
      ? combinations(keys.slice(i), { ...owned, [key]: owned[key] - 1 }, size - 1).map((rest) => [
          key,
          ...rest,
        ])
      : [],
  );
};

const mealOptions = (state: GameState, seat: number): Option[] => {
  const player = playerAt(state, seat);
  const { mealDishes, mealFoods } = state.data.rules;
  const foods = GOOD_KEYS.filter((good) => state.data.goods[good].isFood);
  return [
    ...combinations(DISH_KEYS, player.dishes, mealDishes).map((items): Option => ({
      id: `meal:dish:${items.join('+')}`,
      kind: 'meal',
      pay: 'dishes',
      items,
    })),
    ...combinations(foods, player.goods, mealFoods).map((items): Option => ({
      id: `meal:food:${items.join('+')}`,
      kind: 'meal',
      pay: 'foods',
      items,
    })),
    { id: 'meal:done', kind: 'meal', pay: null, items: [] },
  ];
};

/**
 * タスクへの選択肢。選択の要らないタスクでは null。
 * 空の配列は、もう選ぶことがなく、そのタスクが終わったことを表す。
 */
export const optionsFor = (state: GameState, task: Task): Option[] | null => {
  switch (task.type) {
    case 'remove_card':
      if (task.left === 0) return [];
      return playerAt(state, task.seat).hand.map((card) => ({
        id: `remove:${card}`,
        kind: 'remove_card',
        card,
      }));
    case 'take_turn':
      return placeOptions(state, task.seat);
    case 'pick_goods': {
      const { picked, min, max, maxSame } = task;
      if (picked.length >= max) return [];
      const options = GOOD_KEYS.filter(
        (good) => maxSame === null || picked.filter((p) => p === good).length < maxSame,
      ).map((good): Option => ({ id: `good:${good}`, kind: 'good', good }));
      if (picked.length >= min) options.push({ id: 'good:done', kind: 'good', good: null });
      return options;
    }
    case 'learn':
      return learnOptions(state, task);
    case 'cook':
      return cookOptions(state, task);
    case 'cook_one':
      return cookableDishes(state.data, playerAt(state, task.seat), task.filter).map((dish) =>
        cookOption(state, { dish, pay: ingredientsOf(state.data, dish), with: [] }),
      );
    case 'serve':
      return serveOptions(state, task.seat);
    case 'serve_one':
      return [
        ...plainServes(state, task.seat, task.dish).map((way) => serveOption(state, way)),
        ...(task.optional ? [SERVE_DONE] : []),
      ];
    case 'window': {
      const [seat] = task.seats;
      if (seat === undefined) return null;
      const { auto, mandatory, options } = usesAt(
        state,
        seat,
        task.timing,
        task.context,
        task.done,
      );
      if (auto || options.length === 0) return null;
      return mandatory ? options : [...options, USE_DONE];
    }
    case 'exchange': {
      const { goods } = playerAt(state, task.seat);
      const options = GOOD_KEYS.filter((good) => goods[good] > 0).map((good): Option => ({
        id: `give:${good}`,
        kind: 'give',
        good,
      }));
      return task.given >= task.min
        ? [...options, { id: 'give:done', kind: 'give', good: null }]
        : options;
    }
    case 'record':
      return DISH_KEYS.map((dish) => ({ id: `record:${dish}`, kind: 'record', dish }));
    case 'keep': {
      const { dishes, keptDishes } = playerAt(state, task.seat);
      const options = DISH_KEYS.filter(
        (dish) => dishes[dish] > keptDishes.filter((x) => x === dish).length,
      ).map((dish): Option => ({ id: `keep:${dish}`, kind: 'keep', dish }));
      if (task.kept >= task.max || options.length === 0) return [];
      return task.kept >= task.min
        ? [...options, { id: 'keep:done', kind: 'keep', dish: null }]
        : options;
    }
    case 'peek':
      return [
        ...distinct(task.cards).map((order): Option => ({
          id: `peek:${order}`,
          kind: 'peek',
          order,
        })),
        { id: 'peek:none', kind: 'peek', order: null },
      ];
    case 'put_back':
      if (task.cards.length === 0) return null;
      return distinct(task.cards).map((order) => ({ id: `top:${order}`, kind: 'top', order }));
    case 'settle': {
      const cards = nextRipe(state, task.scope);
      if (cards.length < 2) return null;
      return cards.map((card) => ({ id: `settle:${card}`, kind: 'settle', card }));
    }
    case 'meal':
      return task.remaining === 0 ? [] : mealOptions(state, task.seat);
    default:
      return null;
  }
};
