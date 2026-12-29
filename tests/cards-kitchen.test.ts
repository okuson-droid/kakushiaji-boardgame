// 調理・出す・稼ぎ方のカード(09〜23、28、29)
import { describe, expect, it } from 'vitest';
import type { CardKey, DishKey } from '../src/data';
import type { GameState } from '../src/game';
import { goods, ids, kitchen, p, play, secret, shelfOf, staple, turnStart } from './helpers/state';

type Edit = (s: GameState) => void;

/** 料理を持って「出す」を始めた局面。金は0から数える。 */
const serving = (dishes: DishKey[], row: DishKey[], edit: Edit = () => {}) =>
  kitchen((s) => {
    goods(s, 0, {});
    p(s, 0).coins = 0;
    p(s, 0).seats = 5;
    s.customerRow = row.slice();
    for (const dish of dishes) p(s, 0).dishes[dish] += 1;
    edit(s);
  });
const coins = (s: GameState) => p(s, 0).coins;
const price = (s: GameState, dish: DishKey) => s.data.dishes[dish].coins;

describe('09 余熱', () => {
  // rules v0.2 15章 09、Q-023・Q-040
  it('秘伝: 使ってから、薪を払わない。薪を使う料理が作れるときだけ使える', () => {
    const s = kitchen((s) => {
      goods(s, 0, { greens: 2 });
      secret(s, 0, 'yonetsu');
    });
    expect(ids(s)).toEqual(['use:yonetsu', 'cook:done']);
    const used = play(s, 'use:yonetsu', 'cook:nimono', 'cook:nimono');
    expect(p(used, 0).dishes.nimono).toBe(2);
    expect(
      ids(
        kitchen((s) => {
          goods(s, 0, { rice: 1 });
          secret(s, 0, 'yonetsu');
        }),
      ),
    ).toEqual(['cook:onigiri', 'cook:done']);
  });
  it('秘伝: 途中で使っても、払った薪は戻らない', () => {
    const s = play(
      kitchen((s) => {
        goods(s, 0, { greens: 2, wood: 2 });
        secret(s, 0, 'yonetsu');
      }),
      'cook:nimono',
      'use:yonetsu',
      'cook:nimono',
    );
    expect(p(s, 0).goods.wood).toBe(1);
  });
  it('定番: 調理1回につき薪1個。ID は変わらない', () => {
    const s = kitchen((s) => {
      goods(s, 0, { greens: 2 });
      staple(s, 'yonetsu');
    });
    expect(ids(s)).toEqual(['cook:nimono', 'cook:done']);
    const used = play(s, 'cook:nimono');
    expect(p(used, 0).goods).toMatchObject({ greens: 1, wood: 0 });
    // 2皿目は薪が要る
    expect(p(used, 0).dishes.nimono).toBe(1);
    expect(ids(used)).not.toContain('cook:nimono');
  });
});

describe('10 大鍋', () => {
  // rules v0.2 15章 10
  it('秘伝: 上限に達したときに使い、1皿増やす', () => {
    const s = kitchen((s) => {
      goods(s, 0, { rice: 3 });
      secret(s, 0, 'onabe');
    });
    expect(ids(s)).not.toContain('use:onabe');
    const full = play(s, 'cook:onigiri', 'cook:onigiri');
    expect(ids(full)).toEqual(['use:onabe', 'cook:done']);
    expect(p(play(full, 'use:onabe', 'cook:onigiri'), 0).dishes.onigiri).toBe(3);
  });
  it('定番: 皿数の上限とは別に、小皿を1皿。材料は払う', () => {
    const s = play(
      kitchen((s) => {
        goods(s, 0, { rice: 3, greens: 1, wood: 1 });
        staple(s, 'onabe');
      }),
      'cook:onigiri',
      'cook:onigiri',
    );
    expect(ids(s)).toEqual(['use:staple.onabe:onigiri', 'cook:done']);
    const used = play(s, 'use:staple.onabe:onigiri');
    expect(p(used, 0).dishes.onigiri).toBe(3);
    expect(p(used, 0).goods.rice).toBe(0);
  });
});

describe('11 代用', () => {
  // rules v0.2 15章 11
  it('秘伝: 食材1個を、別の種類1個で払う', () => {
    const s = kitchen((s) => {
      goods(s, 0, { greens: 1, wood: 1 });
      secret(s, 0, 'daiyo');
    });
    expect(ids(s)).toContain('cook:onigiri:pay:greens+daiyo');
    expect(ids(s)).not.toContain('cook:onigiri:pay:wood+daiyo'); // 薪は食材ではない
    const used = play(s, 'cook:onigiri:pay:greens+daiyo');
    expect(p(used, 0).goods).toMatchObject({ greens: 0, wood: 1 });
  });
  it('定番: 食材2個で払う', () => {
    const s = kitchen((s) => {
      goods(s, 0, { greens: 1, fish: 1 });
      staple(s, 'daiyo');
    });
    expect(ids(s)).toEqual([
      'cook:onigiri:pay:greens+fish+staple.daiyo',
      'cook:hiyayakko:pay:greens+fish+staple.daiyo',
      'cook:dango:pay:greens+fish+staple.daiyo',
      'cook:done',
    ]);
  });
});

