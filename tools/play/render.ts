// 席ごとの局面を文にする。局面は必ず viewFor を通して読む。
import {
  CARD_KEYS,
  DISH_KEYS,
  GOOD_KEYS,
  MARKET_KEYS,
  SPACE_KEYS,
  type CardKey,
  type DishKey,
  type GameData,
} from '../../src/data';
import {
  explainSpace,
  getOptions,
  isGameOver,
  labelOf,
  scoreBreakdown,
  shelfSlotsOf,
  sourceText,
  viewFor,
  winners,
  type GameEvent,
  type GameState,
  type GameView,
  type Phase,
  type PlayerView,
  type Progress,
} from '../../src/game';
import type { Preview, Session } from './session';

const PHASES: Record<Phase, string> = {
  setup: '準備',
  round_start: '開始',
  work: '仕事',
  meal: '節季',
  cleanup: '片付け',
  ended: '終局',
};

const countText = <K extends string>(
  keys: readonly K[],
  counts: Record<K, number>,
  name: (key: K) => string,
): string =>
  keys
    .filter((key) => counts[key] > 0)
    .map((key) => `${name(key)}${counts[key]}`)
    .join(' ') || 'なし';

const tally = (dishes: readonly DishKey[]): Record<DishKey, number> => {
  const counts = Object.fromEntries(DISH_KEYS.map((key) => [key, 0])) as Record<DishKey, number>;
  for (const dish of dishes) counts[dish] += 1;
  return counts;
};

const dishesText = (data: GameData, counts: Record<DishKey, number>) =>
  countText(DISH_KEYS, counts, (key) => data.dishes[key].name);

const playerLines = (view: GameView, p: PlayerView, seat: number): string => {
  const { data } = view;
  const used = (key: CardKey) => (p.usedCards.includes(key) ? '・使用済み' : '');
  const cards = (keys: CardKey[]) => keys.map((key) => data.cards[key].name).join('、');
  const parts = [
    `金${p.coins} 評判${p.reputation}`,
    `品物 ${countText(GOOD_KEYS, p.goods, (key) => data.goods[key].name)}`,
    `奉公人 残り${p.unplaced}/${p.workers}${p.joining > 0 ? `(次から+${p.joining})` : ''}`,
    `席${p.seats}(迎えた客${p.served}) かまど${p.stoves}${p.kitchenUsed ? ' 調理済み' : ''}`,
    `常連 ${dishesText(data, p.regulars)}`,
  ];
  if (Object.values(p.dishes).some((n) => n > 0)) {
    parts.push(`料理 ${dishesText(data, p.dishes)}`);
  }
  if (p.secrets.length > 0) {
    const secrets = p.secrets.map((s) => {
      const dish = s.dish ? `・${data.dishes[s.dish].name}` : '';
      return `${data.cards[s.card].name}${dish}(隠し味${s.flavor}${used(s.card)})`;
    });
    parts.push(`秘伝 ${secrets.join('、')}`);
  }
  if (p.specialties.length > 0)
    parts.push(
      `名物 ${p.specialties.map((s) => `${data.cards[s.card].name}${used(s.card) && '(使用済み)'}`).join('、')}`,
    );
  if (p.front.length > 0) {
    parts.push(`自分の前の客 ${dishesText(data, tally(p.front.map((c) => c.order)))}`);
  }
  if (p.knownDeck.length > 0) {
    const known = p.knownDeck.slice().reverse();
    parts.push(`見た山札(上から) ${known.map((key) => data.dishes[key].name).join('、')}`);
  }
  if (p.hand && p.hand.length > 0) parts.push(`手札 ${cards(p.hand)}`);
  else if (p.handCount > 0) parts.push(`手札${p.handCount}枚`);
  return `席${seat}${seat === view.viewer ? '(あなた)' : ''}: ${parts.join(' | ')}`;
};

