# ゲームロジック

準拠するルールは rules.md v0.2(草案・未承認)である。カードの効果(15章)を含む1ゲームを実装してある。公開するものは `src/game/index.ts` にまとめる。

## 1. 仕組み

選択待ちモデルである。`createGame` が局面を作り、`getOptions` が現在の選択待ちへの回答を返し、`applyMove` が回答を適用した新しい局面を返す。引数の局面は変えない。

これから行う処理は `state.tasks` に並んでいる。`advance`(`engine.ts`)が先頭から順に行い、選択が要るタスクに来たら `state.pending` を立てて止まる。そのタスクは、選び終わるまで先頭に残る。

- 候補が1つしかない選択は、待たずに進めて `auto_chosen` を出す。
- 上限まで品物を得たときなど、選ぶことが残っていないタスクは、何も出さずに終わる。
- タスクは前の局面と共有しているので、書き換えずに置き換える。

モジュールの分担は次のとおり。

- `types.ts`: 型。`setup.ts`: 準備(4章)。`engine.ts`: 進行(5〜11章)。
- `options.ts`: 合法手の一覧。`place.ts`: 置ける条件と置き方。`kitchen.ts`: 作る・出すやり方。`uses.ts`: 単独で使うカードの対象。
- `sources.ts`: 使えるカードと定番の一覧(時機、回数、条件、費用)。`town.ts`: ずっと効く定番を反映した値(費用、席の数、枠数、補充の数など)。
- `helpers.ts`: 局面を読む・変える小さな関数。`rng.ts`: 擬似乱数。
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

`secrets`・`specialties`・`shelf` の `dish` は「看板料理」に記した料理である。

カードで生じる状態は次のとおり。

- `tomorrow`(明日の客)、`reservations`(予約の札)、`claims`(縄張りの札と、払う金)
- 席ごとの `front`(自分の前の客。`fresh` は、このラウンドの片付けで置いたもの)、`usedCards`・`usedStaples`(このラウンドに使った記録)、`keptDishes`・`keptFish`(片付けで持ち越すと決めたもの)、`knownDeck`(「引き札」で見た山札の上の客。末尾がいちばん上。本人だけに見せる)
- `cooking`: 進行中の調理。カードで変わった上限、出した料理の皿数など。調理していなければ `null`。
- `inSpace`: 奉公人を置いてから、そのマスの効果が終わるまでの間か。`ripe`: 隠し味が0になり、定番になるのを待っている秘伝と、定番になる時点(`scope`)。

処理の途中のカードと客は、`players` や `shelf` ではなく `tasks` にあることがある(定番棚に置く前の `shelve`、秘伝として置く前の `enter_secret`、引き札で見ている `peek`・`put_back`)。枚数を数えるときは、これも含める。

### カードの処理

カードのキーで分岐せず、データの命令(`Effect`)を解釈する。盗み食いも、選んだ秘伝の命令を、使う席の効果として解釈する。

- 効果の出どころは `Source` で表す。`via` は、自分の場(`own`)、定番(`staple`)、自分の盗み食い(`steal`)、定番の盗み食い(`staple_steal`)のいずれかである。
- 時機の処理は `window` タスクである。`seats` の先頭の席から順に、使えるものを選択肢に出し、`use:done` で次の席に移る。使えるものがなければ、選択待ちを立てない。使えるかどうかは毎回求め直すので、途中で定番棚に置かれた定番も、まだ終えていない席に効く(Q-038)。
- `isAutomatic` が真の定番は、選ばせずに行う。金・評判・決まった品物を得るだけのもの、余熱の薪、盛り付け、氷室の魚、まかない上手である。
- 置くとき・行商・大工と口入れ屋のカードは `place` の選択肢に、1皿・1人だけに効くカードは `cook`・`serve` の選択肢に組み込む。ほかは `use` の選択肢で使う。
- 隠し味が0になった秘伝は `ripe` に入り、`settle` タスクで定番になる。`settle` は、カードの効果の直後、マスの効果の終わり、定番になる処理の終わりに置く(Q-025・Q-039)。

命令を足すときは、`resolveCardEffect`(効果)と、`uses.ts` の `targetsOf`(対象)に書く。組み込む命令なら、`place.ts` か `kitchen.ts` に書く。

