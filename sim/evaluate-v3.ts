// 評価関数 v3(指示書 sim-01 の3章)。v2 に、場のカードと手札の値を足し、カードで変わる条件を読む。
import {
  DISH_KEYS,
  GOOD_KEYS,
  type CardKey,
  type DishKey,
  type GoodKey,
  type SpaceKey,
  type Timing,
} from '../src/data';
import { effectiveSeats, type GameView, type Option, type PlayerView } from '../src/game';
import { CARD_VALUES } from './card-values';
import { WEIGHTS_V2, nextStartChance, type Weights } from './evaluate';

export type WeightsV3 = Weights & {
  /** 名物の値に掛ける割合 */
  specialty: number;
  /** 秘伝を1回使う分を、とっておく値打ちの割合 */
  secretUse: number;
  /** 定番になって得る評判の見込みの割合 */
  secretFounder: number;
  /** 手札1枚・残り1ラウンドあたり、名物の値に掛ける割合 */
  hand: number;
  /** 縄張りの札で金を受け取る見込み */
  toll: number;
  /** 縄張りの札を置くマスの値(SPACE_VALUES)に掛ける割合 */
  claimedSpace: number;
  /** 次のラウンドに持ち越す料理 */
  keptDish: number;
  /** 自分の前にいて、いまの品物では迎えられない客 */
  heldCustomer: number;
};

export const WEIGHTS_V3: WeightsV3 = {
  ...WEIGHTS_V2,
  turnOrder: 5,
  specialty: 0.5,
  secretUse: 0.3,
  secretFounder: 0.9,
  hand: 0.05,
  toll: 0.5,
  claimedSpace: 0.1,
  keptDish: 0.6,
  heldCustomer: 0.25,
};

/** 1手あたりの値(balance.md の4章)。縄張りの札を置く先を選ぶためだけに使う。 */
const SPACE_VALUES: Partial<Record<SpaceKey, number>> = {
  master: 8,
  rooster: 7.5,
  carpenter: 6,
  agency: 6,
  plasterer: 5.5,
  big_market: 5.5,
  broker: 4.5,
  catering: 4.5,
  festival: 4,
};

/** 得が局面の点に出ないカード。使うことに「1回の値」を足して選ばせる(3.4)。 */
const UNSEEN_GAIN: readonly CardKey[] = ['hikifuda', 'nawabari', 'hiikisuji', 'shinise'];

export const useBonus = (option: Option): number =>
  option.kind === 'use' && option.source !== null && UNSEEN_GAIN.includes(option.source.card)
    ? CARD_VALUES[option.source.card].use
    : 0;

const canStillCook = (view: GameView, player: PlayerView): boolean =>
  (view.phase === 'work' || view.phase === 'round_start') &&
  !player.kitchenUsed &&
  player.unplaced > 0;

/** このラウンドに、その時機がまだ来るか(0〜1)。何度も来うる時機は、残りの奉公人の割合とする。 */
const usableNow = (view: GameView, seat: number, timing: Timing): number => {
  const me = view.players[seat];
  const { phase, progress } = view;
  if (!me || phase === 'setup' || phase === 'ended') return 0;
  if (progress?.type === 'window' && progress.seat === seat && progress.timing === timing) return 1;
  const working = phase === 'work' || phase === 'round_start';
  switch (timing) {
    case 'round_start':
      return 0;
    case 'before_cook':
    case 'cook':
    case 'serve':
    case 'after_serve': {
      const cooking =
        progress?.seat === seat && (progress.type === 'cook' || progress.type === 'serve');
      return cooking || canStillCook(view, me) ? 1 : 0;
    }
    case 'work_end':
      return working && view.players.some((x) => x.unplaced > 0) ? 1 : 0;
    case 'cleanup':
      return phase === 'cleanup' ? 0 : 1;
    case 'staple_placed':
    case 'own_secret_became_staple':
    case 'retire':
      return 1;
    default:
      return working && me.workers > 0 ? Math.min(1, me.unplaced / me.workers) : 0;
  }
};

/** これから使える回数(3.1) */
export const chancesOf = (view: GameView, seat: number, card: CardKey): number => {
  const { rules, cards } = view.data;
  const me = view.players[seat];
  if (!me || view.phase === 'ended') return 0;
  const { timing } = cards[card];
  const used = me.usedCards.includes(card);
  if (timing === 'meal') {
    const later = rules.seasons.filter((s) => s.lastRound > view.round).length;
    const now = rules.seasons.some((s) => s.lastRound === view.round) && !me.mealDone && !used;
    return later + (now ? 1 : 0);
  }
  const roundsLeft = rules.rounds - view.round;
  // 片付けのカードは次のラウンドのために使うので、最後のラウンドを数えない。
  const last = timing === 'cleanup' ? 1 : 0;
  if (roundsLeft < last) return 0;
  return roundsLeft - last + (used ? 0 : usableNow(view, seat, timing));
};

/** 手札の値。名物の1ラウンド分と、秘伝の合計の4分の1の、高いほう */
const handValue = (card: CardKey): number =>
  Math.max(CARD_VALUES[card].round, CARD_VALUES[card].total / 4);