describe('12 お通し', () => {
  // rules v0.2 15章 12、Q-040
  it('秘伝: 上限とは別に、小皿を材料なしで作る', () => {
    const s = kitchen((s) => {
      goods(s, 0, {});
      secret(s, 0, 'otoshi');
    });
    expect(ids(s)).toEqual([
      'use:otoshi:onigiri',
      'use:otoshi:hiyayakko',
      'use:otoshi:dango',
      'cook:done',
    ]);
    const used = play(s, 'use:otoshi:dango');
    expect(p(used, 0).dishes.dango).toBe(1);
  });
  it('定番: 小皿1皿の材料を払わない。皿数には数える', () => {
    const s = play(
      kitchen((s) => {
        goods(s, 0, { rice: 5 });
        staple(s, 'otoshi');
      }),
      'cook:dango+staple.otoshi',
      'cook:onigiri',
    );
    expect(p(s, 0).dishes).toMatchObject({ dango: 1, onigiri: 1 });
    expect(p(s, 0).goods.rice).toBe(4);
    expect(s.pending?.kind).not.toBe('cook');
  });
});

describe('13 盛り付け・14 炙り', () => {
  // rules v0.2 15章 13
  it('盛り付け: 秘伝+2、定番+1(最初の1皿に自動)', () => {
    const s = serving(['nimono', 'nimono'], ['nimono', 'nimono'], (s) => {
      secret(s, 0, 'moritsuke');
      staple(s, 'moritsuke');
    });
    expect(ids(s)).toEqual(['serve:nimono:nimono', 'serve:nimono:nimono+moritsuke', 'serve:done']);
    expect(coins(play(s, 'serve:nimono:nimono+moritsuke', 'serve:nimono:nimono'))).toBe(
      price(s, 'nimono') * 2 + 3,
    );
  });
  // rules v0.2 15章 14
  it('炙り: 小皿だけ。薪1を払って、秘伝+3、定番+2', () => {
    for (const [put, id, gain] of [
      [secret, 'aburi', 3],
      [null, 'staple.aburi', 2],
    ] as const) {
      const edit = (wood: number) =>
        serving(['dango', 'nimono'], ['dango', 'nimono'], (s) => {
          goods(s, 0, { wood });
          if (put) put(s, 0, 'aburi');
          else staple(s, 'aburi');
        });
      expect(ids(edit(1))).toEqual([
        'serve:dango:dango',
        `serve:dango:dango+${id}`,
        'serve:nimono:nimono',
        'serve:done',
      ]);
      expect(ids(edit(0))).not.toContain(`serve:dango:dango+${id}`);
      const used = play(edit(1), `serve:dango:dango+${id}`);
      expect([coins(used), p(used, 0).goods.wood]).toEqual([price(used, 'dango') + gain, 0]);
    }
  });
});

