// 進行(rules.md v0.2 5章〜11章)
//
// これから行う処理を state.tasks に並べ、先頭から順に行う。
// 選択が要るタスクに来たら、選択待ち(state.pending)を立てて止まる。
import {
  DISH_KEYS,
  GOOD_KEYS,
  MARKET_KEYS,
  SPACE_KEYS,
  type CardKey,
  type DishKey,
  type Effect,
  type SpaceKey,
  type Timing,
} from '../data';
import {
  amountOf,
  changeCoins,
  changeGoods,
  changeReputation,
  cloneState,
  cookDish,
  emit,
  ingredientsOf,
  matchesFilter,
  playerAt,
  turnOrder,
} from './helpers';
import { priceOf } from './kitchen';
import { nextRipe, optionsFor } from './options';
import { claimOn, costWith, shareCoins } from './place';
import { shuffle } from './rng';
import {
  effectsOf,
  findEffect,
  isChosen,
  sourcesAt,
  stealingCard,
  stealingStaple,
} from './sources';
import {
  extraCustomers,
  extraFlavor,
  extraRefill,
  keepsCustomerRow,
  passesStartPlayer,
  shelfSlotsOf,
  tomorrowCount,
} from './town';
import type {
  GameState,
  Option,
  OptionKind,
  Phase,
  Reason,
  RipeScope,
  Source,
  Target,
  Task,
  TownSpaceKey,
  WindowContext,
} from './types';
import { usesAt } from './uses';

/** 定番棚の処理の途中で使う時機。使ったカードは、その処理が終わってから定番になる(Q-039)。 */
const SHELF_TIMINGS: readonly Timing[] = ['own_secret_became_staple', 'staple_placed', 'retire'];

const startPhase = (s: GameState, phase: Phase): void => {
  s.phase = phase;
  emit(s, { type: 'phase_started', phase });
};

const seasonIndex = (s: GameState): number =>
  s.data.rules.seasons.findIndex((x) => s.round >= x.firstRound && s.round <= x.lastRound);

const hasMealPhase = (s: GameState): boolean =>
  s.data.rules.seasons.some((season) => season.lastRound === s.round);

/** 山札から1枚めくる。尽きていれば捨て札を混ぜて作り直す(2.2)。それでもなければ null。 */
const drawCustomer = (s: GameState): DishKey | null => {
  if (s.customerDeck.length === 0 && s.customerDiscard.length > 0) {
    s.customerDeck = shuffle(s.rng, s.customerDiscard);
    s.customerDiscard = [];
    for (const player of s.players) player.knownDeck = [];
    emit(s, { type: 'customer_deck_reshuffled', count: s.customerDeck.length });
  }
  for (const player of s.players) player.knownDeck.pop();
  return s.customerDeck.pop() ?? null;
};

const drawCustomers = (s: GameState, count: number): DishKey[] => {
  const orders: DishKey[] = [];
  while (orders.length < count) {
    const order = drawCustomer(s);
    if (order === null) break;
    orders.push(order);
  }
  return orders;
};

const windowTask = (timing: Timing, seats: number[], context: WindowContext = {}): Task => ({
  type: 'window',
  timing,
  seats,
  context,
  done: [],
});

/** 開始フェイズ(5.1) */
const startRound = (s: GameState): void => {
  const { rules, spaces } = s.data;
  s.round += 1;
  emit(s, { type: 'round_started', round: s.round });
  startPhase(s, 'round_start');

  if (s.round > 1) {
    for (const space of SPACE_KEYS) {
      if (spaces[space].opensAtRound === s.round) emit(s, { type: 'space_opened', space });
    }
  }

  for (const seat of turnOrder(s)) {
    const player = playerAt(s, seat);
    if (player.joining > 0) emit(s, { type: 'workers_joined', seat, count: player.joining });
    player.workers += player.joining;
    player.joining = 0;
    player.unplaced = player.workers;
  }

  const byPlayers = rules.byPlayers[s.playerCount];
  for (const market of MARKET_KEYS) {
    const amount = byPlayers.marketRefill[market] + extraRefill(s, market);
    s.piles[market] += amount;
    emit(s, { type: 'pile_added', market, amount });
  }

  // 明日の客があるときは、先にすべて並べる(5.1 手順4)。
  const count = (byPlayers.customersPerRound[seasonIndex(s)] ?? 0) + extraCustomers(s);
  const orders = [...s.tomorrow, ...drawCustomers(s, count - s.tomorrow.length)];
  s.tomorrow = [];
  s.customerRow.push(...orders);
  emit(s, { type: 'customers_added', orders });
  const preview = tomorrowCount(s);
  if (preview > 0) {
    s.tomorrow = drawCustomers(s, preview);
    emit(s, { type: 'tomorrow_revealed', orders: s.tomorrow });
  }

  s.tasks.unshift(windowTask('round_start', turnOrder(s)), { type: 'start_work' });
};

