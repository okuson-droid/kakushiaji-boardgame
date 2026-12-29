// 客・持ち越し・節季・定番棚のカード(24〜27、30、31、39〜44)と、カードの共通の決まり
import { describe, expect, it } from 'vitest';
import type { CardKey } from '../src/data';
import { isCheckpoint, viewFor, type GameState } from '../src/game';
import { advance } from '../src/game/engine';
import {
  cleanupStart,
  flavorOf,
  goods,
  ids,
  kitchen,
  mealStart,
  p,
  play,
  roundStart,
  secret,
  shelfOf,
  specialty,
  staple,
  taskState,
  turnStart,
  turnState,
} from './helpers/state';

type Edit = (s: GameState) => void;

describe('24 予約', () => {
  // rules v0.2 15章 24、8.2
  it('札のある客は、札の持ち主だけが迎えられる', () => {
    const s = turnStart((s) => {
      s.customerRow = ['dango', 'dango', 'nimono'];
      s.reservations = [{ order: 'nimono', seat: 2 }];
      secret(s, 0, 'yoyaku');
    });
    expect(ids(s)).toEqual(['use:yoyaku:dango', 'use:done']);
    const used = play(s, 'use:yoyaku:dango');
    expect(used.reservations).toHaveLength(2);
    const serve = (seat: number) =>
      ids(
        taskState([{ type: 'serve', seat }], (t) => {
          t.customerRow = used.customerRow.slice();
          t.reservations = used.reservations.slice();
          Object.assign(p(t, seat).dishes, { dango: 1, nimono: 1 });
        }),
      );
    expect(serve(0)).toEqual(['serve:dango:dango', 'serve:dango:dango:reserved', 'serve:done']);
    expect(serve(1)).toEqual(['serve:dango:dango', 'serve:done']);
    expect(serve(2)).toEqual(['serve:dango:dango', 'serve:nimono:nimono:reserved', 'serve:done']);
  });
  it('定番は金1。片付けで札がなくなる', () => {
    const s = turnStart((s) => {
      p(s, 0).coins = 1;
      staple(s, 'yoyaku');
    });
    const first = ids(s)[0] ?? '';
    expect(first).toMatch(/^use:staple\.yoyaku:/);
    expect(p(play(s, first), 0).coins).toBe(0);
    expect(
      cleanupStart((s) => {
        s.reservations = [{ order: 'dango', seat: 0 }];
        s.customerRow = ['dango'];
      }).reservations,
    ).toEqual([]);
  });
});

describe('25 取り置き', () => {
  // rules v0.2 15章 25、11章 手順4、Q-031
  it('秘伝: 次のラウンドの片付けまで、自分の前に残る', () => {
    const s = cleanupStart((s) => {
      s.customerRow = ['dango', 'nimono', 'nabe'];
      s.reservations = [
        { order: 'nabe', seat: 1 },
        { order: 'nimono', seat: 0 },
      ];
      secret(s, 0, 'torioki', 2);
    });
    expect(ids(s)).toEqual(['use:torioki:dango', 'use:torioki:nimono', 'use:done']);
    const next = play(s, 'use:torioki:dango');
    expect(p(next, 0).front).toEqual([{ order: 'dango', fresh: false }]);
    expect(next.customerDiscard).toEqual(expect.arrayContaining(['nimono', 'nabe']));
    const last = cleanupStart((t) => {
      p(t, 0).front = [{ order: 'dango', fresh: false }];
    });
    expect(p(last, 0).front).toEqual([]);
    expect(last.customerDiscard).toContain('dango');
  });
  it('前の客は自分だけが迎えられ、席を使う', () => {
    const edit = (seat: number) =>
      taskState([{ type: 'serve', seat }], (s) => {
        s.customerRow = [];
        p(s, 0).front = [{ order: 'dango', fresh: false }];
        p(s, seat).dishes.dango = 1;
      });
    expect(ids(edit(0))).toEqual(['serve:dango:dango:own', 'serve:done']);
    const used = play(edit(0), 'serve:dango:dango:own');
    expect(p(used, 0)).toMatchObject({ front: [], served: 1 });
    expect(used.customerDiscard).toContain('dango');
    expect(ids(edit(1))).not.toContain('serve:dango:dango:own');
  });
  it('定番(町): 客列が次のラウンドに残る', () => {
    const s = cleanupStart((s) => {
      s.customerRow = ['dango', 'dango'];
      staple(s, 'torioki');
    });
    expect(s.customerRow.slice(0, 2)).toEqual(['dango', 'dango']);
    expect(s.customerRow).toHaveLength(2 + 6);
  });
});

