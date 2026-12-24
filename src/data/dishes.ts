// 料理と客カード(rules.md v0.2 2.1・7章・16章)
import type { GoodKey } from './goods';

export const DISH_KEYS = [
  'onigiri',
  'hiyayakko',
  'dango',
  'nimono',
  'yakizakana',
  'sushi',
  'tempura',
  'nabe',
] as const;
export type DishKey = (typeof DISH_KEYS)[number];

/** small: 小皿、fish: 魚料理、renown: 評判のつく料理 */
export type DishCategory = 'small' | 'fish' | 'renown';

export type DishDef = {
  key: DishKey;
  name: string;
  /** 材料。書かれていない品物は使わない。 */
  ingredients: Partial<Record<GoodKey, number>>;
  /** 代金 */
  coins: number;
  /** 評判 */
  reputation: number;
  categories: DishCategory[];
  /** この料理を注文する客カードの枚数 */
  customerCards: number;
};

export const DISHES: Record<DishKey, DishDef> = {
  onigiri: {
    key: 'onigiri',
    name: '握り飯',
    ingredients: { rice: 1 },
    coins: 3,
    reputation: 0,
    categories: ['small'],
    customerCards: 7,
  },
  hiyayakko: {
    key: 'hiyayakko',
    name: '冷奴',
    ingredients: { bean: 1 },
    coins: 3,
    reputation: 0,
    categories: ['small'],
    customerCards: 7,
  },
  dango: {
    key: 'dango',
    name: '団子',
    ingredients: { flour: 1 },
    coins: 3,
    reputation: 0,
    categories: ['small'],
    customerCards: 7,
  },
  nimono: {
    key: 'nimono',
    name: '煮物',
    ingredients: { greens: 1, wood: 1 },
    coins: 5,
    reputation: 0,
    categories: [],
    customerCards: 6,
  },
  yakizakana: {
    key: 'yakizakana',
    name: '焼き魚',
    ingredients: { fish: 1, wood: 1 },
    coins: 6,
    reputation: 0,
    categories: ['fish'],
    customerCards: 6,
  },
  sushi: {
    key: 'sushi',
    name: '寿司',
    ingredients: { rice: 1, fish: 1 },
    coins: 4,
    reputation: 1,
    categories: ['fish', 'renown'],
    customerCards: 5,
  },
  tempura: {
    key: 'tempura',
    name: '天ぷら',
    ingredients: { flour: 1, greens: 1, wood: 1 },
    coins: 5,
    reputation: 1,
    categories: ['renown'],
    customerCards: 5,
  },
  nabe: {
    key: 'nabe',
    name: '鍋',
    ingredients: { fish: 1, greens: 1, bean: 1, wood: 1 },
    coins: 6,
    reputation: 2,
    categories: ['fish', 'renown'],
    customerCards: 5,
  },
};
