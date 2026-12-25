// エージェント(指示書 sim-00 の3章)
import { applyMove, getOptions, viewFor, type GameState } from '../src/game';
import { WEIGHTS_V2, evaluate, type Version, type Weights } from './evaluate';
import type { Random } from './rng';

/** 選択待ちへの回答(選択肢 ID)を返す。 */
export type Agent = (state: GameState, random: Random) => string;

const EPSILON = 1e-9;

export const randomAgent: Agent = (state, random) => {
  const options = getOptions(state);
  const option = options[random(options.length)];
  if (!option) throw new Error('合法手がない');
  return option.id;
};

/** 自分の選択が続いているか。手番かフェイズが変わったら止まる。 */
const continues = (state: GameState, seat: number): boolean =>
  state.pending?.player === seat &&
  !state.events.some((e) => e.type === 'turn_started' || e.type === 'phase_started');

/** 手番の終わりまで、1つ先の評価値が最大の候補を選び続けたときの評価値。同点は先の候補。 */
const finishTurn = (start: GameState, seat: number, weights: Weights, version: Version): number => {
  let state = start;
  let value = evaluate(viewFor(state, seat), seat, weights, version);
  while (continues(state, seat)) {
    let best: GameState | null = null;
    let bestValue = -Infinity;
    for (const option of getOptions(state)) {
      const next = applyMove(state, option.id);
      const nextValue = evaluate(viewFor(next, seat), seat, weights, version);
      if (nextValue > bestValue + EPSILON) [best, bestValue] = [next, nextValue];
    }
    if (!best) break;
    [state, value] = [best, bestValue];
  }
  return value;
};

/** 貪欲(手番完了つき) */
export const greedyAgent =
  (weights: Weights, version: Version = 1): Agent =>
  (state, random) => {
    const seat = state.pending?.player;
    if (seat === undefined) throw new Error('選択待ちがない');
    let bestValue = -Infinity;
    let best: string[] = [];
    for (const { id } of getOptions(state)) {
      const value = finishTurn(applyMove(state, id), seat, weights, version);
      if (value > bestValue + EPSILON) [bestValue, best] = [value, [id]];
      else if (value > bestValue - EPSILON) best.push(id);
    }
    const choice = best[random(best.length)];
    if (choice === undefined) throw new Error('合法手がない');
    return choice;
  };

/** 標準の貪欲エージェント: 評価関数 v2、手番順の重み w=5(decisions.md の I-009) */
export const STANDARD_TURN_ORDER = 5;
export const standardAgent: Agent = greedyAgent(
  { ...WEIGHTS_V2, turnOrder: STANDARD_TURN_ORDER },
  2,
);
