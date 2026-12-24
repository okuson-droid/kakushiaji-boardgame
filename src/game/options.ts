// 選択肢の一覧。選択が要るタスクに対して、合法な回答をすべて返す。
import {
  DISH_KEYS,
  GOOD_KEYS,
  SPACE_KEYS,
  type DishKey,
  type SpaceBlock,
  type SpaceKey,
} from '../data';
import { canPay, cookableDishes, playerAt } from './helpers';
import type { GameState, Option, PlayerState, Task } from './types';

/** 上限まで増やしていない設備 */
const buildable = (state: GameState, player: PlayerState): ('seat' | 'stove')[] => {
  const { maxSeats, maxStoves } = state.data.rules;
  const result: ('seat' | 'stove')[] = [];
  if (player.seats < maxSeats) result.push('seat');
  if (player.stoves < maxStoves) result.push('stove');
  return result;
};

const isBlocked = (
  state: GameState,
  player: PlayerState,
  space: SpaceKey,
  block: SpaceBlock,
): boolean => {
  const hired = player.workers + player.joining;
  switch (block.type) {
    case 'cannot_pay_cost':
      return !canPay(state.data, player, state.data.spaces[space].cost);
    case 'seats_and_stoves_full':
      return buildable(state, player).length === 0;
    case 'hired_at_least_seats':
      return hired >= player.seats;
    case 'hired_at_max':
      return hired >= state.data.rules.maxWorkers;
    case 'hand_empty':
      return player.hand.length === 0;
    case 'no_cookable_dish':
      return cookableDishes(state.data, player).length === 0;
  }
};

/** そのマスに置けるか(rules.md v0.2 6.1) */
export const canPlace = (state: GameState, seat: number, space: SpaceKey): boolean => {
  const def = state.data.spaces[space];
  const player = playerAt(state, seat);
  if (state.round < def.opensAtRound) return false;
  if (space === 'kitchen') {
    if (player.kitchenUsed) return false;
  } else if (def.capacity === 'one' && state.placed[space].length > 0) {
    return false;
  }
  return !def.blocks.some((block) => isBlocked(state, player, space, block));
};

const placeOptions = (state: GameState, seat: number): Option[] =>
  SPACE_KEYS.filter((space) => canPlace(state, seat, space)).flatMap((space): Option[] => {
    const choosesBuild = state.data.spaces[space].effects.some((e) => e.type === 'choose_one');
    if (!choosesBuild) return [{ id: `place:${space}`, kind: 'place', space, build: null }];
    return buildable(state, playerAt(state, seat)).map((build) => ({
      id: `place:${space}:${build}`,
      kind: 'place',
      space,
      build,
    }));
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

const cookOption = (dish: DishKey): Option => ({ id: `cook:${dish}`, kind: 'cook', dish });

/** 出せる料理と客の組。同じ注文の客は1つにまとめる。 */
const serveOptions = (state: GameState, seat: number): Option[] => {
  const player = playerAt(state, seat);
  return [
    ...DISH_KEYS.filter((dish) => player.dishes[dish] > 0 && state.customerRow.includes(dish)).map(
      (dish): Option => ({ id: `serve:${dish}:${dish}`, kind: 'serve', dish, order: dish }),
    ),
    { id: 'serve:done', kind: 'serve', dish: null, order: null },
  ];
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
    case 'cook': {
      const player = playerAt(state, task.seat);
      if (task.made >= player.stoves) return [];
      return [
        ...cookableDishes(state.data, player).map(cookOption),
        { id: 'cook:done', kind: 'cook', dish: null },
      ];
    }
    case 'cook_one':
      return cookableDishes(state.data, playerAt(state, task.seat), task.filter).map(cookOption);
    case 'serve': {
      const player = playerAt(state, task.seat);
      return player.served >= player.seats ? [] : serveOptions(state, task.seat);
    }
    case 'serve_one':
      return serveOptions(state, task.seat);
    case 'meal':
      return task.remaining === 0 ? [] : mealOptions(state, task.seat);
    default:
      return null;
  }
};
