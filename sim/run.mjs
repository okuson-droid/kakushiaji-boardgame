// シミュレーションを動かす: npm run sim -- [sim-00|sim-00b|sim-00c|sim-01|v1-v2] [timing|<実験の名前の先頭>...] [--out <JSON>] [--keep <フォルダ>]
//
// TypeScript のコードを1つのファイルにまとめてから、CPU の数だけの Worker で分担する。
// 1局ごとにシードが決まっているので、分担の仕方で結果は変わらない。
// --keep を付けると、終わった実験の記録をフォルダに残し、次に動かしたときはそれを使う。
// エージェントかデータを変えたら、新しいフォルダを使う。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const root = fileURLToPath(new URL('..', import.meta.url));
const outDir = `${root}node_modules/.cache/sim`;
const bundle = `${outDir}/sim.mjs`;

if (!isMainThread) {
  const { playGame } = await import(workerData.bundle);
  parentPort.on('message', ({ batch, from, to }) => {
    const started = performance.now();
    const records = [];
    for (let i = from; i < to; i += 1) records.push(playGame(batch, i));
    parentPort.postMessage({ records, ms: performance.now() - started });
  });
  parentPort.postMessage({ records: [], ms: 0 });
} else {
  const { build } = await import('vite');
  await build({
    root,
    configFile: false,
    logLevel: 'error',
    build: {
      ssr: 'sim/index.ts',
      outDir,
      emptyOutDir: true,
      rollupOptions: { output: { entryFileNames: 'sim.mjs' } },
    },
  });
  const { SUITES } = await import(bundle);

  const args = process.argv.slice(2);
  const outAt = args.indexOf('--out');
  const out = outAt >= 0 ? args.splice(outAt, 2)[1] : null;
  const keepAt = args.indexOf('--keep');
  const keep = keepAt >= 0 ? args.splice(keepAt, 2)[1] : null;
  if (keep) mkdirSync(keep, { recursive: true });
  const keptFile = (name) => `${keep}/${name}.json`;
  // 組を省くと sim-00
  const suite = SUITES[args[0] in SUITES ? args.shift() : 'sim-00'];
  const timing = args[0] === 'timing';
  const batches = timing
    ? suite.timing
    : suite.experiments.filter(
        (b) => args.length === 0 || args.some((a) => b.experiment.startsWith(a)),
      );
  if (batches.length === 0) throw new Error(`実験がない: ${args.join(' ')}`);

  const CHUNK = 5;
  const waiting = batches.filter((b) => !keep || !existsSync(keptFile(b.experiment)));
  const jobs = waiting.flatMap((batch) =>
    Array.from({ length: Math.ceil(batch.games / CHUNK) }, (_, i) => ({
      batch,
      from: i * CHUNK,
      to: Math.min(batch.games, (i + 1) * CHUNK),
    })),
  );
  const byExperiment = new Map();
  const cpuMs = new Map();
  const left = new Map();
  for (const { batch } of jobs) left.set(batch.experiment, (left.get(batch.experiment) ?? 0) + 1);
  for (const { experiment } of batches) {
    if (waiting.some((b) => b.experiment === experiment)) continue;
    const { records, ms } = JSON.parse(readFileSync(keptFile(experiment), 'utf8'));
    byExperiment.set(experiment, records);
    cpuMs.set(experiment, ms);
  }
  const started = performance.now();
  // 計時は、ほかの処理と競り合わないように1つの Worker で行う。
  const workers = timing ? 1 : Math.min(availableParallelism(), jobs.length);
  let next = 0;
  await Promise.all(
    Array.from(
      { length: workers },
      () =>
        new Promise((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), { workerData: { bundle } });
          let current = null;
          worker.on('error', reject);
          worker.on('message', ({ records, ms }) => {
            if (current) {
              const name = current.batch.experiment;
              byExperiment.set(name, [...(byExperiment.get(name) ?? []), ...records]);
              cpuMs.set(name, (cpuMs.get(name) ?? 0) + ms);
              left.set(name, left.get(name) - 1);
              if (keep && left.get(name) === 0) {
                const kept = { records: byExperiment.get(name), ms: cpuMs.get(name) };
                writeFileSync(keptFile(name), JSON.stringify(kept));
              }
            }
            current = jobs[next] ?? null;
            next += 1;
            if (current) worker.postMessage(current);
            else void worker.terminate().then(resolve);
          });
        }),
    ),
  );

  const seconds = Math.round((performance.now() - started) / 100) / 10;
  const experiments = {};
  const recordsOf = new Map();
  for (const name of new Set(batches.map((b) => b.experiment))) {
    const records = byExperiment.get(name).sort((a, b) => a.seed - b.seed);
    recordsOf.set(name, records);
    experiments[name] = suite.summarize(records);
    const { games, anomalies, score, choices } = experiments[name];
    const perGame = Math.round(cpuMs.get(name) / games);
    console.log(
      `${name}: ${games}局 異常${anomalies.length} 得点${score.mean} 選択数${choices.mean} ${perGame}ミリ秒/局`,
    );
  }
  console.log(`経過 ${seconds} 秒(Worker ${workers})`);
  if (out) {
    mkdirSync(new URL('.', new URL(out, `file://${process.cwd()}/`)), { recursive: true });
    const result = suite.result(batches, experiments, recordsOf);
    writeFileSync(out, `${JSON.stringify(result, null, 1)}\n`);
  }
}
