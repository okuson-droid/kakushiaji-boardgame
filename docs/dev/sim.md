# シミュレーション

`sim/` に置く。`src/game/` の公開関数だけを使い、ゲームロジックとデータは変えない。

## 1. 動かし方

- `npm run sim -- timing`: 計時(S0-A)。1つの Worker で行う。
- `npm run sim -- S0-C S0-E1`: 名前の先頭が一致する実験だけを行う。
- `npm run sim -- --out sim/reports/sim-00-base.json`: 全実験を行い、結果を JSON に保存する。4コアで約4分かかる。

`sim/run.mjs` が TypeScript のコードを1つのファイル(`node_modules/.cache/sim/`)にまとめ、CPU の数だけの Worker で分担する。1局ごとにシードが決まっているので、分担の仕方や CPU の数で結果は変わらない。

## 2. モジュール

- `experiments.ts`: 実験の一覧(人数、席ごとのエージェント、シード、局数)。
- `agents.ts`: ランダムと貪欲。`evaluate.ts`: 評価関数と重み。`rng.ts`: エージェント用の乱数。
- `play.ts`: 1局を打ち、出来事から計測の記録を作る。`summary.ts`: 記録を指標にまとめる。
- `evaluate.test.ts`: 評価関数を手計算の値で検査し、記録の整合を確かめる。`npm test` で一緒に動く。

## 3. 約束事

- エージェントは、局面を `viewFor(state, 自分の席)` を通して採点する。先読みは、本物の局面に `applyMove` を適用して行う。
- 平均の標準誤差は、1局から1つの値を取って求める。同じ局の席どうしは独立でないためである。
- 評価関数の重みを変えたら、別の実験として扱う。
- レポートは `sim/reports/` に置く。
