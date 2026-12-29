// 選べない理由の文。表示専用で、判定には使わない(判定は place.ts が正である)。
import type { SpaceKey } from '../data';
import { playerAt } from './helpers';
import { checkPlace } from './place';
import { effectiveSeats } from './town';
import type { GameState } from './types';

/** そのマスに置けない理由。置けるときは null。 */
export const explainSpace = (state: GameState, seat: number, space: SpaceKey): string | null => {
  const check = checkPlace(state, seat, space);
  if (check.ok) return null;
  const player = playerAt(state, seat);
  switch (check.reason) {
    case 'closed':
      return `第${state.data.spaces[space].opensAtRound}ラウンドから開きます`;
    case 'used':
      return 'このラウンドは、もう置いています';
    case 'occupied':
      return `席${space === 'kitchen' ? seat : state.placed[space].join('・')}の奉公人がいます`;
    case 'coins':
      return `金が足りません(必要 ${check.coins})`;
    case 'full':
      return '席もかまども上限です';
    case 'max':
      return '雇える人数の上限です';
    case 'seats':
      return `席が足りません(雇った人数 ${player.workers + player.joining}、席 ${effectiveSeats(state, player, 'hire')})`;
    case 'hand':
      return '手札がありません';
    case 'dish':
      return '材料を払える料理がありません';
  }
};