/** 次に手番を行う席を決める。全員が置き終わっていれば仕事フェイズを終える(5.2)。 */
const nextTurn = (s: GameState, after: number | null): void => {
  const from = after === null ? s.startPlayer : after + 1;
  for (let i = 0; i < s.playerCount; i += 1) {
    const seat = (from + i) % s.playerCount;
    if (playerAt(s, seat).unplaced > 0) {
      emit(s, { type: 'turn_started', seat });
      s.tasks.unshift(
        windowTask('turn_start', [seat]),
        { type: 'take_turn', seat },
        { type: 'next_turn', after: seat },
      );
      return;
    }
  }
  const meal: Task[] = hasMealPhase(s) ? [{ type: 'start_meal' }] : [];
  s.tasks.unshift(windowTask('work_end', turnOrder(s)), ...meal, { type: 'cleanup' });
};

/** 秘伝の隠し味を減らす。0になったら、定番になるのを待つ(9.2、Q-025・Q-039)。 */
const spendFlavor = (s: GameState, card: CardKey, amount: number): void => {
  for (const [seat, player] of s.players.entries()) {
    const secret = player.secrets.find((x) => x.card === card);
    if (!secret) continue;
    const flavor = Math.max(0, secret.flavor - amount);
    player.secrets = player.secrets.map((x) => (x === secret ? { ...x, flavor } : x));
    emit(s, { type: 'flavor_changed', seat, card, delta: flavor - secret.flavor });
    if (flavor === 0) {
      const onShelf = SHELF_TIMINGS.includes(s.data.cards[card].timing);
      s.ripe.push({ card, scope: onShelf ? 'shelf' : s.inSpace ? 'space' : 'card' });
    }
  }
};

/** カードか定番を使った記録を付け、隠し味と費用を払う(9.2・9.3)。効果は呼ぶ側で行う。 */
const consume = (s: GameState, seat: number, source: Source): void => {
  const player = playerAt(s, seat);
  const { via, card } = source;
  emit(s, { type: 'card_used', seat, source });
  const stealer =
    via === 'steal' ? stealingCard(s, seat) : via === 'staple_steal' ? stealingStaple(s) : null;

  if (via === 'own' || via === 'steal') {
    const own = stealer ?? card;
    player.usedCards.push(own);
    spendFlavor(s, own, 1);
  } else {
    const used = stealer ?? card;
    const { limit, cost } = s.data.cards[used].staple;
    if (limit?.per === 'round') player.usedStaples.push(used);
    if (limit?.per === 'cook') s.cooking?.usedStaples.push(used);
    for (const c of cost) {
      const amount = amountOf(s.data, c.amount);
      if (c.type === 'goods') changeGoods(s, seat, c.good, -amount, used);
      else if (c.to === 'supply') changeCoins(s, seat, -amount, used);
    }
  }
  if (stealer !== null) {
    const def = s.data.cards[stealer];
    const effects = via === 'steal' ? def.secret.effects : def.staple.effects;
    for (const e of effects)
      if (e.type === 'use_other_secret') spendFlavor(s, card, e.removeFlavor);
  }
};

/** マスの費用を払い、効果をタスクに並べる。奉公人を置かずに解決するときも使う。 */
const payAndResolve = (
  s: GameState,
  seat: number,
  space: SpaceKey,
  build: 'seat' | 'stove' | null,
  sources: readonly Source[],
): void => {
  const def = s.data.spaces[space];
  const cost = costWith(s, space, sources);
  for (const source of sources) consume(s, seat, source);
  changeCoins(s, seat, -cost, space);

  // 行商の上限は、定番を先に、秘伝・名物をあとに適用する(Q-037)。
  const limits: number[] = [];
  if (space === 'peddler') {
    for (const source of sourcesAt(s, seat, 'peddler')) {
      const limit = findEffect(s, source, 'set_goods_limit');
      if (!limit || isChosen(s, source)) continue;
      consume(s, seat, source);
      limits.push(limit.max);
    }
  }
  for (const source of sources) {
    const limit = findEffect(s, source, 'set_goods_limit');
    if (limit) limits.push(limit.max);
  }

  const shared = sources.flatMap((source) => {
    const effect = findEffect(s, source, 'allow_occupied_space');
    return effect ? [effect.marketGoods] : [];
  })[0];
  const effects = def.effects.flatMap((effect): Effect[] => {
    if (effect.type === 'gain_market_pile' && shared !== undefined) {
      return [{ type: 'gain_goods', good: { by: 'placed_market' }, min: shared, max: shared }];
    }
    if (effect.type === 'gain_goods') return [{ ...effect, max: limits.at(-1) ?? effect.max }];
    if (effect.type !== 'choose_one') return [effect];
    // どちらを増やすかは、マスを選ぶときに決めてある。
    const wanted = build === 'seat' ? 'add_seat' : 'add_stove';
    const chosen = effect.options.find((option) => option.some((x) => x.type === wanted));
    if (!chosen) throw new Error(`選んだ効果がない: ${space} ${build}`);
    return chosen;
  });
  s.tasks.unshift(...effects.map((effect): Task => ({ type: 'effect', seat, space, effect })));
};

