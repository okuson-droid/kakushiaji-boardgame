# ゲームロジック

準拠するルールは rules.md v0.2(草案・未承認)である。段階2の範囲を実装してあり、カードの効果(9.2、9.3 の効果の適用、9.6、15章)は入っていない。公開するものは `src/game/index.ts` にまとめる。

## 1. 仕組み

選択待ちモデルである。`createGame` が局面を作り、`getOptions` が現在の選択待ちへの回答を返し、`applyMove` が回答を適用した新しい局面を返す。引数の局面は変えない。

これから行う処理は `state.tasks` に並んでいる。`advance`(`engine.ts`)が先頭から順に行い、選択が要るタスクに来たら `state.pending` を立てて止まる。そのタスクは、選び終わるまで先頭に残る。

- 候補が1つしかない選択は、待たずに進めて `auto_chosen` を出す。
- 上限まで品物を得たときなど、選ぶことが残っていないタスクは、何も出さずに終わる。
- タスクは前の局面と共有しているので、書き換えずに置き換える。

モジュールの分担は次のとおり。

- `types.ts`: 型。`setup.ts`: 準備(4章)。`engine.ts`: 進行(5〜11章)。
- `options.ts`: 合法手。`helpers.ts`: 局面を読む・変える小さな関数。`rng.ts`: 擬似乱数。
- `score.ts`: 得点と勝者(12章)。`view.ts`: 席ごとに見せてよい情報(14章)。`history.ts`: 再現と取り消し。
- `labels.ts`: 選択肢の文。`explain.ts`: 置けない理由の文(表示専用)。

## 2. `GameState` の形

JSON に直列化できる。

- `data`: この対局の `GameData`。対局中は変わらない。`applyMove` に別に渡さなくてよいように、局面が持つ。
- `playerCount`、`rng`(擬似乱数の内部状態)、`round`、`phase`、`startPlayer`
- `piles`: 市場の溜まり。`placed`: 町のマスごとの、奉公人の持ち主(置いた順)。
- `customerRow`(客列)、`customerDeck`(山札。末尾がいちばん上)、`customerDiscard`(捨て札)。客カードは注文だけで区別し、個体を持たない。
- `shelf`(定番棚。古い順)、`shelfSlots`、`retired`(廃れたカード)、`undealt`(配られなかったカード)
- `players`: 席ごとの状態(3.2)。`joining` は次のラウンドから加わる奉公人、`rejected` は準備で除いたカード、`served` はこのラウンドに迎えた客の数、`mealDone` は節季の支払いを終えたか。
- `tasks`、`pending`(席・種類・選択肢)、`events`(直前の `createGame` か `applyMove` で起きた出来事)

節で開くマスが開いているかどうかは、`round` と `opensAtRound` から決まるので、別に持たない。「一番鶏に置いた」の記録は `placed.rooster` が表す。

`secrets`・`specialties`・`shelf` の `dish` は「看板料理」に記した料理で、段階3まで `null` のままである。

## 3. 選択肢 ID

対局の記録と通信に使うので、付け方を変えない。変える場合は、理由を decisions.md と CLAUDE.md に残す。

- `remove:<カード>`: 準備で手札から除く。
- `place:<マス>`: 奉公人を置く。大工と左官は `place:<マス>:seat` と `place:<マス>:stove`。
- `good:<品物>`、`good:done`: 得る品物を1個選ぶ、終える。
- `learn:<カード>:secret`、`learn:<カード>:secret:<教える秘伝>`、`learn:<カード>:specialty`、`learn:none`
- `cook:<料理>`、`cook:done`: 1皿作る、作り終える。
- `serve:<料理>:<注文>`、`serve:done`: 料理を客に出す、出し終える。段階2では、料理と注文はいつも同じである。
- `meal:dish:<料理>`、`meal:food:<食材>+<食材>`、`meal:done`: 1人分を払う、払い終える。食材は品物のキーの順に並べる。

## 4. 乱数の消費順

擬似乱数は sfc32 である。シードには安全な整数を指定する。消費順は対局の再現に関わるので、変えない。

1. スタートプレイヤー: 1回。`fixed.startPlayer` を指定したときは使わない。
2. 初期定番: 看板料理を除いた43枚から、1枚ずつ2回選ぶ。
3. 配るカード: 残りの42枚を混ぜる(41回)。先頭から10枚ずつ、席の番号順に配る。`fixed.hands` を指定したときは、2と3で使わない。
4. 客の山札: 48枚を混ぜる(47回)。
5. 対局中: 山札が尽きたあとにめくるとき、捨て札を混ぜる(枚数 − 1 回)。

偏りを避けるために引き直すことがあり、そのときは回数が増える。

## 5. 出来事

どの出来事も `visibleTo` を持つ。`all` は全員、席の番号はその席だけに見せる。いま席を限るのは `card_removed`(準備で除いたカード)だけである。

- 進行: `round_started`、`phase_started`、`turn_started`、`space_opened`、`workers_joined`、`start_player_changed`、`shelf_slots_changed`、`game_ended`
- 市場と客: `pile_added`、`customers_added`、`customers_discarded`、`customer_deck_reshuffled`
- 席の行動: `worker_placed`、`seat_added`、`stove_added`、`worker_hired`、`dish_cooked`、`customer_served`
- 増減: `goods_changed`、`coins_changed`、`reputation_changed`。`reason` は、マスのキー(そのマスの費用か効果)、`cook`(材料)、`serve`(代金と評判)、`learn`(覚える費用)、`founder`(元祖の評判)、`meal`(まかない)のいずれか。
- カード: `card_removed`、`card_learned`、`secret_taught`、`became_staple`、`staple_retired`
- 節季と片付け: `meal_paid`、`meal_unpaid`、`dishes_discarded`、`fish_discarded`
- `auto_chosen`: 候補が1つだけの選択を進めた。

片付けで捨てた魚は `fish_discarded` だけで表し、`goods_changed` を出さない。

## 6. 席ごとの局面

`viewFor(state, seat)` は、乱数・山札の並び・配られなかったカード・タスク・他の席の手札と除いたカードを除いて返す。`seat` が −1 なら公開情報だけを返す。手札が分かる選択待ち(`remove_card` と `learn`)では、他の席に選択肢を見せない。`progress` は、調理で作った皿数と、まかないの残りの人数分である。

返り値は `state` と中身を共有するので、書き換えない。

## 7. テスト

- `npm test` は、`tests/fixtures/data/game-data.json`(データの写し)でロジックを検査する。`tests/data.test.ts` だけは、いまのデータが rules.md と合うことを見る。
- `npm run test:live` は、同じ検査をいまのデータで行う。公開を止める条件にはしない。
- データの形を変えたら、`npm run fixtures` で写しを取り直す。
- 性質テスト(`tests/playout3.test.ts`、`tests/playout4.test.ts`)が落ちると、シードと手の列が出る。

## 8. 実装上の判断(段階2)

異論があれば変更する。

- `GameData` を `state.data` に持つ。`applyMove(state, optionId)` の形を保ったまま、数値を変えた試行を行えるようにするためである。
- 山札が足りないときは、残りをめくり切ってから捨て札を混ぜる(2.2)。
- `fixed.staples` に「看板料理」は指定できない。4章の手順3で初期定番にならないカードであり、記す料理が決まらないためである。
- `winners` は、終局前には空の配列を返す。
