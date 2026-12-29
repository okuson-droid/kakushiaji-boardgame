# データ層

準拠するルールは rules.md v0.2(草案・未承認)である。データは `src/data/` に置き、`src/data/index.ts` から読む。

## 1. 公開するもの

- `GameData` — データ一式の型(`goods`、`dishes`、`spaces`、`cards`、`rules`)。JSON に直列化できる。
- `DEFAULT_DATA` — 既定のデータ。書き換えない。数値を変えて試すときは `structuredClone` で写しを作る。
- `DATA_VERSION` — 既定のデータのハッシュ(16進16桁)。`dataVersionOf(data)` で、任意の `GameData` のハッシュを求める。
- `GOOD_KEYS`、`DISH_KEYS`、`MARKET_KEYS`、`SPACE_KEYS`、`CARD_KEYS` — キーの一覧。並びは rules.md の登場順で、順番に意味がある処理はこれを使う。

`DATA_VERSION` の対象には、表示用の文も含まれる。文だけを直しても値は変わる。オブジェクトのキーを書く順番では変わらない。

## 2. 数値の置き場所

同じ数値を2か所に持たない。

- `dishes.ts`: 材料・代金・評判・客カードの枚数。
- `cards.ts`: カードの回数と、カードの効果の数。
- `rules.ts`: 16章のそのほかの数値。マスの費用と効果の数も含む。
- `spaces.ts`: 開くラウンドだけを数値で持つ。費用と効果の数は `{ rule: 'peddlerCost' }` の形で `rules.ts` を参照する。`GameData` の `rules` を変えれば、マスの費用と効果も変わる。

次の値は、別の値から求める。

- 節季フェイズを行うラウンド: `rules.seasons` の `lastRound`。
- 席・かまど・奉公人の得点の基準(12章の「2を引いた数」): `rules` の `startSeats`、`startStoves`、`startWorkers`。
- 客カードの合計(48)とカードの合計(44): それぞれの一覧から数える。

## 3. 用語とコードの名前

- 秘伝: `secret`、名物: `specialty`、定番: `staple`、隠し味: `flavor`、元祖: `founder`
- 節: `season`、節季のまかない: `meal`、縄張りの札: `claim`
- 小皿: `small`、魚料理: `fish`、評判のつく料理: `renown`

## 4. キーの一覧

キーは対局の記録に残るので、変えない。

- 品物: `rice`(米)、`bean`(豆)、`flour`(粉)、`greens`(菜)、`fish`(魚)、`wood`(薪)
- 料理: `onigiri`(握り飯)、`hiyayakko`(冷奴)、`dango`(団子)、`nimono`(煮物)、`yakizakana`(焼き魚)、`sushi`(寿司)、`tempura`(天ぷら)、`nabe`(鍋)
- 市場: `rice_market`(米問屋)、`bean_market`(豆屋)、`flour_market`(粉屋)、`greens_market`(青物市)、`fish_market`(魚河岸)、`wood_market`(薪屋)
- そのほかの町のマス: `carpenter`(大工)、`agency`(口入れ屋)、`master`(師匠の家)、`rooster`(一番鶏)、`peddler`(行商)、`dishwash`(皿洗い)
- 節で開くマス: `broker`(仲買)、`plasterer`(左官)、`big_market`(大市)、`catering`(仕出し)、`festival`(祭り)
- 自分の厨房: `kitchen`

カードは番号順に次のとおり。

- 01 `mekiki`(目利き)、02 `futamata`(二股)、03 `ainori`(相乗り)、04 `gyosho_no_najimi`(行商の馴染み)、05 `himuro`(氷室)、06 `hatsumono`(初物)、07 `butsubutsu_kokan`(物々交換)、08 `dandori`(段取り)
- 09 `yonetsu`(余熱)、10 `onabe`(大鍋)、11 `daiyo`(代用)、12 `otoshi`(お通し)、13 `moritsuke`(盛り付け)、14 `aburi`(炙り)
- 15 `kokorozuke`(心づけ)、16 `ikejime`(活け締め)、17 `shojin`(精進)、18 `hakuri_tabai`(薄利多売)、19 `kanban_ryori`(看板料理)、20 `oiri`(大入り)
- 21 `aiseki`(相席)、22 `tachigui`(立ち食い)、23 `omakase`(おまかせ)、24 `yoyaku`(予約)、25 `torioki`(取り置き)、26 `hiikisuji`(ひいき筋)、27 `hikifuda`(引き札)、28 `orizume`(折詰)、29 `yatai`(屋台)
- 30 `tsukurioki`(作り置き)、31 `makanai_jozu`(まかない上手)、32 `kao_ga_kiku`(顔が利く)、33 `yaneura`(屋根裏)、34 `yonabe`(夜なべ)、35 `hizeni`(日銭)
- 36 `asagake`(朝駆け)、37 `nawabari`(縄張り)、38 `hayaoboe`(早覚え)
- 39 `shokutsu_no_hyoban`(食通の評判)、40 `ganso_no_kanban`(元祖の看板)
- 41 `shinise`(老舗)、42 `atarashimono_zuki`(新しもの好き)、43 `nusumigui`(盗み食い)、44 `isshi_soden`(一子相伝)

