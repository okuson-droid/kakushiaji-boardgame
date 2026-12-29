// ゲームロジックの型(rules.md v0.2 3章)。GameState は JSON に直列化できる形に保つ。
import type {
  CardKey,
  DishFilter,
  DishKey,
  Effect,
  GameData,
  GoodKey,
  MarketKey,
  PlayerCount,
  SpaceKey,
  Timing,
} from '../data';

export type GameConfig = {
  players: PlayerCount;
  /** 検査と検証のための固定。省いた項目は無作為に決める。 */
  fixed?: {
    startPlayer?: number;
    /** 初期定番(古い順)。hands と必ず一緒に指定する。 */
    staples?: CardKey[];
    /** 席ごとの手札 */
    hands?: CardKey[][];
  };
};

export type Phase = 'setup' | 'round_start' | 'work' | 'meal' | 'cleanup' | 'ended';

/** 場の秘伝。dish は「看板料理」に記した料理。 */
export type SecretInPlay = { card: CardKey; flavor: number; dish: DishKey | null };
export type SpecialtyInPlay = { card: CardKey; dish: DishKey | null };
/** 定番棚の定番。founder は元祖の席。準備で置いた定番は null。 */
export type StapleOnShelf = { card: CardKey; founder: number | null; dish: DishKey | null };

/** 自分の前の客。fresh は、この片付けの手順1で置いたもの(次のラウンドの片付けまで残る)。 */
export type HeldCustomer = { order: DishKey; fresh: boolean };

/**
 * 効果の出どころ。
 * own: 自分の場の秘伝か名物、staple: 定番、
 * steal: 自分の「盗み食い」で選んだ秘伝、staple_steal: 定番の「盗み食い」で選んだ秘伝
 */
export type Source = {
  /** 選択肢 ID に使う名前 */
  id: string;
  /** 効果を解釈するカード */
  card: CardKey;
  via: 'own' | 'staple' | 'steal' | 'staple_steal';
  /** 「看板料理」に記した料理 */
  dish: DishKey | null;
};

/** 時機の処理で使う、その場の事情 */
export type WindowContext = {
  /** いま置いた市場 */
  market?: MarketKey;
  /** 直前に覚えたカードと、その費用 */
  learned?: CardKey;
  learnCost?: number;
  /** 定番になる処理のきっかけになったカード */
  trigger?: CardKey;
  /** 廃れる処理の候補 */
  candidate?: CardKey;
};

/**
 * 使い切った秘伝が定番になる時点(Q-025・Q-039)。
 * space: マスの効果が終わったあと、shelf: いまの定番になる処理のあと、card: カードの効果のあと
 */
export type RipeScope = 'card' | 'space' | 'shelf';

/** 進行中の調理(8.1) */
export type Cooking = {
  seat: number;
  /** かまどの数に足す皿数 */
  extraLimit: number;
  /** 材料として払わなくてよい品物 */
  waived: GoodKey[];
  /** 空席の条件を無視し、迎えた客の数に数えない注文 */
  standing: DishFilter[];
  /** この調理で使った「調理1回につき」の定番 */
  usedStaples: CardKey[];
  /** この調理で出した料理の皿数(Q-024) */
  served: Record<DishKey, number>;
};

/** 客のいる場所。row: 客列、reserved: 客列で自分の予約の札がある、own: 自分の前 */
export type CustomerFrom = 'row' | 'reserved' | 'own';

export type PlayerState = {
  coins: number;
  reputation: number;
  goods: Record<GoodKey, number>;
  dishes: Record<DishKey, number>;
  /** 奉公人の数(次のラウンドから加わる分を含まない) */
  workers: number;
  unplaced: number;
  /** 次のラウンドから加わる奉公人の数 */
  joining: number;
  seats: number;
  stoves: number;
  hand: CardKey[];
  /** 準備で選ばなかったカード。本人だけが知っている。 */
  rejected: CardKey[];
  secrets: SecretInPlay[];
  specialties: SpecialtyInPlay[];
  /** これまでに名物として出した枚数 */
  specialtiesPlayed: number;
  /** 常連の記録 */
  regulars: Record<DishKey, number>;
  /** このラウンドに迎えた客の数 */
  served: number;
  /** このラウンドに自分の厨房に置いたか */
  kitchenUsed: boolean;
  /** このラウンドの節季の支払いを終えたか */
  mealDone: boolean;
  /** このラウンドに使った秘伝と名物 */
  usedCards: CardKey[];
  /** このラウンドに使った「1ラウンドに1回」の定番 */
  usedStaples: CardKey[];
  /** 自分の前の客 */
  front: HeldCustomer[];
  /** 片付けで持ち越すと決めた料理と魚 */
  keptDishes: DishKey[];
  keptFish: number | 'all';
  /** 「引き札」で見た、山札の上の客。末尾がいちばん上。本人だけが知っている。 */
  knownDeck: DishKey[];
};

export type TownSpaceKey = Exclude<SpaceKey, 'kitchen'>;

