// 局面を読む・変える小さな関数。変える関数は、cloneState で作った写しにだけ使う。
import {
  DISH_KEYS,
  GOOD_KEYS,
  type Amount,
  type CardKey,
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
    tomorrow: state.tomorrow.slice(),
    reservations: state.reservations.slice(),
    claims: state.claims.slice(),
    ripe: state.ripe.slice(),
    cooking: state.cooking && {
      ...state.cooking,
      waived: state.cooking.waived.slice(),
      standing: state.cooking.standing.slice(),
      usedStaples: state.cooking.usedStaples.slice(),
      served: { ...state.cooking.served },
    },
    players: state.players.map((player) => ({
      ...player,
      goods: { ...player.goods },
      dishes: { ...player.dishes },
      hand: player.hand.slice(),
      rejected: player.rejected.slice(),
      secrets: player.secrets.slice(),
      specialties: player.specialties.slice(),
      regulars: { ...player.regulars },
      usedCards: player.usedCards.slice(),
      usedStaples: player.usedStaples.slice(),
      front: player.front.slice(),
      keptDishes: player.keptDishes.slice(),
      knownDeck: player.knownDeck.slice(),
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

export const matchesFilter = (
  data: GameData,
  filter: DishFilter,
  dish: DishKey,
  recorded: DishKey | null = null,
): boolean => {
  switch (filter.by) {
    case 'any':
      return true;
    case 'category':
      return data.dishes[dish].categories.includes(filter.category);
    case 'not_category':
      return !data.dishes[dish].categories.includes(filter.category);
    case 'recorded':
      return dish === recorded;
  }
};

/** 材料の一覧(品物のキーの順。2個要るものは2回並ぶ) */
export const ingredientsOf = (data: GameData, dish: DishKey): GoodKey[] =>
  GOOD_KEYS.flatMap((good) => Array<GoodKey>(data.dishes[dish].ingredients[good] ?? 0).fill(good));

export const hasGoods = (player: PlayerState, goods: readonly GoodKey[]): boolean =>
  goods.every((good) => player.goods[good] >= goods.filter((g) => g === good).length);

/** カードを使わずに、材料を払える料理 */
export const cookableDishes = (
  data: GameData,
  player: PlayerState,
  filter: DishFilter = { by: 'any' },
): DishKey[] =>
  DISH_KEYS.filter(
    (dish) => matchesFilter(data, filter, dish) && hasGoods(player, ingredientsOf(data, dish)),
  );

export const cookDish = (
  s: GameState,
  seat: number,
  dish: DishKey,
  pay: readonly GoodKey[],
  at: SpaceKey | CardKey,
): void => {
  for (const good of GOOD_KEYS) {
    changeGoods(s, seat, good, -pay.filter((g) => g === good).length, 'cook');
  }
  playerAt(s, seat).dishes[dish] += 1;
  emit(s, { type: 'dish_cooked', seat, dish, at });
};
