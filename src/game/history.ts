// 手の列からの再現
import type { GameData } from '../data';
import { applyMove } from './engine';
import { createGame } from './setup';
import type { GameConfig, GameState } from './types';

/** シードと選択肢 ID の列から局面を再現する。 */
export const replay = (
  config: GameConfig,
  seed: number,
  moves: readonly string[],
  data?: GameData,
): GameState => moves.reduce(applyMove, createGame(config, seed, data));
