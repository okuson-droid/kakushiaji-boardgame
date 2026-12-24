// 進行(rules.md v0.2 5章〜11章)
//
// これから行う処理を state.tasks に並べ、先頭から順に行う。
// 選択が要るタスクに来たら、選択待ち(state.pending)を立てて止まる。
import {
  DISH_KEYS,
  MARKET_KEYS,
  SPACE_KEYS,
  type DishKey,
  type Effect,
  type SpaceKey,
} from '../data';
import {
  amountOf,
  changeCoins,
  changeGoods,
  changeReputation,
  cloneState,
  cookDish,
  emit,
  payCosts,
  playerAt,
  turnOrder,
} from './helpers';
import { optionsFor } from './options';
import { shuffle } from './rng';
import type { GameState, Option, Phase, Task, TownSpaceKey } from './types';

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
    emit(s, { type: 'customer_deck_reshuffled', count: s.customerDeck.length });
  }
  return s.customerDeck.pop() ?? null;
};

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
    const amount = byPlayers.marketRefill[market];
    s.piles[market] += amount;
    emit(s, { type: 'pile_added', market, amount });
  }

  const orders: DishKey[] = [];
  const count = byPlayers.customersPerRound[seasonIndex(s)] ?? 0;
  while (orders.length < count) {
    const order = drawCustomer(s);
    if (order === null) break;
    orders.push(order);
  }
  s.customerRow.push(...orders);
  emit(s, { type: 'customers_added', orders });

  startPhase(s, 'work');
  s.tasks.unshift({ type: 'next_turn', after: null });
};

/** 次に手番を行う席を決める。全員が置き終わっていれば仕事フェイズを終える(5.2)。 */
const nextTurn = (s: GameState, after: number | null): void => {
  const from = after === null ? s.startPlayer : after + 1;
  for (let i = 0; i < s.playerCount; i += 1) {
    const seat = (from + i) % s.playerCount;
    if (playerAt(s, seat).unplaced > 0) {
      emit(s, { type: 'turn_started', seat });
      s.tasks.unshift({ type: 'take_turn', seat }, { type: 'next_turn', after: seat });
      return;
    }
  }
  if (hasMealPhase(s)) s.tasks.unshift({ type: 'start_meal' }, { type: 'cleanup' });
  else s.tasks.unshift({ type: 'cleanup' });
};

/** 奉公人を置き、費用を払い、効果をタスクに並べる(5.2 の手順2・3)。 */
const placeWorker = (
  s: GameState,
  seat: number,
  space: SpaceKey,
  build: 'seat' | 'stove' | null,
): void => {
  const player = playerAt(s, seat);
  const def = s.data.spaces[space];
  player.unplaced -= 1;
  if (space === 'kitchen') player.kitchenUsed = true;
  else s.placed[space].push(seat);
  emit(s, { type: 'worker_placed', seat, space });
  payCosts(s, seat, def.cost, space);

  const effects = def.effects.flatMap((effect): Effect[] => {
    if (effect.type !== 'choose_one') return [effect];
    // どちらを増やすかは、マスを選ぶときに決めてある。
    const wanted = build === 'seat' ? 'add_seat' : 'add_stove';
    const chosen = effect.options.find((option) => option.some((e) => e.type === wanted));
    if (!chosen) throw new Error(`選んだ効果がない: ${space} ${build}`);
    return chosen;
  });
  s.tasks.unshift(...effects.map((effect): Task => ({ type: 'effect', seat, space, effect })));
};

/** マスの効果の命令を解決する。カードだけが使う命令は段階3で足す。 */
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
      if (effect.good.by !== 'choice') throw new Error('品物の指定は段階3で扱う');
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
      if (effect.cost === 'same_as_space') throw new Error('早覚えは段階3で扱う');
      s.tasks.unshift({
        type: 'learn',
        seat,
        cost: amountOf(s.data, effect.cost),
        optional: effect.optional,
      });
      return;
    case 'cook':
      s.tasks.unshift({ type: 'cook', seat, made: 0 }, { type: 'serve', seat });
      return;
    case 'cook_dish':
      s.tasks.unshift({ type: 'cook_one', seat, space, filter: effect.dish });
      return;
    case 'serve_dish':
      s.tasks.unshift({ type: 'serve_one', seat, space });
      return;
    default:
      throw new Error(`段階3で扱う命令である: ${effect.type}`);
  }
};

