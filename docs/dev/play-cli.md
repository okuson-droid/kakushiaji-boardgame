# 対話プレイ用のコマンド

`tools/play/` に置く。人・Claude・自動の打ち手が、同じ対局に席を分けて参加できる。使い方は `npm run -s play -- --help` で出る。

## 1. 席の種類

- `claude`: Claude のサブエージェントが、コマンドで打つ。
- `human`: 人が打つ。仕組みは `claude` と同じで、呼び分けのために名前を分けてある。
- `greedy`: 標準の貪欲エージェント(`sim/agents.ts` の `standardAgent`。評価関数 v2、w=5)が自動で打つ。試遊 trial1・trial2 の `greedy` は v1 だった。
- `random`: 合法手から無作為に、自動で打つ。

自動の席は、直前の `new` か `move` のプロセスが続けて打つ。

## 2. Claude を対局に参加させる

1. `npm run -s play -- new --game G --seats claude,claude,greedy,human` で対局を作る。
2. `claude` の席ごとに、サブエージェント `kakushiaji-player`(`.claude/agents/`)を同時に起動し、対局の名前と席の番号だけを渡す。1体に複数の席を持たせない。
3. `human` の席は、人が自分で打つか、Claude Code に手を伝えて打ってもらう。代わりに打つ側は、その席の番号でだけ局面を見る。
4. 終わったら、所見を `docs/playtest/` に残す。

エージェントの定義は、セッションの開始時に読み込まれる。使えないときは、汎用のサブエージェントに `docs/playtest/player-guide.md` を読ませればよい。

## 3. モジュール

- `cli.mjs`: 引数、ファイル、待ち合わせ。TypeScript のコードは、vite で読み込む。
- `session.ts`: 記録、手を打つ、下見、取り消し、自動の席。
- `render.ts`: 局面・履歴・早見表の文。局面は `viewFor` を通して読む。

`src/game/` の `labels.ts`(選択肢の文)、`explain.ts`(置けない理由)、`history.ts` の `isCheckpoint` と `undoLast` を使う。どれも画面と共用する。

## 4. 記録

`.play/<対局の名前>.json` に置く(Git には入れない)。環境変数 `KAKUSHIAJI_GAMES` で場所を変えられる。形は、`config`・`seed`・`moves`・`dataVersion`(`ReplayRecord`)に、席の種類 `seats` を足したものである。

- 局面は毎回、記録から再生する。どのコマンドも記録の続きから始まるので、再開のためのコマンドはない。
- 書き換えの間は `<名前>.json.lock` で他のプロセスを待たせ、別の名前で書いてから置き換える。
- データの版が違う記録は開かない。
- 記録にはシードが入っているので、読めば山札の並びまで分かる。技術的には防いでいない。打ち手には、読まない約束を説明に書いてある。

## 5. 下見

`move --dry-run` は、記録を変えない。乱数の消費、選択権の移動、手番とフェイズの変化の手前で止まり、その先の出来事を見せない。`--or` で複数の案を並べられる。

## 6. 余分な「終える」

`good:done`・`cook:done`・`serve:done`・`meal:done`・`use:done`・`give:done`・`keep:done` は、選べるものがなくなると自動で済む。続けて打つ手の途中で、すでに済んでいる `done` に来たら、記録せずに読み飛ばす。最初の手が `done` のときは、読み飛ばさずに理由を返す。

## 7. いまの制限

- `new` は、既定でカードなしの対局を作る。`--cards` でカードを配る。
- `greedy` の席は、カードの価値を点に数えない(評価関数 v2)。覚えることはほとんどなく、使うのは、その手番のうちに得になるときだけである。