## 5. カードの効果の形

- `timing`: 秘伝の時機。名物として出したときも同じ。
- `onLearn`: 「覚えるとき」の処理。看板料理だけが持ち、ほかは `null`。
- `secret`: 条件(`conditions`)、効果(`effects`)、文(`text`)。使うかどうかは常に持ち主が選ぶ。
- `staple`: 上に加えて、次を持つ。
  - `town`: 「町」の印。
  - `timing`: 解決する時機。`always` は、定番棚にある間ずっと適用する決まりを表す。秘伝の時機と異なることがある。
  - `limit`: 各プレイヤーの回数の制限。`per` は `round`(1ラウンド)か `cook`(調理1回)。`null` は制限なし(時機のたびに解決する)。
  - `optional`: 使うかどうかを選べるか。文面が「〜してよい」「〜できる」「〜払えば」のとき `true`。
  - `cost`: 使うための支払い。払えなければ使えない。

`effects` は並び順に解決する。`conditions` は、すべてを満たす必要がある。料理の絞り込み(`DishFilter`)は、すべて(`any`)、区分に入る(`category`)、区分に入らない(`not_category`)、カードに記した料理(`recorded`)の4種類である。

## 6. 命令の一覧(`Effect`)

解釈は `src/game/` にある(docs/dev/game-logic.md の2章)。段階3で、形は変えていない。

得る・払う

- `gain_goods`: 品物を `min` 以上 `max` 以下得る。`good` は、選ぶ・いま置いた市場のもの・指定のいずれか。`maxSameGood` は同じ種類の上限。
- `gain_coins`、`gain_reputation`: 金、評判を得る。
- `gain_coins_per_served`: この調理で出した、`dish` に合う料理1皿につき金を得る。`maxDishes` 皿まで数える。
- `exchange_goods`: 品物を `min` 以上 `max` 以下払い、同じ数の好きな品物を得る。

市場とマス

- `gain_market_pile`: 置いた市場の溜まりをすべて得る。
- `take_from_other_market`: いま置いた市場とは別の、溜まりが1以上ある市場を1つ選び、溜まりから取る。
- `resolve_space`: `spaces` のどれか1つの効果を1回解決する。費用は払い、奉公人は置かない。
- `place_worker_on_market`: 未配置の奉公人を市場に置き、効果を解決する。手番ではない。
- `allow_occupied_space`: 他のプレイヤーの奉公人がいる「1人まで」のマスに置ける。市場なら、溜まりの代わりにその品物を `marketGoods` 個得る。
- `change_space_cost`: マスの費用の金を、払わない(`waive`)か減らす(`subtract`)。
- `set_goods_limit`: マスで得られる品物の上限を `max` にする。
- `ignore_hire_seat_limit`: 雇った人数が席の数以上でも、口入れ屋に置ける。
- `place_claim`: 縄張りの札を置く。`toll` は、他のプレイヤーが払う金。

店

- `add_seat`、`add_stove`: 席、かまどを増やす。上限は `rules` の値。
- `hire`: 「次のラウンドから加わる奉公人」を増やす。
- `add_effective_seats`: 客を迎える条件(`serve`)か、雇える条件(`hire`)で、席の数を多いものとして扱う。

調理

- `cook`: 調理(8.1)を行う。
- `cook_dish`: 料理を1皿作る。皿数の上限には数えない。`payIngredients` が `false` なら材料を払わない。
- `waive_ingredient`: 材料の品物を、`amount` 個(`all` はこの調理のすべて)払わない。
- `waive_dish_ingredients`: この調理で作る、`dish` に合う料理 `dishes` 皿の材料を払わない。
- `substitute_food`: 材料の食材 `foods` 個を、1個あたり `payEach` 個の食材で払ってよい。`kinds` は、別の種類(`other`)か、組み合わせ自由(`any`)。
- `add_cook_limit`: この調理の皿数の上限を増やす。

出す

