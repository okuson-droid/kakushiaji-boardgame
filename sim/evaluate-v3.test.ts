import { describe, expect, it } from 'vitest';
import { CARD_KEYS } from '../src/data';
import { createGame, getOptions, viewFor, type GameState } from '../src/game';
import { goods, p, secret, specialty, staple, taskState, turnState } from '../tests/helpers/state';
import { applySetup } from './card-setup';
import { WEIGHTS_V2, evaluate } from './evaluate';
import { WEIGHTS_V3, evaluateV3, useBonus, type WeightsV3 } from './evaluate-v3';
import { EXPERIMENTS_01, type Batch } from './experiments';
import { playGame } from './play';

// 重みは、標準の値を変えても検査が変わらないように、ここで決める。
const w: WeightsV3 = {
  ...WEIGHTS_V3,
  ...{ turnOrder: 0, specialty: 1, secretUse: 0.9, secretFounder: 0.9, hand: 0.05 },
  ...{ toll: 0.5, claimedSpace: 0.1, keptDish: 0.6, heldCustomer: 0.25 },
};
const value = (state: GameState) => evaluateV3(viewFor(state, 0), 0, w);
/** 品物も金も客もない席0の手番に、edit を加えた局面。奉公人は2人とも未配置である。 */
const bare = (edit: (s: GameState) => void) =>
  turnState((s) => {
    s.customerRow = [];
    goods(s, 0, {});
    p(s, 0).coins = 0;
    edit(s);
    s.events = [];
  });
const gain = (edit: (s: GameState) => void, before: (s: GameState) => void = () => {}) =>
  value(
    bare((s) => {
      before(s);
      edit(s);
    }),
  ) - value(bare(before));

// 期待値は、指示書 sim-01 の3章から手で計算した値である。
describe('評価関数 v3', () => {
  it('カードも持ち越しもなければ、v2 と同じ値になる', () => {
    const states = [1, 2, 3].map((seed) =>
      createGame(
        { players: 4, fixed: { startPlayer: 0, staples: [], hands: [[], [], [], []] } },
        seed,
      ),
    );
    for (const s of states) {
      s.events = [];
      expect(value(s)).toBeCloseTo(evaluate(viewFor(s, 0), 0, { ...WEIGHTS_V2, turnOrder: 0 }, 2));
    }
  });

  it('9項: 名物は m × 使える回数', () => {
    // 第1ラウンド: 残り11ラウンド + いま(厨房にまだ置いていない)
    expect(gain((s) => specialty(s, 0, 'onabe'))).toBeCloseTo(3 * 12);
    // 使ったあとは、残りのラウンドだけ
    const used = (s: GameState) => {
      specialty(s, 0, 'onabe');
      p(s, 0).usedCards = ['onabe'];
    };
    expect(gain(used)).toBeCloseTo(3 * 11);
    // 市場の時機は、残りの奉公人の割合だけ数える
    const half = (s: GameState) => void (p(s, 0).unplaced = 1);
    expect(gain((s) => specialty(s, 0, 'mekiki'), half)).toBeCloseTo(1.9 * 11.5);
    // 節季のカードは、1回の値 × 残りの節季の数
    expect(gain((s) => specialty(s, 0, 'makanai_jozu'))).toBeCloseTo(4 * 4);
  });

  it('10項: 秘伝は、隠し味と残りの回数の小さいほうと、定番になる見込み', () => {
    expect(gain((s) => secret(s, 0, 'onabe', 2))).toBeCloseTo(0.9 * 4 * 2 + 0.9 * 4);
    const last = (s: GameState) => {
      s.round = 12;
      p(s, 0).mealDone = true;
    };
    expect(gain((s) => secret(s, 0, 'onabe', 2), last)).toBeCloseTo(0.9 * 4 + (0.9 * 4) / 2);
    expect(gain((s) => secret(s, 0, 'onabe', 0))).toBeCloseTo(4);
  });

  it('11項: 手札は、残りのラウンド数に応じたごく小さい値', () => {
    // 大鍋: max(3.0, 8.0÷4)、まかない上手: max(1.18, 8.0÷4)
    const hold = (s: GameState) => void (p(s, 0).hand = ['onabe', 'makanai_jozu']);
    expect(gain(hold)).toBeCloseTo(0.05 * (3 + 2) * 11);
  });

  it('12項: 縄張りの札は、空いていて、来る人が残っている間だけ数える', () => {
    const claim = (s: GameState) => void s.claims.push({ space: 'master', seat: 0, toll: 2 });
    expect(gain(claim)).toBeCloseTo(2 * 0.5 + 0.8);
    expect(gain(claim, (s) => void (s.placed.master = [1]))).toBeCloseTo(0);
    const alone = (s: GameState) => {
      for (const i of [1, 2, 3]) p(s, i).unplaced = 0;
    };
    expect(gain(claim, alone)).toBeCloseTo(0);
  });

  it('3.3: 自分だけが迎えられる客は、先を越される割引をしない', () => {
    // おにぎり: 代金と、材料の米と薪などの値から、儲けを求める
    const cost = (s: GameState) => goods(s, 0, { rice: 2, fish: 1, wood: 2 });
    const row = (s: GameState) => void (s.customerRow = ['onigiri']);
    const own = (s: GameState) => void (p(s, 0).front = [{ order: 'onigiri', fresh: false }]);
    const mine = (s: GameState) => {
      row(s);
      s.reservations = [{ order: 'onigiri', seat: 0 }];
    };
    const others = (s: GameState) => {
      row(s);
      s.reservations = [{ order: 'onigiri', seat: 1 }];
    };
    const open = gain(row, cost);
    expect(open).toBeGreaterThan(0);
    expect(gain(own, cost)).toBeCloseTo((open / 0.6) * 0.9);
    expect(gain(mine, cost)).toBeCloseTo((open / 0.6) * 0.9);
    expect(gain(others, cost)).toBeCloseTo(0);
  });

  it('3.3: 持ち越した料理は、かまどを使わずに出せる皿として数える', () => {
    const dish = (s: GameState) => {
      p(s, 0).dishes.dango = 1;
      s.customerRow = ['dango'];
    };
    const { coins, reputation } = bare(() => {}).data.dishes.dango;
    expect(gain(dish)).toBeCloseTo((coins + reputation * 4) * 0.6);
    expect(gain(dish, (s) => void (p(s, 0).served = p(s, 0).seats))).toBeCloseTo(0);
    // 相席の定番があれば、席が1つ多い
    const wide = (s: GameState) => {
      staple(s, 'aiseki');
      p(s, 0).served = p(s, 0).seats;
    };
    expect(gain(dish, wide)).toBeCloseTo((coins + reputation * 4) * 0.6);
  });

  it('3.4: 得が点に出ないカードは、使うことに1回の値を足す', () => {
    const start = taskState([{ type: 'start_round' }], (s) => {
      secret(s, 0, 'hikifuda');
      secret(s, 0, 'hizeni');
    });
    const bonus = Object.fromEntries(getOptions(start).map((o) => [o.id, useBonus(o)]));
    expect(bonus).toMatchObject({ 'use:hikifuda': 2, 'use:hizeni': 0, 'use:done': 0 });
  });
});

