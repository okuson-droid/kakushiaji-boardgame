// 使えるカードと定番(9.2・9.3・9.6)。対象があるかどうか(Q-034・Q-040)は uses.ts などで見る。
import type { CardKey, Condition, Effect, StapleAbility, Timing } from '../data';
import { DISH_KEYS } from '../data';
import { amountOf, matchesFilter, playerAt } from './helpers';
import { hasServableCook } from './kitchen';
import type { GameState, Source, WindowContext } from './types';

/** そのカードが、他の席の秘伝を使うカード(盗み食い)か */
const isStealer = (effects: Effect[]): boolean =>
  effects.some((e) => e.type === 'use_other_secret');

export const effectsOf = (state: GameState, { card, via }: Source): Effect[] => {
  const def = state.data.cards[card];
  return via === 'staple' ? def.staple.effects : def.secret.effects;
};

export const findEffect = <T extends Effect['type']>(
  state: GameState,
  source: Source,
  type: T,
): Extract<Effect, { type: T }> | undefined =>
  effectsOf(state, source).find((e): e is Extract<Effect, { type: T }> => e.type === type);

/** 定番の「盗み食い」 */
export const stealingStaple = (state: GameState): CardKey | null =>
  state.shelf.find((x) => isStealer(state.data.cards[x.card].staple.effects))?.card ?? null;

/** 自分の場の、まだ使える「盗み食い」 */
export const stealingCard = (state: GameState, seat: number): CardKey | null =>
  readyCards(state, seat).find((x) => isStealer(state.data.cards[x.card].secret.effects))?.card ??
  null;

/** 使うために共通の置き場へ払う金。「相乗り」の支払いは、払う相手で変わるので含まない。 */
export const sourceCoins = (state: GameState, source: Source): number => {
  const card =
    source.via === 'staple'
      ? source.card
      : source.via === 'staple_steal'
        ? stealingStaple(state)
        : null;
  if (card === null) return 0;
  return state.data.cards[card].staple.cost.reduce(
    (n, c) => n + (c.type === 'coins' && c.to === 'supply' ? amountOf(state.data, c.amount) : 0),
    0,
  );
};

/** 自分の場で、隠し味が残っていて、このラウンドにまだ使っていないカード */
const readyCards = (state: GameState, seat: number) => {
  const { secrets, specialties, usedCards } = playerAt(state, seat);
  return [...secrets.filter((x) => x.flavor > 0), ...specialties].filter(
    (x) => !usedCards.includes(x.card),
  );
};

const stapleReady = (state: GameState, seat: number, card: CardKey, def: StapleAbility) => {
  if (def.limit?.per === 'round') return !playerAt(state, seat).usedStaples.includes(card);
  if (def.limit?.per === 'cook') return !state.cooking?.usedStaples.includes(card);
  return true;
};

/** 「一子相伝」で隠し味を載せられる秘伝。盗んで使うときは、自分の「盗み食い」を除く(Q-032)。 */
export const flavorTargets = (state: GameState, seat: number, source: Source): CardKey[] =>
  playerAt(state, seat)
    .secrets.filter(
      (x) =>
        x.card !== source.card &&
        x.flavor > 0 &&
        !(source.via !== 'own' && isStealer(state.data.cards[x.card].secret.effects)),
    )
    .map((x) => x.card);

/** 廃れる候補の代わりに選べる定番 */
export const retireTargets = (state: GameState, context: WindowContext): CardKey[] =>
  state.shelf
    .map((x) => x.card)
    .filter((card) => card !== context.trigger && card !== context.candidate);

const meets = (
  state: GameState,
  seat: number,
  source: Source,
  condition: Condition,
  context: WindowContext,
): boolean => {
  switch (condition.type) {
    case 'served': {
      const { cooking } = state;
      if (!cooking) return false;
      const count = DISH_KEYS.filter((dish) =>
        matchesFilter(state.data, condition.dish, dish, source.dish),
      ).reduce((n, dish) => n + cooking.served[dish], 0);
      return count >= (condition.min ?? 0) && count <= (condition.max ?? Infinity);
    }
    case 'can_cook_and_serve':
      return hasServableCook(state, seat, condition.dish);
    case 'regular_kinds': {
      const { regulars } = playerAt(state, seat);
      return DISH_KEYS.filter((d) => regulars[d] >= condition.each).length >= condition.kinds;
    }
    case 'has_other_secret':
      return flavorTargets(state, seat, source).length > 0;
    case 'learned_another_card':
      return context.learned !== source.card;
    case 'has_replacement_candidate':
      return retireTargets(state, context).length >= condition.min;
  }
};

