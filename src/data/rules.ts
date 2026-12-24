// ルール本文の数値(rules.md v0.2 16章)
//
// 料理の材料・代金・評判と客カードの内訳は dishes.ts、カードの回数は cards.ts に持つ。
// マスの費用と効果の数はここに持ち、spaces.ts からは名前で参照する(二重に持たない)。
import type { GoodKey } from './goods';
import type { MarketKey } from './spaces';

export type PlayerCount = 3 | 4;

/** 節。最後のラウンドに節季フェイズを行う。 */
export type SeasonDef = { firstRound: number; lastRound: number };

/** 人数で変わる値 */
export type PlayerCountRules = {
  /** 開始フェイズで、各市場の溜まりに加える数 */
  marketRefill: Record<MarketKey, number>;
  /** 開始フェイズで、客列に加える客カードの枚数。seasons と同じ並び。 */
  customersPerRound: number[];
};

export type Rules = {
  rounds: number;
  seasons: SeasonDef[];

  startCoins: number;
  startGoods: Record<GoodKey, number>;
  startWorkers: number;
  startSeats: number;
  startStoves: number;
  startReputation: number;

  maxSeats: number;
  maxStoves: number;
  /** 雇った人数の上限(席の数による上限とは別) */
  maxWorkers: number;

  byPlayers: Record<PlayerCount, PlayerCountRules>;

  /** 師匠の家で覚える費用 */
  masterLearnCost: number;
  /** 一番鶏で覚える費用 */
  roosterLearnCost: number;
  peddlerCost: number;
  peddlerMaxGoods: number;
  dishwashCoins: number;
  /** 大工と左官の費用 */
  carpenterCost: number;
  agencyCost: number;
  brokerMaxGoods: number;
  bigMarketMaxGoods: number;
  bigMarketMaxSameGood: number;
  festivalCost: number;
  festivalReputation: number;

  /** まかない1人分にあたる料理の皿数 */
  mealDishes: number;
  /** まかない1人分にあたる食材の個数 */
  mealFoods: number;
  /** 払わなかった1人分につき失う評判 */
  unpaidMealReputation: number;

  dealtCards: number;
  keptCards: number;
  /** 場に置ける秘伝の枚数 */
  maxSecrets: number;
  /** ゲーム中に名物として出せる枚数 */
  maxSpecialties: number;
  /** 1枚の秘伝・名物を1ラウンドに使える回数(9.2) */
  cardUsesPerRound: number;
  /** 秘伝が定番になったとき、元祖が得る評判 */
  founderReputation: number;

  /** 準備で定番棚に置く枚数 */
  initialStaples: number;
  initialShelfSlots: number;
  /** そのラウンドの片付けで、定番棚の枠数を slots にする */
  shelfExpansions: { round: number; slots: number }[];

  /** 何金ごとに1点か */
  scoreCoinsPerPoint: number;
  /** 初期値から増やした席・かまど・奉公人の1つあたりの得点 */
  scorePerSeat: number;
  scorePerStove: number;
  scorePerWorker: number;
  /** 常連の記録を多い順に並べたとき、何番目の数を得点にするか */
  scoreRegularsRank: number;
  scorePerRegular: number;
};

export const RULES: Rules = {
  rounds: 12,
  seasons: [
    { firstRound: 1, lastRound: 4 },
    { firstRound: 5, lastRound: 7 },
    { firstRound: 8, lastRound: 10 },
    { firstRound: 11, lastRound: 12 },
  ],

  startCoins: 4,
  startGoods: { rice: 1, bean: 1, flour: 0, greens: 1, fish: 0, wood: 1 },
  startWorkers: 2,
  startSeats: 2,
  startStoves: 2,
  startReputation: 0,

  maxSeats: 5,
  maxStoves: 4,
  maxWorkers: 5,

  byPlayers: {
    3: {
      marketRefill: {
        rice_market: 2,
        bean_market: 2,
        flour_market: 2,
        greens_market: 2,
        fish_market: 2,
        wood_market: 3,
      },
      customersPerRound: [5, 6, 8, 10],
    },
    4: {
      marketRefill: {
        rice_market: 2,
        bean_market: 2,
        flour_market: 2,
        greens_market: 3,
        fish_market: 3,
        wood_market: 4,
      },
      customersPerRound: [6, 8, 10, 12],
    },
  },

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

  scoreCoinsPerPoint: 4,
  scorePerSeat: 1,
  scorePerStove: 1,
  scorePerWorker: 2,
  scoreRegularsRank: 5,
  scorePerRegular: 3,
};