const boardLines = (view: GameView): string[] => {
  const { data } = view;
  const placed = SPACE_KEYS.flatMap((key) =>
    key !== 'kitchen' && view.placed[key].length > 0
      ? [`${data.spaces[key].name}=席${view.placed[key].join('・')}`]
      : [],
  );
  const lines = [
    `溜まり: ${MARKET_KEYS.map((key) => {
      const { name, marketGood } = data.spaces[key];
      return `${name}${marketGood ? data.goods[marketGood].name : ''}${view.piles[key]}`;
    }).join(' ')}`,
    `客列: ${dishesText(data, tally(view.customerRow))}(山札${view.customerDeckCount} 捨て札${view.customerDiscard.length})`,
    `置かれた奉公人: ${placed.join(' ') || 'なし'}`,
  ];
  if (view.tomorrow.length > 0) lines.push(`明日の客: ${dishesText(data, tally(view.tomorrow))}`);
  if (view.reservations.length > 0) {
    const tags = view.reservations.map((r) => `${data.dishes[r.order].name}=席${r.seat}`);
    lines.push(`予約の札: ${tags.join(' ')}`);
  }
  if (view.claims.length > 0) {
    const tags = view.claims.map((c) => `${data.spaces[c.space].name}=席${c.seat}(金${c.toll})`);
    lines.push(`縄張りの札: ${tags.join(' ')}`);
  }
  if (view.shelf.length > 0) {
    const shelf = view.shelf
      .map((s) => data.cards[s.card].name + (s.dish ? `(${data.dishes[s.dish].name})` : ''))
      .join('、');
    lines.push(`定番棚(古い順、枠${shelfSlotsOf(view)}): ${shelf}`);
  }
  return lines;
};

const signed = (n: number) => (n > 0 ? `+${n}` : `${n}`);

/** 出来事を短い文にする。流れを読むのに要らないものは null。 */
const eventText = (data: GameData, e: GameEvent): string | null => {
  const dish = (key: DishKey) => data.dishes[key].name;
  switch (e.type) {
    case 'round_started':
      return `― 第${e.round}ラウンド ―`;
    case 'phase_started':
      return e.phase === 'meal' ? '節季フェイズ' : null;
    case 'space_opened':
      return `${data.spaces[e.space].name}が開いた`;
    case 'workers_joined':
      return `席${e.seat}に奉公人が${e.count}人加わった`;
    case 'customers_added':
      return `客が並んだ: ${dishesText(data, tally(e.orders))}`;
    case 'customers_discarded':
      return `客が帰った: ${dishesText(data, tally(e.orders))}`;
    case 'customer_deck_reshuffled':
      return '客の捨て札を混ぜて、山札にした';
    case 'card_removed':
      return `「${data.cards[e.card].name}」を除いた`;
    case 'worker_placed':
      return `席${e.seat}: ${data.spaces[e.space].name}に置いた`;
    case 'goods_changed':
      return `席${e.seat}: ${data.goods[e.good].name}${signed(e.delta)}`;
    case 'coins_changed':
      return `席${e.seat}: 金${signed(e.delta)}`;
    case 'reputation_changed':
      return `席${e.seat}: 評判${signed(e.delta)}`;
    case 'seat_added':
      return `席${e.seat}: 席+1`;
    case 'stove_added':
      return `席${e.seat}: かまど+1`;
    case 'worker_hired':
      return `席${e.seat}: 次のラウンドから奉公人+1`;
    case 'dish_cooked':
      return `席${e.seat}: ${dish(e.dish)}を作った`;
    case 'customer_served':
      return `席${e.seat}: ${dish(e.dish)}を客に出した`;
    case 'card_learned':
      return `席${e.seat}: 「${data.cards[e.card].name}」を${e.as === 'secret' ? '秘伝' : '名物'}として出した`;
    case 'secret_taught':
      return `席${e.seat}: 「${data.cards[e.card].name}」を教えた`;
    case 'became_staple':
      return `「${data.cards[e.card].name}」が定番になった`;
    case 'staple_retired':
      return `「${data.cards[e.card].name}」が廃れた`;
    case 'meal_paid': {
      // 食材の増減は goods_changed で出るので、料理のときだけ中身を書く。
      const items = e.pay === 'dishes' ? `(${dishesText(data, tally(e.items as DishKey[]))})` : '';
      return `席${e.seat}: まかないを1人分払った${items}`;
    }
    case 'meal_unpaid':
      return `席${e.seat}: まかないを${e.count}人分払わなかった`;
    case 'dishes_discarded':
      return `席${e.seat}: 料理を捨てた(${dishesText(data, tally(e.dishes))})`;
    case 'fish_discarded':
      return `席${e.seat}: 魚を${e.count}捨てた`;
    case 'start_player_changed':
      return `スタートプレイヤーが席${e.seat}になった`;
    case 'shelf_slots_changed':
      return `定番棚の枠が${e.slots}になった`;
    case 'card_used':
      return `席${e.seat}: ${sourceText(data, e.source)}を使った`;
    case 'flavor_changed':
      return `席${e.seat}: 「${data.cards[e.card].name}」の隠し味${signed(e.delta)}`;
    case 'dish_recorded':
      return `席${e.seat}: 「${data.cards[e.card].name}」に${dish(e.dish)}を記した`;
    case 'retire_candidate_changed':
      return `席${e.seat}: 廃れる候補を「${data.cards[e.card].name}」に変えた`;
    case 'space_claimed':
      return `席${e.seat}: ${data.spaces[e.space].name}に縄張りの札を置いた`;
    case 'customer_reserved':
      return `席${e.seat}: ${dish(e.order)}の客を予約した`;
    case 'customer_held':
      return `席${e.seat}: ${dish(e.order)}の客を自分の前に置いた`;
    case 'customers_peeked':
      return `席${e.seat}: 山札の客を見た(上から ${e.orders.map(dish).join('、') || 'なし'})`;
    case 'tomorrow_revealed':
      return `明日の客: ${dishesText(data, tally(e.orders))}`;
    case 'dish_sold':
      return `席${e.seat}: ${dish(e.dish)}を売った`;
    case 'dish_kept':
      return `席${e.seat}: ${dish(e.dish)}を取っておいた`;
    case 'meals_reduced':
      return `席${e.seat}: まかないが${e.remaining}人分になった`;
    case 'game_ended':
      return '終局';
    case 'turn_started':
    case 'pile_added':
    case 'auto_chosen':
      return null;
  }
};

