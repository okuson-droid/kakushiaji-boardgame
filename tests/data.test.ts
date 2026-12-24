import { describe, expect, it } from 'vitest';
import {
  CARD_KEYS,
  DATA_VERSION,
  DEFAULT_DATA,
  DISH_KEYS,
  GOOD_KEYS,
  MARKET_KEYS,
  SPACE_KEYS,
  dataVersionOf,
  type GameData,
} from '../src/data';

const { goods, dishes, spaces, cards, rules } = DEFAULT_DATA;
const cardList = CARD_KEYS.map((key) => cards[key]);

// キーは対局の記録に残るので、変えてはならない(指示書 01 の4章)。
const EXPECTED_KEYS = {
  goods: ['rice', 'bean', 'flour', 'greens', 'fish', 'wood'],
  dishes: ['onigiri', 'hiyayakko', 'dango', 'nimono', 'yakizakana', 'sushi', 'tempura', 'nabe'],
  spaces: [
    ...['rice_market', 'bean_market', 'flour_market', 'greens_market', 'fish_market'],
    ...['wood_market', 'carpenter', 'agency', 'master', 'rooster', 'peddler', 'dishwash'],
    ...['broker', 'plasterer', 'big_market', 'catering', 'festival', 'kitchen'],
  ],
  cards: [
    ...['mekiki', 'futamata', 'ainori', 'gyosho_no_najimi', 'himuro', 'hatsumono'],
    ...['butsubutsu_kokan', 'dandori', 'yonetsu', 'onabe', 'daiyo', 'otoshi', 'moritsuke'],
    ...['aburi', 'kokorozuke', 'ikejime', 'shojin', 'hakuri_tabai', 'kanban_ryori', 'oiri'],
    ...['aiseki', 'tachigui', 'omakase', 'yoyaku', 'torioki', 'hiikisuji', 'hikifuda'],
    ...['orizume', 'yatai', 'tsukurioki', 'makanai_jozu', 'kao_ga_kiku', 'yaneura', 'yonabe'],
    ...['hizeni', 'asagake', 'nawabari', 'hayaoboe', 'shokutsu_no_hyoban', 'ganso_no_kanban'],
    ...['shinise', 'atarashimono_zuki', 'nusumigui', 'isshi_soden'],
  ],
};

describe('キーと数', () => {
  // rules v0.2 2.1・6章・7章・15章
  it('品物6、食材5、料理8、マス18、カード44である', () => {
    expect(GOOD_KEYS).toHaveLength(6);
    expect(GOOD_KEYS.filter((key) => goods[key].isFood)).toHaveLength(5);
    expect(goods.wood.isFood).toBe(false);
    expect(DISH_KEYS).toHaveLength(8);
    expect(SPACE_KEYS).toHaveLength(18);
    expect(CARD_KEYS).toHaveLength(44);
  });

  // rules v0.2 6章
  it('マスは、町12、節で開くマス5、厨房1である', () => {
    const count = (group: string) => SPACE_KEYS.filter((k) => spaces[k].group === group).length;
    expect([count('town'), count('season'), count('kitchen')]).toEqual([12, 5, 1]);
  });

  // rules v0.2 2.1・6章・7章・15章
  it('キーが指示書の一覧と、順番も含めて一致する', () => {
    expect([...GOOD_KEYS]).toEqual(EXPECTED_KEYS.goods);
    expect([...DISH_KEYS]).toEqual(EXPECTED_KEYS.dishes);
    expect([...SPACE_KEYS]).toEqual(EXPECTED_KEYS.spaces);
    expect([...CARD_KEYS]).toEqual(EXPECTED_KEYS.cards);
  });

  // rules v0.2 2.1・6章・7章・15章
  it('キーが全体で重複せず、各項目の key と一致する', () => {
    const all = [...GOOD_KEYS, ...DISH_KEYS, ...SPACE_KEYS, ...CARD_KEYS];
    expect(new Set(all).size).toBe(all.length);
    for (const table of [goods, dishes, spaces, cards]) {
      for (const [key, def] of Object.entries(table)) expect(def.key).toBe(key);
    }
    expect(Object.keys(goods)).toHaveLength(GOOD_KEYS.length);
    expect(Object.keys(dishes)).toHaveLength(DISH_KEYS.length);
    expect(Object.keys(spaces)).toHaveLength(SPACE_KEYS.length);
    expect(Object.keys(cards)).toHaveLength(CARD_KEYS.length);
  });
});

