// マス(rules.md v0.2 6章)
import type { Cost, Effect } from './effects';
import type { GoodKey } from './goods';

export const MARKET_KEYS = [
  'rice_market',
  'bean_market',
  'flour_market',
  'greens_market',
  'fish_market',
  'wood_market',
] as const;
export type MarketKey = (typeof MARKET_KEYS)[number];

export const SPACE_KEYS = [
  ...MARKET_KEYS,
  'carpenter',
  'agency',
  'master',
  'rooster',
  'peddler',
  'dishwash',
  'broker',
  'plasterer',
  'big_market',
  'catering',
  'festival',
  'kitchen',
] as const;
export type SpaceKey = (typeof SPACE_KEYS)[number];

/** one: 1人まで、any: 何人でも、own: 自分だけ(1ラウンドに1人まで) */
export type SpaceCapacity = 'one' | 'any' | 'own';

/** 置けない条件。1つでも当てはまるときは置けない。 */
export type SpaceBlock =
  /** 費用を払えない */
  | { type: 'cannot_pay_cost' }
  /** 席もかまども上限で、どちらも増やせない */
  | { type: 'seats_and_stoves_full' }
  /** 雇った人数が席の数以上 */
  | { type: 'hired_at_least_seats' }
  /** 雇った人数が上限(rules.maxWorkers) */
  | { type: 'hired_at_max' }
  /** 手札が0枚 */
  | { type: 'hand_empty' }
  /** 材料を払える料理が1つもない */
  | { type: 'no_cookable_dish' };

export type SpaceDef = {
  key: SpaceKey;
  name: string;
  /** town: 町のマス、season: 節で開くマス、kitchen: 自分の厨房 */
  group: 'town' | 'season' | 'kitchen';
  capacity: SpaceCapacity;
  /** 開くラウンド。1 は最初から開いている。 */
  opensAtRound: number;
  /** 市場のとき、溜まる品物。市場でなければ null。 */
  marketGood: GoodKey | null;
  /** 置いたときに必ず払う費用 */
  cost: Cost[];
  blocks: SpaceBlock[];
  effects: Effect[];
};

const market = (key: MarketKey, name: string, marketGood: GoodKey): SpaceDef => ({
  key,
  name,
  group: 'town',
  capacity: 'one',
  opensAtRound: 1,
  marketGood,
  cost: [],
  blocks: [],
  effects: [{ type: 'gain_market_pile' }],
});

/** 大工と左官に共通の、費用・置けない条件・効果 */
const building = (): Pick<SpaceDef, 'cost' | 'blocks' | 'effects'> => ({
  cost: [{ type: 'coins', amount: { rule: 'carpenterCost' }, to: 'supply' }],
  blocks: [{ type: 'cannot_pay_cost' }, { type: 'seats_and_stoves_full' }],
  effects: [
    {
      type: 'choose_one',
      options: [[{ type: 'add_seat', amount: 1 }], [{ type: 'add_stove', amount: 1 }]],
    },
  ],
});

