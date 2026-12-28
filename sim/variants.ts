// 原因を分けるための、データの差し替え(指示書 sim-00b の S0b-D と、sim-00c)。ルールの変更ではない。
import { DEFAULT_DATA, MARKET_KEYS, type GameData, type SpaceKey } from '../src/data';

/** D1: 大工・左官・口入れ屋を「何人でも」。D2: 客を毎ラウンド2枚増やす。D3: 両方。 */
export type Variant = 'D1' | 'D2' | 'D3';

const EXTRA_CUSTOMERS = 2;
export const BUILDERS = ['carpenter', 'plasterer', 'agency'] as const satisfies SpaceKey[];

/**
 * 取り合いのゆるめ方(sim-00c)。
 * - build: 大工・左官・口入れ屋を「何人でも」
 * - broker: 仲買・大市を「何人でも」
 * - market: 6つの市場を閉じる。「何人でも」にしても、最初の人が溜まりをすべて取るためである。
 * - customers: 客列に加える枚数を3倍にする
 * - extra: 仕出し・祭りを「何人でも」
 */
export type Relaxation = 'build' | 'broker' | 'market' | 'customers' | 'extra';
const CUSTOMER_FACTOR = 3;
const OPENED = {
  build: BUILDERS,
  broker: ['broker', 'big_market'],
  extra: ['catering', 'festival'],
} as const satisfies Partial<Record<Relaxation, readonly SpaceKey[]>>;

const changeCustomers = (data: GameData, change: (n: number) => number): void => {
  for (const table of Object.values(data.rules.byPlayers)) {
    table.customersPerRound = table.customersPerRound.map(change);
  }
};

export const variantData = (
  variant: Variant | undefined,
  relax: readonly Relaxation[] = [],
): GameData => {
  const data = structuredClone(DEFAULT_DATA);
  if (variant === 'D1' || variant === 'D3') {
    for (const key of BUILDERS) data.spaces[key].capacity = 'any';
  }
  if (variant === 'D2' || variant === 'D3') changeCustomers(data, (n) => n + EXTRA_CUSTOMERS);
  for (const kind of relax) {
    if (kind === 'customers') changeCustomers(data, (n) => n * CUSTOMER_FACTOR);
    else if (kind === 'market') {
      for (const key of MARKET_KEYS) data.spaces[key].opensAtRound = data.rules.rounds + 1;
    } else for (const key of OPENED[kind]) data.spaces[key].capacity = 'any';
  }
  return data;
};
