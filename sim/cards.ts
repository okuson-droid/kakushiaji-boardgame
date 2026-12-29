// カードの計測(指示書 sim-01 の5章)
import { CARD_KEYS, DEFAULT_DATA, type CardKey, type SpaceKey } from '../src/data';
import { shelfSlotsOf, type GameState } from '../src/game';
import type { CardSetup } from './card-setup';
import { CARD_VALUES } from './card-values';
import type { GameRecord } from './play';
import { estimate, mean } from './summary';

export type LearnedCard = {
  card: CardKey;
  seat: number;
  as: 'secret' | 'specialty';
  /** 覚えたラウンド。最初から場に置いたものは0 */
  round: number;
  space: SpaceKey | null;
  /** そのラウンドの手番順(0から) */
  position: number;
  uses: number;
  /** 秘伝の終わり方。null は場に残ったまま終わったもの(名物を含む) */
  end: 'used_up' | 'taught' | null;
};
export type ShelvedCard = {
  card: CardKey;
  founder: number | null;
  from: number;
  /** 廃れたラウンド。null は最後まで残ったもの */
  to: number | null;
};
export type CardRecord = {
  kept: CardKey[];
  learned: LearnedCard[];
  shelved: ShelvedCard[];
  stapleUses: Partial<Record<CardKey, number>>;
  /** ラウンドの終わりの、空いた枠の数 */
  emptySlots: number[];
};

/** 他の席の秘伝を使うカード(盗み食い) */
const copierOf = (s: GameState): CardKey => {
  const card = CARD_KEYS.find((x) => s.data.cards[x].timing === 'copied');
  if (!card) throw new Error('他の席の秘伝を使うカードがない');
  return card;
};

/** 出来事から、カードの記録を作る。 */
export const cardObserver = (initial: GameState, setup?: { setup: CardSetup; seat: number }) => {
  const record: CardRecord = {
    kept: [],
    learned: [],
    shelved: initial.shelf.map(({ card, founder }) => ({ card, founder, from: 0, to: null })),
    stapleUses: {},
    emptySlots: [],
  };
  if (setup?.setup.type === 'field') {
    const { card, as } = setup.setup;
    record.learned.push({
      ...{ card, as, seat: setup.seat, round: 0, space: null, position: 0, uses: 0, end: null },
    });
  }
  let space: SpaceKey | null = null;
  const inPlay = (seat: number, card: CardKey) =>
    record.learned.find((x) => x.seat === seat && x.card === card && x.end === null);
  const observe = (s: GameState): void => {
    for (const e of s.events) {
      switch (e.type) {
        case 'round_started':
          if (record.kept.length === 0) record.kept = s.players.flatMap((x) => x.hand);
          if (e.round > 1) record.emptySlots.push(shelfSlotsOf(s) - s.shelf.length);
          break;
        case 'game_ended':
          record.emptySlots.push(shelfSlotsOf(s) - s.shelf.length);
          break;
        case 'worker_placed':
          space = e.space;
          break;
        case 'card_learned':
          record.learned.push({
            ...{ card: e.card, seat: e.seat, as: e.as, round: s.round, space, uses: 0, end: null },
            position: (e.seat - s.startPlayer + s.playerCount) % s.playerCount,
          });
          break;
        case 'secret_taught': {
          const taught = inPlay(e.seat, e.card);
          if (taught) taught.end = 'taught';
          break;
        }
        case 'became_staple': {
          const secret =
            e.founder === null ? undefined : record.learned.find((x) => x.card === e.card);
          if (secret && secret.end === null) secret.end = 'used_up';
          record.shelved.push({ card: e.card, founder: e.founder, from: s.round, to: null });
          break;
        }
        case 'staple_retired': {
          const staple = record.shelved.find((x) => x.card === e.card);
          if (staple) staple.to = s.round;
          break;
        }
        case 'card_used': {
          const { via } = e.source;
          // 盗んで使ったときは、盗まれた秘伝ではなく、盗んだ側のカードの1回と数える。
          const stolen = via === 'steal' || via === 'staple_steal';
          const card = stolen ? copierOf(s) : e.source.card;
          if (via === 'own' || via === 'steal') {
            const used = inPlay(e.seat, card);
            if (used) used.uses += 1;
          } else {
            record.stapleUses[card] = (record.stapleUses[card] ?? 0) + 1;
          }
          break;
        }
      }
    }
  };
  return { record, observe };
};