describe('料理', () => {
  // rules v0.2 7章・16章(客カードの内訳)
  it.each([
    ['onigiri', { rice: 1 }, 3, 0, 7],
    ['hiyayakko', { bean: 1 }, 3, 0, 7],
    ['dango', { flour: 1 }, 3, 0, 7],
    ['nimono', { greens: 1, wood: 1 }, 5, 0, 6],
    ['yakizakana', { fish: 1, wood: 1 }, 6, 0, 6],
    ['sushi', { rice: 1, fish: 1 }, 4, 1, 5],
    ['tempura', { flour: 1, greens: 1, wood: 1 }, 5, 1, 5],
    ['nabe', { fish: 1, greens: 1, bean: 1, wood: 1 }, 6, 2, 5],
  ] as const)('%s の材料・代金・評判・客の枚数', (key, ingredients, coins, reputation, count) => {
    expect(dishes[key]).toMatchObject({ coins, reputation, customerCards: count });
    expect(dishes[key].ingredients).toEqual(ingredients);
  });

  // rules v0.2 16章
  it('客カードの枚数の合計が48である', () => {
    expect(DISH_KEYS.reduce((sum, key) => sum + dishes[key].customerCards, 0)).toBe(48);
  });

  // rules v0.2 2.1
  it('区分が用語の定義と一致する', () => {
    const inCategory = (category: 'small' | 'fish' | 'renown') =>
      DISH_KEYS.filter((key) => dishes[key].categories.includes(category));
    expect(inCategory('small')).toEqual(['onigiri', 'hiyayakko', 'dango']);
    expect(inCategory('fish')).toEqual(['yakizakana', 'sushi', 'nabe']);
    expect(inCategory('renown')).toEqual(['sushi', 'tempura', 'nabe']);
    expect(inCategory('fish')).toEqual(DISH_KEYS.filter((key) => dishes[key].ingredients.fish));
    expect(inCategory('renown')).toEqual(DISH_KEYS.filter((key) => dishes[key].reputation > 0));
  });
});

describe('マス', () => {
  // rules v0.2 6.2〜6.5
  it('置ける人数が条項と一致する', () => {
    const withCapacity = (capacity: string) =>
      SPACE_KEYS.filter((key) => spaces[key].capacity === capacity);
    expect(withCapacity('any')).toEqual(['peddler', 'dishwash']);
    expect(withCapacity('own')).toEqual(['kitchen']);
    expect(withCapacity('one')).toHaveLength(15);
  });

  // rules v0.2 6.4
  it('節で開くマスは、第5・第8・第11ラウンドに開き、節の最初のラウンドと一致する', () => {
    const opensAt = (round: number) => SPACE_KEYS.filter((k) => spaces[k].opensAtRound === round);
    expect(opensAt(5)).toEqual(['broker', 'plasterer']);
    expect(opensAt(8)).toEqual(['big_market', 'catering']);
    expect(opensAt(11)).toEqual(['festival']);
    expect(opensAt(1)).toHaveLength(13);
    const firstRounds = rules.seasons.map((season) => season.firstRound);
    for (const key of SPACE_KEYS) expect(firstRounds).toContain(spaces[key].opensAtRound);
  });

  // rules v0.2 6.2
  it('市場ごとに溜まる品物が決まっている', () => {
    expect(MARKET_KEYS.map((key) => spaces[key].marketGood)).toEqual([...GOOD_KEYS]);
    expect(SPACE_KEYS.filter((key) => spaces[key].marketGood !== null)).toEqual([...MARKET_KEYS]);
  });

  // rules v0.2 6.2〜6.4
  it('費用が rules の値を参照する', () => {
    const costOf = Object.fromEntries(
      SPACE_KEYS.filter((key) => spaces[key].cost.length > 0).map((key) => [key, spaces[key].cost]),
    );
    const coins = (rule: string) => [{ type: 'coins', amount: { rule }, to: 'supply' }];
    expect(costOf).toEqual({
      carpenter: coins('carpenterCost'),
      agency: coins('agencyCost'),
      peddler: coins('peddlerCost'),
      plasterer: coins('carpenterCost'),
      festival: coins('festivalCost'),
    });
  });

  // rules v0.2 6.2〜6.4
  it('置けない条件が条項と一致する', () => {
    const blocks = Object.fromEntries(
      SPACE_KEYS.filter((key) => spaces[key].blocks.length > 0).map((key) => [
        key,
        spaces[key].blocks.map((block) => block.type),
      ]),
    );
    expect(blocks).toEqual({
      carpenter: ['cannot_pay_cost', 'seats_and_stoves_full'],
      agency: ['cannot_pay_cost', 'hired_at_least_seats', 'hired_at_max'],
      master: ['hand_empty'],
      peddler: ['cannot_pay_cost'],
      plasterer: ['cannot_pay_cost', 'seats_and_stoves_full'],
      catering: ['no_cookable_dish'],
      festival: ['cannot_pay_cost'],
    });
  });

  // rules v0.2 6.4
  it('左官は大工と同じ費用・置けない条件・効果を持つ', () => {
    const { cost, blocks, effects } = spaces.carpenter;
    expect(spaces.plasterer).toMatchObject({ cost, blocks, effects });
  });
});

