// 手の列からの再現と、取り消し
import type { GameData } from '../data';
import { applyMove } from './engine';
import { createGame } from './setup';
import type { GameConfig, GameEvent, GameState } from './types';

/** シードと選択肢 ID の列から局面を再現する。 */
export const replay = (
  config: GameConfig,
  seed: number,
  moves: readonly string[],
  data?: GameData,
): GameState =>
  moves.reduce((state, move) => applyMove(state, move), createGame(config, seed, data));

const isRevealing = (e: GameEvent): boolean =>
  e.type === 'turn_started' ||
  e.type === 'phase_started' ||
  e.type === 'customers_peeked' ||
  (e.type === 'customer_held' && e.from === 'deck');

/**
 * before から1手で after になったとき、そこがチェックポイントか。
 * 乱数の消費、非公開情報の公開、選択権の移動、手番とフェイズの変化で真になる。
 * 山札から客をめくったとき(引き札、常連の顔)も、非公開情報の公開に当たる。
 */
export const isCheckpoint = (before: GameState, after: GameState): boolean =>
  after.pending === null ||
  after.pending.player !== before.pending?.player ||
  after.rng.some((n, i) => n !== before.rng[i]) ||
  after.events.some(isRevealing);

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
