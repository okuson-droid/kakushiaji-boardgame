// カードを場に置いた局面と、初期定番を入れ替えた局面(指示書 sim-01 の S1-D・S1-E)。
// 検証のための設定であり、ルールの変更ではない。createGame の直後の、手札を除く選択の前に使う。
import { DISH_KEYS, type CardKey } from '../src/data';
import type { GameState } from '../src/game';

export type CardSetup =
  { type: 'field'; card: CardKey; as: 'secret' | 'specialty' } | { type: 'staple'; card: CardKey };

/** 手札が変わったので、手札から除く選択肢を作り直す。 */
const refreshPending = (s: GameState): void => {
  if (s.pending?.kind !== 'remove_card') throw new Error('準備の途中ではない');
  const hand = s.players[s.pending.player]?.hand ?? [];
  s.pending = {
    ...s.pending,
    options: hand.map((card) => ({ id: `remove:${card}`, kind: 'remove_card', card })),
  };
};

const startable = (s: GameState, card: CardKey) => s.data.cards[card].onLearn === null;

/** card のあった場所に、other を入れる。 */
const replace = (s: GameState, card: CardKey, other: CardKey): void => {
  const swap = (cards: CardKey[]) => cards.map((x) => (x === card ? other : x));
  for (const player of s.players) player.hand = swap(player.hand);
  s.undealt = swap(s.undealt);
  s.shelf = s.shelf.map((x) => (x.card === card ? { ...x, card: other } : x));
};

export const applySetup = (state: GameState, setup: CardSetup, seat: number): GameState => {
  const { data, ...rest } = state;
  const s: GameState = { ...structuredClone(rest), data };
  const { card } = setup;
  if (setup.type === 'staple') {
    const [first] = s.shelf;
    if (!first || !startable(s, card)) throw new Error(`初期定番にできない: ${card}`);
    const shelved = s.shelf.some((x) => x.card === card);
    // すでに初期定番なら、そのままにする。
    if (!shelved) {
      replace(s, card, first.card);
      s.shelf = s.shelf.map((x, i) => (i === 0 ? { ...x, card } : x));
    }
    refreshPending(s);
    return s;
  }
  if (!s.undealt.includes(card)) {
    const onShelf = s.shelf.some((x) => x.card === card);
    const other = s.undealt.find((x) => !onShelf || startable(s, x));
    if (other === undefined) throw new Error('入れ替えるカードがない');
    s.undealt = s.undealt.filter((x) => x !== other);
    replace(s, card, other);
  } else {
    s.undealt = s.undealt.filter((x) => x !== card);
  }
  const player = s.players[seat];
  if (!player) throw new Error(`席がない: ${seat}`);
  // 看板料理には、客カードがいちばん多い料理を記す。
  const { dishes } = s.data;
  const most = [...DISH_KEYS].sort((a, b) => dishes[b].customerCards - dishes[a].customerCards)[0];
  const dish = startable(s, card) ? null : (most ?? null);
  if (setup.as === 'specialty') player.specialties.push({ card, dish });
  else player.secrets.push({ card, flavor: s.data.cards[card].uses, dish });
  refreshPending(s);
  return s;
};
