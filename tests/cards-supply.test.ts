// 仕入れとマスのカード(01〜08、32〜38)
import { describe, expect, it } from 'vitest';
import {
  cleanupStart,
  flavorOf,
  goods,
  ids,
  kitchen,
  p,
  play,
  roundStart,
  secret,
  shelfOf,
  staple,
  turnStart,
  turnState,
} from './helpers/state';

const have = (s: Parameters<typeof p>[0], seat = 0) => p(s, seat).goods;

describe('01 目利き', () => {
  // rules v0.2 15章 01、9.2
  it('秘伝: 市場の品物を溜まりとは別に2個得る', () => {
    const s = play(
      turnState((s) => {
        goods(s, 0, {});
        s.piles.rice_market = 3;
        secret(s, 0, 'mekiki');
      }),
      'place:rice_market',
    );
    expect(have(s).rice).toBe(3);
    expect(ids(s)).toEqual(['use:mekiki', 'use:done']);
    const used = play(s, 'use:mekiki');
    expect(have(used).rice).toBe(5);
    expect(used.piles.rice_market).toBe(0);
    expect(flavorOf(used, 0, 'mekiki')).toBe(1);
  });
  // 2.2、指示書03 9章
  it('定番: 最初の市場で、必ず1個得る。1ラウンドに1回', () => {
    const s = play(
      turnState((s) => {
        goods(s, 0, {});
        s.piles.fish_market = 0;
        s.piles.rice_market = 0;
        staple(s, 'mekiki');
      }),
      'place:fish_market',
      'place:dishwash',
      'place:dishwash',
      'place:dishwash',
      'place:rice_market',
    );
    expect(have(s)).toMatchObject({ fish: 1, rice: 0 });
  });
});

describe('02 二股', () => {
  // rules v0.2 15章 02、Q-029
  it('秘伝: 別の市場の溜まりから1〜2個。空の市場は選べない', () => {
    const s = play(
      turnState((s) => {
        for (const key of Object.keys(s.piles) as (keyof typeof s.piles)[]) s.piles[key] = 0;
        Object.assign(s.piles, { rice_market: 1, fish_market: 1, wood_market: 5 });
        goods(s, 0, {});
        secret(s, 0, 'futamata');
      }),
      'place:rice_market',
    );
    expect(ids(s)).toEqual([
      'use:futamata:fish_market:1',
      'use:futamata:wood_market:1',
      'use:futamata:wood_market:2',
      'use:done',
    ]);
    const used = play(s, 'use:futamata:wood_market:2');
    expect(have(used)).toMatchObject({ rice: 1, wood: 2 });
    expect(used.piles.wood_market).toBe(3);
  });
  it('定番: 1個まで', () => {
    const s = play(
      turnState((s) => staple(s, 'futamata')),
      'place:rice_market',
    );
    expect(ids(s).filter((id) => id.endsWith(':2'))).toEqual([]);
    expect(ids(s)).toContain('use:staple.futamata:fish_market:1');
    expect(ids(s)).toContain('use:done');
  });
});

describe('03 相乗り', () => {
  // rules v0.2 15章 03
  it('秘伝: 他の奉公人がいるマスに置ける。市場は溜まりの代わりに2個', () => {
    const s = turnState((s) => {
      s.placed.rice_market = [1];
      s.placed.fish_market = [0];
      s.piles.rice_market = 4;
      goods(s, 0, {});
      secret(s, 0, 'ainori');
    });
    expect(ids(s)).toContain('place:rice_market+ainori');
    // 自分の奉公人しかいないマスには置けない
    expect(ids(s).filter((id) => id.startsWith('place:fish_market'))).toEqual([]);
    const used = play(s, 'place:rice_market+ainori');
    expect(have(used).rice).toBe(2);
    expect(used.piles.rice_market).toBe(4);
    expect(flavorOf(used, 0, 'ainori')).toBe(1);
  });
  // Q-030
  it('定番: 最初に置いた席に金1を払う。自分なら払わない', () => {
    const edit = (first: number[], coins: number) =>
      turnState((s) => {
        s.placed.rice_market = first;
        p(s, 0).coins = coins;
        p(s, 1).coins = 0;
        goods(s, 0, {});
        staple(s, 'ainori');
      });
    const used = play(edit([1], 1), 'place:rice_market+staple.ainori');
    expect([p(used, 0).coins, p(used, 1).coins, have(used).rice]).toEqual([0, 1, 1]);
    expect(ids(edit([1], 0))).not.toContain('place:rice_market+staple.ainori');
    expect(ids(edit([0, 1], 0))).toContain('place:rice_market+staple.ainori');
  });
});