## 3. 選択肢 ID

対局の記録と通信に使うので、付け方を変えない。変える場合は、理由を decisions.md と CLAUDE.md に残す。

- `remove:<カード>`: 準備で手札から除く。
- `place:<マス>`: 奉公人を置く。大工と左官は `place:<マス>:seat` と `place:<マス>:stove`。
- `good:<品物>`、`good:done`: 得る品物を1個選ぶ、終える。
- `learn:<カード>:secret`、`learn:<カード>:secret:<教える秘伝>`、`learn:<カード>:specialty`、`learn:none`
- `cook:<料理>`、`cook:done`: 1皿作る、作り終える。
- `serve:<料理>:<注文>`、`serve:done`: 料理を客に出す、出し終える。自分の前の客は `serve:<料理>:<注文>:own`、自分が予約した客は `serve:<料理>:<注文>:reserved`。
- `meal:dish:<料理>`、`meal:food:<食材>+<食材>`、`meal:done`: 1人分を払う、払い終える。食材は品物のキーの順に並べる。

カードの選択肢では、効果の出どころを `<出どころ>` と書く。自分の場のカードは `<カード>`、定番は `staple.<カード>`、盗み食いで選んだ秘伝は `nusumigui.<カード>`、定番の盗み食いは `staple.nusumigui.<カード>`。

- `use:<出どころ>`、`use:done`: カードを使う、使わずに進む。対象があるときは後ろに付ける。
  - `:<マス>`(段取り・夜なべ・朝駆け・縄張り)、`:<市場>:<個数>`(二股)、`:<注文>`(予約・取り置き)、`:<カード>`(一子相伝・老舗)、`:<料理>`(お通し・大鍋の定番・折詰・屋台の秘伝)
- `+<出どころ>`: `place`・`cook`・`serve` と、`use` の対象の末尾に付ける。その手に組み込んで使うカード。カードの番号順に並べる。自動で働く定番は書かない。
- `cook:<料理>:pay:<品物>+<品物>`: 代用で払う材料。出どころは、そのあとに付く。
- `give:<品物>`・`give:done`(物々交換で払う)、`keep:<料理>`・`keep:done`(作り置きで持ち越す)、`record:<料理>`(看板料理に記す)
- `peek:<注文>`・`peek:none`(引き札で客列に加える)、`top:<注文>`(残りのうち、いちばん上にして戻す)
- `settle:<秘伝>`: 自分の秘伝が2枚以上同時に定番になるとき、先に定番にするもの。

指示書 03 の4章にある `retire:<定番>` は使わない。老舗は、対象が1つに決まるので `use:<出どころ>:<定番>` になる。

## 4. 乱数の消費順

擬似乱数は sfc32 である。シードには安全な整数を指定する。消費順は対局の再現に関わるので、変えない。

1. スタートプレイヤー: 1回。`fixed.startPlayer` を指定したときは使わない。
2. 初期定番: 看板料理を除いた43枚から、1枚ずつ2回選ぶ。
3. 配るカード: 残りの42枚を混ぜる(41回)。先頭から10枚ずつ、席の番号順に配る。`fixed.hands` を指定したときは、2と3で使わない。
4. 客の山札: 48枚を混ぜる(47回)。
5. 対局中: 山札が尽きたあとにめくるとき、捨て札を混ぜる(枚数 − 1 回)。カードの効果でめくる・見るときも同じである。

偏りを避けるために引き直すことがあり、そのときは回数が増える。

## 5. 出来事

どの出来事も `visibleTo` を持つ。`all` は全員、席の番号はその席だけに見せる。席を限るのは、`card_removed`(準備で除いたカード)、`customers_peeked`(引き札で見た客)と、`peek`・`top` の `auto_chosen` である。