const cardsOf = (g: GameRecord): CardRecord => {
  if (!g.cards) throw new Error('カードの記録がない');
  return g.cards;
};
const round3 = (n: number) => Math.round(n * 1e3) / 1e3;
const share = (n: number, all: number) => (all === 0 ? 0 : round3(n / all));

/** 普通の対局のカードの指標(問5・問6) */
export const summarizeCards = (records: GameRecord[], seasonEnds: number[], rounds: number) => {
  const games = records.filter((g) => g.anomaly === null);
  const players = games[0]?.seats.length ?? 0;
  const all = games.flatMap((g) => cardsOf(g).learned);
  const kept = games.flatMap((g) => cardsOf(g).kept);
  const shelved = games.flatMap((g) => cardsOf(g).shelved);
  const season = (round: number) => seasonEnds.findIndex((end) => round <= end);
  const perSeat = (f: (x: LearnedCard) => boolean) =>
    estimate(games.map((g) => cardsOf(g).learned.filter(f).length / players));
  const used = (xs: LearnedCard[]) => round3(mean(xs.map((x) => x.uses)));
  const lived = (x: ShelvedCard) => (x.to ?? rounds) - x.from;
  const stapleUses = (card: CardKey) =>
    games.reduce((n, g) => n + (cardsOf(g).stapleUses[card] ?? 0), 0);
  const secondSpecialty = games.flatMap((g) =>
    g.seats.map(
      (_, seat) =>
        cardsOf(g).learned.filter((x) => x.seat === seat && x.as === 'specialty')[1]?.round ?? null,
    ),
  );
  const finished = secondSpecialty.filter((x) => x !== null);
  const orderAverage = (f: (x: LearnedCard) => boolean) =>
    Array.from({ length: players }, (_, order) =>
      estimate(
        games.map(
          (g) => cardsOf(g).learned.filter((x) => f(x) && g.seats[x.seat]?.order === order).length,
        ),
      ),
    );
  return {
    learnedPerSeat: {
      all: perSeat(() => true),
      secret: perSeat((x) => x.as === 'secret'),
      specialty: perSeat((x) => x.as === 'specialty'),
    },
    learnedByOrder: orderAverage(() => true),
    secondSpecialty: {
      share: share(finished.length, secondSpecialty.length),
      round: round3(mean(finished)),
    },
    /** 覚えたマスごとの、節ごとの枚数(1局あたり)と、置いた席の手番順の割合 */
    learnSpaces: Object.fromEntries(
      (['master', 'rooster'] as const).map((space) => {
        const xs = all.filter((x) => x.space === space);
        return [
          space,
          {
            seasons: seasonEnds.map((_, i) =>
              share(xs.filter((x) => season(x.round) === i).length, games.length),
            ),
            positions: Array.from({ length: players }, (_, i) =>
              share(xs.filter((x) => x.position === i).length, xs.length),
            ),
          },
        ];
      }),
    ),
    shelf: {
      shelved: estimate(games.map((g) => cardsOf(g).shelved.filter((x) => x.from > 0).length)),
      retired: estimate(games.map((g) => cardsOf(g).shelved.filter((x) => x.to !== null).length)),
      rounds: round3(mean(shelved.map(lived))),
      emptySlots: seasonEnds.map((end, i) =>
        round3(
          mean(games.flatMap((g) => cardsOf(g).emptySlots.slice(seasonEnds[i - 1] ?? 0, end))),
        ),
      ),
    },
    cards: Object.fromEntries(
      CARD_KEYS.map((card) => {
        const mine = all.filter((x) => x.card === card);
        const secrets = mine.filter((x) => x.as === 'secret');
        const specialties = mine.filter((x) => x.as === 'specialty');
        const staples = shelved.filter((x) => x.card === card);
        const keptCount = kept.filter((x) => x === card).length;
        return [
          card,
          {
            kept: keptCount,
            learned: mine.length,
            learnedShare: share(mine.length, keptCount),
            specialtyShare: share(specialties.length, mine.length),
            round: round3(mean(mine.map((x) => x.round))),
            secretUses: used(secrets),
            usedUp: share(secrets.filter((x) => x.end === 'used_up').length, secrets.length),
            specialtyUses: used(specialties),
            specialtyUsesPerRound: share(
              specialties.reduce((n, x) => n + x.uses, 0),
              specialties.reduce((n, x) => n + rounds - x.round + 1, 0),
            ),
            stapled: staples.length,
            stapleRounds: round3(mean(staples.map(lived))),
            stapleUsesPerRound: share(
              stapleUses(card),
              staples.reduce((n, x) => n + lived(x), 0),
            ),
          },
        ];
      }),
    ),
  };
};

