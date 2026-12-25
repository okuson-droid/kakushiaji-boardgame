// 対局をコマンドで打つ: npm run -s play -- <コマンド>
// 約束事は docs/dev/play-cli.md、打ち手への説明は docs/playtest/player-guide.md にある。
import { randomInt } from 'node:crypto';
import * as fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const HELP = `使い方: npm run -s play -- <コマンド> [--game 名前] [--seat 番号]

  new --seats claude,claude,greedy,human   対局を作る(3〜4席。claude・human・greedy・random)
      [--game 名前] [--seed 整数] [--cards]
  show  --seat N [--full]                  局面と選択肢
  move  --seat N <ID>... [--then-wait]     手を打つ(続けて複数打てる)
        [--dry-run [--or <ID>...]]         打たずに確かめる(--or で別の案を並べる)
  wait  --seat N [--timeout 秒]            自分の番まで待つ(既定100秒)
  undo  --seat N                           直前の1手を取り消す(手番の中だけ)
  log   --seat N [--last 行数]             出来事の履歴
  score                                    得点(対局中は、いま終わった場合)
  ref   [rules|spaces|dishes|カードの名前] 早見表
  list                                     対局の一覧

--game を省くと main になる。--seat -1 は観戦(公開情報だけ)。`;

const FLAGS = ['full', 'then-wait', 'dry-run', 'cards', 'help'];
const VALUES = ['game', 'seat', 'seats', 'seed', 'timeout', 'last'];

/** --or で区切った手の列と、オプションに分ける。 */
const parse = (argv) => {
  const options = {};
  const plans = [[]];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const name = arg.startsWith('--') ? arg.slice(2) : null;
    if (name === null) plans.at(-1).push(arg);
    else if (name === 'or') plans.push([]);
    else if (FLAGS.includes(name)) options[name] = true;
    else if (VALUES.includes(name) && argv[i + 1] !== undefined) options[name] = argv[(i += 1)];
    else throw new Error(`分からない指定です: ${arg}`);
  }
  return { options, plans };
};