describe('出したあとのカード(15〜20)', () => {
  const total = (s: GameState, dishes: DishKey[]) => dishes.reduce((n, d) => n + price(s, d), 0);
  /** 全部出したあとの、代金を除いた増え方。使えるときは秘伝を使う。 */
  const gain = (dishes: DishKey[], edit: Edit, use?: string) => {
    const s = play(serving(dishes, dishes, edit), ...dishes.map((d) => `serve:${d}:${d}`));
    const after = use && ids(s).includes(use) ? play(s, use) : s;
    return coins(after) - total(s, dishes);
  };
  // rules v0.2 15章 15〜20。[カード, 出した料理, 秘伝, 定番]
  const cases: [CardKey, DishKey[], number, number][] = [
    ['kokorozuke', ['sushi'], 3, 1],
    ['kokorozuke', ['dango', 'nimono'], 0, 0],
    ['ikejime', ['yakizakana'], 2, 0],
    ['ikejime', ['yakizakana', 'sushi', 'nabe'], 4, 0],
    ['ikejime', ['tempura'], 0, 0],
    ['shojin', ['dango', 'nimono'], 3, 1],
    ['shojin', ['dango'], 0, 0],
    ['shojin', ['dango', 'nimono', 'sushi'], 0, 0],
    ['hakuri_tabai', ['dango'], 1, 0],
    ['hakuri_tabai', ['dango', 'onigiri', 'onigiri'], 3, 1],
    ['hakuri_tabai', ['nimono'], 0, 0],
    ['oiri', ['dango', 'nimono', 'sushi'], 4, 1],
    ['oiri', ['dango', 'nimono'], 0, 0],
  ];
  it.each(cases)('%s: %j で、秘伝は金%i、定番は金%i', (card, dishes, own, shelf) => {
    expect(gain(dishes, (s) => secret(s, 0, card), `use:${card}`)).toBe(own);
    if (card !== 'ikejime') expect(gain(dishes, (s) => staple(s, card))).toBe(shelf);
  });
  // rules v0.2 15章 19
  it('看板料理: 記した料理だけ、2皿まで数える', () => {
    const edit: Edit = (s) => secret(s, 0, 'kanban_ryori', 3, 'nimono');
    expect(gain(['nimono', 'nimono', 'nimono'], edit, 'use:kanban_ryori')).toBe(6);
    expect(gain(['dango'], edit, 'use:kanban_ryori')).toBe(0);
    expect(gain(['nimono', 'nimono'], (s) => staple(s, 'kanban_ryori', 0, 'nimono'))).toBe(1);
  });
  it('定番は、1ラウンドに1回で全席に効く', () => {
    const s = serving(['sushi'], ['sushi'], (s) => {
      staple(s, 'kokorozuke');
      p(s, 0).usedStaples.push('kokorozuke');
    });
    expect(coins(play(s, 'serve:sushi:sushi'))).toBe(price(s, 'sushi'));
  });
});

describe('21 相席・22 立ち食い', () => {
  // rules v0.2 15章 21
  it('相席: 空席がないときだけ出る。数には数える', () => {
    const s = serving(['dango', 'nimono', 'nimono'], ['dango', 'nimono', 'nimono'], (s) => {
      p(s, 0).seats = 1;
      secret(s, 0, 'aiseki');
    });
    expect(ids(s)).toEqual(['serve:dango:dango', 'serve:nimono:nimono', 'serve:done']);
    const full = play(s, 'serve:dango:dango');
    expect(ids(full)).toEqual(['serve:nimono:nimono+aiseki', 'serve:done']);
    const used = play(full, 'serve:nimono:nimono+aiseki');
    expect(p(used, 0).regulars.nimono).toBe(1);
    expect(used.pending?.player).toBe(1);
  });
  it('相席の定番: 席を1多く数える。5を超えてよい', () => {
    const dishes = Array<DishKey>(7).fill('dango');
    const s = play(
      serving(dishes, dishes, (s) => staple(s, 'aiseki')),
      ...Array<string>(6).fill('serve:dango:dango'),
    );
    expect(p(s, 0).regulars.dango).toBe(6);
    expect(s.pending?.player).toBe(1);
  });
  // rules v0.2 15章 22
  it('立ち食い: 使ったあとの小皿の客は、席を使わない', () => {
    const s = serving(['dango', 'dango', 'nimono'], ['dango', 'dango', 'nimono'], (s) => {
      p(s, 0).seats = 1;
      secret(s, 0, 'tachigui');
    });
    const used = play(s, 'use:tachigui', 'serve:dango:dango', 'serve:dango:dango');
    expect(p(used, 0).served).toBe(0);
    expect(ids(used)).toContain('serve:nimono:nimono');
    // 出せる小皿の客がいなければ使えない(Q-040)
    expect(
      ids(serving(['nimono'], ['nimono', 'dango'], (s) => secret(s, 0, 'tachigui'))),
    ).not.toContain('use:tachigui');
  });
  it('立ち食いの定番: 1人だけ', () => {
    const s = serving(['dango', 'dango'], ['dango', 'dango'], (s) => {
      p(s, 0).served = 5;
      staple(s, 'tachigui');
    });
    expect(ids(s)).toEqual(['serve:dango:dango+staple.tachigui', 'serve:done']);
    const used = play(s, 'serve:dango:dango+staple.tachigui');
    expect(used.pending?.player).toBe(1);
  });
});