/** 奉公人を置き、費用を払い、効果をタスクに並べる(5.2 の手順2・3)。 */
const placeWorker = (
  s: GameState,
  seat: number,
  space: SpaceKey,
  build: 'seat' | 'stove' | null,
  sources: readonly Source[],
): void => {
  const player = playerAt(s, seat);
  const claim = claimOn(s, seat, space);
  const first = space === 'kitchen' ? undefined : s.placed[space][0];
  const shares = sources.map((source) => shareCoins(s, seat, space, source));
  player.unplaced -= 1;
  if (space === 'kitchen') player.kitchenUsed = true;
  else s.placed[space].push(seat);
  emit(s, { type: 'worker_placed', seat, space });
  s.inSpace = true;
  if (claim) {
    changeCoins(s, seat, -claim.toll, 'claim');
    changeCoins(s, claim.seat, claim.toll, 'claim');
  }
  for (const [i, share] of shares.entries()) {
    const card = sources[i]?.card;
    if (first === undefined || card === undefined) continue;
    changeCoins(s, seat, -share, card);
    changeCoins(s, first, share, card);
  }

  const market = MARKET_KEYS.find((key) => key === space);
  s.tasks.unshift(...(market ? [windowTask('market', [seat], { market })] : []), {
    type: 'end_space',
  });
  payAndResolve(s, seat, space, build, sources);
};

/** マスの効果の命令を解決する。カードだけが使う命令は resolveCardEffect が扱う。 */
const resolveEffect = (s: GameState, seat: number, space: SpaceKey, effect: Effect): void => {
  const player = playerAt(s, seat);
  switch (effect.type) {
    case 'gain_market_pile': {
      const market = MARKET_KEYS.find((key) => key === space);
      const good = s.data.spaces[space].marketGood;
      if (!market || !good) throw new Error(`市場ではない: ${space}`);
      changeGoods(s, seat, good, s.piles[market], space);
      s.piles[market] = 0;
      return;
    }
    case 'gain_goods':
      if (effect.good.by === 'placed_market') {
        const good = s.data.spaces[space].marketGood;
        if (!good) throw new Error(`市場ではない: ${space}`);
        changeGoods(s, seat, good, amountOf(s.data, effect.max), space);
        return;
      }
      s.tasks.unshift({
        type: 'pick_goods',
        seat,
        reason: space,
        min: amountOf(s.data, effect.min),
        max: amountOf(s.data, effect.max),
        maxSame: effect.maxSameGood === undefined ? null : amountOf(s.data, effect.maxSameGood),
        picked: [],
      });
      return;
    case 'gain_coins':
      changeCoins(s, seat, amountOf(s.data, effect.amount), space);
      return;
    case 'gain_reputation':
      changeReputation(s, seat, amountOf(s.data, effect.amount), space);
      return;
    case 'add_seat':
      player.seats += effect.amount;
      emit(s, { type: 'seat_added', seat });
      return;
    case 'add_stove':
      player.stoves += effect.amount;
      emit(s, { type: 'stove_added', seat });
      return;
    case 'hire':
      player.joining += effect.amount;
      emit(s, { type: 'worker_hired', seat });
      return;
    case 'claim_start_player':
      // 「一番鶏に置いた」の記録は、placed.rooster がそのまま表す。
      return;
    case 'learn_card':
      if (effect.cost === 'same_as_space') throw new Error('マスの費用が決まらない');
      s.tasks.unshift({
        type: 'learn',
        seat,
        cost: amountOf(s.data, effect.cost),
        optional: effect.optional,
      });
      return;
    case 'cook':
      s.cooking = {
        seat,
        extraLimit: 0,
        waived: [],
        standing: [],
        usedStaples: [],
        served: Object.fromEntries(DISH_KEYS.map((d) => [d, 0])) as Record<DishKey, number>,
      };
      s.tasks.unshift(
        windowTask('before_cook', [seat]),
        { type: 'cook', seat, made: 0 },
        { type: 'serve', seat },
        windowTask('after_serve', [seat]),
        { type: 'end_cook' },
      );
      return;
    case 'cook_dish':
      s.tasks.unshift({ type: 'cook_one', seat, space, filter: effect.dish });
      return;
    case 'serve_dish':
      s.tasks.unshift({ type: 'serve_one', seat, space, dish: null, optional: effect.optional });
      return;
    default:
      throw new Error(`マスの効果ではない命令である: ${effect.type}`);
  }
};

