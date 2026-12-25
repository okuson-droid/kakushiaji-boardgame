// 1局ごとの記録を、実験ごとの指標にまとめる
import { DISH_KEYS, SPACE_KEYS } from '../src/data';
import type { GameRecord, SeatRecord } from './play';

const round4 = (n: number) => Math.round(n * 1e4) / 1e4;
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const mean = (xs: number[]) => (xs.length === 0 ? 0 : sum(xs) / xs.length);
const sdOf = (xs: number[]) => {
  const m = mean(xs);
  return xs.length < 2 ? 0 : Math.sqrt(sum(xs.map((x) => (x - m) ** 2)) / (xs.length - 1));
};
const ratio = (a: number, b: number) => (b === 0 ? 0 : round4(a / b));

/** 平均と標準誤差。1局から1つの値を取り、局どうしが独立であるときに使う。 */
export const estimate = (xs: number[]) => ({
  mean: round4(mean(xs)),
  se: round4(sdOf(xs) / Math.sqrt(xs.length || 1)),
});

const spread = (xs: number[]) => {
  const sorted = [...xs].sort((a, b) => a - b);
  const pick = (i: number) => sorted[i] ?? 0;
  const n = sorted.length;
  return {
    mean: round4(mean(xs)),
    median: (pick(Math.floor((n - 1) / 2)) + pick(Math.floor(n / 2))) / 2,
    min: pick(0),
    max: pick(n - 1),
    sd: round4(sdOf(xs)),
  };
};

export const PARTS = [
  ...(['total', 'reputation', 'reputationServe', 'reputationMeal', 'reputationFestival'] as const),
  ...(['coins', 'seats', 'stoves', 'workers', 'regulars'] as const),
];

/** 1局の中の席の平均を1つの値として、内訳の平均を出す。同じ局の席は独立でないためである。 */
export const parts = (
  games: GameRecord[],
  pick: (seat: SeatRecord, i: number, g: GameRecord) => boolean,
) =>
  Object.fromEntries(
    PARTS.map((part) => [
      part,
      estimate(games.map((g) => mean(g.seats.filter((s, i) => pick(s, i, g)).map((s) => s[part])))),
    ]),
  );

export const summarize = (records: GameRecord[]) => {
  const games = records.filter((r) => r.anomaly === null);
  const players = games[0]?.seats.length ?? 0;
  const orders = Array.from({ length: players }, (_, i) => i);
  const roundCount = games[0]?.rounds.length ?? 0;
  const rounds = Array.from({ length: roundCount }, (_, i) =>
    games.flatMap((g) => g.rounds[i] ?? []),
  );
  const seasons = (games[0]?.spaces ?? []).map((_, i) => i);
  const focused = games.some((g) => g.focus !== null);
  const perGame = (f: (g: GameRecord) => number) => round4(mean(games.map(f)));
  const allRounds = rounds.flat();

  return {
    games: records.length,
    anomalies: records.flatMap((r) => (r.anomaly ? [{ seed: r.seed, ...r.anomaly }] : [])),
    turns: spread(games.map((g) => g.turns)),
    choices: spread(games.map((g) => g.choices)),
    score: spread(games.flatMap((g) => g.seats.map((s) => s.total))),
    parts: parts(games, () => true),
    scoreByOrder: orders.map((order) =>
      estimate(games.flatMap((g) => g.seats.filter((s) => s.order === order).map((s) => s.total))),
    ),
    /** 1番手との差(同じ局の中の差) */
    diffFromFirst: orders.map((order) => {
      const total = (g: GameRecord, o: number) => g.seats.find((s) => s.order === o)?.total ?? 0;
      return estimate(games.map((g) => total(g, order) - total(g, 0)));
    }),
    focus: focused
      ? {
          one: parts(games, (_, i, g) => i === g.focus),
          others: parts(games, (_, i, g) => i !== g.focus),
          /** 1席だけ変えた席の得点を、その席の第1ラウンドの手番順ごとに分けたもの */
          oneByOrder: orders.map((order) =>
            estimate(
              games.flatMap((g) =>
                g.seats.filter((s, i) => i === g.focus && s.order === order).map((s) => s.total),
              ),
            ),
          ),
          diff: estimate(
            games.map(
              (g) =>
                mean(g.seats.filter((_, i) => i === g.focus).map((s) => s.total)) -
                mean(g.seats.filter((_, i) => i !== g.focus).map((s) => s.total)),
            ),
          ),
        }
      : null,
    servedPerCustomer: ratio(
      sum(allRounds.map((r) => r.served)),
      sum(allRounds.map((r) => r.added)),
    ),
    servedPerCapacity: ratio(
      sum(allRounds.map((r) => r.served)),
      sum(allRounds.map((r) => r.capacity)),
    ),
    rounds: rounds.map((rs) => {
      const total = (f: (r: (typeof rs)[number]) => number) => sum(rs.map(f));
      const perSeat = (f: (r: (typeof rs)[number]) => number) =>
        ratio(total(f), rs.length * players);
      return {
        options: ratio(
          total((r) => r.options),
          total((r) => r.choices),
        ),
        servedPerCustomer: ratio(
          total((r) => r.served),
          total((r) => r.added),
        ),
        servedPerCapacity: ratio(
          total((r) => r.served),
          total((r) => r.capacity),
        ),
        customersPerCapacity: ratio(
          total((r) => r.added),
          total((r) => r.capacity),
        ),
        seats: perSeat((r) => r.seats),
        stoves: perSeat((r) => r.stoves),
        workers: perSeat((r) => r.workers),
        coins: perSeat((r) => r.coins),
        unpaidMeals: perSeat((r) => r.unpaidMeals),
        cooks: perSeat((r) => r.cooks.length),
      };
    }),
    cookOrder: orders.map((order) => {
      const cooks = allRounds.flatMap((r) => r.cooks[order] ?? []);
      return {
        count: cooks.length,
        dishes: round4(mean(cooks.map((c) => c.dishes))),
        coins: round4(mean(cooks.map((c) => c.coins))),
        reputation: round4(mean(cooks.map((c) => c.reputation))),
      };
    }),
    noCookPerSeat: ratio(
      sum(allRounds.map((r) => players - r.cooks.length)),
      games.length * players,
    ),
    servedDishes: Object.fromEntries(DISH_KEYS.map((d) => [d, perGame((g) => g.servedDishes[d])])),
    lostCustomers: Object.fromEntries(
      DISH_KEYS.map((d) => [d, perGame((g) => g.lostCustomers[d])]),
    ),
    discardedFish: perGame((g) => g.discardedFish),
    discardedDishes: perGame((g) => g.discardedDishes),
    /** 1局・節ごとの使用回数 */
    spaces: Object.fromEntries(
      SPACE_KEYS.map((key) => [key, seasons.map((i) => perGame((g) => g.spaces[i]?.[key] ?? 0))]),
    ),
    placements: seasons.map((i) => perGame((g) => g.placements[i] ?? 0)),
    allFullRate: seasons.map((i) =>
      ratio(sum(games.map((g) => g.allFull[i] ?? 0)), sum(games.map((g) => g.placements[i] ?? 0))),
    ),
    startChanges: perGame((g) => g.startChanges),
  };
};