/** 出来事を文の列にする。同じ席の続きは1行にまとめる。 */
export const eventLines = (data: GameData, events: GameEvent[]): string[] => {
  const lines: string[] = [];
  let current: string | null = null;
  for (const e of events) {
    const text = eventText(data, e);
    if (text === null) {
      if (e.type === 'turn_started') current = null;
      continue;
    }
    const match = /^(席\d+): (.*)$/.exec(text);
    if (match && match[1] === current) lines[lines.length - 1] += `、${match[2]}`;
    else lines.push(text);
    current = match?.[1] ?? null;
  }
  return lines;
};

/** 各手で起きた出来事のうち、その席に見せてよいもの */
const seenEvents = (steps: Session['steps'], seat: number): GameEvent[] =>
  steps.flatMap((step) => viewFor(step.state, seat).events);

export const logText = ({ state, steps }: Session, seat: number, last: number | null): string => {
  const lines = eventLines(state.data, seenEvents(steps, seat));
  return (last === null ? lines : lines.slice(-last)).join('\n') || '出来事はまだありません';
};

const scoreLine = (state: GameState, seat: number): string => {
  const s = scoreBreakdown(state, seat);
  return `席${seat}: ${s.total}点(評判${s.reputation} 金${s.coins} 席${s.seats} かまど${s.stoves} 奉公人${s.workers} 常連${s.regulars})`;
};

export const scoreText = (state: GameState): string => {
  const lines = state.players.map((_, seat) => scoreLine(state, seat));
  if (!isGameOver(state)) return ['いま終わった場合の得点', ...lines].join('\n');
  return [
    '最終得点',
    ...lines,
    `勝者: ${winners(state)
      .map((s) => `席${s}`)
      .join('、')}`,
  ].join('\n');
};

const optionLines = (state: GameState): string[] =>
  getOptions(state).map((option) => `  ${option.id} … ${labelOf(state, option)}`);