/** カードの効果の命令を解決する(15章)。 */
const resolveCardEffect = (s: GameState, task: Extract<Task, { type: 'card_effect' }>): void => {
  const { seat, source, effect, target, context } = task;
  const { card } = source;
  const player = playerAt(s, seat);
  switch (effect.type) {
    case 'gain_goods': {
      const amount = amountOf(s.data, effect.max);
      if (effect.good.by === 'fixed') return changeGoods(s, seat, effect.good.good, amount, card);
      if (effect.good.by === 'placed_market') {
        const good = context.market && s.data.spaces[context.market].marketGood;
        if (!good) throw new Error('いま置いた市場がない');
        return changeGoods(s, seat, good, amount, card);
      }
      return pickGoods(s, seat, card, amountOf(s.data, effect.min), amount);
    }
    case 'gain_coins':
      return changeCoins(s, seat, amountOf(s.data, effect.amount), card);
    case 'gain_reputation':
      return changeReputation(s, seat, amountOf(s.data, effect.amount), card);
    case 'gain_coins_per_served': {
      const count = DISH_KEYS.filter((dish) =>
        matchesFilter(s.data, effect.dish, dish, source.dish),
      ).reduce((n, dish) => n + (s.cooking?.served[dish] ?? 0), 0);
      return changeCoins(s, seat, effect.coins * Math.min(count, effect.maxDishes ?? count), card);
    }
    case 'exchange_goods':
      s.tasks.unshift({
        type: 'exchange',
        seat,
        min: effect.min,
        max: effect.max,
        given: 0,
        reason: card,
      });
      return;
    case 'take_from_other_market': {
      if (target?.type !== 'market') break;
      const good = s.data.spaces[target.market].marketGood;
      if (!good) break;
      s.piles[target.market] -= target.count;
      return changeGoods(s, seat, good, target.count, card);
    }
    case 'resolve_space':
      if (target?.type !== 'space') break;
      return payAndResolve(s, seat, target.space, null, target.with);
    case 'place_worker_on_market':
      if (target?.type !== 'space') break;
      return placeWorker(s, seat, target.space, null, target.with);
    case 'place_claim':
      if (target?.type !== 'space') break;
      s.claims.push({ space: target.space, seat, toll: effect.toll });
      return emit(s, { type: 'space_claimed', seat, space: target.space, toll: effect.toll });
    case 'reserve_customer':
      if (target?.type !== 'customer') break;
      s.reservations.push({ order: target.order, seat });
      return emit(s, { type: 'customer_reserved', seat, order: target.order });
    case 'hold_customer': {
      const { from, until } = effect;
      const order = from === 'deck' ? drawCustomer(s) : target?.type === 'customer' && target.order;
      if (!order) break;
      if (from === 'row') takeFromRow(s, seat, order);
      player.front.push({ order, fresh: until === 'next_cleanup' });
      return emit(s, { type: 'customer_held', seat, order, from });
    }
    case 'peek_customers': {
      const cards = drawCustomers(s, effect.look);
      // 並びが変わるので、他の席が前に見た分は役に立たなくなる。
      for (const other of s.players) if (other !== player) other.knownDeck = [];
      emit(s, { type: 'customers_peeked', seat, orders: cards }, seat);
      s.tasks.unshift({ type: 'peek', seat, cards, maxToRow: effect.maxToRow });
      return;
    }
    case 'keep_fish':
      if (effect.max === 'all' || player.keptFish === 'all') player.keptFish = 'all';
      else player.keptFish += effect.max;
      return;
    case 'keep_dishes':
      s.tasks.unshift({ type: 'keep', seat, min: effect.min, max: effect.max, kept: 0 });
      return;
    case 'halve_meals':
      return changeMeals(s, seat, (n) => ({ remaining: Math.ceil(n / 2), halvedFrom: n }));
    case 'subtract_meals':
      return changeMeals(s, seat, (n, halvedFrom) => {
        const less = (from: number) => Math.max(effect.atLeast, from - effect.amount);
        // 秘伝を使い切って定番になったときも、定番の分を先に引く(Q-028)。
        if (halvedFrom === undefined) return { remaining: less(n) };
        return { remaining: Math.ceil(less(halvedFrom) / 2), halvedFrom: less(halvedFrom) };
      });
    case 'learn_card': {
      const cost =
        effect.cost === 'same_as_space' ? context.learnCost : amountOf(s.data, effect.cost);
      s.tasks.unshift({ type: 'learn', seat, cost: cost ?? 0, optional: effect.optional });
      return;
    }
    case 'add_flavor_to_other_secret':
      if (target?.type !== 'card') break;
      player.secrets = player.secrets.map((x) =>
        x.card === target.card ? { ...x, flavor: x.flavor + effect.amount } : x,
      );
      return emit(s, { type: 'flavor_changed', seat, card: target.card, delta: effect.amount });
    case 'change_retire_candidate': {
      if (target?.type !== 'card') break;
      const at = s.tasks.findIndex((t) => t.type === 'retire');
      s.tasks = s.tasks.map((t, i) => {
        if (i > at) return t;
        if (t.type === 'retire') return { ...t, card: target.card };
        if (t.type !== 'window') return t;
        return { ...t, context: { ...t.context, candidate: target.card } };
      });
      return emit(s, { type: 'retire_candidate_changed', seat, card: target.card });
    }
    case 'sell_dish': {
      if (target?.type !== 'dish') break;
      player.dishes[target.dish] -= 1;
      emit(s, { type: 'dish_sold', seat, dish: target.dish });
      const coins = effect.coins === 'dish_price' ? s.data.dishes[target.dish].coins : effect.coins;
      return changeCoins(s, seat, coins, card);
    }
    case 'cook_dish':
      if (target?.type === 'dish') {
        return cookDish(s, seat, target.dish, ingredientsOf(s.data, target.dish), card);
      }
      if (target?.type !== 'cook') break;
      for (const x of target.with) consume(s, seat, x);
      return cookDish(s, seat, target.dish, target.pay, card);
    case 'serve_dish': {
      const dish = effect.dish === 'just_cooked' && target?.type === 'dish' ? target.dish : null;
      s.tasks.unshift({ type: 'serve_one', seat, space: card, dish, optional: effect.optional });
      return;
    }
    case 'waive_ingredient':
      s.cooking?.waived.push(effect.good);
      return;
    case 'add_cook_limit':
      if (s.cooking) s.cooking.extraLimit += effect.amount;
      return;
    case 'ignore_seats':
      s.cooking?.standing.push(effect.order);
      return;
    default:
      break;
  }
  throw new Error(`カードの効果を解決できない: ${source.id} ${effect.type}`);
};