describe('04 行商の馴染み', () => {
  // rules v0.2 15章 04、Q-027・Q-037
  it('秘伝: 金を払わず5個まで。定番があっても5個', () => {
    const s = turnState((s) => {
      goods(s, 0, {});
      p(s, 0).coins = 0;
      secret(s, 0, 'gyosho_no_najimi');
      staple(s, 'gyosho_no_najimi');
    });
    expect(ids(s)).not.toContain('place:peddler');
    const used = play(
      s,
      'place:peddler+gyosho_no_najimi',
      'good:rice',
      'good:rice',
      'good:rice',
      'good:rice',
      'good:rice',
    );
    expect(have(used).rice).toBe(5);
    expect(used.pending?.player).toBe(1);
  });
  it('定番: 1ラウンドに1回、4個まで', () => {
    const buy = (n: number) => Array<string>(n).fill('good:rice');
    const s = play(
      turnState((s) => {
        goods(s, 0, {});
        p(s, 0).coins = 4;
        staple(s, 'gyosho_no_najimi');
      }),
      'place:peddler',
      ...buy(4),
      'place:dishwash',
      'place:dishwash',
      'place:dishwash',
      'place:peddler',
      ...buy(3),
    );
    expect(have(s).rice).toBe(7);
    expect(s.pending?.player).toBe(1);
  });
});

describe('05 氷室', () => {
  // rules v0.2 15章 05、11章 手順1・3
  it('秘伝: すべての魚を持ち越し、さらに1個得る', () => {
    const s = cleanupStart((s) => {
      goods(s, 0, { fish: 3 });
      secret(s, 0, 'himuro');
    });
    expect(have(play(s, 'use:done')).fish).toBe(0);
    expect(have(play(s, 'use:himuro')).fish).toBe(4);
  });
  // Q-035
  it('定番: 自動で2個まで。秘伝と重なれば、すべて残る', () => {
    const edit = (own: boolean) =>
      cleanupStart((s) => {
        goods(s, 0, { fish: 4 });
        goods(s, 1, { fish: 1 });
        staple(s, 'himuro');
        if (own) secret(s, 0, 'himuro');
      });
    expect(have(edit(false)).fish).toBe(2);
    expect(have(edit(false), 1).fish).toBe(1);
    expect(have(play(edit(true), 'use:himuro')).fish).toBe(5);
  });
});

describe('06 初物', () => {
  // rules v0.2 15章 06、9.6 開始
  it('秘伝は2個、定番は全席が必ず1個。手番順に選ぶ', () => {
    const s = roundStart((s) => {
      goods(s, 0, {});
      goods(s, 1, {});
      secret(s, 0, 'hatsumono');
      staple(s, 'hatsumono');
    });
    // 必ず行う効果が残る間は「終える」がない(2.2)
    expect(ids(s)).toEqual(['use:hatsumono', 'use:staple.hatsumono']);
    const used = play(s, 'use:hatsumono', 'good:rice', 'good:fish', 'good:wood');
    expect(have(used)).toMatchObject({ rice: 1, fish: 1, wood: 1 });
    expect(used.pending).toMatchObject({ player: 1, kind: 'good' });
    const all = play(used, 'good:rice', 'good:rice', 'good:rice');
    expect(all.phase).toBe('work');
  });
});

