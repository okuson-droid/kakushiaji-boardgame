// 貪欲エージェントの評価関数。v1 は指示書 sim-00 の3.3、v2 は指示書 sim-00b の3章
import { DISH_KEYS, GOOD_KEYS, type DishKey, type GoodKey } from '../src/data';
import type { GameView, PlayerView } from '../src/game';

export const WEIGHTS = {
  /** 評判1の換算 */
  reputation: 4,
  /** 米・豆・粉・菜。bulkFrom 個目からは foodBulk。 */
  food: 1.0,
  foodBulk: 0.3,
  wood: 0.6,
  woodBulk: 0.2,
  bulkFrom: 5,
  /** 魚。まだ調理できるとき */
  fish: 1.0,
  /** まかないにしか使えない食材(調理できないときの魚、第12ラウンドの食材) */
  mealFood: 0.5,
  /** 出せる相手がいる料理 */
  servableDish: 0.95,
  /** 相手のいない料理。まかないがまだのとき */
  mealDish: 2.0,
  /** 調理の見込み */
  cooking: 0.9,
  beforeCooking: 0.9,
  beforeCookingPerRival: 0.1,
  /** 席とかまど: base + perRound × 残りのラウンド数 */
  facilityBase: 4,
  facilityPerRound: 1.4,
  /** 奉公人: base + perRound × 残りのラウンド数 − perMeal × 残りの節季の数 */
  workerBase: 8,
  workerPerRound: 2.5,
  workerPerMeal: 2,
  /** まかないの不足1人分 */
  unpaidMeal: 8,
  /** 手番順(一番鶏に置いている)。S0-E ではこの値だけを変える。 */
  turnOrder: 2.5,
  /** 常連 */
  regularSet: 3,
  regularNext: 0.6,
  regularNextMax: 4,
};
export type Weights = typeof WEIGHTS & {
  /** v2 だけ: 一番鶏が空いたままの先手を、失う見込み(0〜1)。省くと0(sim-00c) */
  startRisk?: number;
};

/** v2 の重み。手番順(turnOrder)と調理を急ぐ重み(beforeCookingPerRival)は、実験ごとに変える。 */
export const WEIGHTS_V2: Weights = { ...WEIGHTS, turnOrder: 10, regularSet: 12, regularNext: 2.4 };

/** 採点の決まりの版。v1 は、sim-00 を再現するために残す。 */
export type Version = 1 | 2;

const canStillCook = (view: GameView, player: PlayerView): boolean =>
  view.phase === 'work' && !player.kitchenUsed && player.unplaced > 0;

/** v2 の7項(3.1)。次のラウンドのスタートプレイヤーが自分になる見込み(0〜1)。 */
export const nextStartChance = (
  view: GameView,
  seat: number,
  crossed: boolean,
  startRisk: number,
): number => {
  if (view.phase === 'ended') return 0;
  // またいだ直後は、置いたときの見込みがそのまま実現した局面なので、第12ラウンドでも数える(3.2)。
  if (crossed) return view.startPlayer === seat ? 1 : 0;
  if (view.round >= view.data.rules.rounds) return 0;
  const claimed = view.placed.rooster.at(-1);
  if (claimed !== undefined) return claimed === seat ? 1 : 0;
  if (view.startPlayer !== seat) return 0;
  // 誰も一番鶏に置いていない先手は、他の席に置き手が残っている間、取られうる。
  const exposed = view.players.some((p, i) => i !== seat && p.unplaced > 0);
  return exposed ? 1 - startRisk : 1;
};

/**
 * seat から見える局面を採点する。
 * v2 は、直前の出来事に「ラウンドの開始」があれば、ラウンドをまたいだ局面とみなす。
 */