const pickGoods = (s: GameState, seat: number, reason: Reason, min: number, max: number): void => {
  s.tasks.unshift({ type: 'pick_goods', seat, reason, min, max, maxSame: null, picked: [] });
};

/** 節季の、必要な人数分を変える。 */
const changeMeals = (
  s: GameState,
  seat: number,
  change: (n: number, halvedFrom?: number) => { remaining: number; halvedFrom?: number },
): void => {
  s.tasks = s.tasks.map((t) => {
    if (t.type !== 'meal' || t.seat !== seat) return t;
    const changed = change(t.remaining, t.halvedFrom);
    if (changed.remaining !== t.remaining) {
      emit(s, { type: 'meals_reduced', seat, remaining: changed.remaining });
    }
    return { ...t, ...changed };
  });
};

const removeOne = <T>(list: readonly T[], match: (x: T) => boolean): T[] => {
  const i = list.findIndex(match);
  return list.filter((_, k) => k !== i);
};

/** 客列から1人取り除く。札のない客がいなければ、自分の予約の札がある客を取る。 */
const takeFromRow = (s: GameState, seat: number, order: DishKey): void => {
  const tagged = s.reservations.filter((r) => r.order === order).length;
  if (s.customerRow.filter((x) => x === order).length <= tagged) {
    s.reservations = removeOne(s.reservations, (r) => r.order === order && r.seat === seat);
  }
  s.customerRow = removeOne(s.customerRow, (x) => x === order);
};

/** 客を迎える処理(8.3)。厨房では、組み込んだカードの効果も行う。 */
const serveCustomer = (
  s: GameState,
  seat: number,
  way: Extract<Option, { kind: 'serve'; dish: DishKey }>,
  at: SpaceKey | CardKey,
): void => {
  const { dish, order, from, with: sources } = way;
  const player = playerAt(s, seat);
  const def = s.data.dishes[dish];
  let { coins, reputation } = def;
  let counts = at === 'kitchen';
  if (s.cooking?.standing.some((filter) => matchesFilter(s.data, filter, order))) counts = false;
  for (const source of sources) {
    const swap = findEffect(s, source, 'allow_other_dish');
    if (swap) {
      reputation = swap.reputation;
      if (swap.coins !== 'served_dish') coins = swap.coins;
    }
    if (findEffect(s, source, 'ignore_seats')?.countsAsServed === false) counts = false;
  }
  for (const source of sources) {
    const price = priceOf(s, source);
    consume(s, seat, source);
    if (!price) continue;
    coins += price.effect.coins;
    // 定番の費用は consume で払ってある。
    if (source.via === 'staple') continue;
    for (const c of price.cost) {
      if (c.type === 'goods')
        changeGoods(s, seat, c.good, -amountOf(s.data, c.amount), source.card);
    }
  }

  player.dishes[dish] -= 1;
  if (from === 'own') player.front = removeOne(player.front, (x) => x.order === order);
  else {
    s.customerRow = removeOne(s.customerRow, (x) => x === order);
    if (from === 'reserved') {
      s.reservations = removeOne(s.reservations, (r) => r.order === order && r.seat === seat);
    }
  }
  s.customerDiscard.push(order);
  player.regulars[order] += 1;
  emit(s, { type: 'customer_served', seat, dish, order, at });
  changeCoins(s, seat, coins, 'serve');
  changeReputation(s, seat, reputation, 'serve');
  if (counts) player.served += 1;
  if (at === 'kitchen' && s.cooking) s.cooking.served[dish] += 1;
};

/** カードの効果をタスクに並べる。ほかの処理の途中でなければ、続けて定番になる処理を行う。 */
const useCard = (
  s: GameState,
  seat: number,
  source: Source,
  target: Target | null,
  context: WindowContext,
): void => {
  // マスの効果の間は、その終わりまで待つ。朝駆けのように、外側で使ったカードも待つ。
  const waits = s.inSpace || SHELF_TIMINGS.includes(s.data.cards[source.card].timing);
  s.tasks.unshift(
    ...effectsOf(s, source).map((effect): Task => ({
      type: 'card_effect',
      seat,
      source,
      effect,
      target,
      context,
    })),
    ...(waits ? [] : [{ type: 'settle', scope: 'card' } as const]),
  );
  consume(s, seat, source);
};

/** 覚える(9.1) */
const learnCard = (
  s: GameState,
  task: Extract<Task, { type: 'learn' }>,
  option: Extract<Option, { kind: 'learn' }>,
): void => {
  const { card, teach } = option;
  if (card === null) return;
  const { seat } = task;
  const player = playerAt(s, seat);
  changeCoins(s, seat, -task.cost, 'learn');
  player.hand = player.hand.filter((c) => c !== card);
  if (option.as === 'specialty') {
    player.specialties.push({ card, dish: null });
    player.specialtiesPlayed += 1;
    emit(s, { type: 'card_learned', seat, card, as: 'specialty' });
  }
  const recorded = s.data.cards[card].onLearn?.effects.some((e) => e.type === 'record_dish');
  s.tasks.unshift(
    ...(option.as === 'secret' ? [{ type: 'enter_secret', seat, card } as const] : []),
    ...(recorded ? [{ type: 'record', seat, card } as const] : []),
    windowTask('learned', [seat], { learned: card, learnCost: task.cost }),
  );
  if (teach !== null) {
    const taught = player.secrets.find((secret) => secret.card === teach);
    if (!taught) throw new Error(`場にない秘伝である: ${teach}`);
    player.secrets = player.secrets.filter((secret) => secret !== taught);
    s.ripe = s.ripe.filter((x) => x.card !== teach);
    emit(s, { type: 'secret_taught', seat, card: teach });
    s.tasks.unshift({ type: 'become_staple', card: teach, founder: seat, dish: taught.dish });
  }
};

