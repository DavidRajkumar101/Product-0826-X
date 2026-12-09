import { Paise } from "./money";

export interface OfferForRanking {
  offerId: string;
  /** Total landed cost, so ranking compares what the customer actually pays. */
  totalLandedCostPaise: Paise;
  /** Straight-line distance in metres for discovery-based ranking. */
  distanceM: number;
  /** 0..5. Use 0 and `hasRating=false` when there is no reliable rating. */
  rating: number;
  hasRating?: boolean;
  etaMinutes: number;
}

export interface RankingWeights {
  price: number;
  distance: number;
  rating: number;
  eta: number;
}

export const DEFAULT_WEIGHTS: RankingWeights = {
  price: 0.5,
  distance: 0.2,
  rating: 0.15,
  eta: 0.15,
};

export interface RankedOffer<T extends OfferForRanking> {
  offer: T;
  rank: number;
  /** Lower is better. */
  score: number;
  factors: {
    price: number;
    distance: number;
    rating: number;
    eta: number;
  };
}

function normalise(values: number[]): number[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (max === min) return values.map(() => 0);
  return values.map((value) => (value - min) / (max - min));
}

function assertWeights(weights: RankingWeights): void {
  const total = weights.price + weights.distance + weights.rating + weights.eta;
  if (Math.abs(total - 1) > 1e-9) {
    throw new Error(`ranking weights must sum to 1, received ${total}`);
  }
  for (const [key, value] of Object.entries(weights)) {
    if (value < 0) throw new Error(`weight ${key} cannot be negative`);
  }
}

/**
 * Transparent ranking: the returned `factors` are exactly what produced the
 * score, so the UI can explain a recommendation instead of hiding it.
 */
export function rankOffers<T extends OfferForRanking>(
  offers: T[],
  weights: RankingWeights = DEFAULT_WEIGHTS,
): RankedOffer<T>[] {
  assertWeights(weights);
  if (offers.length === 0) return [];

  const price = normalise(offers.map((offer) => offer.totalLandedCostPaise));
  const distance = normalise(offers.map((offer) => offer.distanceM));
  const eta = normalise(offers.map((offer) => offer.etaMinutes));
  const ratingValues = offers.map((offer) => (offer.hasRating === false ? 0 : offer.rating));
  const rating = normalise(ratingValues).map((value) => (ratingValues.length ? value : 0));

  const ranked = offers.map((offer, index) => {
    // Rating is inverted: higher rating should reduce the score.
    const invertedRating = 1 - (rating[index] ?? 0);
    const factors = {
      price: price[index] ?? 0,
      distance: distance[index] ?? 0,
      rating: invertedRating,
      eta: eta[index] ?? 0,
    };
    const score =
      weights.price * factors.price +
      weights.distance * factors.distance +
      weights.rating * factors.rating +
      weights.eta * factors.eta;
    return { offer, score, factors, rank: 0 };
  });

  ranked.sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return a.offer.offerId.localeCompare(b.offer.offerId);
  });
  ranked.forEach((entry, index) => {
    entry.rank = index + 1;
  });
  return ranked;
}
