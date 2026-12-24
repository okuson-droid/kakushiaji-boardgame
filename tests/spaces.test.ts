import { describe, expect, it } from 'vitest';
import type { SpaceKey } from '../src/data';
import type { GameState } from '../src/game';
import { ids, p, play, turnState } from './helpers/state';

const canPlaceAt = (space: SpaceKey, edit: (s: GameState) => void = () => {}) =>
  ids(turnState(edit)).some((id) => id === `place:${space}` || id.startsWith(`place:${space}:`));
const late = (s: GameState) => void (s.round = 12);

describe('置ける条件', () => {
  // rules v0.2 6.1〜6.4
  it.each([
    'rice_market',
    'bean_market',
    'flour_market',
    'greens_market',
    'fish_market',
    'wood_market',
    'carpenter',
    'agency',
    'master',
    'rooster',
    'broker',
    'plasterer',
    'big_market',
    'catering',
    'festival',
  ] as const)('「1人まで」の %s には、奉公人がいると置けない', (space) => {
    const ready = (s: GameState) => {
      late(s);
      Object.assign(p(s, 0), { coins: 10, seats: 3, hand: ['mekiki'] });
    };
    expect(canPlaceAt(space, ready)).toBe(true);
    for (const owner of [0, 1]) {
      expect(
        canPlaceAt(space, (s) => {
          ready(s);
          s.placed[space] = [owner];
        }),
      ).toBe(false);
    }
  });

  // rules v0.2 6.3
  it('行商と皿洗いには、何人でも置ける', () => {
    for (const space of ['peddler', 'dishwash'] as const) {
      expect(canPlaceAt(space, (s) => void (s.placed[space] = [0, 1, 1]))).toBe(true);
    }
  });

  // rules v0.2 6.1・6.5
  it('自分の厨房には1ラウンドに1人だけ置ける。他の席の使用は影響しない', () => {
    expect(canPlaceAt('kitchen', (s) => void (p(s, 1).kitchenUsed = true))).toBe(true);
    expect(canPlaceAt('kitchen', (s) => void (p(s, 0).kitchenUsed = true))).toBe(false);
  });

  // rules v0.2 6.1・6.4(開くラウンドの境目)
  it('閉じているマスには置けない', () => {
    for (const [space, round] of [
      ['broker', 5],
      ['big_market', 8],
      ['festival', 11],
    ] as const) {
      const at = (n: number) => canPlaceAt(space, (s) => void (s.round = n));
      expect([at(round - 1), at(round)]).toEqual([false, true]);
    }
  });

  // rules v0.2 6.2・6.3・6.4(払える額の境目)
  it.each([
    ['carpenter', 3],
    ['plasterer', 3],
    ['agency', 4],
    ['peddler', 1],
    ['festival', 4],
  ] as const)('%s は、金%i を払えないと置けない', (space, cost) => {
    const withCoins = (coins: number) =>
      canPlaceAt(space, (s) => {
        late(s);
        Object.assign(p(s, 0), { coins, seats: 3 });
      });
    expect([withCoins(cost - 1), withCoins(cost)]).toEqual([false, true]);
  });

  // rules v0.2 6.2(大工)・6.4(左官)
  it('大工と左官は、上限の設備を選べず、両方が上限なら置けない', () => {
    const build = (seats: number, stoves: number) =>
      ids(
        turnState((s) => {
          s.round = 5;
          Object.assign(p(s, 0), { seats, stoves });
        }),
      ).filter((id) => /carpenter|plasterer/.test(id));
    expect(build(4, 3)).toEqual([
      'place:carpenter:seat',
      'place:carpenter:stove',
      'place:plasterer:seat',
      'place:plasterer:stove',
    ]);
    expect(build(5, 3)).toEqual(['place:carpenter:stove', 'place:plasterer:stove']);
    expect(build(4, 4)).toEqual(['place:carpenter:seat', 'place:plasterer:seat']);
    expect(build(5, 4)).toEqual([]);
  });

  // rules v0.2 6.2(口入れ屋)。雇った人数は、加わる予定の奉公人を含む(2.1)。
  it.each([
    [2, 0, 2, false],
    [2, 0, 3, true],
    [2, 1, 3, false],
    [2, 1, 4, true],
    [4, 0, 5, true],
    [5, 0, 5, false],
    [4, 1, 6, false],
  ])('口入れ屋: 奉公人%i、加わる予定%i、席%i なら %s', (workers, joining, seats, ok) => {
    expect(
      canPlaceAt('agency', (s) => void Object.assign(p(s, 0), { workers, joining, seats })),
    ).toBe(ok);
  });

  // rules v0.2 6.2(師匠の家・一番鶏)
  it('師匠の家は手札が0枚だと置けない。一番鶏は置ける', () => {
    expect(canPlaceAt('master')).toBe(false);
    expect(canPlaceAt('master', (s) => void (p(s, 0).hand = ['mekiki']))).toBe(true);
    expect(canPlaceAt('rooster')).toBe(true);
  });

  // rules v0.2 6.4(仕出し)
  it('仕出しは、材料を払える料理がないと置けない', () => {
    const at = (rice: number) =>
      canPlaceAt('catering', (s) => {
        late(s);
        p(s, 0).goods = { rice, bean: 0, flour: 0, greens: 1, fish: 0, wood: 0 };
      });
    expect([at(0), at(1)]).toEqual([false, true]);
  });
});

