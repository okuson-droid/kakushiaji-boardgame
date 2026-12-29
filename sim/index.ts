// sim/run.mjs から読む入口
import { DATA_VERSION, DEFAULT_DATA } from '../src/data';
import { compareField, compareStaple, summarizeCards } from './cards';
import { WEIGHTS, WEIGHTS_V2 } from './evaluate';
import { WEIGHTS_V3 } from './evaluate-v3';
import {
  COMPARISONS_00B,
  COMPARISONS_00C,
  COMPARISONS_V,
  EXPERIMENTS,
  EXPERIMENTS_00B,
  EXPERIMENTS_00C,
  EXPERIMENTS_01,
  EXPERIMENTS_V,
  FIELD_SETUPS,
  STAPLE_SETUPS,
  SWAPS_01,
  TIMING,
  TIMING_00B,
  TIMING_00C,
  TIMING_01,
  TIMING_V,
  type Batch,
} from './experiments';
import type { GameRecord } from './play';
import { summarize } from './summary';
import { compareFocus, comparePaired, compareSwap, summarizeTurnOrder } from './turn-order';

export { playGame } from './play';

type Suite = {
  timing: Batch[];
  experiments: Batch[];
  summarize: (records: GameRecord[]) => ReturnType<typeof summarize>;
  /** 実験をまたぐ指標を含む、保存する JSON の中身 */
  result: (batches: Batch[], experiments: object, records: Map<string, GameRecord[]>) => object;
};

const seasonEnds = DEFAULT_DATA.rules.seasons.map((s) => s.lastRound);

const withTurnOrder = (records: GameRecord[]) => ({
  ...summarize(records),
  turnOrder: summarizeTurnOrder(records, seasonEnds),
});

export const SUITES: Record<string, Suite> = {
  // 出力は sim/reports/sim-00-base.json と同じ形に保つ(v1 を変えていないことの確認に使う)。
  'sim-00': {
    timing: TIMING,
    experiments: EXPERIMENTS,
    summarize,
    result: (batches, experiments) => ({
      dataVersion: DATA_VERSION,
      weights: WEIGHTS,
      batches,
      experiments,
    }),
  },
  'sim-00b': {
    timing: TIMING_00B,
    experiments: EXPERIMENTS_00B,
    summarize: withTurnOrder,
    result: (batches, experiments, records) => ({
      dataVersion: DATA_VERSION,
      weights: WEIGHTS_V2,
      batches,
      experiments,
      comparisons: Object.fromEntries(
        COMPARISONS_00B.flatMap(({ experiment, base, paired }) => {
          const one = records.get(experiment);
          const other = records.get(base);
          if (!one || !other) return [];
          return [[experiment, { base, ...(paired ? comparePaired : compareFocus)(one, other) }]];
        }),
      ),
    }),
  },
  'sim-00c': {
    timing: TIMING_00C,
    experiments: EXPERIMENTS_00C,
    summarize: withTurnOrder,
    result: (batches, experiments, records) => ({
      dataVersion: DATA_VERSION,
      weights: WEIGHTS_V2,
      batches,
      experiments,
      comparisons: Object.fromEntries(
        COMPARISONS_00C.flatMap(({ experiment, base, swap }) => {
          const one = records.get(experiment);
          const other = records.get(base);
          if (!one || !other) return [];
          const compared = swap ? compareSwap(one, other) : comparePaired(one, other);
          return [[experiment, { base, ...compared }]];
        }),
      ),
    }),
  },
  'v1-v2': {
    timing: TIMING_V,
    experiments: EXPERIMENTS_V,
    summarize: withTurnOrder,
    result: (batches, experiments, records) => ({
      dataVersion: DATA_VERSION,
      weights: { v1: WEIGHTS, v2: WEIGHTS_V2 },
      batches,
      experiments,
      comparisons: Object.fromEntries(
        COMPARISONS_V.flatMap(({ experiment, base }) => {
          const one = records.get(experiment);
          const other = records.get(base);
          return one && other ? [[experiment, { base, ...compareSwap(one, other) }]] : [];
        }),
      ),
    }),
  },
  'sim-01': {
    timing: TIMING_01,
    experiments: EXPERIMENTS_01,
    summarize: withTurnOrder,
    result: (batches, experiments, records) => {
      const { rounds } = DEFAULT_DATA.rules;
      const compare = <T>(
        experiment: string,
        base: string,
        f: (a: GameRecord[], b: GameRecord[]) => T,
      ) => {
        const one = records.get(experiment);
        const other = records.get(base);
        return one && other ? [f(one, other)] : [];
      };
      // カードごとの実験は数が多いので、基準との差だけを保存する。
      const perCard = (name: string) => /^S1-[DE]-(?!self$)/.test(name);
      return {
        dataVersion: DATA_VERSION,
        weights: WEIGHTS_V3,
        batches,
        experiments: Object.fromEntries(
          Object.entries(experiments).filter(([name]) => !perCard(name)),
        ),
        anomalies: Object.fromEntries(
          [...records].map(([name, gs]) => [name, gs.filter((g) => g.anomaly !== null).length]),
        ),
        cards: Object.fromEntries(
          [...records]
            .filter(([name]) => !perCard(name))
            .map(([name, gs]) => [name, summarizeCards(gs, seasonEnds, rounds)]),
        ),
        swaps: Object.fromEntries(
          SWAPS_01.flatMap(({ experiment, base }) =>
            compare(experiment, base, (a, b) => [experiment, { base, ...compareSwap(a, b) }]),
          ),
        ),
        field: FIELD_SETUPS.flatMap(({ name }) => compare(name, 'S1-D-self', compareField)),
        staples: STAPLE_SETUPS.flatMap(({ name, setup }) =>
          compare(name, 'S1-E-self', (a, b) => compareStaple(a, b, setup.card)),
        ),
      };
    },
  },
};