/** 定番になる処理(9.4)。途中で隠し味が0になった秘伝は、この処理のあとに定番になる(Q-039)。 */
const becomeStaple = (s: GameState, task: Extract<Task, { type: 'become_staple' }>): void => {
  const { card, founder, dish } = task;
  const context = { trigger: card };
  changeReputation(s, founder, s.data.rules.founderReputation, 'founder');
  s.tasks.unshift(
    windowTask('own_secret_became_staple', [founder], context),
    { type: 'shelve', card, founder, dish },
    windowTask('staple_placed', turnOrder(s), context),
    { type: 'check_shelf', trigger: card },
    { type: 'settle', scope: 'shelf' },
  );
};

/** 枠を超えていれば、廃れる処理(9.5)を行う。超えている間くり返す。 */
const checkShelf = (s: GameState, trigger: CardKey): void => {
  const [oldest] = s.shelf;
  if (!oldest || s.shelf.length <= shelfSlotsOf(s)) return;
  const context = { trigger, candidate: oldest.card };
  s.tasks.unshift(
    windowTask('retire', turnOrder(s), context),
    { type: 'retire', card: oldest.card },
    { type: 'check_shelf', trigger },
  );
};

/** 隠し味が0になった秘伝を、定番になる処理に移す。 */
const settleCard = (s: GameState, card: CardKey, scope: RipeScope): void => {
  s.ripe = s.ripe.filter((x) => x.card !== card);
  for (const [seat, player] of s.players.entries()) {
    const secret = player.secrets.find((x) => x.card === card);
    if (!secret) continue;
    player.secrets = player.secrets.filter((x) => x !== secret);
    s.tasks.unshift(
      { type: 'become_staple', card, founder: seat, dish: secret.dish },
      { type: 'settle', scope },
    );
  }
};

/** 節季フェイズの始まり(10章) */
const startMeal = (s: GameState): void => {
  startPhase(s, 'meal');
  s.tasks.unshift(
    ...turnOrder(s).flatMap((seat): Task[] => [
      windowTask('meal', [seat]),
      { type: 'meal', seat, remaining: playerAt(s, seat).workers },
    ]),
  );
};

/** 片付けフェイズの手順2〜8(11章) */
const finishRound = (s: GameState): void => {
  const { rules } = s.data;

  for (const seat of turnOrder(s)) {
    const player = playerAt(s, seat);
    const kept = (dish: DishKey) => player.keptDishes.filter((x) => x === dish).length;
    const dishes = DISH_KEYS.flatMap((dish) =>
      Array<DishKey>(Math.max(0, player.dishes[dish] - kept(dish))).fill(dish),
    );
    if (dishes.length > 0) emit(s, { type: 'dishes_discarded', seat, dishes });
    for (const dish of dishes) player.dishes[dish] -= 1;
    const keptFish = player.keptFish === 'all' ? player.goods.fish : player.keptFish;
    const fish = Math.max(0, player.goods.fish - keptFish);
    if (fish > 0) emit(s, { type: 'fish_discarded', seat, count: fish });
    player.goods.fish -= fish;
  }

  const leaving = keepsCustomerRow(s) ? [] : s.customerRow;
  const leavingFront = s.players.flatMap((x) => x.front.filter((c) => !c.fresh));
  const discarded = [...leaving, ...leavingFront.map((c) => c.order)];
  if (discarded.length > 0) {
    emit(s, { type: 'customers_discarded', orders: discarded });
    s.customerDiscard.push(...discarded);
  }
  if (leaving.length > 0) s.customerRow = [];
  s.reservations = [];
  s.claims = [];

  const newStart =
    s.placed.rooster.at(-1) ??
    (passesStartPlayer(s) ? (s.startPlayer + 1) % s.playerCount : undefined);
  for (const key in s.placed) s.placed[key as TownSpaceKey] = [];
  for (const player of s.players) {
    player.unplaced = player.workers;
    player.served = 0;
    player.kitchenUsed = false;
    player.mealDone = false;
    player.usedCards = [];
    player.usedStaples = [];
    player.keptDishes = [];
    player.keptFish = 0;
    player.front = player.front.filter((c) => c.fresh).map((c) => ({ ...c, fresh: false }));
  }

  if (newStart !== undefined && newStart !== s.startPlayer) {
    s.startPlayer = newStart;
    emit(s, { type: 'start_player_changed', seat: newStart });
  }

  const expansion = rules.shelfExpansions.find((x) => x.round === s.round);
  if (expansion) {
    s.shelfSlots = expansion.slots;
    emit(s, { type: 'shelf_slots_changed', slots: expansion.slots });
  }

  if (s.round >= rules.rounds) {
    startPhase(s, 'ended');
    emit(s, { type: 'game_ended' });
  } else {
    s.tasks.unshift({ type: 'start_round' });
  }
};