describe('カード', () => {
  // rules v0.2 15章
  it('番号が1〜44で、キーの順番と一致する', () => {
    expect(cardList.map((card) => card.no)).toEqual(Array.from({ length: 44 }, (_, i) => i + 1));
  });

  // rules v0.2 15章
  it('回数が2〜4で、カードごとの値が一致する', () => {
    const uses = [
      ...[4, 4, 3, 3, 3, 4, 4, 3], // 01〜08 仕入れ
      ...[3, 2, 3, 3, 4, 4], // 09〜14 調理
      ...[3, 3, 3, 3, 3, 2], // 15〜20 稼ぎ方
      ...[2, 3, 3, 3, 2, 3, 4, 3, 3], // 21〜29 客と席
      ...[4, 2, 2, 2, 3, 4], // 30〜35 持ち越しと人手
      ...[4, 4, 2], // 36〜38 手番と町
      ...[2, 2], // 39〜40 評判
      ...[3, 3, 3, 3], // 41〜44 定番棚と秘伝
    ];
    expect(cardList.map((card) => card.uses)).toEqual(uses);
    expect(uses.every((n) => n >= 2 && n <= 4)).toBe(true);
  });

  // rules v0.2 15章
  it.each(cardList.map((card) => [card.no, card.name, card] as const))(
    '%i %s に、秘伝と定番の効果と文がある',
    (_no, _name, card) => {
      expect(card.name).not.toBe('');
      for (const ability of [card.secret, card.staple]) {
        expect(ability.effects.length).toBeGreaterThan(0);
        expect(ability.text).not.toBe('');
      }
    },
  );

  // rules v0.2 9.3・15章
  it('「町」の印が付く定番は7枚である', () => {
    const town = cardList.filter((card) => card.staple.town).map((card) => card.no);
    expect(town).toEqual([16, 25, 26, 27, 36, 38, 41]);
  });

  // rules v0.2 9.3・15章(文面と回数制限のデータの食い違いを防ぐ)
  it('定番の回数の制限が、文面と一致する', () => {
    for (const { staple } of cardList) {
      const per = staple.text.includes('1ラウンドに1回')
        ? 'round'
        : staple.text.includes('調理1回につき')
          ? 'cook'
          : null;
      expect(staple.limit).toEqual(per && { per, times: 1 });
    }
  });

  // rules v0.2 15章(19 看板料理)
  it('「覚えるとき」を持つのは看板料理だけである', () => {
    const withOnLearn = cardList.filter((card) => card.onLearn !== null);
    expect(withOnLearn.map((card) => card.key)).toEqual(['kanban_ryori']);
    expect(cards.kanban_ryori.onLearn?.effects).toEqual([{ type: 'record_dish' }]);
  });
});