- `serve_dish`: 料理を1皿、客に出す。`dish` は、いま作ったもの(`just_cooked`)か、持っているもの(`held`)。
- `add_price`: この調理で出す、`dish` に合う料理 `dishes` 皿の代金を増やす。
- `ignore_seats`: 注文が `order` に合う客 `customers` 人について、空席の条件を無視する。`countsAsServed` は、迎えた客の数に数えるか。
- `allow_other_dish`: 注文と違う種類の料理を出せる。`coins` は、出した料理の代金(`served_dish`)か固定の数。常連の記録は注文の料理で数える。`priceChangesApply` は、代金を変える効果を適用するか。
- `sell_dish`: 持っている料理を1皿捨てて金を得る。`coins` は、料理の代金(`dish_price`)か固定の数。

客

- `reserve_customer`: 客列の、予約の札がない客1人に、自分の予約の札を置く。
- `hold_customer`: 客を1人、自分の前に置く。`from` は、客列(`row`)か山札の上(`deck`)。`until` は、迎えなければ捨てる時点。
- `peek_customers`: 山札の上から `look` 枚を自分だけが見て、`maxToRow` 枚まで客列に加え、残りを好きな順番で戻す。

持ち越し・節季

- `keep_fish`、`keep_dishes`: 魚、料理を持ち越す。
- `halve_meals`: 必要な人数分を半分にする(端数切り上げ)。
- `subtract_meals`: 必要な人数分を減らす。`atLeast` より少なくしない。

カード

- `learn_card`: カードを1枚覚える。`cost` の `same_as_space` は、置いたマスの覚える費用と同じ額。
- `record_dish`: 料理の種類を1つ選び、カードに記す。
- `use_other_secret`: 他のプレイヤーの場の秘伝を1枚選んで使い、その隠し味を `removeFlavor` 取り除く。`excludeSelfCard` は、盗み食いを選べないことを表す。
- `add_flavor_to_other_secret`: 自分の別の秘伝1枚に、隠し味を載せる。
- `add_initial_flavor`: 秘伝として出すときに載せる隠し味を増やす。
- `change_retire_candidate`: 廃れる候補を、別の定番に変える。きっかけになったカードは選べない。

手番順・町の決まり

- `claim_start_player`: 「一番鶏に置いた」と記録する。
- `pass_start_player_left`: 一番鶏に置いた人がいなければ、スタートプレイヤーを左隣に移す。
- `add_market_refill`: 開始フェイズで市場の溜まりに加える数を増やす。
- `add_customer_refill`: 開始フェイズで客列に加える枚数を増やす。
- `keep_customer_row`: 片付けで客列を捨てない。
- `reveal_tomorrow_customers`: 開始フェイズの手順4のあとに、明日の客を公開する。
- `set_space_capacity`: マスに置ける人数を変える。
- `add_shelf_slots`: 定番棚の枠数を増やす。

組み立て

- `choose_one`: `options` のどれか1つを選んで解決する。
- `optional`: `cost` を払えば `effects` を解決してよい。

## 7. 条件の一覧(`Condition`)

- `served`: この調理で出した、`dish` に合う料理が `min` 皿以上 `max` 皿以下。
- `can_cook_and_serve`: 材料を払えて、注文の合う客を迎えられる料理がある。
- `regular_kinds`: 常連の記録が `each` 以上の料理が `kinds` 種類以上ある。
- `has_other_secret`: 自分の場に、別の秘伝がある。
- `learned_another_card`: 直前に覚えたカードが、このカード自身ではない。
- `has_replacement_candidate`: 候補の代わりに選べる定番が `min` 枚以上ある。

マスの置けない条件(`SpaceBlock`)は `spaces.ts` にある。1つでも当てはまれば置けない。人数(`capacity`)と開くラウンド(`opensAtRound`)による制限は別に持つ。

## 8. 実装上の判断(段階1)

異論があれば変更する。

- マスの数値は `rules.ts` にだけ持ち、`spaces.ts` から名前で参照する。同じ数値を2か所に持つと、`GameData` の片方だけを変えた試行で食い違うためである。
- 「大工」と「左官」の費用は、1つの値(`carpenterCost`)を共用する。6.4 が左官を「大工と同じ効果」としているためである。
- `DATA_VERSION` は FNV-1a(64ビット)で求める。版の区別に使うもので、改ざんの検出には使わない。ブラウザと Node.js の両方で同期の関数として動く。
- 「作る前」の時機(段取り)は、`cook` と分けて `before_cook` とする。
- カードの文は rules.md 15章の文面をそのまま持つ。文中の条項番号も残してある。
