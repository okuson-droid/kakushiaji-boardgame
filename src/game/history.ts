// 手の列からの再現と、取り消し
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
): GameState =>
  moves.reduce((state, move) => applyMove(state, move), createGame(config, seed, data));

/**
 * before から1手で after になったとき、そこがチェックポイントか。
 * 乱数の消費、非公開情報の公開、選択権の移動、手番とフェイズの変化で真になる。
 * 段階2では、非公開情報の公開は、必ず選択権の移動か乱数の消費を伴う。
 */
export const isCheckpoint = (before: GameState, after: GameState): boolean =>
  after.pending === null ||
  after.pending.player !== before.pending?.player ||
  after.rng.some((n, i) => n !== before.rng[i]) ||
  after.events.some((e) => e.type === 'turn_started' || e.type === 'phase_started');

/** 最後の1手を除いた手の列。チェックポイントを越えるとき、または手がないときは null。 */
export const undoLast = (
  config: GameConfig,
  seed: number,
  moves: readonly string[],
  data?: GameData,
): string[] | null => {
  const last = moves.at(-1);
  if (last === undefined) return null;
  const rest = moves.slice(0, -1);
  const before = replay(config, seed, rest, data);
  return isCheckpoint(before, applyMove(before, last)) ? null : rest;
};
