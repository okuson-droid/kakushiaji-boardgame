// データ一式(rules.md v0.2)
import { CARDS, type CardDef, type CardKey } from './cards';
import { DISHES, type DishDef, type DishKey } from './dishes';
import { GOODS, type GoodDef, type GoodKey } from './goods';
import { RULES, type Rules } from './rules';
import { SPACES, type SpaceDef, type SpaceKey } from './spaces';
import { hashData } from './version';

export * from './cards';
export * from './dishes';
export * from './effects';
export * from './goods';
export * from './rules';
export * from './spaces';

/** ゲームロジックが引数で受け取るデータ一式。JSON に直列化できる。 */
export type GameData = {
  goods: Record<GoodKey, GoodDef>;
  dishes: Record<DishKey, DishDef>;
  spaces: Record<SpaceKey, SpaceDef>;
  cards: Record<CardKey, CardDef>;
  rules: Rules;
};

export const DEFAULT_DATA: GameData = {
  goods: GOODS,
  dishes: DISHES,
  spaces: SPACES,
  cards: CARDS,
  rules: RULES,
};

/** データ一式のハッシュ。数値を変えた試行では、その GameData を渡して求める。 */
export const dataVersionOf = (data: GameData): string => hashData(data);

/** 既定のデータの版。対局の記録と、オンラインの部屋が持つ。 */
export const DATA_VERSION: string = dataVersionOf(DEFAULT_DATA);
