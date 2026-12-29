// 小さな局面を組む補助
import {
  DEFAULT_DATA,
  type CardKey,
  type DishKey,
  type GameData,
  type GoodKey,
  type PlayerCount,
} from '../../src/data';
import { applyMove, createGame, getOptions, type GameState } from '../../src/game';
import { advance } from '../../src/game/engine';
import fixture from '../fixtures/data/game-data.json';

/** 単体テストで使うデータ。npm test では写し、npm run test:live ではいまのデータ。 */
export const testData: GameData =
  import.meta.env.MODE === 'live' ? DEFAULT_DATA : (fixture as unknown as GameData);

export const noCards = (players: PlayerCount) => ({
  players,
  fixed: { startPlayer: 0, staples: [], hands: Array.from({ length: players }, () => []) },
});

/** カードなしの第1ラウンド、席0の最初の手番に edit を加え、選択肢を作り直した局面 */
export const turnState = (
  edit: (state: GameState) => void = () => {},
  players: PlayerCount = 4,
): GameState => {
  const state = structuredClone(createGame(noCards(players), 1, testData));
  edit(state);
  return advance(state);
};

/** 次のタスクを tasks に置き換えた局面。advance で最初の選択待ちか終局まで進む。 */
export const taskState = (
  tasks: GameState['tasks'],
  edit: (state: GameState) => void = () => {},
  players: PlayerCount = 4,
): GameState =>
  turnState((state) => {
    state.tasks = tasks;
    edit(state);
    state.events = [];
  }, players);

export const ids = (state: GameState): string[] => getOptions(state).map((option) => option.id);

export const play = (state: GameState, ...moves: string[]): GameState =>
  moves.reduce((s, move) => applyMove(s, move), state);

export const p = (state: GameState, seat: number) => {
  const player = state.players[seat];
  if (!player) throw new Error(`席がない: ${seat}`);
  return player;
};

/** 場に秘伝を置く。 */
export const secret = (
  s: GameState,
  seat: number,
  card: CardKey,
  flavor = 2,
  dish: DishKey | null = null,
): void => void p(s, seat).secrets.push({ card, flavor, dish });

export const specialty = (s: GameState, seat: number, card: CardKey): void =>
  void p(s, seat).specialties.push({ card, dish: null });

export const staple = (
  s: GameState,
  card: CardKey,
  founder: number | null = null,
  dish: DishKey | null = null,
): void => void s.shelf.push({ card, founder, dish });

export const flavorOf = (s: GameState, seat: number, card: CardKey): number | undefined =>
  p(s, seat).secrets.find((x) => x.card === card)?.flavor;

export const shelfOf = (s: GameState): CardKey[] => s.shelf.map((x) => x.card);

type Edit = (state: GameState) => void;

/** 席0の手番開始から始める。 */
export const turnStart = (edit: Edit): GameState =>
  turnState((s) => {
    s.tasks.unshift({ type: 'window', timing: 'turn_start', seats: [0], context: {}, done: [] });
    edit(s);
  });

/** 次のラウンドの開始フェイズから始める。 */
export const roundStart = (edit: Edit): GameState => taskState([{ type: 'start_round' }], edit);

/** 節季フェイズ、片付けフェイズから始める。片付けのあとは次のラウンドに進む。 */
export const mealStart = (edit: Edit): GameState => taskState([{ type: 'start_meal' }], edit);
export const cleanupStart = (edit: Edit): GameState => taskState([{ type: 'cleanup' }], edit);

/** 席0が厨房に置いて調理を始めた局面 */
export const kitchen = (edit: Edit): GameState => play(turnState(edit), 'place:kitchen');

/** 品物をすべて置き換える。書かないものは0にする。 */
export const goods = (s: GameState, seat: number, have: Partial<Record<GoodKey, number>>): void => {
  p(s, seat).goods = { rice: 0, bean: 0, flour: 0, greens: 0, fish: 0, wood: 0, ...have };
};
