// 局面を読む・変える小さな関数。変える関数は、cloneState で作った写しにだけ使う。
import {
  DISH_KEYS,
  GOOD_KEYS,
  type Amount,
  type Cost,
  type DishFilter,
  type DishKey,
  type GameData,
  type GoodKey,
  type SpaceKey,
} from '../data';
import type { EventBody, GameEvent, GameState, PlayerState, Reason, TownSpaceKey } from './types';

export const cloneState = (state: GameState): GameState => {
  const placed = {} as Record<TownSpaceKey, number[]>;
  for (const key in state.placed) {
    placed[key as TownSpaceKey] = state.placed[key as TownSpaceKey].slice();
  }
  return {
    ...state,
    rng: [...state.rng],
    piles: { ...state.piles },
    placed,
    customerRow: state.customerRow.slice(),
    customerDeck: state.customerDeck.slice(),
    customerDiscard: state.customerDiscard.slice(),
    shelf: state.shelf.slice(),
    retired: state.retired.slice(),
    undealt: state.undealt.slice(),
    players: state.players.map((player) => ({
      ...player,
      goods: { ...player.goods },
      dishes: { ...player.dishes },
      hand: player.hand.slice(),
      rejected: player.rejected.slice(),
      secrets: player.secrets.slice(),
      specialties: player.specialties.slice(),
      regulars: { ...player.regulars },
    })),
    tasks: state.tasks.slice(),
    events: [],
  };
};

export const playerAt = (state: GameState, seat: number): PlayerState => {
  const player = state.players[seat];
  if (!player) throw new Error(`席がない: ${seat}`);
  return player;
};

export const emit = (
  state: GameState,
  body: EventBody,
  visibleTo: GameEvent['visibleTo'] = 'all',
): void => {
  state.events.push({ ...body, visibleTo } as GameEvent);
};

export const amountOf = (data: GameData, amount: Amount): number =>
  typeof amount === 'number' ? amount : data.rules[amount.rule];

/** スタートプレイヤーから時計回りの席順 */
export const turnOrder = (state: GameState): number[] =>
  state.players.map((_, i) => (state.startPlayer + i) % state.playerCount);

export const changeCoins = (s: GameState, seat: number, delta: number, reason: Reason): void => {
  if (delta === 0) return;
  playerAt(s, seat).coins += delta;
  emit(s, { type: 'coins_changed', seat, delta, reason });
};

export const changeReputation = (
  s: GameState,
  seat: number,
  delta: number,
  reason: Reason,
): void => {
  if (delta === 0) return;
  playerAt(s, seat).reputation += delta;
  emit(s, { type: 'reputation_changed', seat, delta, reason });
};

export const changeGoods = (
  s: GameState,
  seat: number,
  good: GoodKey,
  delta: number,
  reason: Reason,
): void => {
  if (delta === 0) return;
  playerAt(s, seat).goods[good] += delta;
  emit(s, { type: 'goods_changed', seat, good, delta, reason });
};

/** 段階2で扱う費用(金と品物を共通の置き場に払う)。段階3で支払い先を足す。 */
export const canPay = (data: GameData, player: PlayerState, costs: Cost[]): boolean =>
  costs.every((cost) =>
    cost.type === 'coins'
      ? player.coins >= amountOf(data, cost.amount)
      : player.goods[cost.good] >= amountOf(data, cost.amount),
  );

export const payCosts = (s: GameState, seat: number, costs: Cost[], reason: Reason): void => {
  for (const cost of costs) {
    const amount = amountOf(s.data, cost.amount);
    if (cost.type === 'goods') changeGoods(s, seat, cost.good, -amount, reason);
    else if (cost.to === 'supply') changeCoins(s, seat, -amount, reason);
    else throw new Error(`支払い先は段階3で扱う: ${cost.to}`);
  }
};

const matchesFilter = (data: GameData, filter: DishFilter, dish: DishKey): boolean => {
  switch (filter.by) {
    case 'any':
      return true;
    case 'category':
      return data.dishes[dish].categories.includes(filter.category);
    case 'not_category':
      return !data.dishes[dish].categories.includes(filter.category);
    case 'recorded':
      throw new Error('記した料理は段階3で扱う');
  }
};

/** 材料を払える料理 */
export const cookableDishes = (
  data: GameData,
  player: PlayerState,
  filter: DishFilter = { by: 'any' },
): DishKey[] =>
  DISH_KEYS.filter((dish) => {
    if (!matchesFilter(data, filter, dish)) return false;
    const { ingredients } = data.dishes[dish];
    for (const good in ingredients) {
      if (player.goods[good as GoodKey] < (ingredients[good as GoodKey] ?? 0)) return false;
    }
    return true;
  });

export const cookDish = (s: GameState, seat: number, dish: DishKey, at: SpaceKey): void => {
  const { ingredients } = s.data.dishes[dish];
  for (const good of GOOD_KEYS) changeGoods(s, seat, good, -(ingredients[good] ?? 0), 'cook');
  playerAt(s, seat).dishes[dish] += 1;
  emit(s, { type: 'dish_cooked', seat, dish, at });
};