/** カードを使うときの対象 */
export type Target =
  | { type: 'space'; space: SpaceKey; with: Source[] }
  | { type: 'market'; market: MarketKey; count: number }
  | { type: 'customer'; order: DishKey }
  | { type: 'card'; card: CardKey }
  | { type: 'dish'; dish: DishKey }
  | { type: 'cook'; dish: DishKey; pay: GoodKey[]; with: Source[] };

/** with は、その手に組み込んで使うカード */
export type Option = { id: string } & (
  | { kind: 'remove_card'; card: CardKey }
  | { kind: 'place'; space: SpaceKey; build: 'seat' | 'stove' | null; with: Source[] }
  | { kind: 'good'; good: GoodKey | null }
  | { kind: 'learn'; card: CardKey | null; as: 'secret' | 'specialty'; teach: CardKey | null }
  | { kind: 'cook'; dish: DishKey; pay: GoodKey[]; with: Source[] }
  | { kind: 'cook'; dish: null }
  | { kind: 'serve'; dish: DishKey; order: DishKey; from: CustomerFrom; with: Source[] }
  | { kind: 'serve'; dish: null; order: null }
  | { kind: 'meal'; pay: 'dishes'; items: DishKey[] }
  | { kind: 'meal'; pay: 'foods'; items: GoodKey[] }
  | { kind: 'meal'; pay: null; items: [] }
  | { kind: 'use'; source: Source; target: Target | null }
  | { kind: 'use'; source: null }
  | { kind: 'give'; good: GoodKey | null }
  | { kind: 'record'; dish: DishKey }
  | { kind: 'keep'; dish: DishKey | null }
  | { kind: 'peek'; order: DishKey | null }
  | { kind: 'top'; order: DishKey }
  | { kind: 'settle'; card: CardKey }
);
export type OptionKind = Option['kind'];

export type Pending = { player: number; kind: OptionKind; options: Option[] };

/** 増減の理由。マスのキーは、そのマスの費用または効果を、カードのキーはカードの効果を表す。 */
export type Reason = SpaceKey | CardKey | 'claim' | 'cook' | 'serve' | 'learn' | 'founder' | 'meal';

export type GameEvent = { visibleTo: 'all' | number } & (
  | { type: 'round_started'; round: number }
  | { type: 'phase_started'; phase: Phase }
  | { type: 'turn_started'; seat: number }
  | { type: 'space_opened'; space: SpaceKey }
  | { type: 'workers_joined'; seat: number; count: number }
  | { type: 'pile_added'; market: MarketKey; amount: number }
  | { type: 'customers_added'; orders: DishKey[] }
  | { type: 'customers_discarded'; orders: DishKey[] }
  | { type: 'customer_deck_reshuffled'; count: number }
  | { type: 'card_removed'; seat: number; card: CardKey }
  | { type: 'worker_placed'; seat: number; space: SpaceKey }
  | { type: 'goods_changed'; seat: number; good: GoodKey; delta: number; reason: Reason }
  | { type: 'coins_changed'; seat: number; delta: number; reason: Reason }
  | { type: 'reputation_changed'; seat: number; delta: number; reason: Reason }
  | { type: 'seat_added'; seat: number }
  | { type: 'stove_added'; seat: number }
  | { type: 'worker_hired'; seat: number }
  | { type: 'dish_cooked'; seat: number; dish: DishKey; at: SpaceKey | CardKey }
  | { type: 'customer_served'; seat: number; dish: DishKey; order: DishKey; at: SpaceKey | CardKey }
  | { type: 'card_learned'; seat: number; card: CardKey; as: 'secret' | 'specialty' }
  | { type: 'secret_taught'; seat: number; card: CardKey }
  | { type: 'became_staple'; card: CardKey; founder: number | null }
  | { type: 'staple_retired'; card: CardKey }
  | { type: 'card_used'; seat: number; source: Source }
  | { type: 'flavor_changed'; seat: number; card: CardKey; delta: number }
  | { type: 'dish_recorded'; seat: number; card: CardKey; dish: DishKey }
  | { type: 'retire_candidate_changed'; seat: number; card: CardKey }
  | { type: 'space_claimed'; seat: number; space: SpaceKey; toll: number }
  | { type: 'customer_reserved'; seat: number; order: DishKey }
  | { type: 'customer_held'; seat: number; order: DishKey; from: 'row' | 'deck' }
  | { type: 'customers_peeked'; seat: number; orders: DishKey[] }
  | { type: 'tomorrow_revealed'; orders: DishKey[] }
  | { type: 'dish_sold'; seat: number; dish: DishKey }
  | { type: 'dish_kept'; seat: number; dish: DishKey }
  | { type: 'meals_reduced'; seat: number; remaining: number }
  | { type: 'meal_paid'; seat: number; pay: 'dishes' | 'foods'; items: (DishKey | GoodKey)[] }
  | { type: 'meal_unpaid'; seat: number; count: number }
  | { type: 'dishes_discarded'; seat: number; dishes: DishKey[] }
  | { type: 'fish_discarded'; seat: number; count: number }
  | { type: 'start_player_changed'; seat: number }
  | { type: 'shelf_slots_changed'; slots: number }
  /** 候補が1つしかないので、選択待ちを立てずに進めた */
  | { type: 'auto_chosen'; seat: number; optionId: string }
  | { type: 'game_ended' }
);

