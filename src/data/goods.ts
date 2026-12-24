// 品物(rules.md v0.2 2.1)

export const GOOD_KEYS = ['rice', 'bean', 'flour', 'greens', 'fish', 'wood'] as const;
export type GoodKey = (typeof GOOD_KEYS)[number];

export type GoodDef = {
  key: GoodKey;
  name: string;
  /** 食材かどうか。薪は食材に含まない。 */
  isFood: boolean;
};

export const GOODS: Record<GoodKey, GoodDef> = {
  rice: { key: 'rice', name: '米', isFood: true },
  bean: { key: 'bean', name: '豆', isFood: true },
  flour: { key: 'flour', name: '粉', isFood: true },
  greens: { key: 'greens', name: '菜', isFood: true },
  fish: { key: 'fish', name: '魚', isFood: true },
  wood: { key: 'wood', name: '薪', isFood: false },
};
