// 準備(rules.md v0.2 4章)
import {
  CARD_KEYS,
  DEFAULT_DATA,
  DISH_KEYS,
  MARKET_KEYS,
  SPACE_KEYS,
  type CardKey,
  type DishKey,
  type GameData,
  type MarketKey,
} from '../data';
import { advance } from './engine';
import { emit } from './helpers';
import { createRng, randomInt, shuffle } from './rng';
import type { GameConfig, GameState, PlayerState, Task, TownSpaceKey } from './types';

const zeroDishes = () =>
  Object.fromEntries(DISH_KEYS.map((k) => [k, 0])) as Record<DishKey, number>;

const checkConfig = (config: GameConfig, data: GameData): void => {
  const { players, fixed } = config;
  if (players !== 3 && players !== 4) throw new Error(`人数は3か4である: ${players}`);
  if (!fixed) return;
  const { startPlayer, staples, hands } = fixed;
  if (
    startPlayer !== undefined &&
    !(Number.isInteger(startPlayer) && startPlayer >= 0 && startPlayer < players)
  ) {
    throw new Error(`スタートプレイヤーの席がない: ${startPlayer}`);
  }
  if ((staples === undefined) !== (hands === undefined)) {
    throw new Error('fixed の staples と hands は、両方を指定するか、両方を省く');
  }
  if (!staples || !hands) return;
  if (hands.length !== players) throw new Error('fixed.hands は全席分を指定する');
  if (staples.length > data.rules.initialShelfSlots) {
    throw new Error('fixed.staples が定番棚の枠数を超えている');
  }
  const cards = [...staples, ...hands.flat()];
  if (new Set(cards).size !== cards.length) throw new Error('fixed に同じカードが2回ある');
  for (const card of cards) {
    if (!CARD_KEYS.includes(card)) throw new Error(`ないカードである: ${card}`);
  }
  for (const card of staples) {
    if (!canBeInitialStaple(data, card)) throw new Error(`初期定番にできないカードである: ${card}`);
  }
};

/** 覚えるときに記す内容がないと働かないカード(看板料理)は、初期定番にしない。 */
const canBeInitialStaple = (data: GameData, card: CardKey): boolean =>
  data.cards[card].onLearn === null;

type Dealt = { staples: CardKey[]; hands: CardKey[][]; undealt: CardKey[] };

const dealCards = (config: GameConfig, data: GameData, rng: GameState['rng']): Dealt => {
  const { staples, hands } = config.fixed ?? {};
  if (staples && hands) {
    const used = new Set([...staples, ...hands.flat()]);
    return {
      staples: [...staples],
      hands: hands.map((hand) => [...hand]),
      undealt: CARD_KEYS.filter((card) => !used.has(card)),
    };
  }
  const { initialStaples, dealtCards } = data.rules;
  const candidates = CARD_KEYS.filter((card) => canBeInitialStaple(data, card));
  const drawn: CardKey[] = [];
  for (let i = 0; i < initialStaples; i += 1) {
    drawn.push(...candidates.splice(randomInt(rng, candidates.length), 1));
  }
  const deck = shuffle(
    rng,
    CARD_KEYS.filter((card) => !drawn.includes(card)),
  );
  return {
    staples: drawn,
    hands: Array.from({ length: config.players }, () => deck.splice(0, dealtCards)),
    undealt: deck,
  };
};

export const createGame = (
  config: GameConfig,
  seed: number,
  data: GameData = DEFAULT_DATA,
): GameState => {
  checkConfig(config, data);
  const { rules } = data;
  // 乱数の消費順(docs/dev/game-logic.md)を変えない。
  const rng = createRng(seed);
  const startPlayer = config.fixed?.startPlayer ?? randomInt(rng, config.players);
  const { staples, hands, undealt } = dealCards(config, data, rng);
  const customerDeck = shuffle(
    rng,
    DISH_KEYS.flatMap((dish) => Array<DishKey>(data.dishes[dish].customerCards).fill(dish)),
  );

  const players = hands.map((hand): PlayerState => ({
    coins: rules.startCoins,
    reputation: rules.startReputation,
    goods: { ...rules.startGoods },
    dishes: zeroDishes(),
    workers: rules.startWorkers,
    unplaced: rules.startWorkers,
    joining: 0,
    seats: rules.startSeats,
    stoves: rules.startStoves,
    hand,
    rejected: [],
    secrets: [],
    specialties: [],
    specialtiesPlayed: 0,
    regulars: zeroDishes(),
    served: 0,
    kitchenUsed: false,
    mealDone: false,
    usedCards: [],
    usedStaples: [],
    front: [],
    keptDishes: [],
    keptFish: 0,
    knownDeck: [],
  }));

  const picks: Task[] = config.fixed?.hands
    ? []
    : players.map((_, seat) => ({
        type: 'remove_card',
        seat,
        left: rules.dealtCards - rules.keptCards,
      }));

  const state: GameState = {
    data,
    playerCount: config.players,
    rng,
    round: 0,
    phase: 'setup',
    startPlayer,
    piles: Object.fromEntries(MARKET_KEYS.map((key) => [key, 0])) as Record<MarketKey, number>,
    placed: Object.fromEntries(
      SPACE_KEYS.filter((key) => key !== 'kitchen').map((key) => [key, []]),
    ) as unknown as Record<TownSpaceKey, number[]>,
    customerRow: [],
    customerDeck,
    customerDiscard: [],
    tomorrow: [],
    reservations: [],
    claims: [],
    shelf: staples.map((card) => ({ card, founder: null, dish: null })),
    shelfSlots: rules.initialShelfSlots,
    retired: [],
    undealt,
    players,
    cooking: null,
    inSpace: false,
    ripe: [],
    tasks: [...picks, { type: 'start_round' }],
    pending: null,
    events: [],
  };
  emit(state, { type: 'phase_started', phase: 'setup' });
  for (const { card } of state.shelf) emit(state, { type: 'became_staple', card, founder: null });
  return advance(state);
};
