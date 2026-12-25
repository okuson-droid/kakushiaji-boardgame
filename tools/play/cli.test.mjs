// コマンドを別のプロセスとして動かす検査
import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const games = mkdtempSync(`${tmpdir()}/kakushiaji-`);
afterAll(() => rmSync(games, { recursive: true, force: true }));

const cli = (...args) =>
  new Promise((resolve) => {
    execFile(
      process.execPath,
      [fileURLToPath(new URL('./cli.mjs', import.meta.url)), ...args],
      { env: { ...process.env, KAKUSHIAJI_GAMES: games } },
      (error, stdout) => resolve({ code: error?.code ?? 0, text: stdout }),
    );
  });
const moves = (game) => JSON.parse(readFileSync(`${games}/${game}.json`, 'utf8')).moves;
const turnOf = async (game) => {
  const { text } = await cli('show', '--game', game, '--seat', '-1');
  return Number(/いまは席(\d)の番/.exec(text)[1]);
};

describe('cli', { timeout: 60_000 }, () => {
  it('作る・見る・打つ・取り消す・待つ', async () => {
    const created = await cli(
      'new',
      '--game',
      'a',
      '--seats',
      'claude,claude,human',
      '--seed',
      '4',
    );
    expect(created).toMatchObject({ code: 0 });
    expect(created.text).not.toContain('987654');
    expect((await cli('new', '--game', 'a')).code).toBe(1);

    const seat = await turnOf('a');
    const at = ['--game', 'a', '--seat', String(seat)];
    expect((await cli('show', ...at)).text).toContain('あなたの番です');

    expect((await cli('move', ...at, '--dry-run', 'place:dishwash')).text).toContain('金+2');
    expect((await cli('move', ...at, 'place:nowhere')).code).toBe(1);
    expect(moves('a')).toEqual([]);

    await cli('move', ...at, 'place:peddler');
    expect(moves('a')).toEqual(['place:peddler']);
    expect((await cli('undo', ...at)).code).toBe(0);
    expect(moves('a')).toEqual([]);

    // 番が来るまで待っている席が、他の席の手で起きる。時間切れでも終わる。
    const next = ['--game', 'a', '--seat', String((seat + 1) % 3)];
    expect((await cli('wait', ...next, '--timeout', '0')).text).toContain('まだ番が来ていません');
    const waiting = cli('wait', ...next, '--timeout', '30');
    await cli('move', ...at, 'place:dishwash');
    expect((await waiting).text).toContain('あなたの番です');
  });

  it('同時に打っても、記録に入るのは1つだけで、錠や一時ファイルが残らない', async () => {
    await cli('new', '--game', 'b', '--seats', 'claude,claude,claude,claude');
    const seat = String(await turnOf('b'));
    const results = await Promise.all(
      Array.from({ length: 4 }, () => cli('move', '--game', 'b', '--seat', seat, 'place:dishwash')),
    );
    expect(results.filter((r) => r.code === 0)).toHaveLength(1);
    expect(moves('b')).toEqual(['place:dishwash']);
    expect(readdirSync(games).filter((f) => !f.endsWith('.json'))).toEqual([]);
  });

  it('自動の席は手で打てない。誤った指定は理由を返す', async () => {
    await cli('new', '--game', 'c', '--seats', 'claude,greedy,random');
    expect((await cli('move', '--game', 'c', '--seat', '1', 'place:dishwash')).code).toBe(1);
    for (const args of [
      ['show', '--game', 'c'],
      ['show', '--game', 'c', '--seat', '3'],
      ['show', '--game', 'none', '--seat', '0'],
      ['show', '--game', '../c', '--seat', '0'],
      ['new', '--game', 'd', '--seats', 'claude,robot,claude'],
      ['jump'],
    ]) {
      const { code, text } = await cli(...args);
      expect(code).toBe(1);
      expect(text).toContain('エラー');
    }
    expect((await cli('--help')).text).toContain('使い方');
    expect((await cli('list')).text).toContain('c: claude,greedy,random');
  });
});
