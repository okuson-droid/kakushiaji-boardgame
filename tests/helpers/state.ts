// 小さな局面を組む補助
import { DEFAULT_DATA, type GameData, type PlayerCount } from '../../src/data';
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