describe('23 おまかせ', () => {
  // rules v0.2 15章 23
  it('秘伝: 出した料理の代金。評判0。常連は注文。代金を変える効果が効く', () => {
    const s = serving(['nabe'], ['dango'], (s) => {
      secret(s, 0, 'omakase');
      secret(s, 0, 'moritsuke');
    });
    const used = play(s, 'serve:nabe:dango+moritsuke+omakase');
    expect(coins(used)).toBe(price(s, 'nabe') + 2);
    expect(p(used, 0)).toMatchObject({ reputation: 0 });
    expect(p(used, 0).regulars).toMatchObject({ dango: 1, nabe: 0 });
  });
  it('定番: 金2、評判0。代金を変える効果は効かない', () => {
    const s = serving(['nabe'], ['dango'], (s) => {
      staple(s, 'omakase');
      staple(s, 'moritsuke');
      secret(s, 0, 'moritsuke');
    });
    expect(ids(s)).toEqual(['serve:nabe:dango+staple.omakase', 'serve:done']);
    const used = play(s, 'serve:nabe:dango+staple.omakase');
    expect(coins(used)).toBe(2);
    expect(p(used, 0).usedStaples).toEqual(['omakase']);
  });
  // Q-024
  it('出した料理の種類で数える', () => {
    const s = play(
      serving(['sushi'], ['dango'], (s) => {
        secret(s, 0, 'omakase');
        secret(s, 0, 'ikejime');
      }),
      'serve:sushi:dango+omakase',
    );
    expect(ids(s)).toEqual(['use:ikejime', 'use:done']);
  });
});

describe('28 折詰・29 屋台', () => {
  // rules v0.2 15章 28
  it('折詰: 料理を売る。秘伝は代金、定番は金2。常連も評判も増えない', () => {
    const s = serving(['nabe'], [], (s) => {
      secret(s, 0, 'orizume');
      staple(s, 'orizume');
      staple(s, 'moritsuke');
    });
    const after = s; // 出せる客がいないので、「出す」は自動で終わる
    expect(ids(after)).toEqual(['use:orizume:nabe', 'use:staple.orizume:nabe', 'use:done']);
    const own = play(after, 'use:orizume:nabe');
    expect([coins(own), p(own, 0).reputation, p(own, 0).regulars.nabe]).toEqual([
      price(s, 'nabe'),
      0,
      0,
    ]);
    expect(coins(play(after, 'use:staple.orizume:nabe'))).toBe(2);
  });
  const stall = (row: DishKey[], edit: Edit) =>
    turnStart((s) => {
      goods(s, 0, { rice: 1, fish: 1 });
      p(s, 0).coins = 0;
      s.customerRow = row;
      edit(s);
    });
  // rules v0.2 15章 29
  it('屋台の秘伝: 評判のつかない料理を作ってすぐ出す。調理ではない', () => {
    const s = stall(['sushi', 'onigiri', 'dango'], (s) => {
      secret(s, 0, 'yatai');
      secret(s, 0, 'moritsuke');
    });
    expect(ids(s)).toEqual(['use:yatai:onigiri', 'use:done']);
    const used = play(s, 'use:yatai:onigiri');
    expect([coins(used), p(used, 0).served, p(used, 0).regulars.onigiri]).toEqual([
      price(s, 'onigiri'),
      0,
      1,
    ]);
    expect(used.pending).toMatchObject({ player: 0, kind: 'place' });
    expect(stall(['sushi', 'dango'], (s) => secret(s, 0, 'yatai')).pending?.kind).toBe('place');
  });
  it('屋台の定番: 持っている料理を1皿出す', () => {
    const s = stall(['sushi'], (s) => {
      staple(s, 'yatai');
      p(s, 0).dishes.sushi = 1;
    });
    const used = play(s, 'use:staple.yatai');
    expect([coins(used), p(used, 0).reputation]).toEqual([price(s, 'sushi'), 1]);
  });
});

describe('9.7 の例', () => {
  // rules v0.2 9.7
  it('最後の余熱で調理すると、終わった直後に定番になり、いちばん古い定番が廃れる', () => {
    const s = kitchen((s) => {
      goods(s, 0, { greens: 1 });
      s.customerRow = ['nimono'];
      secret(s, 0, 'yonetsu', 1);
      staple(s, 'hizeni');
      staple(s, 'yonabe');
    });
    const used = play(s, 'use:yonetsu', 'cook:nimono');
    expect(shelfOf(used)).toEqual(['hizeni', 'yonabe']);
    const end = play(used, 'serve:done');
    expect(shelfOf(end)).toEqual(['yonabe', 'yonetsu']);
    expect(end.retired).toContain('hizeni');
    expect(p(end, 0)).toMatchObject({ reputation: 1, secrets: [] });
  });
  it('名物なら定番にならず、毎ラウンド使える', () => {
    const s = kitchen((s) => {
      goods(s, 0, { greens: 1 });
      s.customerRow = [];
      p(s, 0).specialties.push({ card: 'yonetsu', dish: null });
    });
    const end = play(s, 'use:yonetsu', 'cook:nimono');
    expect(shelfOf(end)).toEqual([]);
    expect(p(end, 0).specialties).toHaveLength(1);
    expect(p(end, 0).usedCards).toEqual(['yonetsu']);
  });
});