describe('26 ひいき筋', () => {
  // rules v0.2 15章 26
  it('秘伝: 山札からめくって前に置き、このラウンドの片付けで帰る', () => {
    const s = roundStart((s) => secret(s, 0, 'hiikisuji'));
    const top = s.customerDeck.at(-1);
    const used = play(s, 'use:hiikisuji');
    expect(p(used, 0).front).toEqual([{ order: top, fresh: false }]);
    expect(isCheckpoint(s, used)).toBe(true);
  });
  it('定番(町): 客を1枚多く並べる', () => {
    expect(
      roundStart((s) => {
        s.customerRow = [];
        staple(s, 'hiikisuji');
      }).customerRow,
    ).toHaveLength(7);
  });
});

describe('27 引き札', () => {
  const start = () =>
    roundStart((s) => {
      s.customerDeck.push('dango', 'nabe', 'sushi');
      secret(s, 1, 'hikifuda');
      s.customerDeck.push(...Array<'nimono'>(6).fill('nimono'));
    });
  // rules v0.2 15章 27、14章、Q-033
  it('秘伝: 上の3枚を見て、1枚を客列に加え、残りを好きな順に戻す', () => {
    const s = play(start(), 'use:hikifuda');
    expect(ids(s)).toEqual(['peek:dango', 'peek:sushi', 'peek:nabe', 'peek:none']);
    const row = s.customerRow.length;
    const took = play(s, 'peek:sushi');
    expect(took.customerRow).toHaveLength(row + 1);
    expect(ids(took)).toEqual(['top:dango', 'top:nabe']);
    const back = play(took, 'top:dango');
    expect(back.customerDeck.slice(-2)).toEqual(['nabe', 'dango']);
    expect(viewFor(back, 1).players[1]?.knownDeck).toEqual(['nabe', 'dango']);
  });
  it('使った席だけに見える。選択肢と出来事からも漏れない', () => {
    const before = start();
    const s = play(before, 'use:hikifuda');
    for (const seat of [-1, 0, 2, 3]) {
      const view = viewFor(s, seat);
      expect(view.pending?.options).toEqual([]);
      expect(JSON.stringify(view.events)).not.toContain('peeked');
      const back = viewFor(play(s, 'peek:none', 'top:nabe', 'top:sushi'), seat);
      expect(back.players[1]?.knownDeck).toEqual([]);
      expect(back.events.some((e) => e.type === 'auto_chosen')).toBe(false);
    }
    expect(viewFor(s, 1).pending?.options).toHaveLength(4);
    expect(isCheckpoint(before, s)).toBe(true);
  });
  it('めくられた分と、混ぜ直しで、見た情報が消える', () => {
    const s = roundStart((s) => {
      s.customerDeck = ['dango', 'nabe', 'nimono', 'nimono', 'nimono', 'nimono', 'nimono'];
      p(s, 3).knownDeck = s.customerDeck.slice();
    });
    expect(p(s, 3).knownDeck).toEqual(['dango']);
    const mixed = roundStart((s) => {
      s.customerDeck = ['dango'];
      s.customerDiscard = Array<'nimono'>(10).fill('nimono');
      p(s, 3).knownDeck = ['dango'];
    });
    expect(p(mixed, 3).knownDeck).toEqual([]);
  });
  it('定番(町): 2枚を明日の客として公開し、次のラウンドに先に並べる', () => {
    const s = roundStart((s) => {
      s.customerRow = [];
      staple(s, 'hikifuda');
    });
    expect(s.tomorrow).toHaveLength(2);
    expect(s.customerRow).toHaveLength(6);
    const next = structuredClone(s);
    next.tasks = [{ type: 'start_round' }];
    next.pending = null;
    next.customerRow = [];
    next.shelf = [];
    const end = advance(next);
    expect(end.customerRow.slice(0, 2)).toEqual(s.tomorrow);
    expect(end.customerRow).toHaveLength(6);
    expect(end.tomorrow).toEqual([]);
  });
});

