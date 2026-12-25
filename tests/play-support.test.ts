import { describe, expect, it } from 'vitest';
import { SPACE_KEYS, type CardKey } from '../src/data';
import {
  createGame,
  explainSpace,
  getOptions,
  isCheckpoint,
  isGameOver,
  labelOf,
  replay,
  undoLast,
  applyMove,
} from '../src/game';
import { createRng, randomInt } from '../src/game/rng';
import { logText, previewText, showText } from '../tools/play/render';
import { greedyAgent } from '../sim/agents';
import { WEIGHTS_V2 } from '../sim/evaluate';
import { createRandom } from '../sim/rng';
import {
  newRecord,
  open,
  play as playMoves,
  preview,
  undo,
  type SeatKind,
} from '../tools/play/session';
import { ids, noCards, p, play, testData, turnState } from './helpers/state';

describe('取り消し(src/game/history.ts)', () => {
  const config = noCards(4);
  const undoOf = (...moves: string[]) => undoLast(config, 1, moves, testData);

  it('手番の中の1手だけを取り消せる。手番が移ったら戻せない', () => {
    expect(undoOf()).toBeNull();
    expect(undoOf('place:peddler')).toEqual([]);
    expect(undoOf('place:peddler', 'good:rice')).toEqual(['place:peddler']);
    expect(undoOf('place:peddler', 'good:rice', 'good:done')).toBeNull();
    expect(undoOf('place:dishwash')).toBeNull();
  });

  it('同じ席の番が続いても、手番が変われば戻せない', () => {
    const before = turnState((s) => {
      for (const seat of [1, 2, 3]) p(s, seat).unplaced = 0;
    });
    const after = play(before, 'place:dishwash');
    expect(after.pending?.player).toBe(0);
    expect(isCheckpoint(before, after)).toBe(true);
  });
});

describe('文(src/game/labels.ts・explain.ts)', () => {
  it('乱択の対局で、すべての選択肢に重複しない文があり、置けないマスだけに理由がある', () => {
    const rng = createRng(1);
    for (let seed = 0; seed < 20; seed += 1) {
      let state = createGame({ players: seed % 2 ? 3 : 4 }, seed, testData);
      while (!isGameOver(state)) {
        const options = getOptions(state);
        const labels = options.map((option) => labelOf(state, option));
        expect(labels.every((label) => label.length > 0)).toBe(true);
        expect(new Set(labels).size).toBe(labels.length);
        if (state.pending?.kind === 'place') {
          const placeable = new Set(options.flatMap((o) => (o.kind === 'place' ? [o.space] : [])));
          for (const space of SPACE_KEYS) {
            const reason = explainSpace(state, state.pending.player, space);
            expect(reason === null).toBe(placeable.has(space));
            expect(reason).not.toBe('置けません');
          }
        }
        state = applyMove(state, options[randomInt(rng, options.length)]?.id ?? '');
      }
    }
  });
});

describe('コマンドの出力', () => {
  // rules v0.2 14章
  it('他の席の非公開のカードが、局面・履歴・下見に出ない', () => {
    const rng = createRng(2);
    for (const seats of [
      ['claude', 'claude', 'human', 'claude'],
      ['claude', 'human', 'claude'],
    ] as const) {
      let record = newRecord([...seats], 11 + seats.length, true);
      for (let step = 0; !isGameOver(open(record).state); step += 1) {
        const session = open(record);
        const { state } = session;
        const by = state.pending?.player ?? 0;
        const options = getOptions(state);
        const move = options[randomInt(rng, options.length)]?.id ?? '';
        if (step % 3 === 0 || step < 15) {
          for (let seat = -1; seat < seats.length; seat += 1) {
            const own = seat === by ? previewText(state, preview(record, seat, [move])) : '';
            // 下見では、自分のカードを場に出した先が見えてよい。他の席のカードは見えない。
            const text = [showText(session, seat, true), logText(session, seat, null), own].join();
            const hidden: CardKey[] = [
              ...state.undealt,
              ...state.players.flatMap((x, i) => (i === seat ? [] : [...x.hand, ...x.rejected])),
            ];
            for (const card of hidden) expect(text).not.toContain(testData.cards[card].name);
          }
        }
        record = playMoves(record, by, [move]).record;
      }
    }
  });
});

