import { describe, expect, it } from 'vitest';
import { viewFor, type GameState } from '../src/game';
import { p, play, taskState, turnState } from '../tests/helpers/state';
import { WEIGHTS, evaluate } from './evaluate';
import { TIMING } from './experiments';
import { playGame } from './play';
import { summarize } from './summary';

const none = { rice: 0, bean: 0, flour: 0, greens: 0, fish: 0, wood: 0 };
const value = (state: GameState) => evaluate(viewFor(state, 0), 0, WEIGHTS);
/** 品物も金もない席0。edit で1項ずつ足す。 */
const bare = (edit: (s: GameState) => void) =>
  value(
    turnState((s) => {
      s.customerRow = [];
      Object.assign(p(s, 0), { coins: 0, goods: { ...none } });
      edit(s);
    }),
  );

// 期待値は、指示書 sim-00 の3.3 から手で計算した値である。
describe('評価関数', () => {
  it('1項: 評判×4 + 金', () => {
    expect(bare((s) => void Object.assign(p(s, 0), { coins: 5, reputation: -1 }))).toBeCloseTo(1);
  });

  it('2項: 品物。5個目から下がる。魚は調理できないと0', () => {
    const goods = (g: Partial<typeof none>, used = false, round = 1) =>
      bare((s) => {
        s.round = round;
        Object.assign(p(s, 0), { goods: { ...none, ...g }, kitchenUsed: used });
      });
    expect(goods({ rice: 6 })).toBeCloseTo(4.6);
    expect(goods({ wood: 5 })).toBeCloseTo(2.6);
    expect(goods({ fish: 6 })).toBeCloseTo(6);
    expect(goods({ fish: 6 }, true)).toBeCloseTo(0);
    // 第4ラウンド: 食材6個は3人分になり、奉公人2人のまかないに足りる
    expect(goods({ fish: 6 }, true, 4)).toBeCloseTo(3);
    // 第12ラウンド: 食材4個×0.5、薪は0
    expect(goods({ rice: 4, wood: 3 }, true, 12)).toBeCloseTo(2);
  });

  it('4項: 調理の見込みに 0.9 − 0.1×(調理できる相手の数) を掛ける', () => {
    const outlook = (rivals: number) =>
      bare((s) => {
        p(s, 0).goods = { ...none, rice: 3 };
        s.customerRow = ['onigiri', 'onigiri', 'onigiri'];
        for (const seat of [1, 2, 3]) p(s, seat).kitchenUsed = seat > rivals;
      });
    // 品物3.0 + 儲け2.0×2皿(かまど2)× 重み
    expect(outlook(0)).toBeCloseTo(3 + 4 * 0.9);
    expect(outlook(3)).toBeCloseTo(3 + 4 * 0.6);
  });

  it('3項・4項: 調理の途中では、持っている料理が先に客と席を使う', () => {
    const state = turnState((s) => {
      Object.assign(p(s, 0), { coins: 0, goods: { ...none, rice: 2 } });
      s.customerRow = ['onigiri', 'onigiri'];
    });
    const cooking = play(state, 'place:kitchen', 'cook:onigiri');
    // 料理 3×0.95 + 残りの米1 + 見込み 2×0.9
    expect(value(cooking)).toBeCloseTo(2.85 + 1 + 1.8);
  });

  it('5項: 設備と奉公人', () => {
    // 第1ラウンド: 残り11、節季4回
    expect(bare((s) => void Object.assign(p(s, 0), { seats: 3, stoves: 3 }))).toBeCloseTo(38.8);
    expect(bare((s) => void (p(s, 0).joining = 1))).toBeCloseTo(8 + 27.5 - 8);
  });

  it('6項: まかないの不足', () => {
    const meal = (rice: number) =>
      value(
        taskState([{ type: 'meal', seat: 0, remaining: 2 }], (s) => {
          s.round = 4;
          s.phase = 'meal';
          Object.assign(p(s, 0), { coins: 0, goods: { ...none, rice } });
        }),
      );
    expect(meal(4)).toBeCloseTo(4);
    expect(meal(3)).toBeCloseTo(3 - 8);
  });

  it('7項: 一番鶏。第12ラウンドでは数えない', () => {
    const rooster = (round: number) =>
      bare((s) => {
        s.round = round;
        s.placed.rooster = [0];
        Object.assign(p(s, 0), { kitchenUsed: true });
      }) -
      bare((s) => {
        s.round = round;
        Object.assign(p(s, 0), { kitchenUsed: true });
      });
    expect(rooster(11)).toBeCloseTo(2.5);
    expect(rooster(12)).toBeCloseTo(0);
  });

  it('8項: 常連', () => {
    const regulars = { onigiri: 3, hiyayakko: 2, dango: 2, nimono: 1, yakizakana: 1 };
    // 5番目は1。2以上が3種類
    expect(bare((s) => void Object.assign(p(s, 0).regulars, regulars))).toBeCloseTo(3 + 1.8);
  });
});

describe('計測', () => {
  it('同じシードなら同じ記録になり、内訳と合計が合う', () => {
    const batch = TIMING.find((b) => b.experiment === 'S0-A-greedy');
    if (!batch) throw new Error('計時の実験がない');
    const record = playGame(batch, 0);
    expect(playGame(batch, 0)).toEqual(record);
    expect(record.anomaly).toBeNull();
    const total = (f: (r: (typeof record.rounds)[number]) => number) =>
      record.rounds.reduce((n, r) => n + f(r), 0);
    const served = Object.values(record.servedDishes).reduce((a, b) => a + b, 0);
    const lost = Object.values(record.lostCustomers).reduce((a, b) => a + b, 0);
    expect(total((r) => r.served)).toBe(served);
    expect(total((r) => r.added)).toBe(served + lost);
    expect(total((r) => r.added)).toBe(102); // 6×4 + 8×3 + 10×3 + 12×2(rules v0.2 5.1)
    expect(total((r) => r.workers)).toBe(record.turns);
    for (const seat of record.seats) {
      expect(seat.reputation).toBe(
        seat.reputationServe + seat.reputationMeal + seat.reputationFestival,
      );
    }
    expect(summarize([record]).games).toBe(1);
  });
});
