// シード付きの擬似乱数(sfc32)。内部の状態は GameState に持つ。

type RngState = [number, number, number, number];

const next = (state: RngState): number => {
  const [a, b, c, d] = state;
  const t = (((a + b) | 0) + d) | 0;
  state[0] = b ^ (b >>> 9);
  state[1] = (c + (c << 3)) | 0;
  state[2] = (((c << 21) | (c >>> 11)) + t) | 0;
  state[3] = (d + 1) | 0;
  return t >>> 0;
};

/** seed は安全な整数の範囲で、すべての桁を使う。 */
export const createRng = (seed: number): RngState => {
  if (!Number.isSafeInteger(seed)) throw new Error(`シードは整数で指定する: ${seed}`);
  const state: RngState = [seed | 0, Math.floor(seed / 2 ** 32) | 0, 0x9e3779b9 | 0, 1];
  // 近いシードどうしの出力が似ないように、最初の出力を捨てる。
  for (let i = 0; i < 16; i += 1) next(state);
  return state;
};

/** 0 以上 bound 未満の整数。偏りを避けるため、端数にあたる値は引き直す。 */
export const randomInt = (state: RngState, bound: number): number => {
  const limit = 2 ** 32 - (2 ** 32 % bound);
  let value = next(state);
  while (value >= limit) value = next(state);
  return value % bound;
};

/** 配列をその場で混ぜる(Fisher–Yates)。乱数を「長さ − 1」回使う。 */
export const shuffle = <T>(state: RngState, items: T[]): T[] => {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = randomInt(state, i + 1);
    [items[i], items[j]] = [items[j] as T, items[i] as T];
  }
  return items;
};
