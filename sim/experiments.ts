// 実験の一覧(指示書 sim-00 の4章)
import type { PlayerCount } from '../src/data';

export type AgentSpec = { type: 'random' } | { type: 'greedy'; turnOrder?: number };
export type Batch = {
  experiment: string;
  players: PlayerCount;
  agents: AgentSpec[];
  seed: number;
  games: number;
  /** 1席だけエージェントを変える実験での、その席 */
  focus: number | null;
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
