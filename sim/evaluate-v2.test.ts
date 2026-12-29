import { describe, expect, it } from 'vitest';
import { applyMove, viewFor, type GameState } from '../src/game';
import { p, play, taskState, turnState } from '../tests/helpers/state';
import { WEIGHTS_V2, evaluate, type Weights } from './evaluate';
import { COMPARISONS_V, EXPERIMENTS_V, TIMING_00B, type Batch } from './experiments';
import { playGame } from './play';
import { comparePaired, compareSwap, summarizeTurnOrder } from './turn-order';
import { variantData } from './variants';

const none = { rice: 0, bean: 0, flour: 0, greens: 0, fish: 0, wood: 0 };
const value = (state: GameState, w: Partial<Weights> = {}) =>
  evaluate(viewFor(state, 0), 0, { ...WEIGHTS_V2, turnOrder: 0, ...w }, 2);
const poor = (s: GameState) => {
  s.customerRow = [];
  Object.assign(p(s, 0), { coins: 0, goods: { ...none } });
  // 準備で起きた「ラウンドの開始」を除く(残すと、またいだ局面とみなされる)
  s.events = [];
};
/** 品物も金もない席0の手番。スタートプレイヤーは席0。 */
const bare = (edit: (s: GameState) => void, w: Partial<Weights> = {}) =>
  value(
    turnState((s) => {
      poor(s);
      edit(s);
    }),
    w,
  );