describe('30 作り置き', () => {
  // rules v0.2 15章 30、指示書03 9章(秘伝2皿と定番1皿は足し合わせる)
  it('秘伝2皿と定番1皿で、合わせて3皿まで持ち越す', () => {
    const s = cleanupStart((s) => {
      p(s, 0).dishes.dango = 4;
      secret(s, 0, 'tsukurioki');
      staple(s, 'tsukurioki');
    });
    expect(ids(s)).toEqual(['use:tsukurioki', 'use:staple.tsukurioki', 'use:done']);
    const own = play(s, 'use:tsukurioki');
    const kept = play(own, 'keep:dango', 'use:staple.tsukurioki');
    expect(p(kept, 0).dishes.dango).toBe(3);
    expect(p(play(s, 'use:done'), 0).dishes.dango).toBe(0);
  });
  it('選んだ料理だけが残る。1皿でやめられる', () => {
    const s = cleanupStart((s) => {
      Object.assign(p(s, 0).dishes, { dango: 1, nabe: 1, nimono: 1 });
      secret(s, 0, 'tsukurioki');
    });
    const one = play(s, 'use:tsukurioki', 'keep:nabe');
    expect(ids(one)).toEqual(['keep:dango', 'keep:nimono', 'keep:done']);
    expect(p(play(one, 'keep:done'), 0).dishes).toMatchObject({ dango: 0, nabe: 1, nimono: 0 });
  });
});

describe('31 まかない上手・39 食通の評判', () => {
  const remaining = (s: GameState) => {
    const t = s.tasks[0];
    return t?.type === 'meal' ? t.remaining : null;
  };
  // rules v0.2 15章 31、Q-028
  it('まかない上手: 定番で1減らしてから、秘伝で半分(切り上げ)', () => {
    const edit = (workers: number, own: boolean, shelf: boolean) =>
      mealStart((s) => {
        p(s, 0).workers = workers;
        goods(s, 0, { rice: 20 });
        if (own) secret(s, 0, 'makanai_jozu');
        if (shelf) staple(s, 'makanai_jozu');
      });
    expect(remaining(play(edit(5, true, false), 'use:makanai_jozu'))).toBe(3);
    expect(remaining(edit(5, false, true))).toBe(4);
    expect(remaining(play(edit(5, true, true), 'use:makanai_jozu'))).toBe(2);
    // 1人分より少なくはならない。減らないときは使えない(Q-034)。
    expect(remaining(edit(1, true, true))).toBe(1);
  });
  // rules v0.2 15章 39
  it('食通の評判: 常連5種類で、秘伝は評判1、定番は金2', () => {
    const edit = (kinds: number) =>
      mealStart((s) => {
        s.tasks = [
          { type: 'window', timing: 'meal', seats: [0], context: {}, done: [] },
          { type: 'take_turn', seat: 0 },
        ];
        const five = ['onigiri', 'hiyayakko', 'dango', 'nimono', 'nabe'] as const;
        for (const dish of five.slice(0, kinds)) p(s, 0).regulars[dish] = 1;
        p(s, 0).coins = 0;
        secret(s, 0, 'shokutsu_no_hyoban');
        staple(s, 'shokutsu_no_hyoban');
      });
    const s = edit(5);
    expect(p(s, 0).coins).toBe(2);
    expect(p(play(s, 'use:shokutsu_no_hyoban'), 0).reputation).toBe(1);
    expect(edit(4).pending?.kind).toBe('place');
    expect(p(edit(4), 0).coins).toBe(0);
  });
});

/** 席0の、隠し味1の秘伝 card を使い切って定番にする。 */
const ripen = (card: CardKey, edit: Edit) =>
  play(
    roundStart((s) => {
      secret(s, 0, card, 1);
      edit(s);
    }),
    `use:${card}`,
  );

