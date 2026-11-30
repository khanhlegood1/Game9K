export type ArenaVote = {
  choice: "left" | "right" | "tie" | "neither";
  left_version_id: string;
  right_version_id: string;
};

export type ArenaRating = {
  versionId: string;
  rating: number;
  ratingLow: number;
  ratingHigh: number;
  uncertainty: number;
  comparisons: number;
  wins: number;
  ties: number;
  losses: number;
};

export function calculateBradleyTerry(versionIds: string[], votes: ArenaVote[]): ArenaRating[] {
  const ids = Array.from(new Set(versionIds));
  const wins = new Map(ids.map((id) => [id, 0]));
  const ties = new Map(ids.map((id) => [id, 0]));
  const losses = new Map(ids.map((id) => [id, 0]));
  const pairs = new Map<string, number>();
  const comparisons = new Map(ids.map((id) => [id, 0]));
  for (const vote of votes) {
    const left = vote.left_version_id;
    const right = vote.right_version_id;
    if (!wins.has(left) || !wins.has(right)) continue;
    if (vote.choice === "neither") continue;
    comparisons.set(left, (comparisons.get(left) || 0) + 1);
    comparisons.set(right, (comparisons.get(right) || 0) + 1);
    const key = left < right ? left + "|" + right : right + "|" + left;
    pairs.set(key, (pairs.get(key) || 0) + 1);
    if (vote.choice === "tie") {
      ties.set(left, (ties.get(left) || 0) + 1);
      ties.set(right, (ties.get(right) || 0) + 1);
      wins.set(left, (wins.get(left) || 0) + 0.5);
      wins.set(right, (wins.get(right) || 0) + 0.5);
    } else {
      const winner = vote.choice === "left" ? left : right;
      const loser = vote.choice === "left" ? right : left;
      wins.set(winner, (wins.get(winner) || 0) + 1);
      losses.set(loser, (losses.get(loser) || 0) + 1);
    }
  }
  const strength = new Map(ids.map((id) => [id, 1]));
  for (let iteration = 0; iteration < 120; iteration += 1) {
    const next = new Map<string, number>();
    for (const id of ids) {
      let denominator = 0;
      for (const [key, count] of pairs) {
        const [a, b] = key.split("|");
        if (id !== a && id !== b) continue;
        denominator += count / ((strength.get(a) || 1) + (strength.get(b) || 1));
      }
      next.set(id, ((wins.get(id) || 0) + 0.5) / (denominator + 0.5));
    }
    const logs = ids.map((id) => Math.log(next.get(id) || 1));
    const geometricMean = Math.exp(logs.reduce((sum, value) => sum + value, 0) / Math.max(1, logs.length));
    for (const id of ids) strength.set(id, (next.get(id) || 1) / geometricMean);
  }
  const information = new Map(ids.map((id) => [id, 0]));
  for (const [key, count] of pairs) {
    const [a, b] = key.split("|");
    const sa = strength.get(a) || 1;
    const sb = strength.get(b) || 1;
    const p = sa / (sa + sb);
    const info = count * p * (1 - p);
    information.set(a, (information.get(a) || 0) + info);
    information.set(b, (information.get(b) || 0) + info);
  }
  return ids.map((versionId) => {
    const rating = 1000 + 400 * Math.log10(strength.get(versionId) || 1);
    const info = information.get(versionId) || 0;
    const standardError = info > 0 ? 1 / Math.sqrt(info) : 2;
    const margin = 1.96 * (400 / Math.LN10) * standardError;
    return {
    versionId,
    rating: Math.round(rating),
    ratingLow: Math.round(rating - margin),
    ratingHigh: Math.round(rating + margin),
    uncertainty: Math.round(margin),
    comparisons: comparisons.get(versionId) || 0,
    wins: wins.get(versionId) || 0,
    ties: ties.get(versionId) || 0,
    losses: losses.get(versionId) || 0
  };
  }).sort((a, b) => b.rating - a.rating || b.comparisons - a.comparisons);
}
