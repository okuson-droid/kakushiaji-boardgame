# 隠し味(仮題)

料理屋を営む3〜4人用のボードゲームの実装である。

## 構成

- `rules.md` — ルール。実装の正とする。現在の実装は v0.2(草案)に準拠する。
- `decisions.md` — 設計判断、未決点、現在の段階。`balance.md` — 数値の比較メモ。
- `docs/instructions/` — 段階ごとの指示書。作業の範囲はこの指示書で決まる。
- `docs/dev/` — 領域ごとの約束事。
- `src/data/` — 品物・料理・マス・カード・ルール本文の数値(型付きのデータ)。
- `src/game/` — ゲームロジック(純粋関数)。カードの効果は未実装(段階3)。
- `src/ui/` — 画面(いまは題名だけ)。
- `tests/` — Vitest のテスト。
- `tools/play/` — 人と Claude がコマンドで打つ道具。
- `docs/playtest/` — 打ち手への説明と、対局の所見。
- `sim/` — シミュレーション。レポートは `sim/reports/`。

## コマンド

- `npm ci` — 依存パッケージを入れる(Node.js 22 以上)。
- `npm run dev` — 開発用サーバーを起動する。
- `npm run typecheck` — 型検査。
- `npm test` — テスト。ロジックはデータの写しで検査する。
- `npm run test:live` — 同じ検査を、いまのデータで行う。
- `npm run fixtures` — データの写しを取り直す(データの形を変えたとき)。
- `npm run sim` — シミュレーション(使い方は `docs/dev/sim.md`)。
- `npm run -s play -- --help` — 対局をコマンドで打つ(約束事は `docs/dev/play-cli.md`)。
- `npm run build` — ビルド(出力は `dist/`)。

CI(`.github/workflows/ci.yml`)は、push のたびに型検査・テスト・ビルドを行う。

## 守ること

- `rules.md` を変更しない。数値とカードの内容を調整しない。気づいた点は報告する。
- ルールに書かれていない点のうち、合法手・得点・勝敗に影響するものは、推測で補わずに報告する。
- 品物・料理・マス・カードのキーを変えない(対局の記録に残るため)。
- 選択肢 ID の付け方と、乱数の消費順を変えない(対局の再現に関わるため)。
- 調整の対象になりうる数値を、`src/data/` の外に直接書かない。
- `src/game/` は純粋関数だけにし、`src/ui/` を import しない。`Math.random()` と現在時刻を使わない。
- コメントと文書は日本語の「である調」で書く。

## 作業ごとに読む文書

- どの作業でも: 対象の指示書、`decisions.md` の「現在の段階」と「実装上の判断」
- データ: `docs/dev/data.md`、`rules.md` の2章・6章・7章・13章・15章・16章
- ゲームロジック: `docs/dev/game-logic.md`、`docs/dev/data.md`、`rules.md` の2〜14章と16章
- カードの効果: `docs/dev/game-logic.md`、`docs/dev/data.md`、`rules.md` の9章・15章、`decisions.md` の未決点
- シミュレーション: `docs/dev/sim.md`、対象の指示書(`docs/instructions/sim-*.md`)
- 対話プレイ、Claude どうしの対局: `docs/dev/play-cli.md`、`docs/playtest/player-guide.md`