describe('40 元祖の看板・42 新しもの好き', () => {
  // rules v0.2 15章 40、9.4 手順1
  it('元祖の看板: 自分の別の秘伝が定番になったとき、秘伝は評判1、定番は金2', () => {
    const s = ripen('hizeni', (s) => {
      p(s, 0).coins = 0;
      secret(s, 0, 'ganso_no_kanban');
      staple(s, 'ganso_no_kanban');
    });
    // 定番の金2は自動。元祖の評判1は先に得ている。
    expect(p(s, 0)).toMatchObject({ coins: 4, reputation: 1 });
    expect(ids(s)).toEqual(['use:ganso_no_kanban', 'use:done']);
    expect(p(play(s, 'use:ganso_no_kanban'), 0).reputation).toBe(2);
  });
  it('元祖の看板は、自分自身では使えない。他の席の秘伝でも使えない', () => {
    const own = taskState(
      [
        { type: 'become_staple', card: 'hizeni', founder: 1, dish: null },
        { type: 'take_turn', seat: 0 },
      ],
      (s) => secret(s, 0, 'ganso_no_kanban'),
    );
    expect(own.pending?.kind).toBe('place');
  });
  // rules v0.2 15章 42、Q-036
  it('新しもの好き: 誰の定番でも、秘伝は金3、定番は金1。自分自身では働かない', () => {
    const s = ripen('hizeni', (s) => {
      for (const x of s.players) x.coins = 0;
      secret(s, 1, 'atarashimono_zuki');
      staple(s, 'atarashimono_zuki');
      s.shelfSlots = 4;
    });
    // 日銭の定番が置かれたので、席1の開始の金1はまだない。
    expect(s.pending?.player).toBe(1);
    expect(p(play(s, 'use:atarashimono_zuki'), 1).coins).toBe(1 + 3 + 1);
    const self = taskState(
      [
        { type: 'become_staple', card: 'atarashimono_zuki', founder: 0, dish: null },
        { type: 'take_turn', seat: 0 },
      ],
      (s) => {
        p(s, 0).coins = 0;
      },
    );
    expect(p(self, 0).coins).toBe(0);
  });
});

describe('41 老舗', () => {
  // rules v0.2 15章 41、9.5
  const shelf: Edit = (s) => {
    staple(s, 'yatai');
    staple(s, 'oiri');
  };
  it('秘伝: 廃れる候補を、置かれたばかりのもの以外に変える', () => {
    const s = ripen('hizeni', (s) => {
      shelf(s);
      secret(s, 2, 'shinise');
    });
    expect(s.pending?.player).toBe(2);
    expect(ids(s)).toEqual(['use:shinise:oiri', 'use:done']);
    expect(shelfOf(play(s, 'use:shinise:oiri'))).toEqual(['yatai', 'hizeni']);
    expect(shelfOf(play(s, 'use:done'))).toEqual(['oiri', 'hizeni']);
  });
  it('選べる定番がなければ使えない', () => {
    const s = ripen('hizeni', (s) => {
      staple(s, 'yatai');
      s.shelfSlots = 1;
      secret(s, 2, 'shinise');
    });
    expect(shelfOf(s)).toEqual(['hizeni']);
  });
  it('定番(町): 枠を1増やす。廃れると、枠も戻る', () => {
    expect(
      shelfOf(
        ripen('hizeni', (s) => {
          shelf(s);
          staple(s, 'shinise');
          s.shelfSlots = 2;
        }),
      ),
    ).toHaveLength(3);
    const gone = ripen('hizeni', (s) => {
      staple(s, 'shinise');
      shelf(s);
    });
    // 老舗が廃れて枠が2になり、続けてもう1枚廃れる
    expect(shelfOf(gone)).toEqual(['oiri', 'hizeni']);
  });
});

