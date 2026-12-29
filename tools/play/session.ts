// 対局の記録と進行。入出力(ファイル、待ち)は cli.mjs が受け持つ。
import { DATA_VERSION } from '../../src/data';
import {
  applyMove,
  createGame,
  getOptions,
  isCheckpoint,
  isGameOver,
  undoLast,
  viewFor,
  type GameConfig,
  type GameEvent,
  type GameState,
} from '../../src/game';
import { randomAgent, standardAgent } from '../../sim/agents';
import { createRandom } from '../../sim/rng';

/** claude と human はコマンドで打つ席、greedy と random は自動で打つ席 */
export const SEAT_KINDS = ['claude', 'human', 'greedy', 'random'] as const;
export type SeatKind = (typeof SEAT_KINDS)[number];

export type ReplayRecord = {
  config: GameConfig;
  seed: number;
  moves: string[];
  dataVersion: string;
};
export type PlayRecord = ReplayRecord & { seats: SeatKind[] };

/** 記録を再生した結果。log は出来事を含む局面の列から、席ごとに見せてよい分を取り出す。 */
export type Session = { state: GameState; steps: { by: number | null; state: GameState }[] };

export const newRecord = (seats: SeatKind[], seed: number, withCards: boolean): PlayRecord => {
  const players = seats.length;
  if (players !== 3 && players !== 4) throw new Error(`人数は3か4にしてください: ${players}`);
  const config: GameConfig = withCards
    ? { players }
    : { players, fixed: { staples: [], hands: seats.map(() => []) } };
  return playBots({ config, seed, moves: [], dataVersion: DATA_VERSION, seats });
};

export const open = (record: PlayRecord): Session => {
  if (record.dataVersion !== DATA_VERSION) {
    throw new Error(
      `この対局は別の版のデータで作られています(${record.dataVersion}、いまは ${DATA_VERSION})`,
    );
  }
  let state = createGame(record.config, record.seed);
  const steps: Session['steps'] = [{ by: null, state }];
  for (const move of record.moves) {
    const by = state.pending?.player ?? null;
    state = applyMove(state, move);
    steps.push({ by, state });
  }
  return { state, steps };
};

/** 自動の席の番が続く間、打ち進める。 */
export const playBots = (record: PlayRecord): PlayRecord => {
  let { state } = open(record);
  const moves = [...record.moves];
  while (!isGameOver(state)) {
    const seat = state.pending?.player ?? 0;
    const kind = record.seats[seat];
    if (kind !== 'greedy' && kind !== 'random') break;
    // 途中から再開しても同じ手になるように、乱数を手数から作る。
    const random = createRandom(record.seed * 8 + seat + 1 + moves.length * 7919);
    const move = (kind === 'greedy' ? standardAgent : randomAgent)(state, random);
    moves.push(move);
    state = applyMove(state, move);
  }
  return { ...record, moves };
};

export type MoveResult = { record: PlayRecord; played: number; error: string | null };

const whyNot = (state: GameState, seat: number, move: string): string | null => {
  if (isGameOver(state)) return '対局は終わっています';
  if (state.pending?.player !== seat) return `いまは席${state.pending?.player}の番です`;
  if (!getOptions(state).some((o) => o.id === move)) return `選べない手です: ${move}`;
  return null;
};

const DONE_KINDS = ['good', 'cook', 'serve', 'meal', 'use', 'give', 'keep'];

/** 「終える」の手が、選べるものがなくなって自動で済んでいるか。済んでいれば読み飛ばす。 */
const alreadyDone = (state: GameState, seat: number, move: string): boolean => {
  const [kind, answer] = move.split(':');
  if (answer !== 'done' || !DONE_KINDS.includes(kind ?? '')) return false;
  return state.pending?.player !== seat || state.pending.kind !== kind;
};

/** 手を順に打つ。打てない手に来たら、そこで止まる。それより前の手は打たれている。 */
export const play = (record: PlayRecord, seat: number, wanted: string[]): MoveResult => {
  let { state } = open(record);
  const moves = [...record.moves];
  let error: string | null = null;
  let played = 0;
  for (const move of wanted) {
    if (played > 0 && alreadyDone(state, seat, move)) continue;
    error = whyNot(state, seat, move);
    if (error !== null) break;
    state = applyMove(state, move);
    moves.push(move);
    played += 1;
  }
  const next = { ...record, moves };
  return { record: played > 0 ? playBots(next) : record, played, error };
};

export type Preview = {
  events: GameEvent[];
  /** 続きがあるときの局面。チェックポイントで止まったときは null。 */
  state: GameState | null;
  played: number;
  error: string | null;
};

/** 打たずに確かめる。乱数の消費や他の席への移動の手前で止め、その先の出来事は見せない。 */
export const preview = (record: PlayRecord, seat: number, wanted: string[]): Preview => {
  let { state } = open(record);
  const events: GameEvent[] = [];
  let played = 0;
  for (const [index, move] of wanted.entries()) {
    if (played > 0 && alreadyDone(state, seat, move)) continue;
    const error = whyNot(state, seat, move);
    if (error !== null) return { events, state, played, error };
    const next = applyMove(state, move);
    const seen = viewFor(next, seat).events;
    played += 1;
    if (isCheckpoint(state, next)) {
      const end = seen.findIndex((e) => e.type === 'turn_started' || e.type === 'phase_started');
      events.push(...(end < 0 ? seen : seen.slice(0, end)));
      const rest = wanted.slice(index + 1).filter((m) => !alreadyDone(next, seat, m)).length;
      const stopped = rest > 0 ? `手番が終わるので、残りの${rest}手は確かめられません` : null;
      return { events, state: null, played, error: stopped };
    }
    events.push(...seen);
    state = next;
  }
  return { events, state, played, error: null };
};

export const undo = (record: PlayRecord, seat: number): PlayRecord => {
  const { state } = open(record);
  const moves = undoLast(record.config, record.seed, record.moves);
  if (state.pending?.player !== seat || moves === null) {
    throw new Error('取り消せる手がありません(手番が移った後や、客をめくった後は戻せません)');
  }
  return { ...record, moves };
};
