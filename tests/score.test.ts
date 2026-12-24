import { describe, expect, it } from 'vitest';
import { DISH_KEYS, type DishKey } from '../src/data';
import { finalScores, isGameOver, scoreBreakdown, winners, type GameState } from '../src/game';
import { p, taskState } from './helpers/state';

const regulars = (counts: number[]) =>
  Object.fromEntries(DISH_KEYS.map((dish, i) => [dish, counts[i] ?? 0])) as Record<DishKey, number>;
const ended = (edit: (s: GameState) => void) =>
  taskState([], (s) => {
    s.phase = 'ended';
    for (const player of s.players) player.coins = 0;
    edit(s);
  });

describe('得点', () => {
  // rules v0.2 12章
  it('各項の合計になる', () => {
    const state = ended((s) => {
      Object.assign(p(s, 0), {
        reputation: 7,
        coins: 11,
        seats: 5,
        stoves: 3,
        workers: 4,
        regulars: regulars([1, 5, 0, 2, 4, 2, 0, 3]),
      });
    });
    expect(scoreBreakdown(state, 0)).toEqual({
      reputation: 7,
      coins: 2,
      seats: 3,
      stoves: 1,
      workers: 4,
      regulars: 6,
      total: 23,
    });
    expect(finalScores(state)).toEqual([23, 0, 0, 0]);
  });

  // rules v0.2 12章(境目)
  it('金は4ごとに1点。常連は5種類そろって初めて得点になる', () => {
    const at = (coins: number, counts: number[]) =>
      scoreBreakdown(
        ended((s) => void Object.assign(p(s, 0), { coins, regulars: regulars(counts) })),
        0,
      );
    expect([at(3, []).coins, at(4, []).coins]).toEqual([0, 1]);
    expect(at(0, [9, 9, 9, 9]).regulars).toBe(0);
    expect(at(0, [9, 9, 9, 9, 1]).regulars).toBe(3);
  });

  // rules v0.2 12章・2.1
  it('評判は負のまま数える', () => {
    expect(finalScores(ended((s) => void (p(s, 1).reputation = -4)))[1]).toBe(-4);
  });

  // rules v0.2 12章
  it('同点なら金の多い人が勝つ。金も同じなら全員が勝つ。得点が低ければ金が多くても勝てない', () => {
    const state = (coins: number[]) =>
      ended((s) => {
        coins.forEach((c, seat) => void (p(s, seat).coins = c));
        p(s, 3).reputation = -10;
      });
    expect(winners(state([4, 6, 5, 40]))).toEqual([1]);
    expect(winners(state([4, 6, 6, 0]))).toEqual([1, 2]);
    expect(winners(state([8, 7, 7, 0]))).toEqual([0]);
  });

  // rules v0.2 12章
  it('終局前は勝者がいない', () => {
    const state = taskState([{ type: 'take_turn', seat: 0 }]);
    expect(isGameOver(state)).toBe(false);
    expect(winners(state)).toEqual([]);
  });
});
