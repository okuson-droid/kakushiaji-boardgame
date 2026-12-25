// 選択肢の名前と内容が分かる文(画面とコマンドで共用する)
import type { DishKey, GameData, GoodKey } from '../data';
import type { GameState, Option } from './types';

/** 「米1 薪1」の形。0の品物は書かない。 */
const ingredientsText = (data: GameData, dish: DishKey): string =>
  Object.entries(data.dishes[dish].ingredients)
    .map(([good, count]) => `${data.goods[good as GoodKey].name}${count}`)
    .join(' ');

const priceText = (data: GameData, dish: DishKey): string => {
  const { coins, reputation } = data.dishes[dish];
  return reputation > 0 ? `金${coins} 評判${reputation}` : `金${coins}`;
};

export const labelOf = ({ data }: Pick<GameState, 'data'>, option: Option): string => {
  switch (option.kind) {
    case 'remove_card':
      return `「${data.cards[option.card].name}」を手札から除く`;
    case 'place': {
      const { name } = data.spaces[option.space];
      if (option.build === null) return `${name}に置く`;
      return `${name}に置いて${option.build === 'seat' ? '席' : 'かまど'}を1増やす`;
    }
    case 'good':
      return option.good === null
        ? '品物を得るのを終える'
        : `${data.goods[option.good].name}を1得る`;
    case 'learn': {
      if (option.card === null) return '覚えない';
      const name = `「${data.cards[option.card].name}」を`;
      if (option.as === 'specialty') return `${name}名物として出す`;
      return option.teach === null
        ? `${name}秘伝として出す`
        : `「${data.cards[option.teach].name}」を教えて、${name}秘伝として出す`;
    }
    case 'cook':
      return option.dish === null
        ? '作り終える'
        : `${data.dishes[option.dish].name}を作る(材料 ${ingredientsText(data, option.dish)})`;
    case 'serve':
      return option.dish === null
        ? '出し終える'
        : `${data.dishes[option.dish].name}を客に出す(${priceText(data, option.dish)})`;
    case 'meal':
      if (option.pay === null) return '払い終える';
      return option.pay === 'dishes'
        ? `1人分を${option.items.map((dish) => data.dishes[dish].name).join('・')}で払う`
        : `1人分を${option.items.map((good) => data.goods[good].name).join('・')}で払う`;
  }
};
