// 選べない理由の文。表示専用で、判定には使わない(判定は options.ts が正である)。
import type { SpaceKey } from '../data';
import { amountOf, playerAt } from './helpers';
import { canPlace } from './options';
import type { GameState } from './types';

/** そのマスに置けない理由。置けるときは null。 */
export const explainSpace = (state: GameState, seat: number, space: SpaceKey): string | null => {
  if (canPlace(state, seat, space)) return null;
  const def = state.data.spaces[space];
  const player = playerAt(state, seat);
  if (state.round < def.opensAtRound) return `第${def.opensAtRound}ラウンドから開きます`;
  if (space === 'kitchen') return 'このラウンドは、もう置いています';
  if (def.capacity === 'one' && state.placed[space].length > 0) {
    return `席${state.placed[space].join('・')}の奉公人がいます`;
  }
  const hired = player.workers + player.joining;
  for (const block of def.blocks) {
    switch (block.type) {
      case 'cannot_pay_cost': {
        const coins = def.cost.reduce(
          (sum, cost) => sum + (cost.type === 'coins' ? amountOf(state.data, cost.amount) : 0),
          0,
        );
        if (player.coins < coins) return `金が足りません(必要 ${coins})`;
        break;
      }
      case 'seats_and_stoves_full':
        if (
          player.seats >= state.data.rules.maxSeats &&
          player.stoves >= state.data.rules.maxStoves
        ) {
          return '席もかまども上限です';
        }
        break;
      case 'hired_at_max':
        if (hired >= state.data.rules.maxWorkers) return '雇える人数の上限です';
        break;
      case 'hired_at_least_seats':
        if (hired >= player.seats) return `席が足りません(雇った人数 ${hired}、席 ${player.seats})`;
        break;
      case 'hand_empty':
        if (player.hand.length === 0) return '手札がありません';
        break;
      case 'no_cookable_dish':
        return '材料を払える料理がありません';
    }
  }
  return '置けません';
};