describe('07 物々交換', () => {
  // rules v0.2 15章 07、9.6 手番開始
  it('秘伝: 1個得てから、2個まで交換する', () => {
    const s = turnStart((s) => {
      goods(s, 0, {});
      secret(s, 0, 'butsubutsu_kokan');
    });
    const got = play(s, 'use:butsubutsu_kokan', 'good:rice');
    expect(ids(got)).toEqual(['give:rice', 'give:done']);
    expect(have(play(got, 'give:rice', 'good:fish'))).toMatchObject({ rice: 0, fish: 1 });
    expect(play(got, 'give:done').pending?.kind).toBe('place');
  });
  it('定番: 1個だけ。品物がなければ使えない', () => {
    const edit = (rice: number) =>
      turnStart((s) => {
        goods(s, 0, { rice });
        staple(s, 'butsubutsu_kokan');
      });
    expect(edit(0).pending?.kind).toBe('place');
    const used = play(edit(2), 'use:staple.butsubutsu_kokan', 'good:wood');
    expect(have(used)).toMatchObject({ rice: 1, wood: 1 });
  });
});

describe('08 段取り', () => {
  // rules v0.2 15章 08、指示書03 9章(行商の馴染みと組み合わせる)
  it('秘伝: 作る前に行商を1回。金が要る', () => {
    const edit = (coins: number, more: boolean) =>
      kitchen((s) => {
        goods(s, 0, {});
        p(s, 0).coins = coins;
        secret(s, 0, 'dandori');
        if (more) secret(s, 0, 'gyosho_no_najimi');
      });
    expect(edit(0, false).pending?.player).toBe(1);
    const s = play(edit(1, false), 'use:dandori:peddler', 'good:rice', 'good:done');
    expect(ids(s)).toEqual(['cook:onigiri', 'cook:done']);
    expect(p(s, 0).coins).toBe(0);
    expect(ids(edit(0, true))).toEqual(['use:dandori:peddler+gyosho_no_najimi', 'use:done']);
  });
  it('定番: 金1で好きな品物1個', () => {
    const s = play(
      kitchen((s) => {
        goods(s, 0, {});
        p(s, 0).coins = 1;
        staple(s, 'dandori');
      }),
      'use:staple.dandori',
      'good:bean',
    );
    expect(ids(s)).toContain('cook:hiyayakko');
    expect(p(s, 0).coins).toBe(0);
  });
});

describe('32 顔が利く', () => {
  // rules v0.2 15章 32、Q-027
  it('秘伝: 大工・左官・口入れ屋の金を払わない。金がなければ使う置き方だけが出る', () => {
    const s = turnState((s) => {
      s.round = 5;
      p(s, 0).coins = 0;
      p(s, 0).seats = 3;
      secret(s, 0, 'kao_ga_kiku');
    });
    const costly = ids(s).filter((id) => /carpenter|plasterer|agency/.test(id));
    expect(costly).toEqual([
      'place:carpenter:seat+kao_ga_kiku',
      'place:carpenter:stove+kao_ga_kiku',
      'place:agency+kao_ga_kiku',
      'place:plasterer:seat+kao_ga_kiku',
      'place:plasterer:stove+kao_ga_kiku',
    ]);
    expect(p(play(s, 'place:agency+kao_ga_kiku'), 0)).toMatchObject({ coins: 0, joining: 1 });
  });
  it('定番: 金1少なく払う', () => {
    const s = turnState((s) => {
      p(s, 0).coins = 2;
      staple(s, 'kao_ga_kiku');
    });
    expect(p(play(s, 'place:carpenter:seat'), 0)).toMatchObject({ coins: 0, seats: 3 });
  });
});

describe('33 屋根裏', () => {
  // rules v0.2 15章 33
  it('秘伝: 席の数以上でも雇える。5人のときは置けない', () => {
    const edit = (workers: number) =>
      turnState((s) => {
        Object.assign(p(s, 0), { workers, seats: 2, coins: 4 });
        secret(s, 0, 'yaneura');
        secret(s, 0, 'kao_ga_kiku');
      });
    expect(ids(edit(2)).filter((id) => id.includes('agency'))).toEqual([
      'place:agency+yaneura',
      'place:agency+kao_ga_kiku+yaneura',
    ]);
    expect(ids(edit(5)).filter((id) => id.includes('agency'))).toEqual([]);
  });
  it('定番: 席を1多く数える。迎える条件には影響しない', () => {
    const edit = (workers: number) =>
      turnState((s) => {
        Object.assign(p(s, 0), { workers, seats: 2, coins: 4 });
        staple(s, 'yaneura');
      });
    expect(ids(edit(2))).toContain('place:agency');
    expect(ids(edit(3))).not.toContain('place:agency');
  });
});

