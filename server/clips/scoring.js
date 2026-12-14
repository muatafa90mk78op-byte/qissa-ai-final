// Explainable Clip Potential Score (spec §07.3). Weights are an initial product
// hypothesis, not a prediction of views: the result is an internal content-potential
// estimate and must be labelled that way in the UI.
export const SCORE_WEIGHTS = {
  hook: 0.25,
  clarity: 0.2,
  payoff: 0.2,
  completeness: 0.15,
  delivery: 0.1,
  visual: 0.1,
}

export const SCORE_DIMENSIONS = Object.keys(SCORE_WEIGHTS)

/**
 * Combine per-dimension ratings (each 0-100) into a 0-100 score plus the
 * breakdown behind it. Missing or out-of-range ratings are rejected rather than
 * defaulted, so a score can never be produced from invented inputs.
 */
export function computeClipScore(components) {
  if (!components || typeof components !== 'object') {
    throw new RangeError('SCORE_COMPONENTS_REQUIRED')
  }
  const breakdown = {}
  let total = 0
  for (const key of SCORE_DIMENSIONS) {
    const value = components[key]
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
      throw new RangeError(`SCORE_COMPONENT_INVALID:${key}`)
    }
    breakdown[key] = { value, weight: SCORE_WEIGHTS[key], contribution: value * SCORE_WEIGHTS[key] }
    total += value * SCORE_WEIGHTS[key]
  }
  return { score: Math.round(total), breakdown }
}

/** Overlap in seconds between two [start, end] windows. */
function overlap(a, b) {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start))
}

/**
 * Diversity filter (spec §07.4): keep the best-scoring candidates and drop any
 * that overlap an already-kept one by more than `maxOverlap` of the shorter clip.
 * Returns fewer than `limit` when there are not enough distinct strong moments.
 */
export function selectDiverse(candidates, { limit = 4, minScore = 0, maxOverlap = 0.3 } = {}) {
  const kept = []
  const sorted = [...candidates].filter((c) => c.score >= minScore).sort((a, b) => b.score - a.score)
  for (const cand of sorted) {
    const tooClose = kept.some((k) => {
      const shorter = Math.min(k.end - k.start, cand.end - cand.start)
      return shorter > 0 && overlap(k, cand) / shorter > maxOverlap
    })
    if (!tooClose) kept.push(cand)
    if (kept.length >= limit) break
  }
  return kept
}
