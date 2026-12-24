// 効果と条件の型(rules.md v0.2 6章・9章・15章)
//
// ここには形だけを持つ。命令の解釈はゲームロジック(段階3)で書く。
// 命令ごとの意味の一覧は docs/dev/data.md にある。
import type { DishCategory } from './dishes';
import type { GoodKey } from './goods';
import type { Rules } from './rules';
import type { SpaceKey } from './spaces';

/** rules.ts の項目のうち、値が1つの数であるもの */
export type NumericRuleKey = {
  [K in keyof Rules]: Rules[K] extends number ? K : never;
}[keyof Rules];

/** 数。{ rule } は rules.ts の値を参照する。 */
export type Amount = number | { rule: NumericRuleKey };

/** 時機(9.6) */
export type Timing =
  | 'round_start' // 開始
  | 'turn_start' // 手番開始
  | 'place' // 置くとき
  | 'market' // 市場
  | 'peddler' // 行商
  | 'build_or_hire' // 大工・口入れ屋(左官を含む)
  | 'learned' // 覚えるとき
  | 'before_cook' // 調理の作る前
  | 'cook' // 調理
  | 'serve' // 出すとき
  | 'after_serve' // 出したあと
  | 'work_end' // 仕事終了
  | 'meal' // 節季
  | 'cleanup' // 片付け
  | 'staple_placed' // 定番が置かれたとき
  | 'own_secret_became_staple' // 自分の(別の)秘伝が定番になったとき
  | 'retire' // 廃れるとき
  | 'copied'; // 選んだ秘伝の時機

/** どの品物か。choice: 1個ごとに選ぶ、placed_market: いま置いた市場のもの、fixed: 指定 */
export type GoodSelector =
  { by: 'choice' } | { by: 'placed_market' } | { by: 'fixed'; good: GoodKey };

/** どの料理か。recorded: このカードに記した料理 */
export type DishFilter =
  | { by: 'any' }
  | { by: 'category'; category: DishCategory }
  | { by: 'not_category'; category: DishCategory }
  | { by: 'recorded' };

/** 効果を使うための支払い。払えなければ使えない。 */
export type Cost =
  | { type: 'coins'; amount: Amount; to: 'supply' | 'first_placer' }
  | { type: 'goods'; good: GoodKey; amount: Amount };

/** 効果を使える条件。複数あるときは、すべてを満たす必要がある。 */
export type Condition =
  /** この調理で出した料理のうち、dish に合う皿数が min 以上 max 以下 */
  | { type: 'served'; dish: DishFilter; min?: number; max?: number }
  /** 材料を払えて、注文の合う客を迎えられる料理がある */
  | { type: 'can_cook_and_serve'; dish: DishFilter }
  /** 常連の記録が each 以上の料理が、kinds 種類以上ある */
  | { type: 'regular_kinds'; each: number; kinds: number }
  /** 自分の場に、このカードとは別の秘伝がある */
  | { type: 'has_other_secret' }
  /** 直前に覚えたカードが、このカード自身ではない */
  | { type: 'learned_another_card' }
  /** 候補の代わりに選べる定番が min 枚以上ある */
  | { type: 'has_replacement_candidate'; min: number };

/** 費用などの数の変え方 */
export type CostChange = { op: 'waive' } | { op: 'subtract'; amount: number };