- 進行: `round_started`、`phase_started`、`turn_started`、`space_opened`、`workers_joined`、`start_player_changed`、`shelf_slots_changed`、`game_ended`
- 市場と客: `pile_added`、`customers_added`、`customers_discarded`、`customer_deck_reshuffled`
- 席の行動: `worker_placed`、`seat_added`、`stove_added`、`worker_hired`、`dish_cooked`、`customer_served`
- 増減: `goods_changed`、`coins_changed`、`reputation_changed`。`reason` は、マスのキー(そのマスの費用か効果)、カードのキー(カードの効果か費用)、`claim`(縄張りの札)、`cook`(材料)、`serve`(代金と評判)、`learn`(覚える費用)、`founder`(元祖の評判)、`meal`(まかない)のいずれか。
- カード: `card_removed`、`card_learned`、`secret_taught`、`became_staple`、`staple_retired`、`card_used`、`flavor_changed`、`dish_recorded`、`retire_candidate_changed`、`space_claimed`、`customer_reserved`、`customer_held`、`customers_peeked`、`tomorrow_revealed`、`dish_sold`、`dish_kept`、`meals_reduced`
- 節季と片付け: `meal_paid`、`meal_unpaid`、`dishes_discarded`、`fish_discarded`
- `auto_chosen`: 候補が1つだけの選択を進めた。

片付けで捨てた魚は `fish_discarded` だけで表し、`goods_changed` を出さない。

## 6. 席ごとの局面

`viewFor(state, seat)` は、乱数・山札の並び・配られなかったカード・タスク・他の席の手札と除いたカードを除いて返す。`seat` が −1 なら公開情報だけを返す。手札か、引き札で見た客が分かる選択待ち(`remove_card`・`learn`・`peek`・`top`)では、他の席に選択肢を見せない。`knownDeck` は、他の席の分を空にする。`progress` は、調理で作った皿数、まかないの残りの人数分、時機の処理の種類と事情(覚えたカード、廃れる候補など)である。

返り値は `state` と中身を共有するので、書き換えない。

## 7. テスト

- `npm test` は、`tests/fixtures/data/game-data.json`(データの写し)でロジックを検査する。`tests/data.test.ts` だけは、いまのデータが rules.md と合うことを見る。
- `npm run test:live` は、同じ検査をいまのデータで行う。公開を止める条件にはしない。
- データの形を変えたら、`npm run fixtures` で写しを取り直す。
- 性質テスト(`tests/playout3.test.ts`、`tests/playout4.test.ts`)が落ちると、シードと手の列が出る。奇数のシードでは、3皿以上出すなどの条件に届くように、料理を作って出す手に寄せる。
- `tests/stage2-compat.test.ts` は、カードなしの対局が段階2と同じになることを、段階2の実装で作った写し(`tests/fixtures/no-card-traces.json`)と比べて確かめる。調整でデータの写しを取り直したら合わなくなるので、そのときは、変える前の実装で作り直す。

## 8. 実装上の判断(段階2)

異論があれば変更する。

- `GameData` を `state.data` に持つ。`applyMove(state, optionId)` の形を保ったまま、数値を変えた試行を行えるようにするためである。
- 山札が足りないときは、残りをめくり切ってから捨て札を混ぜる(2.2)。
- `fixed.staples` に「看板料理」は指定できない。4章の手順3で初期定番にならないカードであり、記す料理が決まらないためである。
- `winners` は、終局前には空の配列を返す。

## 9. 実装上の判断(段階3)

異論があれば変更する。

- 「相席」の秘伝は、空席がないときだけ使える。空席があるときに使っても、何も起こらないためである(Q-034)。
- 「大鍋」の秘伝は、作った皿数が上限に達し、まだ作れる料理があるときに使える。早く使っても結果は変わらない。
- 「代用」の定番で、払わない食材と同じ種類を含む2個は、選択肢に出さない。その食材をそのまま払うより、必ず損になるためである。
- 「炙り」の秘伝は、薪を払う使い方だけを出す。払わずに使うと、何も起こらない(Q-034)。
- 「朝駆け」と、その市場で使った秘伝が同時に使い切りになったら、市場で使った秘伝を先に定番にする。内側の処理が先に終わるためである。
- マスの効果のあとに2枚以上が定番になるとき、1枚目の処理で使い切った「新しもの好き」などは、残りより先に定番になる。
- 「大鍋」は、そのままで作れる料理がなければ使えない。続けて「余熱」を使えば作れる場合でも同じである。余熱は、上限に達する前に使う。
- 「引き札」を使った席のほかに、前に見た客の並びを知っている席があれば、その記録を消す。並びが変わるためである。
