import { expect, it } from 'vitest';
import type { CardKey } from '../src/data';
import { applyMove, getOptions, isGameOver } from '../src/game';
import { createRng, randomInt } from '../src/game/rng';
import { logText, previewText, showText } from '../tools/play/render';
import { newRecord, open, preview } from '../tools/play/session';
import { testData } from './helpers/state';

/** カードの名前と同じ字を含む、盤面の言葉 */
const TERMS = /予約の札|予約した客|縄張りの札/g;

// rules v0.2 14章
it('他の席の非公開のカードが、局面・履歴・下見に出ない', { timeout: 60_000 }, () => {
  const rng = createRng(2);
  for (const seats of [
    ['claude', 'claude', 'human', 'claude'],
    ['claude', 'human', 'claude'],
  ] as const) {
    let record = newRecord([...seats], 11 + seats.length, true);
    const session = open(record);
    for (let step = 0; !isGameOver(session.state); step += 1) {
      const { state } = session;
      const by = state.pending?.player ?? 0;
      const options = getOptions(state);
      const move = options[randomInt(rng, options.length)]?.id ?? '';
      if (step % 3 === 0 || step < 15) {
        for (let seat = -1; seat < seats.length; seat += 1) {
          const own = seat === by ? previewText(state, preview(record, seat, [move])) : '';
          // 下見では、自分のカードを場に出した先が見えてよい。他の席のカードは見えない。
          const text = [showText(session, seat, true), logText(session, seat, null), own]
            .join()
            .replace(TERMS, '');
          const hidden: CardKey[] = [
            ...state.undealt,
            ...state.players.flatMap((x, i) => (i === seat ? [] : [...x.hand, ...x.rejected])),
          ];
          for (const card of hidden) expect(text).not.toContain(testData.cards[card].name);
        }
      }
      record = { ...record, moves: [...record.moves, move] };
      session.state = applyMove(state, move);
      session.steps.push({ by, state: session.state });
    }
  }
});