const timingText = (
  data: GameData,
  { timing, context }: Extract<Progress, { type: 'window' }>,
): string => {
  const card = (key: CardKey | undefined) => (key ? `「${data.cards[key].name}」` : 'カード');
  switch (timing) {
    case 'round_start':
      return '開始フェイズの終わり';
    case 'turn_start':
      return '手番のはじめ';
    case 'market':
      return '市場に置いたあと';
    case 'before_cook':
      return '調理のはじめ';
    case 'after_serve':
      return '客に出したあと';
    case 'learned':
      return `${card(context.learned)}を覚えたあと`;
    case 'work_end':
      return '仕事フェイズの終わり';
    case 'meal':
      return '節季の支払いの前';
    case 'cleanup':
      return '片付けのはじめ';
    case 'own_secret_became_staple':
      return `自分の${card(context.trigger)}が定番になる`;
    case 'staple_placed':
      return `${card(context.trigger)}が定番になった`;
    case 'retire':
      return `${card(context.candidate)}が廃れるところ`;
    default:
      return 'カードを使えるとき';
  }
};

const progressText = (view: GameView): string => {
  const { progress } = view;
  if (progress?.type === 'cook') {
    const stoves = (view.players[progress.seat]?.stoves ?? 0) + (view.cooking?.extraLimit ?? 0);
    return `調理中(${progress.made}/${stoves}皿)`;
  }
  if (progress?.type === 'meal') return `まかないの残り${progress.remaining}人分`;
  if (progress?.type === 'window') return timingText(view.data, progress);
  return '';
};

export const showText = (session: Session, seat: number, full: boolean): string => {
  const { state, steps } = session;
  const view = viewFor(state, seat);
  const { data } = view;
  const { rules } = data;
  const nextMeal = rules.seasons.find((s) => s.lastRound >= view.round)?.lastRound;
  const lines = [
    `第${view.round}/${rules.rounds}ラウンド ${PHASES[view.phase]}フェイズ | スタート席${view.startPlayer} | 次の節季 第${nextMeal}ラウンド`,
    ...view.players.map((p, i) => playerLines(view, p, i)),
    ...boardLines(view),
  ];

  // 自分が最後に打ったあとに、他の席と進行で起きたこと
  let from = steps.length - 1;
  while (from > 0 && steps[from]?.by !== seat) from -= 1;
  const recent = eventLines(data, seenEvents(steps.slice(from), seat));
  if (recent.length > 0) lines.push('前回の自分の手から:', ...recent.map((line) => `  ${line}`));

  if (full) {
    lines.push('置けないマス:');
    for (const key of SPACE_KEYS) {
      const reason = seat >= 0 ? explainSpace(state, seat, key) : null;
      if (reason) lines.push(`  ${data.spaces[key].name}: ${reason}`);
    }
    lines.push(scoreText(state));
  }

  if (isGameOver(state)) return [...lines, scoreText(state)].join('\n');
  if (view.pending?.player !== seat) {
    return [...lines, `いまは席${view.pending?.player}の番です`].join('\n');
  }
  const progress = progressText(view);
  lines.push(`あなたの番です。${progress ? `${progress}。` : ''}選択肢:`, ...optionLines(state));
  return lines.join('\n');
};

export const previewText = (state: GameState, result: Preview): string => {
  const lines = eventLines(state.data, result.events);
  if (result.error) lines.push(`止まった理由: ${result.error}`);
  if (result.state === null) lines.push('ここで手番(または選択)が終わります');
  else lines.push('続きの選択肢:', ...optionLines(result.state));
  return lines.join('\n');
};