export const evaluate = (
  view: GameView,
  seat: number,
  w: Weights,
  version: Version = 1,
): number => {
  const me = view.players[seat];
  if (!me) throw new Error(`席がない: ${seat}`);
  const { data, progress } = view;
  const { rules } = data;
  const ended = view.phase === 'ended';
  const roundsLeft = rules.rounds - view.round;
  const mealPending =
    !ended && !me.mealDone && rules.seasons.some((s) => s.lastRound === view.round);
  const mealsLeft =
    rules.seasons.filter((s) => s.lastRound > view.round).length + (mealPending ? 1 : 0);
  const cooking =
    progress?.seat === seat && (progress.type === 'cook' || progress.type === 'serve');
  const canCook = cooking || canStillCook(view, me);
  const v2 = version === 2;
  const crossed = v2 && view.events.some((e) => e.type === 'round_started');
  // 3.4: 仕出しで作った料理を出す相手を選んでいる(厨房の serve と違い、progress に出ない)
  const catering =
    v2 && progress === null && view.pending?.kind === 'serve' && view.pending.player === seat;

  // 1. 確定した分
  let score = me.reputation * w.reputation + me.coins;

  // 3.3: まだ使える魚の数。出している途中の皿数は、持っている料理と迎えた客から数える。
  const heldNow = DISH_KEYS.reduce((n, dish) => n + me.dishes[dish], 0);
  const madeSoFar = !cooking ? 0 : progress.type === 'cook' ? progress.made : heldNow + me.served;
  const usableFish = v2 ? Math.max(0, me.stoves - madeSoFar) : Infinity;

  // 2. 品物。n 個目の1個の評価値。
  const goodsWorthless = ended || (view.round === rules.rounds && !canCook);
  const unitValue = (good: GoodKey, n: number): number => {
    if (goodsWorthless) return mealPending && data.goods[good].isFood ? w.mealFood : 0;
    if (good === 'fish') return canCook && n <= usableFish ? w.fish : mealPending ? w.mealFood : 0;
    if (good === 'wood') return n >= w.bulkFrom ? w.woodBulk : w.wood;
    return n >= w.bulkFrom ? w.foodBulk : w.food;
  };
  let foods = 0;
  for (const good of GOOD_KEYS) {
    for (let n = 1; n <= me.goods[good]; n += 1) score += unitValue(good, n);
    if (data.goods[good].isFood) foods += me.goods[good];
  }

  // 3. 持っている料理
  const dishValue = (dish: DishKey) =>
    data.dishes[dish].coins + data.dishes[dish].reputation * w.reputation;
  let freeSeats = me.seats - me.served;
  const customers = {} as Record<DishKey, number>;
  for (const dish of DISH_KEYS) customers[dish] = 0;
  if (!crossed) for (const order of view.customerRow) customers[order] += 1;
  let heldDishes = 0;
  let cateringLeft = catering ? 1 : 0;
  for (const dish of [...DISH_KEYS].sort((a, b) => dishValue(b) - dishValue(a))) {
    const held = me.dishes[dish];
    if (held === 0) continue;
    heldDishes += held;
    const room = cooking ? freeSeats : cateringLeft;
    const servable = Math.max(0, Math.min(held, customers[dish], room));
    if (cooking) freeSeats -= servable;
    else cateringLeft -= servable;
    customers[dish] -= servable;
    score += servable * dishValue(dish) * w.servableDish;
    if (mealPending) score += (held - servable) * w.mealDish;
  }

  // 4. 調理の見込み
  if (canCook) {
    const made = progress?.type === 'cook' && cooking ? progress.made : 0;
    // 出している途中では、もう作れない。
    let dishesLeft = cooking && progress?.type === 'serve' ? 0 : me.stoves - made;
    const goods = { ...me.goods };
    let profit = 0;
    while (dishesLeft > 0 && freeSeats > 0) {
      let best: DishKey | null = null;
      let bestProfit = 0;
      for (const dish of DISH_KEYS) {
        if (customers[dish] === 0) continue;
        const { ingredients } = data.dishes[dish];
        let value = dishValue(dish);
        for (const key in ingredients) {
          const good = key as GoodKey;
          const need = ingredients[good] ?? 0;
          if (goods[good] < need) value = -Infinity;
          for (let i = 0; i < need; i += 1) value -= unitValue(good, goods[good] - i);
        }
        if (value > bestProfit) [best, bestProfit] = [dish, value];
      }
      if (best === null) break;
      const { ingredients } = data.dishes[best];
      for (const key in ingredients) goods[key as GoodKey] -= ingredients[key as GoodKey] ?? 0;
      customers[best] -= 1;
      dishesLeft -= 1;
      freeSeats -= 1;
      profit += bestProfit;
    }
    const rivals = view.players.filter((p, i) => i !== seat && canStillCook(view, p)).length;
    score += profit * (cooking ? w.cooking : w.beforeCooking - w.beforeCookingPerRival * rivals);
  }

  // 5. 設備と人。v2 では、第12ラウンドに雇った奉公人を数えない(3.6)。
  const joining = v2 && roundsLeft === 0 ? 0 : me.joining;
  const facilities = me.seats - rules.startSeats + me.stoves - rules.startStoves;
  score += facilities * (w.facilityBase + w.facilityPerRound * roundsLeft);
  score +=
    (me.workers + joining - rules.startWorkers) *
    (w.workerBase + w.workerPerRound * roundsLeft - w.workerPerMeal * mealsLeft);

  // 6. まかないの不足
  if (mealPending) {
    const need =
      progress?.type === 'meal' && progress.seat === seat ? progress.remaining : me.workers;
    score -= w.unpaidMeal * Math.max(0, need - heldDishes - Math.floor(foods / 2));
  }

  // 7. 手番順
  if (v2) score += w.turnOrder * nextStartChance(view, seat, crossed, w.startRisk ?? 0);
  else if (!ended && roundsLeft > 0 && view.placed.rooster.includes(seat)) score += w.turnOrder;

  // 8. 常連
  const counts = DISH_KEYS.map((dish) => me.regulars[dish]).sort((a, b) => b - a);
  const complete = counts[rules.scoreRegularsRank - 1] ?? 0;
  const next = counts.filter((n) => n > complete).length;
  score += w.regularSet * complete + w.regularNext * Math.min(next, w.regularNextMax);

  return score;
};
