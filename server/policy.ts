import type { Evidence, Recommendation, ReviewAction, ReviewRequest } from '../shared/contracts.js'

// The supervisor has already validated individual reports. A provider can only
// propose an outcome. It cannot set the mode, clear a missing report or act.
export function automaticAction(
  mode: ReviewRequest['mode'],
  evidence: Evidence,
  advice: Recommendation | null,
): ReviewAction | null {
  if (mode !== 'exceptions' || advice?.outcome !== 'approve') return null
  for (const key of ['documents', 'identity', 'risk'] as const) {
    const checks = evidence[key]
    if (!checks || checks.length !== 3 || checks.some((item) => item.status !== 'pass')) return null
  }
  return {
    decision: 'approve',
    reason: 'All nine checks passed and the recommendation supports approval.',
  }
}
