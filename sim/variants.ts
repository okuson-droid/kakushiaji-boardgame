// 原因を分けるための、データの差し替え(指示書 sim-00b の S0b-D)。ルールの変更ではない。
import { DEFAULT_DATA, type GameData, type SpaceKey } from '../src/data';

/** D1: 大工・左官・口入れ屋を「何人でも」。D2: 客を毎ラウンド2枚増やす。D3: 両方。 */
export type Variant = 'D1' | 'D2' | 'D3';

const EXTRA_CUSTOMERS = 2;
export const BUILDERS = ['carpenter', 'plasterer', 'agency'] as const satisfies SpaceKey[];

export const variantData = (variant: Variant | undefined): GameData => {
  const data = structuredClone(DEFAULT_DATA);
  if (variant === 'D1' || variant === 'D3') {
    for (const key of BUILDERS) data.spaces[key].capacity = 'any';
  }
  if (variant === 'D2' || variant === 'D3') {
    for (const table of Object.values(data.rules.byPlayers)) {
      table.customersPerRound = table.customersPerRound.map((n) => n + EXTRA_CUSTOMERS);
    }
  }
  return data;
};