export const SPACES: Record<SpaceKey, SpaceDef> = {
  rice_market: market('rice_market', '米問屋', 'rice'),
  bean_market: market('bean_market', '豆屋', 'bean'),
  flour_market: market('flour_market', '粉屋', 'flour'),
  greens_market: market('greens_market', '青物市', 'greens'),
  fish_market: market('fish_market', '魚河岸', 'fish'),
  wood_market: market('wood_market', '薪屋', 'wood'),
  carpenter: {
    key: 'carpenter',
    name: '大工',
    group: 'town',
    capacity: 'one',
    opensAtRound: 1,
    marketGood: null,
    ...building(),
  },
  agency: {
    key: 'agency',
    name: '口入れ屋',
    group: 'town',
    capacity: 'one',
    opensAtRound: 1,
    marketGood: null,
    cost: [{ type: 'coins', amount: { rule: 'agencyCost' }, to: 'supply' }],
    blocks: [
      { type: 'cannot_pay_cost' },
      { type: 'hired_at_least_seats' },
      { type: 'hired_at_max' },
    ],
    effects: [{ type: 'hire', amount: 1 }],
  },
  master: {
    key: 'master',
    name: '師匠の家',
    group: 'town',
    capacity: 'one',
    opensAtRound: 1,
    marketGood: null,
    cost: [],
    blocks: [{ type: 'hand_empty' }],
    effects: [{ type: 'learn_card', cost: { rule: 'masterLearnCost' }, optional: false }],
  },
  rooster: {
    key: 'rooster',
    name: '一番鶏',
    group: 'town',
    capacity: 'one',
    opensAtRound: 1,
    marketGood: null,
    cost: [],
    blocks: [],
    effects: [
      { type: 'claim_start_player' },
      { type: 'learn_card', cost: { rule: 'roosterLearnCost' }, optional: true },
    ],
  },
  peddler: {
    key: 'peddler',
    name: '行商',
    group: 'town',
    capacity: 'any',
    opensAtRound: 1,
    marketGood: null,
    cost: [{ type: 'coins', amount: { rule: 'peddlerCost' }, to: 'supply' }],
    blocks: [{ type: 'cannot_pay_cost' }],
    effects: [
      { type: 'gain_goods', good: { by: 'choice' }, min: 1, max: { rule: 'peddlerMaxGoods' } },
    ],
  },
  dishwash: {
    key: 'dishwash',
    name: '皿洗い',
    group: 'town',
    capacity: 'any',
    opensAtRound: 1,
    marketGood: null,
    cost: [],
    blocks: [],
    effects: [{ type: 'gain_coins', amount: { rule: 'dishwashCoins' } }],
  },
  broker: {
    key: 'broker',
    name: '仲買',
    group: 'season',
    capacity: 'one',
    opensAtRound: 5,
    marketGood: null,
    cost: [],
    blocks: [],
    effects: [
      { type: 'gain_goods', good: { by: 'choice' }, min: 1, max: { rule: 'brokerMaxGoods' } },
    ],
  },
  plasterer: {
    key: 'plasterer',
    name: '左官',
    group: 'season',
    capacity: 'one',
    opensAtRound: 5,
    marketGood: null,
    ...building(),
  },
  big_market: {
    key: 'big_market',
    name: '大市',
    group: 'season',
    capacity: 'one',
    opensAtRound: 8,
    marketGood: null,
    cost: [],
    blocks: [],
    effects: [
      {
        type: 'gain_goods',
        good: { by: 'choice' },
        min: 1,
        max: { rule: 'bigMarketMaxGoods' },
        maxSameGood: { rule: 'bigMarketMaxSameGood' },
      },
    ],
  },
  catering: {
    key: 'catering',
    name: '仕出し',
    group: 'season',
    capacity: 'one',
    opensAtRound: 8,
    marketGood: null,
    cost: [],
    blocks: [{ type: 'no_cookable_dish' }],
    effects: [
      { type: 'cook_dish', dish: { by: 'any' }, payIngredients: true },
      {
        type: 'serve_dish',
        dish: 'held',
        optional: true,
        ignoreSeats: true,
        countsAsServed: false,
      },
    ],
  },
  festival: {
    key: 'festival',
    name: '祭り',
    group: 'season',
    capacity: 'one',
    opensAtRound: 11,
    marketGood: null,
    cost: [{ type: 'coins', amount: { rule: 'festivalCost' }, to: 'supply' }],
    blocks: [{ type: 'cannot_pay_cost' }],
    effects: [{ type: 'gain_reputation', amount: { rule: 'festivalReputation' } }],
  },
  kitchen: {
    key: 'kitchen',
    name: '自分の厨房',
    group: 'kitchen',
    capacity: 'own',
    opensAtRound: 1,
    marketGood: null,
    cost: [],
    blocks: [],
    effects: [{ type: 'cook' }],
  },
};