/** 時機の処理を1つ進める(9.6)。自動で行う定番があれば行い、なければ次の席に移る。 */
const stepWindow = (s: GameState, task: Extract<Task, { type: 'window' }>): void => {
  const [seat, ...rest] = task.seats;
  if (seat === undefined) return;
  const { auto } = usesAt(s, seat, task.timing, task.context, task.done);
  if (!auto) {
    s.tasks.unshift({ ...task, seats: rest, done: [] });
    return;
  }
  s.tasks.unshift({ ...task, done: [...task.done, auto.id] });
  useCard(s, seat, auto, null, task.context);
};

/** 選択の要らないタスクを行う。 */
const perform = (s: GameState, task: Task): void => {
  switch (task.type) {
    case 'start_round':
      return startRound(s);
    case 'next_turn':
      return nextTurn(s, task.after);
    case 'effect':
      return resolveEffect(s, task.seat, task.space, task.effect);
    case 'become_staple':
      return becomeStaple(s, task);
    case 'start_work':
      startPhase(s, 'work');
      s.tasks.unshift({ type: 'next_turn', after: null });
      return;
    case 'window':
      return stepWindow(s, task);
    case 'card_effect':
      return resolveCardEffect(s, task);
    case 'end_space':
      s.inSpace = false;
      s.tasks.unshift({ type: 'settle', scope: 'space' });
      return;
    case 'end_cook':
      s.cooking = null;
      return;
    case 'settle': {
      const [card] = nextRipe(s, task.scope);
      if (card !== undefined) settleCard(s, card, task.scope);
      return;
    }
    case 'shelve':
      s.shelf.push({ card: task.card, founder: task.founder, dish: task.dish });
      return emit(s, { type: 'became_staple', card: task.card, founder: task.founder });
    case 'check_shelf':
      return checkShelf(s, task.trigger);
    case 'retire':
      s.shelf = s.shelf.filter((x) => x.card !== task.card);
      s.retired.push(task.card);
      return emit(s, { type: 'staple_retired', card: task.card });
    case 'put_back': {
      const cards = task.ordered.slice().reverse();
      s.customerDeck.push(...cards);
      playerAt(s, task.seat).knownDeck.push(...cards);
      return;
    }
    case 'enter_secret':
      playerAt(s, task.seat).secrets.push({
        card: task.card,
        flavor: s.data.cards[task.card].uses + extraFlavor(s),
        dish: null,
      });
      return emit(s, { type: 'card_learned', seat: task.seat, card: task.card, as: 'secret' });
    case 'start_meal':
      return startMeal(s);
    case 'cleanup':
      startPhase(s, 'cleanup');
      s.tasks.unshift(windowTask('cleanup', turnOrder(s)), { type: 'finish_round' });
      return;
    case 'finish_round':
      return finishRound(s);
    default:
      throw new Error(`選択が要るタスクである: ${task.type}`);
  }
};

/** 先頭のタスクに回答を適用する。続きがあるときは、続きのタスクを先頭に戻す。 */
const answer = (s: GameState, option: Option): void => {
  const task = s.tasks.shift();
  if (!task) throw new Error('選択を待っているタスクがない');
  const again = (next: Task) => void s.tasks.unshift(next);

  if (task.type === 'remove_card' && option.kind === 'remove_card') {
    const player = playerAt(s, task.seat);
    player.hand = player.hand.filter((card) => card !== option.card);
    player.rejected.push(option.card);
    emit(s, { type: 'card_removed', seat: task.seat, card: option.card }, task.seat);
    again({ ...task, left: task.left - 1 });
  } else if (task.type === 'take_turn' && option.kind === 'place') {
    placeWorker(s, task.seat, option.space, option.build, option.with);
  } else if (task.type === 'pick_goods' && option.kind === 'good') {
    if (option.good === null) return;
    changeGoods(s, task.seat, option.good, 1, task.reason);
    again({ ...task, picked: [...task.picked, option.good] });
  } else if (task.type === 'learn' && option.kind === 'learn') {
    learnCard(s, task, option);
  } else if (task.type === 'cook' && option.kind === 'cook') {
    if (option.dish === null) return;
    for (const source of option.with) consume(s, task.seat, source);
    cookDish(s, task.seat, option.dish, option.pay, 'kitchen');
    again({ ...task, made: task.made + 1 });
  } else if (task.type === 'cook_one' && option.kind === 'cook' && option.dish !== null) {
    cookDish(s, task.seat, option.dish, option.pay, task.space);
  } else if (task.type === 'serve' && option.kind === 'serve') {
    if (option.dish === null) return;
    serveCustomer(s, task.seat, option, 'kitchen');
    again(task);
  } else if (task.type === 'serve_one' && option.kind === 'serve') {
    if (option.dish === null) return;
    serveCustomer(s, task.seat, option, task.space);
  } else if (task.type === 'meal' && option.kind === 'meal') {
    payMeal(s, task, option);
  } else if (task.type === 'window' && option.kind === 'use') {
    const [seat, ...rest] = task.seats;
    if (seat === undefined) return;
    if (option.source === null) return again({ ...task, seats: rest, done: [] });
    again({ ...task, done: [...task.done, option.source.id] });
    useCard(s, seat, option.source, option.target, task.context);
  } else if ((task.type === 'cook' || task.type === 'serve') && option.kind === 'use') {
    if (option.source === null) return;
    again(task);
    useCard(s, task.seat, option.source, option.target, {});
  } else if (task.type === 'exchange' && option.kind === 'give') {
    const { seat, reason, max } = task;
    if (option.good !== null) changeGoods(s, seat, option.good, -1, reason);
    const given = task.given + (option.good === null ? 0 : 1);
    const { goods } = playerAt(s, seat);
    const more = given < max && GOOD_KEYS.some((good) => goods[good] > 0);
    if (option.good !== null && more) again({ ...task, given });
    else if (given > 0) pickGoods(s, seat, reason, given, given);
  } else if (task.type === 'record' && option.kind === 'record') {
    const player = playerAt(s, task.seat);
    const { dish } = option;
    player.secrets = player.secrets.map((x) => (x.card === task.card ? { ...x, dish } : x));
    player.specialties = player.specialties.map((x) => (x.card === task.card ? { ...x, dish } : x));
    emit(s, { type: 'dish_recorded', seat: task.seat, card: task.card, dish });
  } else if (task.type === 'keep' && option.kind === 'keep') {
    if (option.dish === null) return;
    playerAt(s, task.seat).keptDishes.push(option.dish);
    emit(s, { type: 'dish_kept', seat: task.seat, dish: option.dish });
    again({ ...task, kept: task.kept + 1 });
  } else if (task.type === 'peek' && option.kind === 'peek') {
    const { seat, maxToRow } = task;
    const { order } = option;
    const cards = order === null ? task.cards : removeOne(task.cards, (x) => x === order);
    if (order !== null) {
      s.customerRow.push(order);
      emit(s, { type: 'customers_added', orders: [order] });
    }
    if (order === null || maxToRow <= 1) again({ type: 'put_back', seat, cards, ordered: [] });
    else again({ ...task, cards, maxToRow: maxToRow - 1 });
  } else if (task.type === 'put_back' && option.kind === 'top') {
    const cards = removeOne(task.cards, (x) => x === option.order);
    again({ ...task, cards, ordered: [...task.ordered, option.order] });
  } else if (task.type === 'settle' && option.kind === 'settle') {
    settleCard(s, option.card, task.scope);
  } else {
    throw new Error(`タスクと回答が合わない: ${task.type} ${option.id}`);
  }
};