// 期待値は、指示書 sim-00b の3章から手で計算した値である。
describe('評価関数 v2', () => {
  it('3.1: 手番順は、次のスタートプレイヤーが自分になるときだけ w', () => {
    const w = { turnOrder: 10 };
    const turnOrder = (rooster: number[], start: number, round = 1) =>
      bare((s) => {
        s.round = round;
        s.startPlayer = start;
        s.placed.rooster = rooster;
        // 節季のラウンドで、まかないの不足を数えない
        p(s, 0).mealDone = true;
      }, w);
    expect(turnOrder([], 0)).toBeCloseTo(10);
    expect(turnOrder([], 1)).toBeCloseTo(0);
    expect(turnOrder([0], 1)).toBeCloseTo(10);
    // すでにスタートプレイヤーなら、一番鶏に置いても価値は変わらない
    expect(turnOrder([0], 0)).toBeCloseTo(10);
    expect(turnOrder([1], 0)).toBeCloseTo(0);
    expect(turnOrder([0, 1], 0)).toBeCloseTo(0);
    expect(turnOrder([1, 0], 1)).toBeCloseTo(10);
    expect(turnOrder([0], 0, 11)).toBeCloseTo(10);
    expect(turnOrder([0], 0, 12)).toBeCloseTo(0);
  });

  it('sim-00c: 一番鶏が空いた先手は、他の席に置き手が残る間だけ 1−r 倍にする', () => {
    const w = { turnOrder: 10, startRisk: 0.75 };
    const start = (rooster: number[], seat: number, exposed: boolean) =>
      bare((s) => {
        s.startPlayer = seat;
        s.placed.rooster = rooster;
        if (!exposed) for (const i of [1, 2, 3]) p(s, i).unplaced = 0;
      }, w);
    expect(start([], 0, true)).toBeCloseTo(2.5);
    expect(start([], 0, false)).toBeCloseTo(10);
    expect(start([0], 0, true)).toBeCloseTo(10);
    expect(start([1], 0, true)).toBeCloseTo(0);
    expect(start([], 1, true)).toBeCloseTo(0);
  });

  /** 席0がラウンド最後の配置をする手前。皿洗いで金2を得てまたぐ。 */
  const lastPlacement = (round: number, rooster: number[], start: number) =>
    turnState((s) => {
      s.round = round;
      s.startPlayer = start;
      s.placed.rooster = rooster;
      s.players.forEach((x, i) => (x.unplaced = i === 0 ? 1 : 0));
      Object.assign(p(s, 0), { coins: 0, goods: { ...none, rice: 2 } });
    });

  it('3.2: ラウンドをまたいだら、新しい客を見ず、手番順は新しいスタートプレイヤーで見る', () => {
    const crossed = applyMove(lastPlacement(1, [0], 1), 'place:dishwash');
    expect(crossed.round).toBe(2);
    crossed.customerRow = ['onigiri', 'onigiri'];
    // 金2 + 米2個。客が見えていれば、握り飯の見込みが足される
    expect(value(crossed)).toBeCloseTo(4);
    expect(value(crossed, { turnOrder: 10 })).toBeCloseTo(14);
    expect(value({ ...crossed, events: [] })).toBeGreaterThan(5);

    const lost = applyMove(lastPlacement(1, [2], 0), 'place:dishwash');
    expect(value(lost, { turnOrder: 10 })).toBeCloseTo(4);
    // 第11ラウンドの最後の配置でも、一番鶏の価値は消えない
    const toLast = applyMove(lastPlacement(11, [0], 1), 'place:dishwash');
    expect(toLast.round).toBe(12);
    // 第12ラウンドは節季なので、食材2個では1人分足りない(−8)
    expect(value(toLast, { turnOrder: 10 })).toBeCloseTo(14 - 8);
  });

  it('3.3: 魚は、残りの皿数までを1個1.0で数える', () => {
    const fish = (n: number, edit: Partial<GameState['players'][number]> = {}, round = 1) =>
      bare((s) => {
        s.round = round;
        Object.assign(p(s, 0), { goods: { ...none, fish: n }, ...edit });
      });
    expect(fish(2)).toBeCloseTo(2); // かまど2
    expect(fish(3)).toBeCloseTo(2);
    // かまど3は、設備の 4 + 1.4×11 = 19.4 を足す
    expect(fish(4, { stoves: 3 })).toBeCloseTo(3 + 19.4);
    // 第4ラウンド(節季): 2 + 超えた4個×0.5。食材6個で奉公人2人分に足りる
    expect(fish(6, {}, 4)).toBeCloseTo(4);
    // 調理できないときは v1 と同じ
    expect(fish(6, { kitchenUsed: true })).toBeCloseTo(0);
    expect(fish(6, { kitchenUsed: true }, 4)).toBeCloseTo(3);
  });

  it('3.3: 調理の途中では、作った皿数だけ数える魚が減る', () => {
    const start = turnState((s) => {
      poor(s);
      p(s, 0).goods = { ...none, rice: 1, fish: 4, wood: 2 };
      s.customerRow = ['yakizakana'];
    });
    const cooked = play(start, 'place:kitchen', 'cook:yakizakana');
    const { coins, reputation } = cooked.data.dishes.yakizakana;
    // 料理×0.95 + 残りの米1 + 薪0.6 + 魚は3個のうち1個だけ
    expect(value(cooked)).toBeCloseTo((coins + 4 * reputation) * 0.95 + 1 + 0.6 + 1);
  });

  it('3.4: 仕出しの料理は、空席がなくても1皿だけ数える', () => {
    const catering = (row: GameState['customerRow']) =>
      value(
        taskState([{ type: 'serve_one', seat: 0, space: 'catering', dish: null, optional: true }], (s) => {
          poor(s);
          s.customerRow = row;
          Object.assign(p(s, 0), { kitchenUsed: true, served: 2 });
          Object.assign(p(s, 0).dishes, { nabe: 1, onigiri: 1 });
        }),
      );
    // 高いほうの鍋(金6 + 評判2×4 = 14)だけ
    expect(catering(['onigiri', 'nabe'])).toBeCloseTo(14 * 0.95);
    expect(catering(['onigiri'])).toBeCloseTo(3 * 0.95);
  });

  it('3.5: 常連は 12×t + 2.4×n', () => {
    const regulars = { onigiri: 3, hiyayakko: 2, dango: 2, nimono: 1, yakizakana: 1 };
    expect(bare((s) => void Object.assign(p(s, 0).regulars, regulars))).toBeCloseTo(12 + 7.2);
  });

  it('3.6: 第12ラウンドに雇った奉公人は数えない', () => {
    const hired = (round: number) =>
      bare((s) => {
        s.round = round;
        Object.assign(p(s, 0), { joining: 1, mealDone: true });
      });
    expect(hired(11)).toBeCloseTo(8 + 2.5 - 2);
    expect(hired(12)).toBeCloseTo(0);
  });

  it('3.7: 調理を急ぐ重み u', () => {
    const outlook = (haste: number, rivals: number) =>
      bare(
        (s) => {
          p(s, 0).goods = { ...none, rice: 3 };
          s.customerRow = ['onigiri', 'onigiri', 'onigiri'];
          for (const seat of [1, 2, 3]) p(s, seat).kitchenUsed = seat > rivals;
        },
        { beforeCookingPerRival: haste },
      );
    // 品物3.0 + 儲け2.0×2皿 × 重み
    expect(outlook(0.1, 3)).toBeCloseTo(3 + 4 * 0.6);
    expect(outlook(0.3, 3)).toBeCloseTo(3);
    expect(outlook(0.3, 1)).toBeCloseTo(3 + 4 * 0.6);
    expect(outlook(0.3, 0)).toBeCloseTo(3 + 4 * 0.9);
  });
});

