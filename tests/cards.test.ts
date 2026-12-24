import { describe, expect, it } from 'vitest';
import type { CardKey } from '../src/data';
import type { GameState } from '../src/game';
import { ids, p, play, turnState } from './helpers/state';

const secret = (card: CardKey, flavor = 1) => ({ card, flavor, dish: null });
const staple = (card: CardKey, founder: number | null = null) => ({ card, founder, dish: null });
const master = (edit: (s: GameState) => void) => play(turnState(edit), 'place:master');

describe('覚える', () => {
  // rules v0.2 9.1 手順1〜4
  it('秘伝は回数と同じ数の隠し味を載せ、名物は載せない。師匠の家は金を払わない', () => {
    const state = master((s) => void (p(s, 0).hand = ['mekiki', 'onabe']));
    expect(ids(state)).toEqual([
      'learn:mekiki:secret',
      'learn:mekiki:specialty',
      'learn:onabe:secret',
      'learn:onabe:specialty',
    ]);
    expect(p(play(state, 'learn:onabe:secret'), 0)).toMatchObject({
      coins: 4,
      hand: ['mekiki'],
      secrets: [{ card: 'onabe', flavor: 2 }],
      specialties: [],
      specialtiesPlayed: 0,
    });
    expect(p(play(state, 'learn:mekiki:specialty'), 0)).toMatchObject({
      hand: ['onabe'],
      secrets: [],
      specialties: [{ card: 'mekiki' }],
      specialtiesPlayed: 1,
    });
  });

  // rules v0.2 9.1 手順2(枚数の境目)
  it('名物は、ゲーム中に2枚まで', () => {
    const at = (specialtiesPlayed: number) =>
      ids(
        master((s) => {
          Object.assign(p(s, 0), { hand: ['mekiki', 'onabe'], specialtiesPlayed });
        }),
      ).filter((id) => id.endsWith(':specialty')).length;
    expect([at(1), at(2)]).toEqual([2, 0]);
  });

  // rules v0.2 9.1 手順3
  it('秘伝が2枚あるときは、1枚を選んで教える。1枚なら教えない', () => {
    const state = master((s) => {
      p(s, 0).hand = ['mekiki'];
      p(s, 0).secrets = [secret('onabe', 2), secret('himuro', 3)];
      s.shelf = [staple('oiri')];
    });
    expect(ids(state)).toEqual([
      'learn:mekiki:secret:onabe',
      'learn:mekiki:secret:himuro',
      'learn:mekiki:specialty',
    ]);
    const after = play(state, 'learn:mekiki:secret:onabe');
    expect(p(after, 0).secrets.map((x) => x.card)).toEqual(['himuro', 'mekiki']);
    expect(p(after, 0).reputation).toBe(1);
    expect(after.shelf).toEqual([staple('oiri'), staple('onabe', 0)]);

    const one = master((s) => {
      p(s, 0).hand = ['mekiki'];
      p(s, 0).secrets = [secret('onabe')];
    });
    expect(ids(one)).toEqual(['learn:mekiki:secret', 'learn:mekiki:specialty']);
  });
});

describe('定番棚', () => {
  const teach = (shelf: CardKey[], shelfSlots: number) =>
    play(
      master((s) => {
        p(s, 0).hand = ['mekiki'];
        p(s, 0).secrets = [secret('onabe'), secret('himuro')];
        s.shelf = shelf.map((card) => staple(card));
        s.shelfSlots = shelfSlots;
      }),
      'learn:mekiki:secret:himuro',
    );

  // rules v0.2 9.4・9.5(枠数の境目)
  it('新しい定番は末尾に入る。枠を超えると、いちばん古い定番が廃れる', () => {
    const over = teach(['oiri', 'yatai'], 2);
    expect(over.shelf.map((x) => x.card)).toEqual(['yatai', 'himuro']);
    expect(over.retired).toEqual(['oiri']);
    const fits = teach(['oiri', 'yatai'], 3);
    expect(fits.shelf.map((x) => x.card)).toEqual(['oiri', 'yatai', 'himuro']);
    expect(fits.retired).toEqual([]);
  });

  // rules v0.2 9.4 手順1
  it('元祖は評判1を得る。出来事は、評判・定番・廃れた・覚えたの順に出る', () => {
    const state = teach(['oiri', 'yatai'], 2);
    expect(p(state, 0).reputation).toBe(1);
    expect(state.events.map((e) => e.type).slice(0, 5)).toEqual([
      'secret_taught',
      'reputation_changed',
      'became_staple',
      'staple_retired',
      'card_learned',
    ]);
  });
});
