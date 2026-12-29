// 席ごとに見せてよい情報(rules.md v0.2 14章)
import type { CardKey, Timing } from '../data';
import type { GameState, OptionKind, Pending, PlayerState, WindowContext } from './types';

export type PlayerView = Omit<PlayerState, 'hand' | 'rejected'> & {
  handCount: number;
  /** 自分の席だけ。他の席は null。 */
  hand: CardKey[] | null;
  rejected: CardKey[] | null;
};

/** 進行中の処理のうち、局面からは読み取れないもの */
export type Progress =
  | { type: 'cook'; seat: number; made: number }
  | { type: 'serve'; seat: number }
  | { type: 'meal'; seat: number; remaining: number }
  | { type: 'window'; seat: number; timing: Timing; context: WindowContext };

export type GameView = Omit<
  GameState,
  'rng' | 'customerDeck' | 'undealt' | 'players' | 'tasks' | 'pending'
> & {
  /** 見ている席。-1 は公開情報だけ。 */
  viewer: number;
  customerDeckCount: number;
  undealtCount: number;
  players: PlayerView[];
  progress: Progress | null;
  /** 他の席の、手札や見た客が分かる選択待ちでは、選択肢を空にする。 */
  pending: Pending | null;
};

/** 選択肢から、手札か、見た客が分かる選択待ち */
const REVEALS_SECRET: readonly OptionKind[] = ['remove_card', 'learn', 'peek', 'top'];

const progressOf = (state: GameState): Progress | null => {
  const task = state.tasks[0];
  switch (task?.type) {
    case 'cook':
      return { type: 'cook', seat: task.seat, made: task.made };
    case 'serve':
      return { type: 'serve', seat: task.seat };
    case 'meal':
      return { type: 'meal', seat: task.seat, remaining: task.remaining };
    case 'window':
      return {
        type: 'window',
        seat: task.seats[0] ?? 0,
        timing: task.timing,
        context: task.context,
      };
    default:
      return null;
  }
};

/** その席に見せてよい情報だけを返す。返り値は state と中身を共有するので、書き換えない。 */
export const viewFor = (state: GameState, seat: number): GameView => {
  const { rng: _rng, customerDeck, undealt, players, tasks: _tasks, pending, ...open } = state;
  const hidden = pending && pending.player !== seat && REVEALS_SECRET.includes(pending.kind);
  return {
    ...open,
    viewer: seat,
    customerDeckCount: customerDeck.length,
    undealtCount: undealt.length,
    players: players.map((player, i) => ({
      ...player,
      handCount: player.hand.length,
      hand: i === seat ? player.hand : null,
      rejected: i === seat ? player.rejected : null,
      knownDeck: i === seat ? player.knownDeck : [],
    })),
    progress: progressOf(state),
    pending: hidden ? { ...pending, options: [] } : pending,
    events: state.events.filter((e) => e.visibleTo === 'all' || e.visibleTo === seat),
  };
};