describe('記録と進行(tools/play/session.ts)', () => {
  const start = () => newRecord(['claude', 'claude', 'claude'], 3, false);
  const first = () => {
    const record = start();
    return { record, seat: open(record).state.pending?.player ?? 0 };
  };

  it('打てない手で止まり、理由を返す。それより前の手は打たれている', () => {
    const { record, seat } = first();
    const wrongSeat = playMoves(record, (seat + 1) % 3, ['place:dishwash']);
    expect(wrongSeat).toMatchObject({ played: 0, error: `いまは席${seat}の番です` });
    expect(wrongSeat.record).toBe(record);
    const partly = playMoves(record, seat, ['place:peddler', 'good:rice', 'good:gold']);
    expect(partly).toMatchObject({ played: 2, error: '選べない手です: good:gold' });
    expect(partly.record.moves).toEqual(['place:peddler', 'good:rice']);
  });

  it('自動で済んだ「終える」は読み飛ばす。1手目とほかの手は読み飛ばさない', () => {
    const { record, seat } = first();
    const goods = ['good:rice', 'good:rice', 'good:rice'];
    const done = playMoves(record, seat, ['place:peddler', ...goods, 'good:done']);
    expect(done).toMatchObject({ played: 4, error: null });
    expect(done.record.moves).toEqual(['place:peddler', ...goods]);
    expect(preview(record, seat, ['place:peddler', ...goods, 'good:done']).error).toBeNull();
    expect(playMoves(record, seat, ['good:done']).error).not.toBeNull();
    const more = playMoves(record, seat, ['place:dishwash', 'serve:done', 'place:peddler']);
    expect(more).toMatchObject({ played: 1, error: `いまは席${(seat + 1) % 3}の番です` });
  });

  it('下見は記録を変えず、手番の終わりで止まる', () => {
    const { record, seat } = first();
    const copy = structuredClone(record);
    const inside = preview(record, seat, ['place:peddler', 'good:rice']);
    expect(inside.state).not.toBeNull();
    const ended = preview(record, seat, ['place:dishwash', 'place:peddler']);
    expect(ended).toMatchObject({ state: null, played: 1 });
    expect(ended.events.some((e) => e.type === 'turn_started')).toBe(false);
    expect(record).toEqual(copy);
  });

  it('ラウンド最後の下見で、次に並ぶ客を見せない', () => {
    let record = start();
    for (let i = 0; i < 5; i += 1) {
      const seat = open(record).state.pending?.player ?? 0;
      record = playMoves(record, seat, ['place:dishwash']).record;
    }
    const seat = open(record).state.pending?.player ?? 0;
    const { events, state } = preview(record, seat, ['place:dishwash']);
    expect(state).toBeNull();
    expect(events.map((e) => e.type)).toEqual(['worker_placed', 'coins_changed']);
  });

  it('取り消しは、自分の手番の中だけでできる', () => {
    const { record, seat } = first();
    const moved = playMoves(record, seat, ['place:peddler']).record;
    expect(undo(moved, seat).moves).toEqual([]);
    expect(() => undo(moved, (seat + 1) % 3)).toThrow();
    expect(() => undo(record, seat)).toThrow();
  });

  it('自動の席は続けて打たれ、記録は再生と一致する', () => {
    let record = newRecord(['greedy', 'claude', 'random', 'human'], 8, false);
    const rng = createRng(3);
    for (;;) {
      const { state } = open(record);
      if (isGameOver(state)) break;
      expect([1, 3]).toContain(state.pending?.player);
      const options = ids(state);
      const move = options[randomInt(rng, options.length)] ?? '';
      record = playMoves(record, state.pending?.player ?? 0, [move]).record;
    }
    expect(replay(record.config, record.seed, record.moves)).toEqual(open(record).state);
  });

  it('greedy の席は、標準の貪欲エージェント(v2、w=5)の手を打つ', () => {
    const { state } = open(newRecord(['claude', 'claude', 'claude'], 3, false));
    const seat = state.pending?.player ?? 0;
    const seats = (['claude', 'claude', 'claude'] as SeatKind[]).map((kind, i) =>
      i === seat ? 'greedy' : kind,
    );
    const record = newRecord(seats, 3, false);
    const random = createRandom(3 * 8 + seat + 1);
    const agent = greedyAgent({ ...WEIGHTS_V2, turnOrder: 5 }, 2);
    expect(record.moves[0]).toBe(agent(state, random));
  });

  it('別の版のデータの記録は開かない', () => {
    expect(() => open({ ...start(), dataVersion: 'x' })).toThrow('別の版');
  });
});
