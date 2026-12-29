// 選択肢の名前と内容が分かる文(画面とコマンドで共用する)
import type { DishKey, GameData, GoodKey } from '../data';
import { priceOf } from './kitchen';
import { findEffect } from './sources';
import type { CustomerFrom, GameState, Option, Source, Target } from './types';

/** 「米1 薪1」の形。0の品物は書かない。 */
const ingredientsText = (data: GameData, dish: DishKey): string =>
  Object.entries(data.dishes[dish].ingredients)
    .map(([good, count]) => `${data.goods[good as GoodKey].name}${count}`)
    .join(' ');

const goodsText = (data: GameData, goods: readonly GoodKey[]): string =>
  [...new Set(goods)]
    .map((good) => `${data.goods[good].name}${goods.filter((g) => g === good).length}`)
    .join(' ') || 'なし';

/** 使うカードの呼び名 */
export const sourceText = (data: GameData, { card, via, dish }: Source): string => {
  const name = `「${data.cards[card].name}」${dish ? `(${data.dishes[dish].name})` : ''}`;
  switch (via) {
    case 'own':
      return name;
    case 'staple':
      return `定番${name}`;
    case 'steal':
      return `盗み食いで${name}`;
    case 'staple_steal':
      return `定番の盗み食いで${name}`;
  }
};

const withText = (data: GameData, sources: readonly Source[]): string =>
  sources.length > 0 ? `[${sources.map((x) => sourceText(data, x)).join('と')}を使う]` : '';

const FROM: Record<CustomerFrom, string> = {
  row: '客',
  reserved: '予約した客',
  own: '自分の前の客',
};

/** 客に出して得るもの。組み込んだカードの分を含む。 */
const priceText = (
  state: GameState,
  { dish, with: sources }: { dish: DishKey; with: readonly Source[] },
): string => {
  let { coins, reputation } = state.data.dishes[dish];
  for (const source of sources) {
    const swap = findEffect(state, source, 'allow_other_dish');
    if (swap) {
      reputation = swap.reputation;
      if (swap.coins !== 'served_dish') coins = swap.coins;
    }
  }
  for (const source of sources) coins += priceOf(state, source)?.effect.coins ?? 0;
  return reputation > 0 ? `金${coins} 評判${reputation}` : `金${coins}`;
};

const targetText = (data: GameData, target: Target | null): string => {
  switch (target?.type) {
    case undefined:
      return '';
    case 'space':
      return `: ${data.spaces[target.space].name}${withText(data, target.with)}`;
    case 'market': {
      const good = data.spaces[target.market].marketGood;
      return `: ${data.spaces[target.market].name}から${good ? data.goods[good].name : ''}${target.count}`;
    }
    case 'customer':
      return `: ${data.dishes[target.order].name}の客`;
    case 'card':
      return `: 「${data.cards[target.card].name}」`;
    case 'dish':
      return `: ${data.dishes[target.dish].name}`;
    case 'cook':
      return `: ${data.dishes[target.dish].name}(材料 ${goodsText(data, target.pay)})${withText(data, target.with)}`;
  }
};

export const labelOf = (state: GameState, option: Option): string => {
  const { data } = state;
  switch (option.kind) {
    case 'remove_card':
      return `「${data.cards[option.card].name}」を手札から除く`;
    case 'place': {
      const { name } = data.spaces[option.space];
      const used = withText(data, option.with);
      if (option.build === null) return `${name}に置く${used}`;
      return `${name}に置いて${option.build === 'seat' ? '席' : 'かまど'}を1増やす${used}`;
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
        : `${data.dishes[option.dish].name}を作る(材料 ${option.with.length > 0 ? goodsText(data, option.pay) : ingredientsText(data, option.dish)})${withText(data, option.with)}`;
    case 'serve':
      if (option.dish === null) return '出し終える';
      return `${data.dishes[option.dish].name}を${
        option.order === option.dish ? '' : `${data.dishes[option.order].name}の`
      }${FROM[option.from]}に出す(${priceText(state, option)})${withText(data, option.with)}`;
    case 'meal':
      if (option.pay === null) return '払い終える';
      return option.pay === 'dishes'
        ? `1人分を${option.items.map((dish) => data.dishes[dish].name).join('・')}で払う`
        : `1人分を${option.items.map((good) => data.goods[good].name).join('・')}で払う`;
    case 'use':
      if (option.source === null) return 'カードを使わずに進む';
      return `${sourceText(data, option.source)}を使う${targetText(data, option.target)}`;
    case 'give':
      return option.good === null ? '戻し終える' : `${data.goods[option.good].name}を1戻す`;
    case 'record':
      return `「看板料理」に${data.dishes[option.dish].name}を記す`;
    case 'keep':
      return option.dish === null
        ? '取っておくのを終える'
        : `${data.dishes[option.dish].name}を取っておく`;
    case 'peek':
      return option.order === null
        ? '客列に加えない'
        : `${data.dishes[option.order].name}の客を客列に加える`;
    case 'top':
      return `${data.dishes[option.order].name}の客を、残りのうちいちばん上にして山札に戻す`;
    case 'settle':
      return `「${data.cards[option.card].name}」から先に定番にする`;
  }
};