/** 9項〜12項 */
const cardScore = (view: GameView, seat: number, me: PlayerView, w: WeightsV3): number => {
  const { rules, cards, dishes } = view.data;
  const roundsLeft = rules.rounds - view.round;
  const mostCustomers = Math.max(...DISH_KEYS.map((d) => dishes[d].customerCards));
  const share = (dish: DishKey | null) =>
    dish === null ? 1 : dishes[dish].customerCards / mostCustomers;
  let score = 0;
  for (const { card, dish } of me.specialties) {
    const value = CARD_VALUES[card];
    const each = cards[card].timing === 'meal' ? value.use : value.round;
    score += w.specialty * each * share(dish) * chancesOf(view, seat, card);
  }
  const founder = rules.founderReputation * w.reputation;
  for (const { card, dish, flavor } of me.secrets) {
    if (flavor === 0) {
      score += founder;
      continue;
    }
    const n = chancesOf(view, seat, card);
    score += w.secretUse * CARD_VALUES[card].use * share(dish) * Math.min(flavor, n);
    score += w.secretFounder * founder * Math.min(1, n / flavor);
  }
  if (view.phase !== 'ended') {
    for (const card of me.hand ?? []) score += w.hand * handValue(card) * roundsLeft;
  }
  const visitors = view.players.some((x, i) => i !== seat && x.unplaced > 0);
  for (const claim of view.claims) {
    if (claim.seat !== seat || !visitors || claim.space === 'kitchen') continue;
    if (view.placed[claim.space].length > 0) continue;
    score += claim.toll * w.toll + (SPACE_VALUES[claim.space] ?? 0) * w.claimedSpace;
  }
  return score;
};

const NO_DISHES = Object.fromEntries(DISH_KEYS.map((d) => [d, 0])) as Record<DishKey, number>;

