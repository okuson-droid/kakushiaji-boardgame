// いまのデータの写しを取り直す: npm run fixtures
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, ws: false },
  logLevel: 'error',
});
const { DEFAULT_DATA, DATA_VERSION } = await server.ssrLoadModule('/src/data/index.ts');
writeFileSync(
  new URL('./game-data.json', import.meta.url),
  `${JSON.stringify(DEFAULT_DATA, null, 2)}\n`,
);
console.log(`写しを更新した: DATA_VERSION ${DATA_VERSION}`);
await server.close();
