import { describe, expect, it } from 'vitest';
import { getOptions, type GameState } from '../src/game';
import { ids, p, play, taskState, testData, turnState } from './helpers/state';

/** 指定したラウンドの開始フェイズを行った直後 */
const startOf = (round: number, players: 3 | 4 = 4, edit: (s: GameState) => void = () => {}) =>
  taskState(
    [{ type: 'start_round' }],
    (s) => {
      s.round = round - 1;
      s.customerDeck.push(...s.customerRow.splice(0));
      for (const key of Object.keys(s.piles)) s.piles[key as 'rice_market'] = 0;
      edit(s);
    },
    players,
  );
const cleanup = (edit: (s: GameState) => void) => taskState([{ type: 'cleanup' }], edit);

describe('開始フェイズ', () => {
  // rules v0.2 5.1 手順1・6.4
  it.each([
    [4, []],
    [5, ['broker', 'plasterer']],
    [7, ['broker', 'plasterer']],
    [8, ['broker', 'plasterer', 'big_market', 'catering']],
    [10, ['broker', 'plasterer', 'big_market', 'catering']],
    [11, ['broker', 'plasterer', 'big_market', 'catering', 'festival']],
  ])('第%iラウンドに開いている、節で開くマス', (round, open) => {
    const state = startOf(round);
    const spaces = getOptions(state).flatMap((o) => (o.kind === 'place' ? [o.space] : []));
    const season = ['broker', 'plasterer', 'big_market', 'catering', 'festival'];
    expect([...new Set(spaces)].filter((space) => season.includes(space))).toEqual(open);
  });

  // rules v0.2 5.1 手順2
  it('次のラウンドから加わる奉公人が加わり、全員が未配置になる', () => {
    const state = startOf(2, 4, (s) => {
      p(s, 1).joining = 1;
      p(s, 1).unplaced = 0;
    });
    expect(p(state, 1)).toMatchObject({ workers: 3, joining: 0, unplaced: 3 });
    expect(p(state, 0)).toMatchObject({ workers: 2, unplaced: 2 });
  });

  // rules v0.2 5.1 手順3・13章
  it.each([
    [4, [2, 2, 2, 3, 3, 4]],
    [3, [2, 2, 2, 2, 2, 3]],
  ] as const)('溜まりに加える数(%i人)。残っている溜まりに足す', (players, refill) => {
    expect(Object.values(startOf(2, players).piles)).toEqual(refill);
    const kept = startOf(2, players, (s) => void (s.piles.rice_market = 5));
    expect(kept.piles.rice_market).toBe(7);
  });

  // rules v0.2 5.1 手順4・13章(節の最初と最後のラウンド)
  it.each([
    [
      4,
      [
        [1, 6],
        [4, 6],
        [5, 8],
        [7, 8],
        [8, 10],
        [10, 10],
        [11, 12],
        [12, 12],
      ],
    ],
    [
      3,
      [
        [1, 5],
        [4, 5],
        [5, 6],
        [7, 6],
        [8, 8],
        [10, 8],
        [11, 10],
        [12, 10],
      ],
    ],
  ] as const)('客列に加える枚数(%i人)', (players, table) => {
    for (const [round, count] of table) {
      expect(startOf(round, players).customerRow).toHaveLength(count);
    }
  });

  // rules v0.2 2.2
  it('山札が足りないとき、捨て札を混ぜて続ける', () => {
    const state = startOf(1, 4, (s) => {
      s.customerDiscard = s.customerDeck.splice(2);
      s.customerDeck = ['nabe', 'nabe'];
      s.customerDiscard = Array(10).fill('dango');
    });
    expect(state.customerRow).toEqual(['nabe', 'nabe', 'dango', 'dango', 'dango', 'dango']);
    expect(state.customerDeck).toHaveLength(6);
    expect(state.customerDiscard).toEqual([]);
    expect(state.events).toContainEqual(
      expect.objectContaining({ type: 'customer_deck_reshuffled', count: 10 }),
    );
  });

  // rules v0.2 2.2
  it('捨て札を混ぜても足りないときは、ある分だけで行う', () => {
    const state = startOf(1, 4, (s) => {
      s.customerDeck = ['nabe'];
      s.customerDiscard = ['dango'];
    });
    expect(state.customerRow).toEqual(['nabe', 'dango']);
  });
});

describe('仕事フェイズ', () => {
  // rules v0.2 5.2
  it('スタートプレイヤーから時計回りに手番を行う', () => {
    let state = taskState([{ type: 'next_turn', after: null }], (s) => void (s.startPlayer = 2));
    const order: number[] = [];
    for (let i = 0; i < 6; i += 1) {
      order.push(state.pending?.player ?? -1);
      state = play(state, 'place:dishwash');
    }
    expect(order).toEqual([2, 3, 0, 1, 2, 3]);
  });

  // rules v0.2 5.2
  it('未配置の奉公人がいない席を飛ばし、最後は1人が続けて行う', () => {
    let state = turnState((s) => {
      p(s, 0).unplaced = 3;
      p(s, 1).unplaced = 0;
      p(s, 2).unplaced = 1;
      p(s, 3).unplaced = 0;
    });
    const order: number[] = [];
    while (state.round === 1) {
      order.push(state.pending?.player ?? -1);
      state = play(state, 'place:dishwash');
    }
    expect(order).toEqual([0, 2, 0, 0]);
  });

  // rules v0.2 5.2 手順2
  it('置かずに手番を終えられない。皿洗いには常に置ける', () => {
    const state = turnState((s) => void s.placed.dishwash.push(1, 1, 2));
    expect(ids(state)).toContain('place:dishwash');
    expect(getOptions(state).every((o) => o.kind === 'place')).toBe(true);
  });
});