export type Effect =
  // --- 得る・払う ---
  | { type: 'gain_goods'; good: GoodSelector; min: Amount; max: Amount; maxSameGood?: Amount }
  | { type: 'gain_coins'; amount: Amount }
  | { type: 'gain_reputation'; amount: Amount }
  | { type: 'gain_coins_per_served'; dish: DishFilter; coins: number; maxDishes?: number }
  | { type: 'exchange_goods'; min: number; max: number }
  // --- 市場とマス ---
  | { type: 'gain_market_pile' }
  | { type: 'take_from_other_market'; min: number; max: number }
  | { type: 'resolve_space'; spaces: SpaceKey[] }
  | { type: 'place_worker_on_market' }
  | { type: 'allow_occupied_space'; marketGoods: number }
  | { type: 'change_space_cost'; spaces: SpaceKey[]; change: CostChange }
  | { type: 'set_goods_limit'; space: SpaceKey; max: number }
  | { type: 'ignore_hire_seat_limit' }
  | { type: 'place_claim'; toll: number }
  // --- 店 ---
  | { type: 'add_seat'; amount: number }
  | { type: 'add_stove'; amount: number }
  | { type: 'hire'; amount: number }
  | { type: 'add_effective_seats'; purpose: 'serve' | 'hire'; amount: number }
  // --- 調理 ---
  | { type: 'cook' }
  | { type: 'cook_dish'; dish: DishFilter; payIngredients: boolean }
  | { type: 'waive_ingredient'; good: GoodKey; amount: number | 'all' }
  | { type: 'waive_dish_ingredients'; dish: DishFilter; dishes: number }
  | { type: 'substitute_food'; foods: number; payEach: number; kinds: 'other' | 'any' }
  | { type: 'add_cook_limit'; amount: number }
  // --- 出す ---
  | {
      type: 'serve_dish';
      dish: 'just_cooked' | 'held';
      optional: boolean;
      ignoreSeats: boolean;
      countsAsServed: boolean;
    }
  | { type: 'add_price'; dish: DishFilter; dishes: number; coins: number }
  | {
      type: 'ignore_seats';
      order: DishFilter;
      customers: number | 'all';
      countsAsServed: boolean;
    }
  | {
      type: 'allow_other_dish';
      customers: number;
      coins: 'served_dish' | number;
      reputation: number;
      priceChangesApply: boolean;
    }
  | { type: 'sell_dish'; coins: 'dish_price' | number }
  // --- 客 ---
  | { type: 'reserve_customer' }
  | { type: 'hold_customer'; from: 'row' | 'deck'; until: 'this_cleanup' | 'next_cleanup' }
  | { type: 'peek_customers'; look: number; maxToRow: number }
  // --- 持ち越し・節季 ---
  | { type: 'keep_fish'; min: number; max: number | 'all' }
  | { type: 'keep_dishes'; min: number; max: number }
  | { type: 'halve_meals' }
  | { type: 'subtract_meals'; amount: number; atLeast: number }
  // --- カード ---
  | { type: 'learn_card'; cost: Amount | 'same_as_space'; optional: boolean }
  | { type: 'record_dish' }
  | { type: 'use_other_secret'; removeFlavor: number; excludeSelfCard: boolean }
  | { type: 'add_flavor_to_other_secret'; amount: number }
  | { type: 'add_initial_flavor'; amount: number }
  | { type: 'change_retire_candidate' }
  // --- 手番順 ---
  | { type: 'claim_start_player' }
  // --- 町の決まり ---
  | { type: 'add_market_refill'; space: SpaceKey; amount: number }
  | { type: 'add_customer_refill'; amount: number }
  | { type: 'keep_customer_row' }
  | { type: 'reveal_tomorrow_customers'; amount: number }
  | { type: 'pass_start_player_left' }
  | { type: 'set_space_capacity'; space: SpaceKey; workers: number }
  | { type: 'add_shelf_slots'; amount: number }
  // --- 組み立て ---
  | { type: 'choose_one'; options: Effect[][] }
  | { type: 'optional'; cost: Cost[]; effects: Effect[] };

export type EffectType = Effect['type'];
export type ConditionType = Condition['type'];

/** 秘伝の効果。使うかどうかは常に持ち主が選ぶ(9.2)。時機はカードの timing。 */
export type SecretAbility = {
  conditions: Condition[];
  effects: Effect[];
  /** 表示用の文 */
  text: string;
};

/** 定番の効果 */
export type StapleAbility = {
  /** 「町」の印 */
  town: boolean;
  /** 解決する時機。always は、定番棚にある間ずっと適用する決まり。 */
  timing: Timing | 'always';
  /** 各プレイヤーが使える回数の制限。null は、時機のたびに使える(適用される)。 */
  limit: { per: 'round' | 'cook'; times: number } | null;
  /** 使うかどうかを各プレイヤーが選べるか。false は必ず行う。 */
  optional: boolean;
  conditions: Condition[];
  cost: Cost[];
  effects: Effect[];
  /** 表示用の文 */
  text: string;
};