describe('カードを置いた局面(S1-D・S1-E)', () => {
  const everyCard = (s: GameState) =>
    [
      ...s.players.flatMap((x) => [
        ...x.hand,
        ...x.secrets.map((c) => c.card),
        ...x.specialties.map((c) => c.card),
      ]),
      ...s.shelf.map((x) => x.card),
      ...s.undealt,
    ].sort();
  const all = [...CARD_KEYS].sort();

  it('44枚の所在が正しく、手札と初期定番の枚数が変わらない', () => {
    for (const [i, card] of CARD_KEYS.entries()) {
      const state = createGame({ players: 4 }, 100 + i);
      const before = JSON.stringify(state);
      for (const as of ['secret', 'specialty'] as const) {
        const s = applySetup(state, { type: 'field', card, as }, i % 4);
        expect(everyCard(s)).toEqual(all);
        expect(s.players.map((x) => x.hand.length)).toEqual([10, 10, 10, 10]);
        expect(s.shelf).toHaveLength(2);
        expect(s.shelf.some((x) => x.card === 'kanban_ryori')).toBe(false);
        const field = as === 'secret' ? p(s, i % 4).secrets : p(s, i % 4).specialties;
        expect(field.map((x) => x.card)).toEqual([card]);
        expect(getOptions(s).map((o) => o.id)).toEqual(
          p(s, s.pending?.player ?? 0).hand.map((c) => `remove:${c}`),
        );
      }
      if (card !== 'kanban_ryori') {
        const s = applySetup(state, { type: 'staple', card }, 0);
        expect(everyCard(s)).toEqual(all);
        expect(s.shelf.map((x) => x.card)).toContain(card);
      }
      expect(JSON.stringify(state)).toBe(before);
    }
  });
});

describe('sim-01 の対局', () => {
  const find = (name: string): Batch => {
    const batch = EXPERIMENTS_01.find((b) => b.experiment === name);
    if (!batch) throw new Error(`実験がない: ${name}`);
    return batch;
  };

  it('カードを置いた対局は、同じシードで同じ記録になり、使った回数を数える', () => {
    const batch = find('S1-D-secret-hizeni');
    const record = playGame(batch, 1);
    expect(record.anomaly).toBeNull();
    expect(playGame(batch, 1)).toEqual(record);
    const placed = record.cards?.learned[0];
    expect(placed).toMatchObject({ card: 'hizeni', seat: 1, as: 'secret', round: 0 });
    expect(placed?.uses).toBeGreaterThan(0);
    expect(record.cards?.kept).toHaveLength(28);
    expect(record.cards?.emptySlots).toHaveLength(12);
  }, 30_000);

  it('盗み食いで使った回数は、盗んだ側のカードに数える', () => {
    const uses = (name: string) => playGame(find(name), 0).cards?.learned[0];
    for (const name of ['S1-D-secret-nusumigui', 'S1-D-specialty-nusumigui']) {
      expect(uses(name)?.card).toBe('nusumigui');
      expect(uses(name)?.uses).toBeGreaterThan(0);
    }
  }, 30_000);

  it('S1-F: 縛った席だけが、決まりのとおりに覚える', () => {
    const learned = (name: string) => {
      const record = playGame(find(name), 0);
      return (record.cards?.learned ?? []).filter((x) => x.seat === 0);
    };
    expect(learned('S1-F1').every((x) => x.as === 'secret')).toBe(true);
    expect(
      learned('S1-F2')
        .slice(0, 2)
        .map((x) => x.as),
    ).toEqual(['specialty', 'specialty']);
    expect(learned('S1-F3').every((x) => x.as === 'secret' || x.round > 4)).toBe(true);
  }, 30_000);
});
