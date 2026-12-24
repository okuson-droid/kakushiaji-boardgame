// エージェント用の擬似乱数(mulberry32)。ゲームの乱数とは別に持つ。

export type Random = (bound: number) => number;

/** 0 以上 bound 未満の整数を返す関数を作る。シードは32ビットを超えてもよい。 */
export const createRandom = (seed: number): Random => {
  let a = (seed ^ Math.imul(Math.floor(seed / 2 ** 32), 0x9e3779b1)) | 0;
  return (bound) => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * bound);
  };
};