describe('43 盗み食い', () => {
  // rules v0.2 15章 43、Q-032・Q-042
  it('秘伝: 他の席の秘伝を使い、相手の隠し味も減る。使用済みにならない', () => {
    const s = roundStart((s) => {
      s.startPlayer = 1;
      p(s, 0).coins = 0;
      secret(s, 0, 'nusumigui');
      secret(s, 1, 'hizeni', 3);
      specialty(s, 1, 'hatsumono');
    });
    const used = play(s, 'use:hizeni', 'use:done', 'use:nusumigui.hizeni');
    expect(p(used, 0).coins).toBe(2);
    expect([flavorOf(used, 0, 'nusumigui'), flavorOf(used, 1, 'hizeni')]).toEqual([1, 1]);
    expect(p(used, 0).usedCards).toEqual(['nusumigui']);
    // 名物は選べない
    expect(JSON.stringify(ids(s))).not.toContain('nusumigui.hatsumono');
  });
  it('定番: 金2で、1ラウンドに1回', () => {
    const edit = (coins: number) =>
      roundStart((s) => {
        p(s, 0).coins = coins;
        staple(s, 'nusumigui');
        secret(s, 1, 'hizeni', 1);
      });
    const s = edit(2);
    expect(ids(s)).toEqual(['use:staple.nusumigui.hizeni', 'use:done']);
    const used = play(s, 'use:staple.nusumigui.hizeni');
    // 相手の秘伝が定番になり(元祖は相手)、その定番は自分にもすぐ効く(Q-038)
    expect(p(used, 1).reputation).toBe(1);
    expect(p(used, 0).coins).toBe(3);
    expect(edit(1).pending?.player).toBe(1);
  });
  it('両方が0になれば、手番順に定番になる(Q-026)', () => {
    const s = roundStart((s) => {
      s.shelfSlots = 4;
      s.startPlayer = 3;
      secret(s, 0, 'nusumigui', 1);
      secret(s, 3, 'hatsumono', 2);
    });
    const used = play(
      s,
      'use:hatsumono',
      'good:rice',
      'good:rice',
      'use:nusumigui.hatsumono',
      'good:rice',
      'good:rice',
    );
    expect(shelfOf(used)).toEqual(['hatsumono', 'nusumigui']);
  });
  it('置くとき・調理・出すときの秘伝も使える。1回の選択で2度は使えない', () => {
    const place = turnState((s) => {
      p(s, 0).coins = 0;
      secret(s, 0, 'nusumigui');
      secret(s, 1, 'kao_ga_kiku');
      secret(s, 1, 'gyosho_no_najimi');
    });
    expect(ids(place)).toContain('place:peddler+nusumigui.gyosho_no_najimi');
    expect(ids(place)).toContain('place:carpenter:seat+nusumigui.kao_ga_kiku');
    const s = kitchen((s) => {
      goods(s, 0, {});
      p(s, 0).dishes.nabe = 1;
      s.customerRow = ['dango'];
      secret(s, 0, 'nusumigui');
      secret(s, 1, 'omakase');
      secret(s, 2, 'moritsuke');
    });
    expect(ids(s)).toEqual(['serve:nabe:dango+nusumigui.omakase', 'serve:done']);
  });
  it('一子相伝を盗むと、自分の「盗み食い」以外の秘伝に載せる', () => {
    const s = turnStart((s) => {
      secret(s, 0, 'nusumigui');
      secret(s, 0, 'mekiki', 1);
      secret(s, 1, 'isshi_soden');
    });
    expect(ids(s)).toEqual(['use:nusumigui.isshi_soden:mekiki', 'use:done']);
    const only = turnStart((s) => {
      secret(s, 0, 'nusumigui');
      secret(s, 1, 'isshi_soden');
    });
    expect(only.pending?.kind).toBe('place');
  });
});

describe('44 一子相伝', () => {
  // rules v0.2 15章 44
  it('秘伝: 自分の別の秘伝に隠し味を1つ。名物は選べない', () => {
    const s = turnStart((s) => {
      secret(s, 0, 'isshi_soden');
      secret(s, 0, 'mekiki', 1);
      specialty(s, 0, 'oiri');
    });
    expect(ids(s)).toEqual(['use:isshi_soden:mekiki', 'use:done']);
    expect(flavorOf(play(s, 'use:isshi_soden:mekiki'), 0, 'mekiki')).toBe(2);
    expect(
      turnStart((s) => {
        secret(s, 0, 'isshi_soden');
        specialty(s, 0, 'oiri');
      }).pending?.kind,
    ).toBe('place');
  });
  it('定番: 秘伝として出すとき1つ多い。教えた一子相伝は、続けて置く秘伝にも効く(指示書03 9章)', () => {
    const learn = (edit: Edit, move: string) =>
      play(
        turnState((s) => {
          p(s, 0).hand = ['oiri', 'mekiki'];
          edit(s);
        }),
        'place:master',
        move,
      );
    const { uses } = learn(() => {}, 'learn:oiri:secret').data.cards.oiri;
    expect(
      flavorOf(
        learn((s) => staple(s, 'isshi_soden'), 'learn:oiri:secret'),
        0,
        'oiri',
      ),
    ).toBe(uses + 1);
    expect(
      flavorOf(
        learn((s) => {
          secret(s, 0, 'isshi_soden');
          secret(s, 0, 'hizeni');
        }, 'learn:oiri:secret:isshi_soden'),
        0,
        'oiri',
      ),
    ).toBe(uses + 1);
  });
});