describe('手番順の計測(sim-00b)', () => {
  const batch = TIMING_00B[0] as Batch;

  it('同じ記録になり、手番順ごとの値の合計が、対局全体の値と合う', () => {
    const record = playGame(batch, 0);
    expect(playGame(batch, 0)).toEqual(record);
    const positions = record.rounds.flatMap((r) => r.positions);
    const total = (f: (x: (typeof positions)[number]) => number) =>
      positions.reduce((n, x) => n + f(x), 0);
    const served = record.seats.reduce((n, s) => n + s.reputationServe, 0);
    expect(total((x) => x.reputation)).toBe(served);
    const builders = record.spaces.reduce((n, s) => n + s.carpenter + s.plasterer + s.agency, 0);
    expect(total((x) => x.carpenter + x.plasterer + x.agency)).toBe(builders);
    const roosters = record.rounds.flatMap((r) => r.rooster);
    expect(roosters.length).toBe(record.spaces.reduce((n, s) => n + s.rooster, 0));

    const summary = summarizeTurnOrder([record], [4, 7, 10, 12]);
    expect(summary.startRoundsByOrder.reduce((n, x) => n + x.mean, 0)).toBeCloseTo(12);
    const bins = Object.values(summary.rooster.byNth).reduce((n, x) => n + x.mean, 0);
    expect(bins).toBe(summary.rooster.uses.mean);
    // 一番鶏に置いた席が、次のラウンドのスタートプレイヤーになる
    record.rounds.slice(0, -1).forEach((round, i) => {
      const last = round.rooster.at(-1);
      const next = last ? (round.start + last.position) % 4 : round.start;
      expect(record.rounds[i + 1]?.start).toBe(next);
    });
  });

  it('S0b-D: データの差し替えは指定した所だけを変え、最初の手番順と客の並びがそろう', () => {
    const base = variantData(undefined);
    const both = variantData('D3');
    expect(both.rules.byPlayers[4].customersPerRound).toEqual([8, 10, 12, 14]);
    for (const key of ['carpenter', 'plasterer', 'agency'] as const) {
      expect(both.spaces[key]).toEqual({ ...base.spaces[key], capacity: 'any' });
    }
    expect(variantData('D1').rules).toEqual(base.rules);
    expect(variantData('D2').spaces).toEqual(base.spaces);

    const relaxed = variantData(undefined, ['broker', 'market', 'customers']);
    expect(relaxed.rules.byPlayers[4].customersPerRound).toEqual([18, 24, 30, 36]);
    expect(relaxed.spaces.broker.capacity).toBe('any');
    expect(relaxed.spaces.carpenter.capacity).toBe('one');
    expect(relaxed.spaces.fish_market.opensAtRound).toBe(13);

    const plain = playGame(batch, 1);
    const varied = playGame({ ...batch, variant: 'D3' }, 1);
    expect(varied.anomaly).toBeNull();
    expect(varied.rounds[0]?.start).toBe(plain.rounds[0]?.start);
    expect(varied.rounds.map((r) => r.added)).toEqual([8, 8, 8, 8, 10, 10, 10, 12, 12, 12, 14, 14]);
    const zero = comparePaired([plain], [plain]);
    expect(zero.firstMinusLast.mean).toBe(0);
  });
});

describe('v1 と v2 の比較', () => {
  it('基準と、入れ替える席・シードがそろい、入れ替えた席だけが違う', () => {
    expect(COMPARISONS_V).toHaveLength(8);
    for (const { experiment, base } of COMPARISONS_V) {
      const [ones, others] = [experiment, base].map((name) =>
        EXPERIMENTS_V.filter((b) => b.experiment === name),
      );
      expect(ones).toHaveLength(4);
      ones?.forEach((one, i) => {
        const other = others?.[i];
        expect([one.seed, one.focus, one.games]).toEqual([other?.seed, other?.focus, other?.games]);
        const changed = one.agents.flatMap((a, seat) =>
          JSON.stringify(a) === JSON.stringify(other?.agents[seat]) ? [] : [seat],
        );
        expect(changed).toEqual([one.focus]);
      });
    }
  });

  it('同じ席の差を取る。1位の取り分は同点で等分する', () => {
    const batch = TIMING_00B[0] as Batch;
    const base = { ...playGame(batch, 0), focus: 1 };
    const edit = (totals: number[]) => ({
      ...base,
      seats: base.seats.map((s, i) => ({ ...s, total: totals[i] ?? 0 })),
    });
    const result = compareSwap([edit([10, 40, 40, 25])], [edit([20, 30, 40, 30])]);
    expect(result.parts.total?.mean).toBe(10);
    expect(result.rivals.mean).toBe(-5); // 25 − 30
    expect(result.overRivals.mean).toBe(15); // 40 − 25
    expect(result.winShare.mean).toBe(0.5);
    expect(result.byOrder.reduce((n, x) => n + x.mean, 0)).toBe(10);
  });
});
