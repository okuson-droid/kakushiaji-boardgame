// カードなしの対局の足跡。段階2の実装との一致を確かめるのに使う。
import type { PlayerCount } from '../../src/data';
import { applyMove, createGame, finalScores, getOptions, isGameOver } from '../../src/game';
import { createRng, randomInt } from '../../src/game/rng';
import { noCards, testData } from './state';

/** FNV-1a(32ビット) */
const hashText = (hash: number, text: string): number => {
  let h = hash;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h;
};

/** 選択肢の並び、出来事、乱数の状態をすべて含むハッシュと、最終得点 */
export const noCardTrace = (players: PlayerCount, seed: number) => {
  const picks = createRng(seed + 500);
  let hash = 2166136261;
  let state = createGame(noCards(players), seed, testData);
  let moves = 0;
  while (!isGameOver(state)) {
    const ids = getOptions(state).map((option) => option.id);
    const step = [ids, state.events, state.rng, state.pending?.player];
    hash = hashText(hash, JSON.stringify(step));
    state = applyMove(state, ids[randomInt(picks, ids.length)] ?? '');
    moves += 1;
  }
  return { players, seed, moves, scores: finalScores(state), hash: hash.toString(16) };
};
