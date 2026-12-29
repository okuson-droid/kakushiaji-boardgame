import { expect, it } from 'vitest';
import { noCardTrace } from './helpers/no-card-trace';
import stage2 from './fixtures/no-card-traces.json';

// 指示書03 5章。写しは、段階2の実装(コミット b48585b)で同じ関数を動かして作った。
it.runIf(import.meta.env.MODE !== 'live')(
  'カードなしの対局は、選択肢・出来事・乱数・得点が段階2と同じになる',
  () => {
    for (const trace of stage2) {
      expect(noCardTrace(trace.players === 3 ? 3 : 4, trace.seed)).toEqual(trace);
    }
  },
);