/** 早見表。数値はいまのデータから引く。 */
export const refText = (data: GameData, topic: string, players: 3 | 4): string => {
  const { rules } = data;
  if (topic === 'dishes') {
    return DISH_KEYS.map((key) => {
      const d = data.dishes[key];
      const materials = Object.entries(d.ingredients).map(
        ([good, n]) => `${data.goods[good as (typeof GOOD_KEYS)[number]].name}${n}`,
      );
      return `${d.name}(${key}): 材料 ${materials.join(' ')} / 金${d.coins} 評判${d.reputation} / 客${d.customerCards}枚`;
    }).join('\n');
  }
  if (topic === 'spaces') {
    const refill = rules.byPlayers[players].marketRefill;
    return [
      ...MARKET_KEYS.map((key) => {
        const { name, marketGood } = data.spaces[key];
        return `${name}(1人まで): 溜まった${marketGood ? data.goods[marketGood].name : ''}をすべて得る。毎ラウンド${refill[key]}ずつ溜まる`;
      }),
      `大工(1人まで): 金${rules.carpenterCost}で、席かかまどを1増やす。上限は席${rules.maxSeats}、かまど${rules.maxStoves}`,
      `口入れ屋(1人まで): 金${rules.agencyCost}で、次のラウンドから奉公人が1人増える。奉公人の合計(次から加わる人を含む)が席の数より少ないときだけ置ける(最大${rules.maxWorkers}人)`,
      `師匠の家(1人まで): 手札のカードを1枚覚える。費用は金${rules.masterLearnCost}`,
      `一番鶏(1人まで): 次のラウンドのスタートプレイヤーになる。金${rules.roosterLearnCost}でカードを1枚覚えてもよい`,
      `行商(何人でも): 金${rules.peddlerCost}で、好きな品物を${rules.peddlerMaxGoods}個まで得る`,
      `皿洗い(何人でも): 金${rules.dishwashCoins}を得る`,
      `仲買(1人まで、第${data.spaces.broker.opensAtRound}ラウンドから): 好きな品物を${rules.brokerMaxGoods}個まで得る`,
      `左官(1人まで、第${data.spaces.plasterer.opensAtRound}ラウンドから): 大工と同じ`,
      `大市(1人まで、第${data.spaces.big_market.opensAtRound}ラウンドから): 好きな品物を${rules.bigMarketMaxGoods}個まで得る。同じ種類は${rules.bigMarketMaxSameGood}個まで`,
      `仕出し(1人まで、第${data.spaces.catering.opensAtRound}ラウンドから): 料理を1皿作り、持っている料理を1皿出せる。空席は要らない`,
      `祭り(1人まで、第${data.spaces.festival.opensAtRound}ラウンドから): 金${rules.festivalCost}で評判${rules.festivalReputation}を得る`,
      '自分の厨房(1ラウンドに1人): かまどの数まで料理を作り、空席の数まで客に出す',
    ].join('\n');
  }
  if (topic === 'rules') {
    const start = countText(GOOD_KEYS, rules.startGoods, (key) => data.goods[key].name);
    return [
      `開始時: 金${rules.startCoins} 品物 ${start} 奉公人${rules.startWorkers} 席${rules.startSeats} かまど${rules.startStoves}`,
      `毎ラウンド並ぶ客: ${rules.seasons
        .map(
          (s, i) =>
            `第${s.firstRound}〜${s.lastRound}ラウンドは${rules.byPlayers[players].customersPerRound[i]}枚`,
        )
        .join('、')}`,
      `節季(第${rules.seasons.map((s) => s.lastRound).join('・')}ラウンド): 奉公人1人につき、料理${rules.mealDishes}皿か食材${rules.mealFoods}個(薪は食材に含まない)。払わない1人分につき評判−${rules.unpaidMealReputation}`,
      `得点: 評判 + 金${rules.scoreCoinsPerPoint}ごとに1 + 増やした席×${rules.scorePerSeat} + 増やしたかまど×${rules.scorePerStove} + 増やした奉公人×${rules.scorePerWorker} + 常連(8種類の数を多い順に並べた${rules.scoreRegularsRank}番目の数)×${rules.scorePerRegular}`,
      '同点なら、金の多い人が勝つ',
    ].join('\n');
  }
  const card = CARD_KEYS.find((key) => key === topic || data.cards[key].name === topic);
  if (card) {
    const c = data.cards[card];
    return `${c.name}(回数${c.uses})\n秘伝: ${c.secret.text}\n定番${c.staple.town ? '(町)' : ''}: ${c.staple.text}`;
  }
  return 'ref の項目: rules(流れと得点)、spaces(マス)、dishes(料理)、カードの名前';
};