describe('ルール本文の数値', () => {
  // rules v0.2 16章
  it('ラウンドと節', () => {
    expect(rules.rounds).toBe(12);
    expect(rules.seasons).toEqual([
      { firstRound: 1, lastRound: 4 },
      { firstRound: 5, lastRound: 7 },
      { firstRound: 8, lastRound: 10 },
      { firstRound: 11, lastRound: 12 },
    ]);
  });

  // rules v0.2 4章・16章
  it('初期値と上限', () => {
    expect(rules).toMatchObject({
      startCoins: 4,
      startGoods: { rice: 1, bean: 1, flour: 0, greens: 1, fish: 0, wood: 1 },
      startWorkers: 2,
      startSeats: 2,
      startStoves: 2,
      startReputation: 0,
      maxSeats: 5,
      maxStoves: 4,
      maxWorkers: 5,
    });
  });

  // rules v0.2 5.1・13章・16章。市場は、米・豆・粉・菜・魚・薪の順。
  it.each([
    [4, [2, 2, 2, 3, 3, 4], [6, 8, 10, 12]],
    [3, [2, 2, 2, 2, 2, 3], [5, 6, 8, 10]],
  ] as const)('%i人用の、市場の溜まりと客の枚数', (players, refill, customers) => {
    const byPlayers = rules.byPlayers[players];
    expect(MARKET_KEYS.map((key) => byPlayers.marketRefill[key])).toEqual(refill);
    expect(byPlayers.customersPerRound).toEqual(customers);
    expect(byPlayers.customersPerRound).toHaveLength(rules.seasons.length);
  });

  // rules v0.2 6章・16章
  it('マスの数値', () => {
    expect(rules).toMatchObject({
      masterLearnCost: 0,
      roosterLearnCost: 3,
      peddlerCost: 1,
      peddlerMaxGoods: 3,
      dishwashCoins: 2,
      carpenterCost: 3,
      agencyCost: 4,
      brokerMaxGoods: 4,
      bigMarketMaxGoods: 5,
      bigMarketMaxSameGood: 2,
      festivalCost: 4,
      festivalReputation: 2,
    });
  });

  // rules v0.2 9章・10章・11章・16章
  it('まかない・カード・定番棚の数値', () => {
    expect(rules).toMatchObject({
      mealDishes: 1,
      mealFoods: 2,
      unpaidMealReputation: 2,
      dealtCards: 10,
      keptCards: 7,
      maxSecrets: 2,
      maxSpecialties: 2,
      cardUsesPerRound: 1,
      founderReputation: 1,
      initialStaples: 2,
      initialShelfSlots: 2,
      shelfExpansions: [
        { round: 4, slots: 3 },
        { round: 7, slots: 4 },
      ],
    });
  });

  // rules v0.2 12章・16章
  it('得点の数値', () => {
    expect(rules).toMatchObject({
      scoreCoinsPerPoint: 4,
      scorePerSeat: 1,
      scorePerStove: 1,
      scorePerWorker: 2,
      scoreRegularsRank: 5,
      scorePerRegular: 3,
    });
  });
});

describe('DATA_VERSION', () => {
  // ルールの条項には対応しない(指示書 01 の6章)。
  const changed = (edit: (data: GameData) => void) => {
    const data = structuredClone(DEFAULT_DATA);
    edit(data);
    return dataVersionOf(data);
  };

  it('同じデータなら同じ値になる。キーを書いた順番には左右されない', () => {
    expect(DATA_VERSION).toMatch(/^[0-9a-f]{16}$/);
    expect(changed(() => {})).toBe(DATA_VERSION);
    const reversed = Object.fromEntries(Object.entries(DEFAULT_DATA).reverse()) as GameData;
    expect(dataVersionOf(reversed)).toBe(DATA_VERSION);
  });

  it('どの部分でも、数値を1つ変えると変わる', () => {
    const versions = [
      DATA_VERSION,
      changed((data) => void (data.rules.startCoins += 1)),
      changed((data) => void (data.rules.byPlayers[3].marketRefill.wood_market += 1)),
      changed((data) => void (data.dishes.nabe.reputation += 1)),
      changed((data) => void (data.spaces.festival.opensAtRound += 1)),
      changed((data) => void (data.cards.mekiki.uses += 1)),
    ];
    expect(new Set(versions).size).toBe(versions.length);
  });

  it('データ一式は、JSON にして読み戻しても変わらない', () => {
    expect(JSON.parse(JSON.stringify(DEFAULT_DATA))).toEqual(DEFAULT_DATA);
  });
});