/** その時機に、条件を満たしていて費用を払えるカードと定番。カードの番号順に並べる。 */
export const sourcesAt = (
  state: GameState,
  seat: number,
  timing: Timing,
  context: WindowContext = {},
): Source[] => {
  const { data, shelf, players } = state;
  if (shelf.length === 0 && players.every((x) => x.secrets.length + x.specialties.length === 0)) {
    return [];
  }
  const player = playerAt(state, seat);
  const found: Source[] = [];
  for (const { card, dish } of readyCards(state, seat)) {
    if (data.cards[card].timing === timing) found.push({ id: card, card, via: 'own', dish });
  }

  const staple = stealingStaple(state);
  const own = stealingCard(state, seat);
  const stealer = own ?? staple;
  if (
    stealer !== null &&
    (own !== null || stapleReady(state, seat, stealer, data.cards[stealer].staple))
  ) {
    const [via, prefix] =
      own !== null
        ? (['steal', stealer] as const)
        : (['staple_steal', `staple.${stealer}`] as const);
    for (const [i, other] of players.entries()) {
      if (i === seat) continue;
      for (const { card, flavor, dish } of other.secrets) {
        if (flavor === 0 || card === stealer || data.cards[card].timing !== timing) continue;
        found.push({ id: `${prefix}.${card}`, card, via, dish });
      }
    }
  }

  for (const { card, dish } of shelf) {
    const def = data.cards[card].staple;
    if (def.timing !== timing || card === context.trigger) continue;
    if (!stapleReady(state, seat, card, def)) continue;
    const payable = def.cost.every(
      (c) => c.type === 'coins' || player.goods[c.good] >= amountOf(data, c.amount),
    );
    if (payable) found.push({ id: `staple.${card}`, card, via: 'staple', dish });
  }

  return found
    .filter((source) => {
      if (sourceCoins(state, source) > player.coins) return false;
      const def = data.cards[source.card];
      const { conditions } = source.via === 'staple' ? def.staple : def.secret;
      return conditions.every((condition) => meets(state, seat, source, condition, context));
    })
    .sort((a, b) => data.cards[a.card].no - data.cards[b.card].no);
};

/** 選んで使うもの(必ず適用する定番を除く) */
export const isChosen = (state: GameState, source: Source): boolean =>
  source.via !== 'staple' || state.data.cards[source.card].staple.optional;

/** 得る順番で結果が変わらないので、選ばせずに行う効果 */
const PLAIN_GAINS: readonly Effect['type'][] = ['gain_coins', 'gain_reputation', 'subtract_meals'];

/**
 * 選択肢に出さず、自動で適用する定番か。
 * 損をしない効果(余熱の薪、氷室の魚)と、必ず行う効果のうち順番で結果が変わらないものである。
 */
export const isAutomatic = (state: GameState, source: Source): boolean => {
  if (source.via !== 'staple') return false;
  return effectsOf(state, source).every(
    (e) =>
      PLAIN_GAINS.includes(e.type) ||
      e.type === 'waive_ingredient' ||
      e.type === 'keep_fish' ||
      (e.type === 'add_price' && !state.data.cards[source.card].staple.optional) ||
      (e.type === 'gain_goods' && e.good.by !== 'choice'),
  );
};

/** 部分集合のうち、同じ「盗み食い」を2回使わないもの。元の並びを保つ。 */
export const combinationsOf = (sources: readonly Source[]): Source[][] =>
  sources
    .reduce<Source[][]>((sets, x) => [...sets, ...sets.map((set) => [...set, x])], [[]])
    .filter((set) => set.filter((x) => x.via === 'steal' || x.via === 'staple_steal').length <= 1);

export const suffix = (sources: readonly Source[]): string =>
  sources.map((x) => `+${x.id}`).join('');
