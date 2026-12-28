// 実験の一覧(指示書 sim-00 の4章と、指示書 sim-00b の4章)
import type { PlayerCount } from '../src/data';
import type { Relaxation, Variant } from './variants';

export type AgentSpec =
  | { type: 'random' }
  | { type: 'greedy'; turnOrder?: number }
  /** 評価関数 v2。turnOrder は手番順の重み w、haste は調理を急ぐ重み u(省くと 0.1)、risk は先手を失う見込み r(省くと 0) */
  | { type: 'greedy2'; turnOrder: number; haste?: number; risk?: number };
export type Batch = {
  experiment: string;
  players: PlayerCount;
  agents: AgentSpec[];
  seed: number;
  games: number;
  /** 1席だけエージェントを変える実験での、その席 */
  focus: number | null;
  /** ゲームのシードを固定する(エージェントの乱数だけを局ごとに変える) */
  gameSeed?: number;
  /** データを差し替える試行(S0b-D) */
  variant?: Variant;
  /** 取り合いをゆるめる試行(sim-00c) */
  relax?: Relaxation[];
};

const random: AgentSpec = { type: 'random' };
const greedy: AgentSpec = { type: 'greedy' };
const all = (agent: AgentSpec, players: number) => Array.from({ length: players }, () => agent);

const same = (
  experiment: string,
  agent: AgentSpec,
  players: PlayerCount,
  seed: number,
  games: number,
): Batch[] => [{ experiment, players, agents: all(agent, players), seed, games, focus: null }];
const oneSeat = (
  experiment: string,
  one: AgentSpec,
  others: AgentSpec,
  seed: number,
  games: number,
): Batch[] =>
  [0, 1, 2, 3].map((seat) => ({
    experiment,
    players: 4,
    agents: all(others, 4).map((agent, i) => (i === seat ? one : agent)),
    seed: seed + seat * 1000,
    games,
    focus: seat,
  }));

export const TIMING: Batch[] = [
  ...same('S0-A-random', random, 4, 20261225, 20),
  ...same('S0-A-greedy', greedy, 4, 20261225, 20),
];

export const EXPERIMENTS: Batch[] = [
  ...same('S0-B-4', random, 4, 20361225, 1000),
  ...same('S0-B-3', random, 3, 20461225, 1000),
  ...same('S0-C-4', greedy, 4, 20561225, 1000),
  ...same('S0-C-3', greedy, 3, 20661225, 1000),
  ...oneSeat('S0-D', greedy, random, 20761225, 250),
  ...same('S0-E0', { type: 'greedy', turnOrder: 0 }, 4, 20861225, 1000),
  ...oneSeat(
    'S0-E1',
    { type: 'greedy', turnOrder: 6 },
    { type: 'greedy', turnOrder: 0 },
    20961225,
    250,
  ),
];

const v2 = (turnOrder: number, haste?: number): AgentSpec =>
  haste === undefined ? { type: 'greedy2', turnOrder } : { type: 'greedy2', turnOrder, haste };
const variant = (name: Variant): Batch[] =>
  same(`S0b-${name}`, v2(0), 4, 21061225, 1000).map((batch) => ({ ...batch, variant: name }));

export const TIMING_00B: Batch[] = same('S0b-A', v2(10), 4, 21061225, 20);

export const EXPERIMENTS_00B: Batch[] = [
  ...same('S0b-B-0', v2(0), 4, 21061225, 1000),
  ...same('S0b-B-2.5', v2(2.5), 4, 21161225, 1000),
  ...same('S0b-B-5', v2(5), 4, 21261225, 1000),
  ...same('S0b-B-7.5', v2(7.5), 4, 21361225, 1000),
  ...same('S0b-B-10', v2(10), 4, 21461225, 1000),
  ...same('S0b-B-15', v2(15), 4, 21561225, 1000),
  // 名前は「他の3席の w」「変えた席の w」の順
  ...oneSeat('S0b-C-2.5-0', v2(0), v2(2.5), 21661225, 250),
  ...oneSeat('S0b-C-2.5-5', v2(5), v2(2.5), 21761225, 250),
  ...oneSeat('S0b-C-5-2.5', v2(2.5), v2(5), 21861225, 250),
  ...oneSeat('S0b-C-5-10', v2(10), v2(5), 21961225, 250),
  ...oneSeat('S0b-C-10-5', v2(5), v2(10), 22061225, 250),
  ...oneSeat('S0b-C-10-20', v2(20), v2(10), 22161225, 250),
  ...variant('D1'),
  ...variant('D2'),
  ...variant('D3'),
  ...same('S0b-E-0', v2(0), 3, 22261225, 1000),
  ...same('S0b-E-5', v2(5), 3, 22361225, 1000),
  ...same('S0b-E-10', v2(10), 3, 22461225, 1000),
  ...oneSeat('S0b-F-0.2', v2(10, 0.2), v2(10), 22561225, 250),
  ...oneSeat('S0b-F-0.3', v2(10, 0.3), v2(10), 22661225, 250),
];