/** 出来事の本体(見せてよい範囲を除いた部分) */
export type EventBody = GameEvent extends infer E
  ? E extends GameEvent
    ? Omit<E, 'visibleTo'>
    : never
  : never;

/**
 * これから行う処理。先頭から順に行い、選択が要るものは、選び終わるまで先頭に残る。
 * タスクは書き換えず、置き換える(前の state と共有しているため)。
 */
export type Task =
  | { type: 'remove_card'; seat: number; left: number }
  | { type: 'start_round' }
  /** 直前に手番を行った席の次から、未配置の奉公人がいる席を探す。null はスタートプレイヤーから。 */
  | { type: 'next_turn'; after: number | null }
  | { type: 'take_turn'; seat: number }
  | { type: 'start_work' }
  /** 時機の処理。seats の先頭の席から順に行う。done は、その席がこの時機に使った出どころ。 */
  | { type: 'window'; timing: Timing; seats: number[]; context: WindowContext; done: string[] }
  | {
      type: 'card_effect';
      seat: number;
      source: Source;
      effect: Effect;
      target: Target | null;
      context: WindowContext;
    }
  /** マスの効果の終わり */
  | { type: 'end_space' }
  | { type: 'end_cook' }
  /** 隠し味が0になった秘伝を定番にする。 */
  | { type: 'settle'; scope: RipeScope }
  | { type: 'exchange'; seat: number; min: number; max: number; given: number; reason: Reason }
  | { type: 'record'; seat: number; card: CardKey }
  | { type: 'keep'; seat: number; min: number; max: number; kept: number }
  | { type: 'peek'; seat: number; cards: DishKey[]; maxToRow: number }
  /** 見た客を山札の上に戻す。ordered は、上に来る順。 */
  | { type: 'put_back'; seat: number; cards: DishKey[]; ordered: DishKey[] }
  | { type: 'effect'; seat: number; space: SpaceKey; effect: Effect }
  | {
      type: 'pick_goods';
      seat: number;
      reason: Reason;
      min: number;
      max: number;
      maxSame: number | null;
      picked: GoodKey[];
    }
  | { type: 'learn'; seat: number; cost: number; optional: boolean }
  | { type: 'become_staple'; card: CardKey; founder: number; dish: DishKey | null }
  | { type: 'shelve'; card: CardKey; founder: number; dish: DishKey | null }
  | { type: 'check_shelf'; trigger: CardKey }
  | { type: 'retire'; card: CardKey }
  | { type: 'enter_secret'; seat: number; card: CardKey }
  | { type: 'cook'; seat: number; made: number }
  | { type: 'cook_one'; seat: number; space: SpaceKey; filter: DishFilter }
  | { type: 'serve'; seat: number }
  | {
      type: 'serve_one';
      seat: number;
      space: SpaceKey | CardKey;
      dish: DishKey | null;
      optional: boolean;
    }
  | { type: 'start_meal' }
  /** halvedFrom は、半分にする前の人数分。あとから定番で減るときの計算に使う(Q-028)。 */
  | { type: 'meal'; seat: number; remaining: number; halvedFrom?: number }
  | { type: 'cleanup' }
  | { type: 'finish_round' };

export type GameState = {
  /** この対局のデータ。対局中は変わらず、写しも作らない。 */
  data: GameData;
  playerCount: PlayerCount;
  /** 擬似乱数の内部状態 */
  rng: [number, number, number, number];
  round: number;
  phase: Phase;
  startPlayer: number;
  piles: Record<MarketKey, number>;
  /** 町の各マスにいる奉公人の持ち主(置いた順) */
  placed: Record<TownSpaceKey, number[]>;
  /** 客列。客カードは注文だけで区別する。 */
  customerRow: DishKey[];
  /** 客の山札。末尾がいちばん上。 */
  customerDeck: DishKey[];
  customerDiscard: DishKey[];
  /** 明日の客 */
  tomorrow: DishKey[];
  /** 客列の客に置いた予約の札 */
  reservations: { order: DishKey; seat: number }[];
  /** 縄張りの札 */
  claims: { space: SpaceKey; seat: number; toll: number }[];
  /** 定番棚(古い順) */
  shelf: StapleOnShelf[];
  shelfSlots: number;
  /** 廃れたカード */
  retired: CardKey[];
  /** 配られなかったカード。誰も知らない。 */
  undealt: CardKey[];
  players: PlayerState[];
  cooking: Cooking | null;
  /** 奉公人を置いてから、そのマスの効果が終わるまでの間か */
  inSpace: boolean;
  /** 隠し味が0になり、定番になるのを待っている秘伝(Q-025) */
  ripe: { card: CardKey; scope: RipeScope }[];
  tasks: Task[];
  pending: Pending | null;
  /** 直前の createGame または applyMove で起きた出来事 */
  events: GameEvent[];
};
