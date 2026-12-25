// sim/run.mjs から読む入口
import { DATA_VERSION, DEFAULT_DATA } from '../src/data';
import { WEIGHTS, WEIGHTS_V2 } from './evaluate';
import {
  COMPARISONS_00B,
  EXPERIMENTS,
  EXPERIMENTS_00B,
  TIMING,
  TIMING_00B,
  type Batch,
} from './experiments';
import type { GameRecord } from './play';
import { summarize } from './summary';
import { compareFocus, comparePaired, summarizeTurnOrder } from './turn-order';

export { playGame } from './play';

type Suite = {
  timing: Batch[];
  experiments: Batch[];
  summarize: (records: GameRecord[]) => ReturnType<typeof summarize>;
  /** 実験をまたぐ指標を含む、保存する JSON の中身 */
  result: (batches: Batch[], experiments: object, records: Map<string, GameRecord[]>) => object;
};

const seasonEnds = DEFAULT_DATA.rules.seasons.map((s) => s.lastRound);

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
    summarize: (records) => ({
      ...summarize(records),
      turnOrder: summarizeTurnOrder(records, seasonEnds),
    }),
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
};
