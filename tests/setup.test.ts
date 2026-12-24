import { describe, expect, it } from 'vitest';
import { CARD_KEYS } from '../src/data';
import { createGame, getOptions, type GameConfig } from '../src/game';
import { noCards, p, play, testData, turnState } from './helpers/state';

const start = (config: GameConfig, seed = 1) => createGame(config, seed, testData);

describe('準備', () => {
  // rules v0.2 4章 手順2・6
  it('初期値で始まる', () => {
    const state = start({ players: 4 });
    expect(state.players).toHaveLength(4);
    for (const player of state.players) {
      expect(player).toMatchObject({
        coins: 4,
        reputation: 0,
        goods: { rice: 1, bean: 1, flour: 0, greens: 1, fish: 0, wood: 1 },
        workers: 2,
        seats: 2,
        stoves: 2,
        joining: 0,
      });
    }
    expect(Object.values(state.piles)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(state.customerDeck).toHaveLength(48);
    expect(state.shelfSlots).toBe(2);
  });

  // rules v0.2 4章 手順1・3
  it('初期定番は元祖のいない2枚で、看板料理を含まない。スタートプレイヤーはシードで変わる', () => {
    const starts = new Set<number>();
    for (let seed = 0; seed < 200; seed += 1) {
      const state = start({ players: 4 }, seed);
      starts.add(state.startPlayer);
      expect(state.shelf).toHaveLength(2);
      expect(state.shelf[0]?.card).not.toBe(state.shelf[1]?.card);
      for (const staple of state.shelf) {
        expect(staple.founder).toBeNull();
        expect(staple.card).not.toBe('kanban_ryori');
      }
    }
    expect([...starts].sort()).toEqual([0, 1, 2, 3]);
  });

  // rules v0.2 4章 手順4
  it('10枚から3枚を除いて7枚を選ぶ。席の番号順に行う', () => {
    let state = start({ players: 4 });
    for (let seat = 0; seat < 4; seat += 1) {
      const dealt = p(state, seat).hand;
      expect(dealt).toHaveLength(10);
      for (let i = 0; i < 3; i += 1) {
        expect(state.pending).toMatchObject({ player: seat, kind: 'remove_card' });
        expect(getOptions(state)).toHaveLength(10 - i);
        state = play(state, `remove:${p(state, seat).hand[0]}`);
      }
      expect(p(state, seat).hand).toEqual(dealt.slice(3));
      expect(p(state, seat).rejected).toEqual(dealt.slice(0, 3));
    }
    expect(state).toMatchObject({ phase: 'work', round: 1 });
  });

  // rules v0.2 4章・13章
  it('配られないカードは、4人プレイで2枚、3人プレイで12枚である', () => {
    for (const [players, undealt] of [
      [4, 2],
      [3, 12],
    ] as const) {
      const state = start({ players });
      expect(state.undealt).toHaveLength(undealt);
      const all = [
        ...state.undealt,
        ...state.shelf.map((staple) => staple.card),
        ...state.players.flatMap((player) => player.hand),
      ];
      expect(all.sort()).toEqual([...CARD_KEYS].sort());
    }
  });
});

describe('fixed(指示書 02 の4章)', () => {
  it('スタートプレイヤー・初期定番・手札を指定できる。手札を指定すると選ぶ手順を行わない', () => {
    const state = start({
      players: 3,
      fixed: { startPlayer: 2, staples: ['mekiki', 'himuro'], hands: [['oiri'], [], ['yatai']] },
    });
    expect(state.startPlayer).toBe(2);
    expect(state.shelf.map((s) => s.card)).toEqual(['mekiki', 'himuro']);
    expect(state.players.map((player) => player.hand)).toEqual([['oiri'], [], ['yatai']]);
    expect(state.undealt).toHaveLength(40);
    expect(state.pending).toMatchObject({ player: 2, kind: 'place' });
  });

  it('スタートプレイヤーだけを指定できる', () => {
    const state = start({ players: 4, fixed: { startPlayer: 3 } });
    expect(state.startPlayer).toBe(3);
    expect(state.pending?.kind).toBe('remove_card');
  });

  it('カードなしにできる', () => {
    expect(turnState().shelf).toEqual([]);
    expect(turnState().undealt).toHaveLength(44);
  });

  it.each([
    ['staples だけ', { staples: [] }],
    ['hands だけ', { hands: [[], [], [], []] }],
    ['席の数の違い', { staples: [], hands: [[], [], []] }],
    ['重複', { staples: ['mekiki'], hands: [['mekiki'], [], [], []] }],
    ['看板料理の初期定番', { staples: ['kanban_ryori'], hands: [[], [], [], []] }],
    ['ない席', { startPlayer: 4 }],
  ] as const)('誤った指定を拒む: %s', (_name, fixed) => {
    expect(() => start({ players: 4, fixed: structuredClone(fixed) as never })).toThrow();
  });

  it('カードなしの設定は3人でも作れる', () => {
    expect(createGame(noCards(3), 5, testData).players).toHaveLength(3);
  });
});
