// 得点(rules.md v0.2 12章)
import { DISH_KEYS } from '../data';
import { playerAt } from './helpers';
import type { GameState } from './types';

export type ScoreBreakdown = {
  reputation: number;
  coins: number;
  seats: number;
  stoves: number;
  workers: number;
  regulars: number;
  total: number;
};

/** いまの局面で終わったとした場合の、得点の内訳 */
export const scoreBreakdown = (state: GameState, seat: number): ScoreBreakdown => {
  const player = playerAt(state, seat);
  const { rules } = state.data;
  const counts = DISH_KEYS.map((dish) => player.regulars[dish]).sort((a, b) => b - a);
  const parts = {
    reputation: player.reputation,
    coins: Math.floor(player.coins / rules.scoreCoinsPerPoint),
    seats: (player.seats - rules.startSeats) * rules.scorePerSeat,
    stoves: (player.stoves - rules.startStoves) * rules.scorePerStove,
    workers: (player.workers - rules.startWorkers) * rules.scorePerWorker,
    regulars: (counts[rules.scoreRegularsRank - 1] ?? 0) * rules.scorePerRegular,
  };
  return { ...parts, total: Object.values(parts).reduce((sum, n) => sum + n, 0) };
};

/** 席ごとの得点の合計 */
export const finalScores = (state: GameState): number[] =>
  state.players.map((_, seat) => scoreBreakdown(state, seat).total);

/** 勝者の席。得点、金の順に比べ、どちらも同じなら全員を返す。終局前は空。 */
export const winners = (state: GameState): number[] => {
  if (state.phase !== 'ended') return [];
  const scores = finalScores(state);
  const best = Math.max(...scores);
  const top = state.players.flatMap((_, seat) => (scores[seat] === best ? [seat] : []));
  const mostCoins = Math.max(...top.map((seat) => playerAt(state, seat).coins));
  return top.filter((seat) => playerAt(state, seat).coins === mostCoins);
};
