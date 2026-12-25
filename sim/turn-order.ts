// 手番順の指標(指示書 sim-00b の5章)と、基準の実験との差
import { WEIGHTS } from './evaluate';
import type { GameRecord, PositionRecord, RoundRecord } from './play';
import { PARTS, estimate, mean, parts } from './summary';
import { BUILDERS } from './variants';

const NTH_BINS = [
  { name: '1-4', from: 1, to: 4 },
  { name: '5-8', from: 5, to: 8 },
  { name: '9-', from: 9, to: Infinity },
];
/** 金の単位の稼ぎ(評判1を4とする) */
const earned = (p: PositionRecord) => p.coins + p.reputation * WEIGHTS.reputation;

const seatAt = (g: GameRecord, order: number) => g.seats.findIndex((s) => s.order === order);
const startRounds = (g: GameRecord, seat: number) =>
  g.rounds.filter((r) => r.start === seat).length;
const longestStart = (g: GameRecord) => {
  let longest = 0;
  let run = 0;
  g.rounds.forEach((r, i) => {
    run = r.start === g.rounds[i - 1]?.start ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  return longest;
};
const positionsOf = (rounds: RoundRecord[], position: number) =>
  rounds.flatMap((r) => r.positions[position] ?? []);

/** 1局から1つの値を取って平均する。値のない局(調理の順番など)は除く。 */
const byPosition = (
  games: GameRecord[],
  players: number,
  roundsOf: (g: GameRecord) => RoundRecord[],
) =>
  Array.from({ length: players }, (_, position) => {
    const per = (f: (ps: PositionRecord[]) => number | null) =>
      estimate(games.flatMap((g) => f(positionsOf(roundsOf(g), position)) ?? []));
    const average = (f: (p: PositionRecord) => number) => per((ps) => mean(ps.map(f)));
    return {
      coins: average((p) => p.coins),
      reputation: average((p) => p.reputation),
      earned: average(earned),
      /** 1番手との差(同じ局の中の差) */
      earnedDiff: estimate(
        games.map(
          (g) =>
            mean(positionsOf(roundsOf(g), position).map(earned)) -
            mean(positionsOf(roundsOf(g), 0).map(earned)),
        ),
      ),
      cookOrder: per((ps) => {
        const cooked = ps.filter((p) => p.cooked > 0);
        return cooked.length === 0 ? null : mean(cooked.map((p) => p.cooked));
      }),
      firstCook: average((p) => (p.cooked === 1 ? 1 : 0)),
      noCook: average((p) => (p.cooked === 0 ? 1 : 0)),
      ...Object.fromEntries(BUILDERS.map((key) => [key, average((p) => p[key])])),
    };
  });

export const summarizeTurnOrder = (records: GameRecord[], seasonEnds: number[]) => {
  const games = records.filter((r) => r.anomaly === null);
  const players = games[0]?.seats.length ?? 0;
  const orders = Array.from({ length: players }, (_, i) => i);
  const count = (f: (r: GameRecord['rounds'][number]['rooster'][number]) => boolean) =>
    estimate(games.map((g) => g.rounds.flatMap((r) => r.rooster).filter(f).length));
  const firstCooks = (g: GameRecord, seat: number) =>
    g.rounds.filter((r) => r.positions[(seat - r.start + players) % players]?.cooked === 1).length;
  const roosters = (g: GameRecord, seat: number) =>
    g.rounds.flatMap((r) => r.rooster.filter((x) => (r.start + x.position) % players === seat))
      .length;
  /** 席ごとの値を、変えた席と、ほかの席の平均に分ける */
  const split = (f: (g: GameRecord, seat: number) => number) => ({
    one: estimate(games.map((g) => f(g, g.focus ?? 0))),
    others: estimate(
      games.map((g) => mean(g.seats.flatMap((_, i) => (i === g.focus ? [] : [f(g, i)])))),
    ),
  });

  return {
    partsByOrder: orders.map((order) => parts(games, (s) => s.order === order)),
    startRoundsByOrder: orders.map((order) =>
      estimate(games.map((g) => startRounds(g, seatAt(g, order)))),
    ),
    firstCooksPerSeat: estimate(games.map((g) => mean(g.seats.map((_, i) => firstCooks(g, i))))),
    positions: {
      all: byPosition(games, players, (g) => g.rounds),
      seasons: seasonEnds.map((end, i) =>
        byPosition(games, players, (g) => g.rounds.slice(seasonEnds[i - 1] ?? 0, end)),
      ),
    },
    rooster: {
      uses: count(() => true),
      byPosition: orders.map((position) => count((x) => x.position === position)),
      byNth: Object.fromEntries(
        NTH_BINS.map(({ name, from, to }) => [name, count((x) => x.nth >= from && x.nth <= to)]),
      ),
      startChanges: estimate(games.map((g) => g.startChanges)),
      longestStart: estimate(games.map(longestStart)),
    },
    focus: games.some((g) => g.focus !== null)
      ? {
          startRounds: split(startRounds),
          firstCooks: split(firstCooks),
          roosters: split(roosters),
        }
      : null,
  };
};

type Estimate = ReturnType<typeof estimate>;
const gap = (a: Estimate, b: Estimate): Estimate => ({
  mean: Math.round((a.mean - b.mean) * 1e4) / 1e4,
  se: Math.round(Math.hypot(a.se, b.se) * 1e4) / 1e4,
});

/** 1席だけ変えた実験: 変えた席の得点と、全席が基準の実験での全席の平均との差 */
export const compareFocus = (records: GameRecord[], base: GameRecord[]) => {
  const pick = (gs: GameRecord[], order: number | null, focusOnly: boolean) =>
    estimate(
      gs.flatMap((g) => {
        const seats = g.seats.filter(
          (s, i) => (!focusOnly || i === g.focus) && (order === null || s.order === order),
        );
        return seats.length === 0 ? [] : [mean(seats.map((s) => s.total))];
      }),
    );
  const diff = (order: number | null) => gap(pick(records, order, true), pick(base, order, false));
  return { all: diff(null), byOrder: (base[0]?.seats ?? []).map((_, order) => diff(order)) };
};

/** データだけが違う実験: 同じシードの対局ごとの差 */
export const comparePaired = (records: GameRecord[], base: GameRecord[]) => {
  const bySeed = new Map(base.map((g) => [g.seed, g]));
  const total = (g: GameRecord, order: number) => g.seats[seatAt(g, order)]?.total ?? 0;
  const last = (base[0]?.seats.length ?? 1) - 1;
  const diff = (f: (g: GameRecord) => number) =>
    estimate(
      records.map((g) => {
        const other = bySeed.get(g.seed);
        if (!other || other.rounds[0]?.start !== g.rounds[0]?.start) {
          throw new Error(`組になる対局がない: ${g.seed}`);
        }
        return f(g) - f(other);
      }),
    );
  return {
    all: diff((g) => mean(g.seats.map((s) => s.total))),
    byOrder: (base[0]?.seats ?? []).map((_, order) => diff((g) => total(g, order))),
    /** 「1番手 − 最後の番手」の変化 */
    firstMinusLast: diff((g) => total(g, 0) - total(g, last)),
  };
};

/** 1位の取り分。得点が同じ席は、金の多さで分けずに等分する。 */
const winShare = (g: GameRecord, seat: number) => {
  const best = Math.max(...g.seats.map((s) => s.total));
  const winners = g.seats.flatMap((s, i) => (s.total === best ? [i] : []));
  return winners.includes(seat) ? 1 / winners.length : 0;
};

/** 1席だけを入れ替えた実験: 同じシードの、入れ替えない対局の同じ席との差 */
export const compareSwap = (records: GameRecord[], base: GameRecord[]) => {
  const key = (g: GameRecord) => `${g.seed}/${g.focus}`;
  const byKey = new Map(base.map((g) => [key(g), g]));
  const pairs = records.map((g) => {
    const other = byKey.get(key(g));
    const [one, control] = [g.seats[g.focus ?? -1], other?.seats[g.focus ?? -1]];
    if (!other || !one || !control || one.order !== control.order) {
      throw new Error(`組になる対局がない: ${key(g)}`);
    }
    return { g, other, one, control };
  });
  const rivals = (g: GameRecord) =>
    mean(g.seats.filter((_, i) => i !== g.focus).map((s) => s.total));
  const orders = (base[0]?.seats ?? []).map((_, order) => order);
  return {
    parts: Object.fromEntries(
      PARTS.map((part) => [part, estimate(pairs.map((x) => x.one[part] - x.control[part]))]),
    ),
    byOrder: orders.map((order) =>
      estimate(
        pairs.filter((x) => x.one.order === order).map((x) => x.one.total - x.control.total),
      ),
    ),
    /** ほかの3席の平均の変化 */
    rivals: estimate(pairs.map((x) => rivals(x.g) - rivals(x.other))),
    /** 同じ対局の中の、ほかの3席の平均との差 */
    overRivals: estimate(pairs.map((x) => x.one.total - rivals(x.g))),
    winShare: estimate(pairs.map((x) => winShare(x.g, x.g.focus ?? 0))),
    /** 基準より得点が高かった対局の割合 */
    better: estimate(pairs.map((x) => (x.one.total > x.control.total ? 1 : 0))),
  };
};
