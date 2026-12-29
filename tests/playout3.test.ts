import { expect, it } from 'vitest';
import { allUses, checkPlayout, type Seen } from './helpers/playout';

// rules v0.2 2章〜15章(性質テスト)
it('3人の乱択のプレイアウト300局で、性質が保たれる', { timeout: 120_000 }, () => {
  const seen: Seen = new Set();
  for (let seed = 0; seed < 300; seed += 1) checkPlayout(3, seed, seen);
  // 44枚の秘伝・名物・定番が、どれも1回以上使われる。
  expect([...seen].sort()).toEqual(allUses);
});
