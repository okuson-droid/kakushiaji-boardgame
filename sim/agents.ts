// エージェント(指示書 sim-00 の3章)
import { applyMove, getOptions, viewFor, type GameState, type Option } from '../src/game';
import { WEIGHTS_V2, evaluate, type Version, type Weights } from './evaluate';
import { WEIGHTS_V3, evaluateV3, useBonus, type WeightsV3 } from './evaluate-v3';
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

/** 打ち方の決まり。score: 局面の採点、bonus: 選ぶこと自体の値、allows: 選んでよい手 */
type Policy = {
  score: (state: GameState, seat: number) => number;
  bonus?: (option: Option) => number;
  allows?: (state: GameState, option: Option) => boolean;
};

const candidates = (state: GameState, { allows }: Policy): Option[] => {
  const options = getOptions(state);
  if (!allows) return options;
  const allowed = options.filter((option) => allows(state, option));
  return allowed.length > 0 ? allowed : options;
};

/**
 * 手番の終わりまで進めた値の覚え書き。選ぶ順番だけが違う手は同じ局面に着くので、計算をくり返さない。
 * 値は局面だけで決まるので、覚え書きの有無で打つ手は変わらない。
 */
type Memo = Map<string, number>;
const MEMO_LIMIT = 3000;

const keyOf = ({ data: _data, events, tasks, ...rest }: GameState): string => {
  // 選んだ品物の順番は、このあとの手に影響しない。
  const [first, ...later] = tasks;
  const now = first?.type === 'pick_goods' ? { ...first, picked: [...first.picked].sort() } : first;
  // 出来事のうち、採点に使うものだけを含める。
  return JSON.stringify([rest, now, later, events.some((e) => e.type === 'round_started')]);
};

/** 手番の終わりまで、1つ先の評価値が最大の候補を選び続けたときの評価値。同点は先の候補。 */
const finishTurn = (start: GameState, seat: number, policy: Policy, memo: Memo): number => {
  const { score, bonus } = policy;
  if (!continues(start, seat)) return score(start, seat);
  const passed: { key: string; gained: number }[] = [];
  let state = start;
  let value = 0;
  let gained = 0;
  while (continues(state, seat)) {
    const key = keyOf(state);
    const known = memo.get(key);
    if (known !== undefined) {
      value = known;
      break;
    }
    passed.push({ key, gained });
    let best: GameState | null = null;
    let bestValue = -Infinity;
    let bestBonus = 0;
    for (const option of candidates(state, policy)) {
      const next = applyMove(state, option.id);
      const extra = bonus?.(option) ?? 0;
      const nextValue = score(next, seat) + extra;
      if (nextValue > bestValue + EPSILON) [best, bestValue, bestBonus] = [next, nextValue, extra];
    }
    if (!best) throw new Error('合法手がない');
    [state, value] = [best, bestValue - bestBonus];
    gained += bestBonus;
  }
  for (const { key, gained: before } of passed) memo.set(key, value + (gained - before));
  return value + gained;
};

const greedyBy = (policy: Policy): Agent => {
  const memo: Memo = new Map();
  return (state, random) => {
    const seat = state.pending?.player;
    if (seat === undefined) throw new Error('選択待ちがない');
    if (memo.size > MEMO_LIMIT) memo.clear();
    let bestValue = -Infinity;
    let best: string[] = [];
    for (const option of candidates(state, policy)) {
      const { id } = option;
      const value =
        finishTurn(applyMove(state, id), seat, policy, memo) + (policy.bonus?.(option) ?? 0);
      if (value > bestValue + EPSILON) [bestValue, best] = [value, [id]];
      else if (value > bestValue - EPSILON) best.push(id);
    }
    const choice = best[random(best.length)];
    if (choice === undefined) throw new Error('合法手がない');
    return choice;
  };
};

/** 貪欲(手番完了つき) */
export const greedyAgent = (weights: Weights, version: Version = 1): Agent =>
  greedyBy({ score: (state, seat) => evaluate(viewFor(state, seat), seat, weights, version) });

/** 名物の出し方を縛る試行(指示書 sim-01 の S1-F) */
export type LearnRule = 'no_specialty' | 'specialty_first' | 'specialty_late';
/** specialty_late で、名物を出さない最後のラウンド */
export const LATE_AFTER_ROUND = 4;

const followsRule = (rule: LearnRule, state: GameState, option: Option): boolean => {
  if (option.kind !== 'learn' || option.card === null) return true;
  const asSpecialty = option.as === 'specialty';
  if (rule === 'no_specialty') return !asSpecialty;
  if (rule === 'specialty_late') return !asSpecialty || state.round > LATE_AFTER_ROUND;
  const played = state.players[state.pending?.player ?? -1]?.specialtiesPlayed ?? 0;
  return asSpecialty || played >= state.data.rules.maxSpecialties;
};

/** 評価関数 v3 の貪欲(指示書 sim-01) */
export const cardAgent = (weights: Partial<WeightsV3> = {}, rule?: LearnRule): Agent => {
  const w = { ...WEIGHTS_V3, ...weights };
  return greedyBy({
    score: (state, seat) => evaluateV3(viewFor(state, seat), seat, w),
    bonus: useBonus,
    ...(rule ? { allows: (state, option) => followsRule(rule, state, option) } : {}),
  });
};

/** 標準の貪欲エージェント: 評価関数 v2、手番順の重み w=5(decisions.md の I-009) */
export const STANDARD_TURN_ORDER = 5;
export const standardAgent: Agent = greedyAgent(
  { ...WEIGHTS_V2, turnOrder: STANDARD_TURN_ORDER },
  2,
);
