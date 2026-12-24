import { it } from 'vitest';
import { checkPlayout } from './helpers/playout';

// rules v0.2 2章〜14章(性質テスト)
it('4人の乱択のプレイアウト200局で、性質が保たれる', { timeout: 60_000 }, () => {
  for (let seed = 0; seed < 200; seed += 1) checkPlayout(4, seed);
});