describe('19 看板料理の「覚えるとき」', () => {
  // rules v0.2 15章 19
  it('覚えたときに記し、定番になっても引き継ぐ', () => {
    const s = play(
      turnState((s) => {
        p(s, 0).hand = ['kanban_ryori', 'oiri'];
      }),
      'place:master',
      'learn:kanban_ryori:secret',
    );
    expect(ids(s)).toHaveLength(8);
    const done = play(s, 'record:nabe');
    expect(p(done, 0).secrets[0]).toMatchObject({ card: 'kanban_ryori', dish: 'nabe' });
    const shelf = play(
      turnState((s) => {
        p(s, 0).hand = ['oiri', 'yatai'];
        secret(s, 0, 'kanban_ryori', 2, 'nabe');
        secret(s, 0, 'mekiki');
      }),
      'place:master',
      'learn:oiri:secret:kanban_ryori',
    );
    expect(shelf.shelf).toEqual([{ card: 'kanban_ryori', founder: 0, dish: 'nabe' }]);
  });
});

describe('使う・定番になる(共通)', () => {
  // rules v0.2 9.2
  it('1ラウンドに1回。名物は減らず、ラウンドが変わればまた使える', () => {
    const s = roundStart((s) => {
      secret(s, 0, 'hizeni', 3);
      specialty(s, 0, 'hatsumono');
    });
    const used = play(s, 'use:hizeni', 'use:hatsumono', 'good:rice', 'good:rice');
    expect(flavorOf(used, 0, 'hizeni')).toBe(2);
    expect(p(used, 0).usedCards).toEqual(['hizeni', 'hatsumono']);
    expect(used.phase).toBe('work');
    const next = cleanupStart((s) => {
      p(s, 0).usedCards = ['hizeni'];
      p(s, 0).usedStaples = ['mekiki'];
      secret(s, 0, 'hizeni', 2);
    });
    expect(ids(next)).toEqual(['use:hizeni', 'use:done']);
    expect(p(next, 0).usedStaples).toEqual([]);
  });
  // Q-025
  it('市場で使い切った秘伝は、マスの効果が終わった直後に定番になる', () => {
    const s = play(
      turnState((s) => {
        s.piles.fish_market = 3;
        secret(s, 0, 'mekiki', 1);
        secret(s, 0, 'futamata', 2);
        goods(s, 0, {});
      }),
      'place:rice_market',
      'use:mekiki',
    );
    expect(shelfOf(s)).toEqual([]);
    // 続けて二股も使える
    const end = play(s, 'use:futamata:fish_market:1');
    expect(shelfOf(end)).toEqual(['mekiki']);
    // 定番は置かれた時点から効く。すでに終わった市場には効かない(9.3)。
    expect(p(end, 0).goods.rice).toBe(s.piles.rice_market + p(s, 0).goods.rice);
  });
  // Q-026
  it('自分の秘伝が2枚同時に0になったら、持ち主が順番を選ぶ', () => {
    const s = play(
      turnState((s) => {
        s.piles.fish_market = 3;
        secret(s, 0, 'mekiki', 1);
        secret(s, 0, 'futamata', 1);
      }),
      'place:rice_market',
      'use:mekiki',
      'use:futamata:fish_market:1',
    );
    expect(ids(s)).toEqual(['settle:mekiki', 'settle:futamata']);
    expect(shelfOf(play(s, 'settle:futamata'))).toEqual(['futamata', 'mekiki']);
  });
  // Q-038
  it('時機の途中で置かれた定番は、まだ終えていない席に、その場で効く', () => {
    const s = ripen('hizeni', (s) => {
      for (const x of s.players) x.coins = 0;
    });
    expect(s.players.map((x) => x.coins)).toEqual([3, 1, 1, 1]);
  });
  // Q-039
  it('定番になる処理で使い切った秘伝は、その処理のあとに定番になる', () => {
    const s = ripen('hizeni', (s) => {
      s.shelfSlots = 4;
      secret(s, 1, 'atarashimono_zuki', 1);
    });
    const end = play(s, 'use:atarashimono_zuki');
    expect(shelfOf(end)).toEqual(['hizeni', 'atarashimono_zuki']);
    expect(p(end, 1).reputation).toBe(1);
    const back = end.events.map((e) => e.type).filter((t) => t === 'became_staple');
    expect(back).toHaveLength(1);
  });
  it('使い切って待っている秘伝は、盗み食いと一子相伝の対象にならない', () => {
    const s = roundStart((s) => {
      secret(s, 0, 'nusumigui');
      secret(s, 1, 'hizeni', 0);
    });
    expect(s.pending?.kind).toBe('place');
  });
});