describe('マスの効果', () => {
  // rules v0.2 6.2(市場)
  it('市場は、溜まりをすべて得て0にする。溜まりが0でも置ける', () => {
    const state = turnState((s) => void (s.piles.wood_market = 9));
    const after = play(state, 'place:wood_market');
    expect(p(after, 0).goods.wood).toBe(1 + 9);
    expect(after.piles.wood_market).toBe(0);
    const empty = turnState((s) => void (s.piles.wood_market = 0));
    expect(p(play(empty, 'place:wood_market'), 0).goods.wood).toBe(1);
  });

  // rules v0.2 6.2(大工)・6.4(左官)
  it('大工と左官は、金3で席かかまどを1増やす', () => {
    const state = turnState((s) => void (s.round = 5));
    for (const space of ['carpenter', 'plasterer']) {
      expect(p(play(state, `place:${space}:seat`), 0)).toMatchObject({
        coins: 1,
        seats: 3,
        stoves: 2,
      });
      expect(p(play(state, `place:${space}:stove`), 0)).toMatchObject({
        coins: 1,
        seats: 2,
        stoves: 3,
      });
    }
  });

  // rules v0.2 6.2(口入れ屋)
  it('口入れ屋は、金4で次のラウンドから加わる奉公人を1増やす', () => {
    const after = play(
      turnState((s) => void (p(s, 0).seats = 3)),
      'place:agency',
    );
    expect(p(after, 0)).toMatchObject({ coins: 0, workers: 2, joining: 1, unplaced: 1 });
  });

  // rules v0.2 6.3(行商)
  it('行商は、金1で好きな品物を1以上3まで得る', () => {
    const placed = play(turnState(), 'place:peddler');
    expect(p(placed, 0).coins).toBe(3);
    expect(ids(placed)).not.toContain('good:done');
    const one = play(placed, 'good:fish');
    expect(ids(one)).toContain('good:done');
    expect(play(one, 'good:done').pending?.player).toBe(1);
    const three = play(one, 'good:fish', 'good:wood');
    expect(p(three, 0).goods).toMatchObject({ fish: 2, wood: 2 });
    expect(three.pending?.player).toBe(1);
  });

  // rules v0.2 6.3(皿洗い)・6.4(祭り)
  it('皿洗いは金2を得る。祭りは金4で評判2を得る', () => {
    expect(p(play(turnState(), 'place:dishwash'), 0).coins).toBe(6);
    expect(p(play(turnState(late), 'place:festival'), 0)).toMatchObject({
      coins: 0,
      reputation: 2,
    });
  });

  // rules v0.2 6.4(仲買)
  it('仲買は、好きな品物を4まで得る', () => {
    const after = play(
      turnState(late),
      ...['place:broker', 'good:flour', 'good:flour', 'good:flour', 'good:flour'],
    );
    expect(p(after, 0)).toMatchObject({ coins: 4, goods: { flour: 4 } });
    expect(after.pending?.player).toBe(1);
  });

  // rules v0.2 6.4(大市)
  it('大市は、好きな品物を5まで得る。同じ種類は2個まで', () => {
    const two = play(turnState(late), 'place:big_market', 'good:fish', 'good:fish');
    expect(ids(two)).not.toContain('good:fish');
    const after = play(two, 'good:rice', 'good:rice', 'good:wood');
    expect(p(after, 0).goods).toMatchObject({ fish: 2, rice: 3, wood: 2 });
    expect(after.pending?.player).toBe(1);
  });

  // rules v0.2 6.2(一番鶏)。金3の境目。
  it('一番鶏は、金3を払えば覚えてよい。払えなければ覚えずに進む', () => {
    const at = (coins: number) =>
      play(
        turnState((s) => void Object.assign(p(s, 0), { coins, hand: ['mekiki'] })),
        'place:rooster',
      );
    expect(ids(at(3))).toEqual(['learn:mekiki:secret', 'learn:mekiki:specialty', 'learn:none']);
    expect(p(play(at(3), 'learn:mekiki:secret'), 0)).toMatchObject({ coins: 0, hand: [] });
    expect(p(play(at(3), 'learn:none'), 0)).toMatchObject({ coins: 3, hand: ['mekiki'] });
    expect(at(2).pending?.player).toBe(1);
    expect(at(2).events).toContainEqual(
      expect.objectContaining({ type: 'auto_chosen', seat: 0, optionId: 'learn:none' }),
    );
  });

  // rules v0.2 6.4(仕出し)
  it('仕出しは、料理を1皿作り、空席がなくても1皿出せる。迎えた客の数に数えない', () => {
    const state = play(
      turnState((s) => {
        late(s);
        p(s, 0).served = 2;
        p(s, 0).dishes.nabe = 1;
        s.customerRow = ['nabe', 'onigiri'];
      }),
      'place:catering',
    );
    // かまどの数にも、厨房に置いたかにも関わらない
    expect(ids(state)).toEqual(['cook:onigiri', 'cook:hiyayakko', 'cook:nimono']);
    const cooked = play(state, 'cook:onigiri');
    expect(ids(cooked)).toEqual(['serve:onigiri:onigiri', 'serve:nabe:nabe', 'serve:done']);
    const served = play(cooked, 'serve:nabe:nabe');
    expect(p(served, 0)).toMatchObject({
      coins: 10,
      reputation: 2,
      served: 2,
      kitchenUsed: false,
      dishes: { nabe: 0, onigiri: 1 },
      regulars: { nabe: 1 },
    });
    expect(served.pending?.player).toBe(1);
    expect(p(play(cooked, 'serve:done'), 0).dishes).toMatchObject({ nabe: 1, onigiri: 1 });
  });
});