const pairsOf = (records: GameRecord[], base: GameRecord[]) => {
  const bySeed = new Map(base.map((g) => [g.seed, g]));
  return records.map((g) => {
    const other = bySeed.get(g.seed);
    if (!other || g.seats.some((s, i) => s.order !== other.seats[i]?.order)) {
      throw new Error(`組になる対局がない: ${g.seed}`);
    }
    return { g, other };
  });
};
const total = (g: GameRecord, seat: number) => g.seats[seat]?.total ?? 0;
const byOrder = (g: GameRecord, order: number) =>
  g.seats.find((s) => s.order === order)?.total ?? 0;

/** S1-D: カードを場に置いた席の得点の、置かない対局の同じ席との差 */
export const compareField = (records: GameRecord[], base: GameRecord[]) => {
  const pairs = pairsOf(records, base);
  const placed = records.map((g) => cardsOf(g).learned[0]);
  const { card, as } = placed[0] ?? {};
  if (!card || !as) throw new Error('場に置いたカードがない');
  const seatOf = (g: GameRecord) => cardsOf(g).learned[0]?.seat ?? 0;
  const others = (g: GameRecord, seat: number) =>
    mean(g.seats.filter((_, i) => i !== seat).map((s) => s.total));
  const value = CARD_VALUES[card];
  const { rules, cards } = DEFAULT_DATA;
  return {
    card,
    as,
    gain: estimate(pairs.map(({ g, other }) => total(g, seatOf(g)) - total(other, seatOf(g)))),
    rivals: estimate(pairs.map(({ g, other }) => others(g, seatOf(g)) - others(other, seatOf(g)))),
    uses: estimate(placed.map((x) => x?.uses ?? 0)),
    usedUp: share(placed.filter((x) => x?.end === 'used_up').length, placed.length),
    /** 見積もりの得点(balance.md)。1点は金4 */
    expected: round3(
      as === 'specialty'
        ? (value.round * rules.rounds) / rules.scoreCoinsPerPoint
        : value.total / rules.scoreCoinsPerPoint + rules.founderReputation,
    ),
    flavor: cards[card].uses,
  };
};

/** S1-E: 初期定番を入れ替えた対局の、入れ替えない対局との差 */
export const compareStaple = (records: GameRecord[], base: GameRecord[], card: CardKey) => {
  const pairs = pairsOf(records, base);
  const last = (base[0]?.seats.length ?? 1) - 1;
  const diff = (f: (g: GameRecord) => number) =>
    estimate(pairs.map(({ g, other }) => f(g) - f(other)));
  const mine = records.flatMap((g) => cardsOf(g).shelved.find((x) => x.card === card) ?? []);
  return {
    card,
    all: diff((g) => mean(g.seats.map((s) => s.total))),
    firstMinusLast: diff((g) => byOrder(g, 0) - byOrder(g, last)),
    rounds: round3(mean(mine.map((x) => (x.to ?? DEFAULT_DATA.rules.rounds) - x.from))),
    uses: round3(mean(records.map((g) => cardsOf(g).stapleUses[card] ?? 0))),
  };
};