const dir = process.env.KAKUSHIAJI_GAMES ?? fileURLToPath(new URL('../../.play/', import.meta.url));
const pathOf = (game) => {
  if (!/^[\w-]+$/.test(game)) throw new Error('対局の名前は、英数字と - と _ だけにしてください');
  return `${dir.replace(/\/?$/, '/')}${game}.json`;
};
const read = (game) => {
  if (!fs.existsSync(pathOf(game))) throw new Error(`対局がありません: ${game}`);
  return JSON.parse(fs.readFileSync(pathOf(game), 'utf8'));
};
/** 読む側が書きかけを見ないように、別の名前で書いてから置き換える。 */
const write = (game, record) => {
  const temporary = `${pathOf(game)}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, `${JSON.stringify(record)}\n`);
  fs.renameSync(temporary, pathOf(game));
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 読んで書き換える間、他のプロセスを待たせる。落ちたプロセスの錠は10秒で外す。 */
const update = async (game, change) => {
  const lock = `${pathOf(game)}.lock`;
  for (;;) {
    try {
      fs.mkdirSync(lock);
      break;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      const age =
        Date.now() - (fs.statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > 10_000) fs.rmSync(lock, { recursive: true, force: true });
      else await sleep(50);
    }
  }
  try {
    const before = read(game);
    const after = change(before);
    if (after.moves.length !== before.moves.length) write(game, after);
    return after;
  } finally {
    fs.rmSync(lock, { recursive: true, force: true });
  }
};

const waitFor = async (t, game, seat, seconds) => {
  const deadline = Date.now() + seconds * 1000;
  let seen = -1;
  for (;;) {
    const { mtimeMs } = fs.statSync(pathOf(game));
    if (mtimeMs !== seen) {
      seen = mtimeMs;
      const session = t.open(read(game));
      if (t.isGameOver(session.state) || session.state.pending?.player === seat) {
        return t.showText(session, seat, false);
      }
    }
    if (Date.now() >= deadline) return 'まだ番が来ていません。もう一度 wait を実行してください';
    await sleep(300);
  }
};

const run = async (t, command, { options, plans }) => {
  const game = options.game ?? 'main';
  const seatOf = () => {
    const seat = Number(options.seat);
    const count = read(game).seats.length;
    if (options.seat === undefined || !Number.isInteger(seat) || seat < -1 || seat >= count) {
      throw new Error(`--seat に席の番号(0〜${count - 1})を指定してください`);
    }
    return seat;
  };
  /** 打てるのは、コマンドで打つ席だけ */
  const playerSeat = () => {
    const seat = seatOf();
    if (!['claude', 'human'].includes(read(game).seats[seat])) {
      throw new Error(`席${seat}は自動で打つ席か、観戦です`);
    }
    return seat;
  };
  const timeout = Number(options.timeout ?? 100);
  if (!(timeout >= 0)) throw new Error('--timeout は秒数で指定してください');

  switch (command) {
    case 'new': {
      const seats = (options.seats ?? 'claude,claude,claude,claude').split(',');
      const wrong = seats.find((kind) => !t.SEAT_KINDS.includes(kind));
      if (wrong !== undefined) throw new Error(`席の種類にありません: ${wrong}`);
      if (fs.existsSync(pathOf(game))) throw new Error(`同じ名前の対局があります: ${game}`);
      const seed = options.seed === undefined ? randomInt(2 ** 40) : Number(options.seed);
      const record = t.newRecord(seats, seed, options.cards === true);
      fs.mkdirSync(dir, { recursive: true });
      write(game, record);
      const cards = options.cards ? 'カードあり(効果は未実装)' : 'カードなし';
      return `対局「${game}」を作りました。${cards}。${seats.map((kind, i) => `席${i}=${kind}`).join(' ')}`;
    }
    case 'show':
      return t.showText(t.open(read(game)), seatOf(), options.full === true);
    case 'move': {
      const seat = playerSeat();
      if (plans.some((plan) => plan.length === 0))
        throw new Error('打つ手の ID を指定してください');
      if (options['dry-run']) {
        const record = read(game);
        const { state } = t.open(record);
        return plans
          .map(
            (plan) => `[${plan.join(' ')}]\n${t.previewText(state, t.preview(record, seat, plan))}`,
          )
          .join('\n');
      }
      if (plans.length > 1) throw new Error('--or は --dry-run と一緒に使ってください');
      let result;
      await update(game, (record) => (result = t.play(record, seat, plans[0])).record);
      const done = `${result.played}手を打ちました`;
      if (result.error) throw new Error(`${done}。次の手で止まりました: ${result.error}`);
      if (options['then-wait']) return `${done}\n${await waitFor(t, game, seat, timeout)}`;
      return `${done}\n${t.showText(t.open(read(game)), seat, false)}`;
    }
    case 'wait':
      return waitFor(t, game, seatOf(), timeout);
    case 'undo': {
      const seat = playerSeat();
      const record = await update(game, (r) => t.undo(r, seat));
      return `1手を取り消しました\n${t.showText(t.open(record), seat, false)}`;
    }
    case 'log':
      return t.logText(t.open(read(game)), seatOf(), options.last ? Number(options.last) : null);
    case 'score':
      return t.scoreText(t.open(read(game)).state);
    case 'ref': {
      const players = fs.existsSync(pathOf(game)) ? read(game).seats.length : 4;
      return t.refText(t.DEFAULT_DATA, plans[0][0] ?? '', players);
    }
    case 'list': {
      const files = fs.existsSync(dir)
        ? fs.readdirSync(dir).filter((f) => f.endsWith('.json'))
        : [];
      const lines = files.map((file) => {
        const name = file.slice(0, -5);
        const { state } = t.open(read(name));
        const status = t.isGameOver(state)
          ? '終局'
          : `第${state.round}ラウンド 席${state.pending?.player}の番`;
        return `${name}: ${read(name).seats.join(',')} ${status}`;
      });
      return lines.join('\n') || '対局はありません';
    }
    default:
      throw new Error(`分からないコマンドです: ${command}`);
  }
};

const [command, ...argv] = process.argv.slice(2);
let server;
try {
  const parsed = parse(argv);
  if (command === undefined || command === '--help' || command === 'help' || parsed.options.help) {
    console.log(HELP);
  } else {
    server = await createServer({
      root: fileURLToPath(new URL('../..', import.meta.url)),
      configFile: false,
      logLevel: 'error',
      server: { middlewareMode: true, ws: false, watch: null },
      optimizeDeps: { noDiscovery: true },
    });
    const tools = await server.ssrLoadModule('/tools/play/index.ts');
    console.log(await run(tools, command, parsed));
  }
} catch (error) {
  console.log(`エラー: ${error.message}`);
  process.exitCode = 1;
} finally {
  await server?.close();
}