describe('町の定番(7枚)', () => {
  // rules v0.2 15章 16
  it('活け締め: 魚河岸の溜まりが1個増える', () => {
    const pile = (edit: Edit) =>
      roundStart((s) => {
        s.piles.fish_market = 0;
        edit(s);
      }).piles.fish_market;
    expect(pile((s) => staple(s, 'ikejime'))).toBe(pile(() => {}) + 1);
  });
});

describe('重なりと入れ子', () => {
  // rules v0.2 15章 43: 1回の盗み食いで選べる秘伝は1枚だけ
  it('盗み食いで使う秘伝に、もう1枚の盗んだ秘伝を組み込めない', () => {
    const night = play(
      turnState((s) => {
        for (const x of s.players) x.unplaced = 0;
        p(s, 0).unplaced = 1;
        p(s, 0).coins = 0;
        secret(s, 0, 'nusumigui');
        secret(s, 1, 'yonabe');
        secret(s, 1, 'gyosho_no_najimi');
      }),
      'place:rice_market',
    );
    expect(ids(night)).toEqual(['use:nusumigui.yonabe:dishwash', 'use:done']);
    const cook = kitchen((s) => {
      p(s, 0).coins = 4;
      staple(s, 'nusumigui');
      secret(s, 1, 'dandori');
      secret(s, 1, 'gyosho_no_najimi');
    });
    expect(ids(cook)).toEqual(['use:staple.nusumigui.dandori:peddler', 'use:done']);
    const dawn = roundStart((s) => {
      s.placed.rice_market = [3];
      secret(s, 0, 'nusumigui');
      secret(s, 1, 'asagake');
      secret(s, 1, 'ainori');
    });
    expect(ids(dawn).filter((id) => id.includes('rice_market'))).toEqual([]);
  });

  // Q-034・Q-040: 盗み食いを使ったあとに、また盗む前提の使い方は数えない
  it('もう1度盗まないと生きない使い方はできない', () => {
    const stand = kitchen((s) => {
      goods(s, 0, {});
      p(s, 0).dishes.nimono = 1;
      s.customerRow = ['dango'];
      secret(s, 0, 'nusumigui');
      secret(s, 1, 'tachigui');
      secret(s, 1, 'omakase');
    });
    expect(ids(stand)).toEqual(['serve:nimono:dango+nusumigui.omakase', 'serve:done']);
    const wood = kitchen((s) => {
      goods(s, 0, { bean: 1 });
      secret(s, 0, 'nusumigui');
      secret(s, 1, 'yonetsu');
      secret(s, 1, 'daiyo');
    });
    expect(ids(wood)).not.toContain('use:nusumigui.yonetsu');
    const pot = play(
      kitchen((s) => {
        goods(s, 0, { rice: 2, fish: 1 });
        secret(s, 0, 'nusumigui');
        secret(s, 1, 'onabe');
        secret(s, 1, 'daiyo');
      }),
      'cook:onigiri',
      'cook:onigiri',
    );
    expect(pot.pending?.kind).not.toBe('cook');
  });

  // Q-025: 朝駆けの効果は、市場の時機が終わるまでである
  it('最後の朝駆けは、市場の時機が終わってから定番になる', () => {
    const s = roundStart((s) => {
      staple(s, 'futamata');
      staple(s, 'mekiki');
      secret(s, 0, 'asagake', 1);
    });
    const placed = play(s, 'use:asagake:rice_market');
    expect(shelfOf(placed)).toEqual(['futamata', 'mekiki']);
    const end = play(placed, 'use:staple.futamata:fish_market:1');
    expect(shelfOf(end)).toEqual(['mekiki', 'asagake']);
  });

  // Q-028: 秘伝を使い切って定番になった場面。奉公人4人なら、4−1=3 の半分で2人分
  it('使い切ったまかない上手でも、定番の分を先に引く', () => {
    const left = (workers: number) => {
      const s = mealStart((s) => {
        p(s, 0).workers = workers;
        goods(s, 0, { rice: 20 });
        secret(s, 0, 'makanai_jozu', 1);
      });
      const task = play(s, 'use:makanai_jozu').tasks[0];
      return task?.type === 'meal' ? task.remaining : null;
    };
    expect([2, 3, 4, 5].map(left)).toEqual([1, 1, 2, 2]);
  });
});