/** まかないを1人分払う、または払い終える(10章)。 */
const payMeal = (
  s: GameState,
  task: Extract<Task, { type: 'meal' }>,
  option: Extract<Option, { kind: 'meal' }>,
): void => {
  const { seat, remaining } = task;
  if (option.pay === null) {
    emit(s, { type: 'meal_unpaid', seat, count: remaining });
    changeReputation(s, seat, -remaining * s.data.rules.unpaidMealReputation, 'meal');
    playerAt(s, seat).mealDone = true;
    return;
  }
  if (option.pay === 'dishes') {
    for (const dish of option.items) playerAt(s, seat).dishes[dish] -= 1;
  } else {
    for (const good of option.items) changeGoods(s, seat, good, -1, 'meal');
  }
  emit(s, { type: 'meal_paid', seat, pay: option.pay, items: option.items });
  if (remaining === 1) playerAt(s, seat).mealDone = true;
  s.tasks.unshift({ ...task, remaining: remaining - 1 });
};

/** 選ぶ席だけに見せる選択 */
const PRIVATE_KINDS: readonly OptionKind[] = ['remove_card', 'peek', 'top'];

const actingSeat = (s: GameState, task: Task): number => {
  if ('seat' in task) return task.seat;
  if (task.type === 'window') return task.seats[0] ?? 0;
  if (task.type !== 'settle') return 0;
  const [card] = nextRipe(s, task.scope);
  return s.players.findIndex((x) => x.secrets.some((secret) => secret.card === card));
};

/** 次の選択待ちか終局まで進める。候補が1つだけの選択は、待たずに進める。 */
export const advance = (s: GameState): GameState => {
  s.pending = null;
  for (;;) {
    const task = s.tasks[0];
    if (!task) return s;
    const options = optionsFor(s, task);
    if (options === null) {
      s.tasks.shift();
      perform(s, task);
      continue;
    }
    const [first] = options;
    if (!first) {
      // 選ぶことが残っていないタスクだけが、ここに来る。
      if (task.type === 'take_turn' || task.type === 'cook_one' || task.type === 'learn') {
        throw new Error(`合法手がない: ${task.type}`);
      }
      s.tasks.shift();
      continue;
    }
    const seat = actingSeat(s, task);
    if (options.length === 1) {
      emit(
        s,
        { type: 'auto_chosen', seat, optionId: first.id },
        PRIVATE_KINDS.includes(first.kind) ? seat : 'all',
      );
      answer(s, first);
      continue;
    }
    s.pending = { player: seat, kind: first.kind, options };
    return s;
  }
};

export const getOptions = (state: GameState): Option[] => state.pending?.options ?? [];

/** 回答を適用した新しい局面を返す。引数の state は変えない。 */
export const applyMove = (state: GameState, optionId: string): GameState => {
  const option = getOptions(state).find((o) => o.id === optionId);
  if (!option) throw new Error(`選べない選択肢である: ${optionId}`);
  const s = cloneState(state);
  answer(s, option);
  return advance(s);
};

export const isGameOver = (state: GameState): boolean => state.phase === 'ended';