describe('34 夜なべ', () => {
  const last = (edit: Parameters<typeof turnState>[0]) =>
    play(
      turnState((s) => {
        for (const x of s.players) x.unplaced = 0;
        p(s, 0).unplaced = 1;
        p(s, 0).coins = 0;
        p(s, 1).coins = 0;
        edit?.(s);
      }),
      'place:rice_market',
    );
  // rules v0.2 15章 34、9.6 仕事終了
  it('秘伝: 皿洗いか行商。行商は金が要る', () => {
    expect(ids(last((s) => secret(s, 0, 'yonabe')))).toEqual(['use:yonabe:dishwash', 'use:done']);
    const s = last((s) => {
      p(s, 0).coins = 1;
      secret(s, 0, 'yonabe');
    });
    expect(ids(s)).toEqual(['use:yonabe:dishwash', 'use:yonabe:peddler', 'use:done']);
    expect(p(play(s, 'use:yonabe:dishwash'), 0).coins).toBe(3);
  });
  it('定番: 全席が金1を得る', () => {
    const s = last((s) => staple(s, 'yonabe'));
    expect([p(s, 0).coins, p(s, 1).coins]).toEqual([1, 1]);
  });
});

describe('35 日銭', () => {
  // rules v0.2 15章 35
  it('秘伝は金2、定番は全席に金1(自動)', () => {
    const s = roundStart((s) => {
      p(s, 0).coins = 0;
      p(s, 1).coins = 0;
      secret(s, 0, 'hizeni');
      staple(s, 'hizeni');
    });
    expect(p(s, 0).coins).toBe(1);
    const used = play(s, 'use:hizeni');
    expect([p(used, 0).coins, p(used, 1).coins]).toEqual([3, 1]);
  });
});

describe('36 朝駆け', () => {
  // rules v0.2 15章 36(「置くとき」「市場」のカードを使える)
  it('秘伝: 開始に市場へ置く。手番ではない', () => {
    const s = roundStart((s) => {
      goods(s, 0, {});
      s.piles.rice_market = 0;
      secret(s, 0, 'asagake', 1);
      secret(s, 0, 'mekiki');
    });
    expect(ids(s)).toContain('use:asagake:rice_market');
    expect(ids(s)).not.toContain('use:asagake:dishwash');
    const used = play(s, 'use:asagake:rice_market', 'use:mekiki');
    expect(have(used).rice).toBe(4);
    expect(p(used, 0).unplaced).toBe(1);
    // 使い切ると、効果のあとに定番になる(Q-025)。手番は席0から始まる。
    expect(shelfOf(used)).toEqual(['asagake']);
    expect(used.pending).toMatchObject({ player: 0, kind: 'place' });
  });
  it('相乗りと組み合わせて、埋まった市場に置ける', () => {
    const s = roundStart((s) => {
      secret(s, 0, 'asagake');
      secret(s, 1, 'asagake');
      secret(s, 1, 'ainori');
    });
    const next = play(s, 'use:asagake:rice_market');
    expect(ids(next)).toContain('use:asagake:rice_market+ainori');
    expect(ids(next)).not.toContain('use:asagake:rice_market');
  });
  it('定番(町): 一番鶏がいなければ、スタートが左隣に移る', () => {
    const start = (rooster: number[]) =>
      cleanupStart((s) => {
        s.placed.rooster = rooster;
        staple(s, 'asagake');
      }).startPlayer;
    expect(start([])).toBe(1);
    expect(start([3])).toBe(3);
  });
});

