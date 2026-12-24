import { describe, expect, it } from 'vitest';
import { createGame, getOptions, viewFor } from '../src/game';
import { p, play, testData, turnState } from './helpers/state';

describe('非公開情報', () => {
  // rules v0.2 14章
  it('他の席の手札・選ばなかったカード・配られなかったカード・山札の並びを返さない', () => {
    let state = createGame({ players: 4 }, 3, testData);
    state = play(state, getOptions(state)[0]?.id ?? '');
    const own = viewFor(state, 0);
    expect(own.players[0]).toMatchObject({
      hand: p(state, 0).hand,
      rejected: p(state, 0).rejected,
      handCount: 9,
    });
    for (const seat of [1, 2, 3, -1]) {
      const view = viewFor(state, seat);
      expect(view.players[0]).toMatchObject({ hand: null, rejected: null, handCount: 9 });
      expect(view.pending).toMatchObject({ player: 0, options: [] });
      expect(view.events.some((e) => e.type === 'card_removed')).toBe(false);
      for (const key of ['customerDeck', 'undealt', 'rng', 'tasks']) {
        expect(view).not.toHaveProperty(key);
      }
    }
    expect(own.pending?.options).toHaveLength(9);
    expect(own.events.some((e) => e.type === 'card_removed')).toBe(true);
  });

  // rules v0.2 14章
  it('覚えるカードの選択肢は本人だけに見せる。公開の選択肢は全員に見せる', () => {
    const state = turnState((s) => void (p(s, 0).hand = ['mekiki', 'onabe']));
    expect(viewFor(state, 1).pending?.options.length).toBeGreaterThan(0);
    const learning = play(state, 'place:master');
    expect(viewFor(learning, 0).pending?.options).toHaveLength(4);
    expect(viewFor(learning, 1).pending).toMatchObject({ kind: 'learn', options: [] });
  });
});

describe('決定性', () => {
  // ルールの条項には対応しない(指示書 02 の6章)
  it('同じシードで同じ局面になり、違うシードで変わる', () => {
    const make = (seed: number) => createGame({ players: 4 }, seed, testData);
    expect(make(7)).toEqual(make(7));
    expect(make(7).players).not.toEqual(make(8).players);
    // 32ビットを超えるシードも区別する
    expect(make(7).rng).not.toEqual(make(7 + 2 ** 32).rng);
  });

  it('データの数値を変えると、対局に反映される', () => {
    const data = structuredClone(testData);
    data.rules.startCoins = 9;
    expect(p(createGame({ players: 4 }, 1, data), 0).coins).toBe(9);
  });
});