/** seat から見える局面を採点する。1〜8項は v2 と同じで、違いは指示書 sim-01 の3.3にある。 */
export const evaluateV3 = (view: GameView, seat: number, w: WeightsV3): number => {
  const me = view.players[seat];
  if (!me) throw new Error(`席がない: ${seat}`);
  const { data, progress } = view;
  const { rules } = data;
  const ended = view.phase === 'ended';
  const cleaning = view.phase === 'cleanup';
  const roundsLeft = rules.rounds - view.round;
  const mealPending =
    !ended && !me.mealDone && rules.seasons.some((s) => s.lastRound === view.round);
  const mealsLeft =
    rules.seasons.filter((s) => s.lastRound > view.round).length + (mealPending ? 1 : 0);
  const cooking =
    progress?.seat === seat && (progress.type === 'cook' || progress.type === 'serve');
  const canCook = cooking || canStillCook(view, me);
  const crossed = view.events.some((e) => e.type === 'round_started');
  const catering =
    progress === null && view.pending?.kind === 'serve' && view.pending.player === seat;

  // 1. 確定した分
  let score = me.reputation * w.reputation + me.coins;

  // 2. 品物。片付けでは、持ち越すと決めた魚だけを数える。
  const heldNow = DISH_KEYS.reduce((n, dish) => n + me.dishes[dish], 0);
  const madeSoFar = !cooking ? 0 : progress.type === 'cook' ? progress.made : heldNow + me.served;
  const usableFish = Math.max(0, me.stoves - madeSoFar);
  const keptFish = me.keptFish === 'all' ? me.goods.fish : me.keptFish;
  const goodsWorthless = ended || (roundsLeft === 0 && !canCook);
  const unitValue = (good: GoodKey, n: number): number => {
    if (goodsWorthless) return mealPending && data.goods[good].isFood ? w.mealFood : 0;
    if (good === 'fish') {
      if (cleaning) return n <= Math.min(keptFish, me.stoves) ? w.fish : 0;
      return canCook && n <= usableFish ? w.fish : mealPending ? w.mealFood : 0;
    }
    if (good === 'wood') return n >= w.bulkFrom ? w.woodBulk : w.wood;
    return n >= w.bulkFrom ? w.foodBulk : w.food;
  };
  let foods = 0;
  for (const good of GOOD_KEYS) {
    for (let n = 1; n <= me.goods[good]; n += 1) score += unitValue(good, n);
    if (data.goods[good].isFood) foods += me.goods[good];
  }

  // 客。own は自分だけが迎えられる客、open は早い者勝ちの客。
  const own = { ...NO_DISHES };
  const open = { ...NO_DISHES };
  for (const { order } of me.front) own[order] += 1;
  if (!crossed) {
    for (const order of view.customerRow) open[order] += 1;
    for (const r of view.reservations) {
      open[r.order] -= 1;
      if (r.seat === seat) own[r.order] += 1;
    }
  }
  const take = (dish: DishKey) => {
    if (own[dish] > 0) own[dish] -= 1;
    else open[dish] -= 1;
  };

  // 3. 持っている料理
  const dishValue = (dish: DishKey) =>
    data.dishes[dish].coins + data.dishes[dish].reputation * w.reputation;
  let freeSeats = effectiveSeats(view, me, 'serve') - me.served;
  const left = { ...me.dishes };
  let cateringLeft = catering ? 1 : 0;
  const byValue = [...DISH_KEYS].sort((a, b) => dishValue(b) - dishValue(a));
  for (const dish of byValue) {
    const held = me.dishes[dish];
    if (held === 0) continue;
    const room = cooking ? freeSeats : cateringLeft;
    const servable = Math.max(0, Math.min(held, own[dish] + open[dish], room));
    if (cooking) freeSeats -= servable;
    else cateringLeft -= servable;
    for (let i = 0; i < servable; i += 1) take(dish);
    left[dish] -= servable;
    score += servable * dishValue(dish) * w.servableDish;
    if (mealPending) score += left[dish] * w.mealDish;
  }
  // 次のラウンドに持ち越した料理(持ち越すと決めたものを含む)
  if (!ended && roundsLeft > 0 && cleaning) {
    for (const dish of me.keptDishes) score += dishValue(dish) * w.keptDish;
  } else if (crossed) {
    for (const dish of DISH_KEYS) score += left[dish] * dishValue(dish) * w.keptDish;
  }

  // 4. 調理の見込み
  if (canCook) {
    const rivals = view.players.filter((x, i) => i !== seat && canStillCook(view, x)).length;
    const openRate = cooking ? w.cooking : w.beforeCooking - w.beforeCookingPerRival * rivals;
    const rate = (dish: DishKey) => (own[dish] > 0 ? w.cooking : openRate);
    // まだ調理していなければ、持ち越した料理も出せる。かまどは使わない。
    if (!cooking && !crossed) {
      for (const dish of byValue) {
        while (left[dish] > 0 && freeSeats > 0 && own[dish] + open[dish] > 0) {
          score += (dishValue(dish) - (mealPending ? w.mealDish : 0)) * rate(dish);
          take(dish);
          left[dish] -= 1;
          freeSeats -= 1;
        }
      }
    }
    const made = progress?.type === 'cook' && cooking ? progress.made : 0;
    let dishesLeft =
      cooking && progress?.type === 'serve'
        ? 0
        : me.stoves + (cooking ? (view.cooking?.extraLimit ?? 0) : 0) - made;
    const goods = { ...me.goods };
    while (dishesLeft > 0 && freeSeats > 0) {
      let best: DishKey | null = null;
      let bestProfit = 0;
      for (const dish of DISH_KEYS) {
        if (own[dish] + open[dish] <= 0) continue;
        const { ingredients } = data.dishes[dish];
        let value = dishValue(dish);
        for (const key in ingredients) {
          const good = key as GoodKey;
          const need = ingredients[good] ?? 0;
          if (goods[good] < need) value = -Infinity;
          for (let i = 0; i < need; i += 1) value -= unitValue(good, goods[good] - i);
        }
        value *= rate(dish);
        if (value > bestProfit) [best, bestProfit] = [dish, value];
      }
      if (best === null) break;
      const { ingredients } = data.dishes[best];
      for (const key in ingredients) goods[key as GoodKey] -= ingredients[key as GoodKey] ?? 0;
      take(best);
      dishesLeft -= 1;
      freeSeats -= 1;
      score += bestProfit;
    }
  }
  if (!ended && (canCook || (cleaning && roundsLeft > 0))) {
    // own は、上で迎えられると見た客を除いた残りである。予約の札の客は、このラウンドで消える。
    const waiting = me.front.filter((c) => canCook || c.fresh).map((c) => c.order);
    for (const dish of DISH_KEYS) {
      const n = Math.min(own[dish], waiting.filter((x) => x === dish).length);
      score += Math.max(0, n) * dishValue(dish) * w.heldCustomer;
    }
  }

  // 5. 設備と人
  const joining = roundsLeft === 0 ? 0 : me.joining;
  const facilities = me.seats - rules.startSeats + me.stoves - rules.startStoves;
  score += facilities * (w.facilityBase + w.facilityPerRound * roundsLeft);
  score +=
    (me.workers + joining - rules.startWorkers) *
    (w.workerBase + w.workerPerRound * roundsLeft - w.workerPerMeal * mealsLeft);

  // 6. まかないの不足
  if (mealPending) {
    const need =
      progress?.type === 'meal' && progress.seat === seat ? progress.remaining : me.workers;
    const spare = DISH_KEYS.reduce((n, dish) => n + me.dishes[dish], 0);
    score -= w.unpaidMeal * Math.max(0, need - spare - Math.floor(foods / 2));
  }

  // 7. 手番順
  score += w.turnOrder * nextStartChance(view, seat, crossed, w.startRisk ?? 0);

  // 8. 常連
  const counts = DISH_KEYS.map((dish) => me.regulars[dish]).sort((a, b) => b - a);
  const complete = counts[rules.scoreRegularsRank - 1] ?? 0;
  const next = counts.filter((n) => n > complete).length;
  score += w.regularSet * complete + w.regularNext * Math.min(next, w.regularNextMax);

  // 9〜12. カード
  return score + cardScore(view, seat, me, w);
};