describe('節季フェイズ', () => {
  const meal = (edit: (s: GameState) => void) =>
    taskState([{ type: 'meal', seat: 0, remaining: 2 }], edit);

  // rules v0.2 10章
  it('第4・第7・第10・第12ラウンドだけ、手番順に行う', () => {
    for (let round = 1; round <= 12; round += 1) {
      const state = taskState([{ type: 'next_turn', after: 3 }], (s) => {
        s.round = round;
        s.startPlayer = 1;
        for (const player of s.players) player.unplaced = 0;
      });
      const isMeal = [4, 7, 10, 12].includes(round);
      expect(state.pending?.kind).toBe(isMeal ? 'meal' : 'place');
      if (isMeal) expect(state.pending?.player).toBe(1);
    }
  });

  // rules v0.2 10章
  it('必要な人数分は奉公人の数で、次のラウンドから加わる奉公人を数えない', () => {
    const state = taskState([{ type: 'start_meal' }], (s) => {
      p(s, 0).workers = 3;
      p(s, 0).joining = 1;
    });
    expect(state.tasks[0]).toMatchObject({ type: 'meal', seat: 0, remaining: 3 });
  });

  // rules v0.2 10章
  it('1人分は、料理1皿か食材2個である。薪は使えない', () => {
    const state = meal((s) => {
      p(s, 0).goods = { rice: 2, bean: 1, flour: 0, greens: 0, fish: 0, wood: 5 };
      p(s, 0).dishes.nabe = 1;
    });
    expect(ids(state)).toEqual([
      'meal:dish:nabe',
      'meal:food:rice+rice',
      'meal:food:rice+bean',
      'meal:done',
    ]);
    const after = play(state, 'meal:dish:nabe', 'meal:food:rice+bean');
    expect(p(after, 0).dishes.nabe).toBe(0);
    expect(p(after, 0).goods).toMatchObject({ rice: 1, bean: 0, wood: 5 });
    expect(p(after, 0).reputation).toBe(0);
    expect(p(after, 0).mealDone).toBe(true);
  });

  // rules v0.2 10章
  it('払わなかった1人分につき評判を2失う。0人分を選べて、評判は0未満になる', () => {
    const state = meal(() => {});
    expect(p(play(state, 'meal:done'), 0).reputation).toBe(-4);
    expect(p(play(state, 'meal:food:rice+bean'), 0).reputation).toBe(-2);
  });
});

describe('片付けフェイズ', () => {
  // rules v0.2 11章 手順2〜4
  it('料理と魚と客列を捨てる。ほかの品物と金は持ち越す', () => {
    const state = cleanup((s) => {
      p(s, 0).dishes.sushi = 2;
      p(s, 0).goods = { rice: 1, bean: 2, flour: 3, greens: 4, fish: 5, wood: 6 };
      s.customerRow = ['nabe', 'dango'];
      s.customerDiscard = ['sushi'];
      s.customerDeck = Array(20).fill('nimono');
    });
    expect(p(state, 0).dishes.sushi).toBe(0);
    expect(p(state, 0).goods).toEqual({ rice: 1, bean: 2, flour: 3, greens: 4, fish: 0, wood: 6 });
    expect(p(state, 0).coins).toBe(4);
    expect(state.customerDiscard).toEqual(['sushi', 'nabe', 'dango']);
    expect(state.customerRow).toEqual(Array(6).fill('nimono'));
  });

  // rules v0.2 11章 手順5
  it('奉公人を戻し、このラウンドの記録を消す', () => {
    const state = cleanup((s) => {
      Object.assign(p(s, 0), { unplaced: 0, served: 2, kitchenUsed: true, mealDone: true });
      s.placed.dishwash = [0, 0];
    });
    expect(p(state, 0)).toMatchObject({
      unplaced: 2,
      served: 0,
      kitchenUsed: false,
      mealDone: false,
    });
    expect(Object.values(state.placed).every((seats) => seats.length === 0)).toBe(true);
  });

  // rules v0.2 11章 手順6
  it('一番鶏に最後に置いた人が、次のスタートプレイヤーになる。いなければ変わらない', () => {
    expect(cleanup((s) => void (s.placed.rooster = [1, 3])).startPlayer).toBe(3);
    expect(cleanup((s) => void (s.startPlayer = 2)).startPlayer).toBe(2);
  });

  // rules v0.2 9.3・11章 手順7
  it('定番棚の枠数は、第4ラウンドの片付けで3、第7ラウンドの片付けで4になる', () => {
    const slots = Array.from({ length: 11 }, (_, i) => {
      const round = i + 1;
      return cleanup((s) => {
        s.round = round;
        s.shelfSlots = round <= 4 ? 2 : round <= 7 ? 3 : 4;
      }).shelfSlots;
    });
    expect(slots).toEqual([2, 2, 2, 3, 3, 3, 4, 4, 4, 4, 4]);
  });

  // rules v0.2 11章 手順8
  it('第12ラウンドで終わる。第11ラウンドでは終わらない', () => {
    const end = (round: number) => cleanup((s) => void (s.round = round));
    expect(end(12)).toMatchObject({ phase: 'ended', pending: null, round: 12 });
    expect(end(11)).toMatchObject({ phase: 'work', round: 12 });
    expect(testData.rules.rounds).toBe(12);
  });
});
