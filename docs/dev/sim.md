# シミュレーション

`sim/` に置く。`src/game/` の公開関数だけを使い、ゲームロジックとデータは変えない。

## 1. 動かし方

実験は、指示書ごとの組(`sim-00`、`sim-00b`、`sim-00c`、`v1-v2`、`sim-01`)に分かれている。組を省くと `sim-00` になる。

- `npm run sim -- sim-00b timing`: 計時。1つの Worker で行う。
- `npm run sim -- sim-00b S0b-C S0b-D1`: 名前の先頭が一致する実験だけを行う。
- `npm run sim -- sim-00b --out sim/reports/sim-00b-turn-order.json`: 組の全実験を行い、結果を JSON に保存する。
- `npm run sim -- sim-01 S1-D --keep <フォルダ>`: 終わった実験の記録をフォルダに残し、次に動かしたときはそれを使う。途中で止まっても続きから行える。エージェントやデータを変えたら、フォルダを空にする。

全実験の時間は、4コアで `sim-00` が約4分、`sim-00b` が約16分、`sim-00c` が約33分、`v1-v2` が約6分、`sim-01` が約2時間50分(S1-E を除く)である。カードありの対局は、1局に約1.5秒かかる。

`sim/run.mjs` が TypeScript のコードを1つのファイル(`node_modules/.cache/sim/`)にまとめ、CPU の数だけの Worker で分担する。1局ごとにシードが決まっているので、分担の仕方や CPU の数で結果は変わらない。

## 2. モジュール

- `experiments.ts`: 実験の一覧(人数、席ごとのエージェント、シード、局数)。
- `agents.ts`: ランダムと貪欲。`evaluate.ts`: 評価関数(v1 と v2)と重み。`variants.ts`: 原因を分けるためのデータの差し替え。`rng.ts`: エージェント用の乱数。
- `play.ts`: 1局を打ち、出来事から計測の記録を作る。`summary.ts`: 記録を指標にまとめる。
- `turn-order.ts`: 手番順の指標と、基準の実験との差(sim-00b、sim-00c、v1-v2)。
- `evaluate-v3.ts`: 評価関数 v3。`card-values.ts`: カードの値(balance.md の5.2 の写し)。
- `cards.ts`: カードの記録と指標(sim-01)。`card-setup.ts`: カードを場に置いた局面と、初期定番を入れ替えた局面。
- `index.ts`: 組ごとの、実験の一覧と、保存する JSON の形。
- `evaluate.test.ts`・`evaluate-v2.test.ts`・`evaluate-v3.test.ts`: 評価関数を手計算の値で検査し、記録の整合を確かめる。`npm test` で一緒に動く。

## 3. 評価関数の版

- v1 は指示書 sim-00 の3.3、v2 は指示書 sim-00b の3章である。違いは、手番順、ラウンドをまたいだ局面、魚、仕出し、常連、第12ラウンドに雇った奉公人の6点。
- v1 は変えない。`npm run sim -- sim-00 --out <別の場所>` の出力が、`sim/reports/sim-00-base.json` とバイト単位で一致することで確かめる。
- v2 の `startRisk` は、一番鶏が空いたままの先手を失う見込みである(sim-00c)。既定は0。守っても得にならなかったので、標準は0のままとする。
- v2 は v1 より強い(`sim/reports/v1-v2.md`)。
- 今後の検証と、`tools/play/` の `greedy` の席は、v2 の w=5(`agents.ts` の `standardAgent`)を標準にする。`WEIGHTS_V2` の `turnOrder` は sim-00b の計時の値(10)で、標準の値ではない。

- v3 は、v2(w=5)に名物・秘伝・手札・縄張りの値を足したものである(指示書 sim-01 の3章と9章)。カードありの対局で v2 より強い。カードなしの検証と `tools/play/` の `greedy` は、いまも v2 である。差し替えるかどうかは決まっていない。
- v3 がどのカードを選ぶかは balance.md の見積もりで決まる。選ばれた回数を、カードの強さの証拠にしない。
- balance.md の値を変えても `card-values.ts` は変わらない。写し直したら、別の実験として扱う。

## 4. 約束事

- エージェントは、局面を `viewFor(state, 自分の席)` を通して採点する。先読みは、本物の局面に `applyMove` を適用して行う。
- 平均の標準誤差は、1局から1つの値を取って求める。同じ局の席どうしは独立でないためである。
- 評価関数の重みを変えたら、別の実験として扱う。
- レポートは `sim/reports/` に置く。