/** 客を迎える処理(8.3) */
const serveCustomer = (
  s: GameState,
  seat: number,
  dish: DishKey,
  order: DishKey,
  at: SpaceKey,
): void => {
  const player = playerAt(s, seat);
  const def = s.data.dishes[dish];
  player.dishes[dish] -= 1;
  s.customerRow.splice(s.customerRow.indexOf(order), 1);
  s.customerDiscard.push(order);
  player.regulars[order] += 1;
  emit(s, { type: 'customer_served', seat, dish, order, at });
  changeCoins(s, seat, def.coins, 'serve');
  changeReputation(s, seat, def.reputation, 'serve');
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
    return;
  }
  s.tasks.unshift({ type: 'enter_secret', seat, card });
  if (teach !== null) {
    const taught = player.secrets.find((secret) => secret.card === teach);
    if (!taught) throw new Error(`場にない秘伝である: ${teach}`);
    player.secrets = player.secrets.filter((secret) => secret !== taught);
    emit(s, { type: 'secret_taught', seat, card: teach });
    s.tasks.unshift({ type: 'become_staple', card: teach, founder: seat, dish: taught.dish });
  }
};

/** 定番になる処理(9.4)と廃れる処理(9.5) */
const becomeStaple = (s: GameState, task: Extract<Task, { type: 'become_staple' }>): void => {
  const { card, founder, dish } = task;
  changeReputation(s, founder, s.data.rules.founderReputation, 'founder');
  s.shelf.push({ card, founder, dish });
  emit(s, { type: 'became_staple', card, founder });
  while (s.shelf.length > s.shelfSlots) {
    const oldest = s.shelf.shift();
    if (!oldest) return;
    s.retired.push(oldest.card);
    emit(s, { type: 'staple_retired', card: oldest.card });
  }
};

/** 節季フェイズの始まり(10章) */
const startMeal = (s: GameState): void => {
  startPhase(s, 'meal');
  s.tasks.unshift(
    ...turnOrder(s).map((seat): Task => ({
      type: 'meal',
      seat,
      remaining: playerAt(s, seat).workers,
    })),
  );
};

/** 片付けフェイズ(11章) */
const cleanUp = (s: GameState): void => {
  const { rules } = s.data;
  startPhase(s, 'cleanup');

  for (const seat of turnOrder(s)) {
    const player = playerAt(s, seat);
    const dishes = DISH_KEYS.flatMap((dish) => Array<DishKey>(player.dishes[dish]).fill(dish));
    if (dishes.length > 0) emit(s, { type: 'dishes_discarded', seat, dishes });
    for (const dish of DISH_KEYS) player.dishes[dish] = 0;
    if (player.goods.fish > 0) emit(s, { type: 'fish_discarded', seat, count: player.goods.fish });
    player.goods.fish = 0;
  }

  if (s.customerRow.length > 0) {
    emit(s, { type: 'customers_discarded', orders: s.customerRow });
    s.customerDiscard.push(...s.customerRow);
    s.customerRow = [];
  }

  const newStart = s.placed.rooster.at(-1);
  for (const key in s.placed) s.placed[key as TownSpaceKey] = [];
  for (const player of s.players) {
    player.unplaced = player.workers;
    player.served = 0;
    player.kitchenUsed = false;
    player.mealDone = false;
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
    case 'enter_secret':
      playerAt(s, task.seat).secrets.push({
        card: task.card,
        flavor: s.data.cards[task.card].uses,
        dish: null,
      });
      return emit(s, { type: 'card_learned', seat: task.seat, card: task.card, as: 'secret' });
    case 'start_meal':
      return startMeal(s);
    case 'cleanup':
      return cleanUp(s);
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
    placeWorker(s, task.seat, option.space, option.build);
  } else if (task.type === 'pick_goods' && option.kind === 'good') {
    if (option.good === null) return;
    changeGoods(s, task.seat, option.good, 1, task.reason);
    again({ ...task, picked: [...task.picked, option.good] });
  } else if (task.type === 'learn' && option.kind === 'learn') {
    learnCard(s, task, option);
  } else if (task.type === 'cook' && option.kind === 'cook') {
    if (option.dish === null) return;
    cookDish(s, task.seat, option.dish, 'kitchen');
    again({ ...task, made: task.made + 1 });
  } else if (task.type === 'cook_one' && option.kind === 'cook' && option.dish !== null) {
    cookDish(s, task.seat, option.dish, task.space);
  } else if (task.type === 'serve' && option.kind === 'serve') {
    if (option.dish === null) return;
    serveCustomer(s, task.seat, option.dish, option.order, 'kitchen');
    playerAt(s, task.seat).served += 1;
    again(task);
  } else if (task.type === 'serve_one' && option.kind === 'serve') {
    if (option.dish === null) return;
    serveCustomer(s, task.seat, option.dish, option.order, task.space);
  } else if (task.type === 'meal' && option.kind === 'meal') {
    payMeal(s, task, option);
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
    const seat = 'seat' in task ? task.seat : 0;
    if (options.length === 1) {
      emit(
        s,
        { type: 'auto_chosen', seat, optionId: first.id },
        first.kind === 'remove_card' ? seat : 'all',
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
