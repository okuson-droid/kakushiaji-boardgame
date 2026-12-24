import { describe, expect, it } from 'vitest';
import { DISH_KEYS, GOOD_KEYS, type DishKey } from '../src/data';
import type { GameState } from '../src/game';
import { ids, p, play, turnState } from './helpers/state';

const kitchen = (edit: (s: GameState) => void) => play(turnState(edit), 'place:kitchen');
const plenty = { rice: 9, bean: 9, flour: 9, greens: 9, fish: 9, wood: 9 };

describe('料理', () => {
  // rules v0.2 7章(表の行ごと)
  it.each([
    ['onigiri', { rice: 1 }, 3, 0],
    ['hiyayakko', { bean: 1 }, 3, 0],
    ['dango', { flour: 1 }, 3, 0],
    ['nimono', { greens: 1, wood: 1 }, 5, 0],
    ['yakizakana', { fish: 1, wood: 1 }, 6, 0],
    ['sushi', { rice: 1, fish: 1 }, 4, 1],
    ['tempura', { flour: 1, greens: 1, wood: 1 }, 5, 1],
    ['nabe', { fish: 1, greens: 1, bean: 1, wood: 1 }, 6, 2],
  ] as const)('%s の材料を払って作り、代金と評判を得る', (dish, ingredients, coins, reputation) => {
    const exact = { rice: 0, bean: 0, flour: 0, greens: 0, fish: 0, wood: 0, ...ingredients };
    const state = kitchen((s) => {
      p(s, 0).goods = { ...exact };
      s.customerRow = [dish];
    });
    expect(ids(state)).toContain(`cook:${dish}`);
    const cooked = play(state, `cook:${dish}`);
    const after = cooked.pending?.kind === 'cook' ? play(cooked, 'cook:done') : cooked;
    expect(Object.values(p(after, 0).goods).every((n) => n === 0)).toBe(true);
    const served = play(after, `serve:${dish}:${dish}`);
    expect(p(served, 0)).toMatchObject({ coins: 4 + coins, reputation });

    for (const good of GOOD_KEYS.filter((key) => exact[key] > 0)) {
      const short = kitchen((s) => void (p(s, 0).goods = { ...exact, [good]: 0 }));
      expect(ids(short)).not.toContain(`cook:${dish}`);
    }
  });
});

describe('調理と客', () => {
  // rules v0.2 8.1 手順1
  it('かまどの数まで作れる。同じ料理を複数作れて、途中でやめられる', () => {
    const state = kitchen((s) => {
      p(s, 0).goods = { ...plenty };
      s.customerRow = ['nabe'];
    });
    expect(ids(state)).toEqual([...DISH_KEYS.map((dish) => `cook:${dish}`), 'cook:done']);
    const two = play(state, 'cook:nabe', 'cook:nabe');
    expect(p(two, 0).dishes.nabe).toBe(2);
    expect(two.pending?.kind).toBe('serve');
    // 1皿も作らなければ、出す料理もないので手番が終わる
    expect(play(state, 'cook:done').pending?.player).toBe(1);
  });

  // rules v0.2 8.2・8.3
  it('客を迎えると、料理・客カード・代金・評判・記録・迎えた数が動く', () => {
    const state = kitchen((s) => {
      p(s, 0).goods = { ...plenty };
      s.customerRow = ['nabe', 'dango', 'nabe'];
      s.customerDiscard = [];
    });
    const after = play(state, 'cook:nabe', 'cook:sushi');
    // 同じ注文の客は1つにまとめ、注文のない寿司は出せない
    expect(ids(after)).toEqual(['serve:nabe:nabe', 'serve:done']);
    const served = play(after, 'serve:nabe:nabe');
    expect(p(served, 0)).toMatchObject({
      coins: 10,
      reputation: 2,
      served: 1,
      regulars: { nabe: 1 },
      dishes: { nabe: 0, sushi: 1 },
    });
    expect(served.customerRow).toEqual(['dango', 'nabe']);
    expect(served.customerDiscard).toEqual(['nabe']);
  });

  // rules v0.2 8.2(空席の境目)
  it('空席がなくなると出せない', () => {
    const at = (served: number) =>
      play(
        kitchen((s) => {
          Object.assign(p(s, 0), { goods: { ...plenty }, served });
          s.customerRow = ['dango', 'dango', 'dango'];
        }),
        'cook:dango',
        'cook:dango',
      );
    expect(at(1).pending).toMatchObject({ player: 0, kind: 'serve' });
    expect(play(at(1), 'serve:dango:dango').pending?.player).toBe(1);
    expect(at(2).pending?.player).toBe(1);
    expect(p(at(2), 0).dishes.dango).toBe(2);
  });

  // rules v0.2 8.1
  it('出さなかった料理は、片付けまで持っておける', () => {
    const state = play(
      kitchen((s) => void (s.customerRow = ['onigiri'])),
      'cook:onigiri',
      'cook:done',
      'serve:done',
    );
    expect(p(state, 0).dishes.onigiri).toBe(1);
    const row: DishKey[] = state.customerRow;
    expect(row).toEqual(['onigiri']);
  });
});