describe('37 縄張り', () => {
  // rules v0.2 15章 37、Q-041
  it('秘伝: 他の席は金2を払う。自分は払わない。払えなければ置けない', () => {
    const s = roundStart((s) => {
      p(s, 1).coins = 2;
      p(s, 2).coins = 1;
      s.startPlayer = 0;
      secret(s, 0, 'nawabari');
    });
    expect(ids(s)).toContain('use:nawabari:master');
    expect(ids(s)).not.toContain('use:nawabari:broker'); // まだ開いていない
    expect(ids(s)).not.toContain('use:nawabari:peddler');
    const after = play(s, 'use:nawabari:rice_market', 'place:dishwash');
    const coins = p(after, 0).coins;
    const paid = play(after, 'place:rice_market');
    expect([p(paid, 0).coins, p(paid, 1).coins]).toEqual([coins + 2, 0]);
    const skip = play(after, 'place:dishwash');
    expect(ids(skip)).not.toContain('place:rice_market');
  });
  it('定番: 金1で置き、受け取る金は1。札のあるマスは選べない', () => {
    const s = roundStart((s) => {
      for (const x of s.players) x.coins = 1;
      staple(s, 'nawabari');
    });
    const used = play(s, 'use:staple.nawabari:rice_market');
    expect(p(used, 0).coins).toBe(0);
    expect(used.claims).toEqual([{ space: 'rice_market', seat: 0, toll: 1 }]);
    expect(ids(used)).not.toContain('use:staple.nawabari:rice_market');
  });
  // 指示書03 9章: 顔が利くを使っても、縄張りと相乗りの金は払う
  it('縄張りと相乗りの金は、マスの費用ではない', () => {
    const edit = (coins: number) =>
      turnState((s) => {
        s.placed.carpenter = [1];
        s.claims = [{ space: 'carpenter', seat: 2, toll: 2 }];
        p(s, 0).coins = coins;
        p(s, 1).coins = 0;
        p(s, 2).coins = 0;
        secret(s, 0, 'kao_ga_kiku');
        staple(s, 'ainori');
      });
    const id = 'place:carpenter:seat+staple.ainori+kao_ga_kiku';
    expect(ids(edit(2))).not.toContain(id);
    const used = play(edit(3), id);
    expect([0, 1, 2].map((seat) => p(used, seat).coins)).toEqual([0, 1, 2]);
  });
  it('片付けで、札がなくなる', () => {
    expect(
      cleanupStart((s) => void (s.claims = [{ space: 'rooster', seat: 0, toll: 2 }])).claims,
    ).toEqual([]);
  });
});

describe('38 早覚え', () => {
  const master = (edit: Parameters<typeof turnState>[0]) =>
    turnState((s) => {
      p(s, 0).hand = ['oiri', 'mekiki', 'hayaoboe'];
      edit?.(s);
    });
  // rules v0.2 15章 38
  it('秘伝: 同じ費用をもう一度払って、もう1枚覚える', () => {
    const cost = 3; // 一番鶏の覚える費用
    const s = play(
      master((s) => {
        p(s, 0).coins = cost * 2;
        secret(s, 0, 'hayaoboe');
        p(s, 0).hand = ['oiri', 'mekiki'];
      }),
      'place:rooster',
      'learn:oiri:specialty',
    );
    expect(ids(s)).toEqual(['use:hayaoboe', 'use:done']);
    const used = play(s, 'use:hayaoboe', 'learn:mekiki:specialty');
    expect(p(used, 0).coins).toBe(0);
    expect(p(used, 0).specialties.map((x) => x.card)).toEqual(['oiri', 'mekiki']);
    const poor = play(
      master((s) => {
        p(s, 0).coins = cost * 2 - 1;
        secret(s, 0, 'hayaoboe');
        p(s, 0).hand = ['oiri', 'mekiki'];
      }),
      'place:rooster',
      'learn:oiri:specialty',
    );
    expect(poor.pending?.player).toBe(1);
  });
  it('秘伝: このカード自身を覚えたときは使えない', () => {
    const s = play(
      master(() => {}),
      'place:master',
      'learn:hayaoboe:specialty',
    );
    expect(s.pending?.player).toBe(1);
  });
  // Q-041
  it('定番(町): 師匠の家に2人まで置ける。3人目は相乗りが要る', () => {
    const edit = (n: number, more: boolean) =>
      master((s) => {
        s.placed.master = [1, 2].slice(0, n);
        staple(s, 'hayaoboe');
        if (more) secret(s, 0, 'ainori');
      });
    expect(ids(edit(1, false))).toContain('place:master');
    expect(ids(edit(1, true))).not.toContain('place:master+ainori');
    expect(ids(edit(2, false)).filter((id) => id.includes('master'))).toEqual([]);
    expect(ids(edit(2, true)).filter((id) => id.includes('master'))).toEqual([
      'place:master+ainori',
    ]);
  });
});