/** 基準の実験との差を出す組(S0b-C・S0b-F は1席と全席の平均、S0b-D は同じシードの対局ごと) */
export const COMPARISONS_00B: { experiment: string; base: string; paired: boolean }[] = [
  ...['2.5-0', '2.5-5', '5-2.5', '5-10', '10-5', '10-20'].map((name) => ({
    experiment: `S0b-C-${name}`,
    base: `S0b-B-${name.split('-')[0]}`,
    paired: false,
  })),
  ...['D1', 'D2', 'D3'].map((name) => ({
    experiment: `S0b-${name}`,
    base: 'S0b-B-0',
    paired: true,
  })),
  ...['0.2', '0.3'].map((name) => ({
    experiment: `S0b-F-${name}`,
    base: 'S0b-B-10',
    paired: false,
  })),
];

/**
 * v1 と v2 の比較。1席だけを入れ替え、同じシードの「全席が元のまま」の対局と、同じ席の得点を比べる。
 * 名前は「他の3席」「入れ替えた席」の順。self は入れ替えない対局(基準)である。
 */
const swap = (name: string, one: AgentSpec, others: AgentSpec, seed: number, games = 250) =>
  oneSeat(`V-${name}`, one, others, seed, games);

/** 試遊 trial2 と同じ山札と手番順(シード101)で、同点の選び方だけを変えて打つ。 */
const trial2 = (name: string, one: AgentSpec) =>
  oneSeat(`VT-${name}`, one, greedy, 23061225, 50).map((b) => ({ ...b, gameSeed: 101 }));

export const TIMING_V: Batch[] = swap('A', v2(5), greedy, 22761225, 5);

export const EXPERIMENTS_V: Batch[] = [
  ...swap('v1-self', greedy, greedy, 22761225),
  ...swap('v1-w2.5', v2(2.5), greedy, 22761225),
  ...swap('v1-w5', v2(5), greedy, 22761225),
  ...swap('v1-w10', v2(10), greedy, 22761225),
  ...swap('w5-self', v2(5), v2(5), 22861225),
  ...swap('w5-v1', greedy, v2(5), 22861225),
  ...swap('w10-self', v2(10), v2(10), 22961225),
  ...swap('w10-v1', greedy, v2(10), 22961225),
  ...trial2('v1-self', greedy),
  ...trial2('v1-w2.5', v2(2.5)),
  ...trial2('v1-w5', v2(5)),
  ...trial2('v1-w10', v2(10)),
];

export const COMPARISONS_V = EXPERIMENTS_V.flatMap(({ experiment, focus }) => {
  const [group, others, one] = experiment.split('-');
  return focus === 0 && one !== 'self' ? [{ experiment, base: `${group}-${others}-self` }] : [];
});

/** 先手を守る打ち方(sim-00c)。名前は w と r。全実験で同じシードを使う。 */
const guard = (name: string): AgentSpec => {
  const [, w, r] = /^w([\d.]+)r([\d.]+)$/.exec(name) ?? [];
  return { type: 'greedy2', turnOrder: Number(w), risk: Number(r) };
};
const guarding = (others: string, ones: string[]) =>
  ['self', ...ones].flatMap((one) =>
    oneSeat(
      `G-${others}-${one}`,
      guard(one === 'self' ? others : one),
      guard(others),
      23161225,
      250,
    ),
  );

/** 取り合いをゆるめる試行(sim-00c)。「すべて」と、そこから1つだけ元に戻したものを含む。 */
const ALL_RELAXED: Relaxation[] = ['build', 'broker', 'market', 'customers', 'extra'];
const RELAXED: { name: string; relax: Relaxation[] }[] = [
  { name: 'base', relax: [] },
  ...(['build', 'broker', 'market', 'customers'] as const).map((r) => ({ name: r, relax: [r] })),
  { name: 'all', relax: ALL_RELAXED },
];
const LEAVE_ONE_OUT = (['build', 'broker', 'market', 'customers'] as const).map((r) => ({
  name: `all_but_${r}`,
  relax: ALL_RELAXED.filter((x) => x !== r),
}));
const relaxed = (turnOrder: number, games: number, list: typeof RELAXED): Batch[] =>
  list.flatMap(({ name, relax }) =>
    same(`X${turnOrder}-${name}`, v2(turnOrder), 4, 23261225, games).map((b) => ({ ...b, relax })),
  );

export const TIMING_00C: Batch[] = [
  ...same('S0c-A', guard('w5r1'), 4, 23161225, 10),
  ...relaxed(0, 10, RELAXED.slice(-1)),
];

export const EXPERIMENTS_00C: Batch[] = [
  ...guarding('w5r0', ['w5r0.5', 'w5r1', 'w10r1']),
  ...guarding('w5r0.5', []),
  ...guarding('w5r1', ['w5r0', 'w2.5r1', 'w10r1']),
  ...guarding('w10r0', []),
  ...guarding('w10r0.5', []),
  ...guarding('w10r1', ['w10r0', 'w5r1']),
  ...relaxed(0, 500, [...RELAXED, ...LEAVE_ONE_OUT]),
  ...relaxed(5, 1000, RELAXED),
];

export const COMPARISONS_00C = [...new Set(EXPERIMENTS_00C.map((b) => b.experiment))].flatMap(
  (experiment) => {
    const [group, others, one] = experiment.split('-');
    const base = group === 'G' ? `G-${others}-self` : `${group}-base`;
    return experiment === base ? [] : [{ experiment, base, swap: one !== undefined }];
  },
);
