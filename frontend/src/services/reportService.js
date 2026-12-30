import { apiRequest } from './api'

function normalizeReport(item) {
  return {
    id: item.id,
    title: item.title || 'Eye Screening Report',
    riskLevel: item.risk_level ?? item.riskLevel ?? null,
    summary: item.summary ?? null,
    recommendation: item.recommendation ?? null,
    createdAt: item.created_at ?? item.createdAt ?? null,
    screeningId: item.screening_id ?? item.screeningId ?? null,
  }
}

export const reportService = {
  /** GET /reports — the signed-in patient's screening reports. */
  async list({ signal } = {}) {
    const payload = await apiRequest('/reports', { signal })
    const items = Array.isArray(payload) ? payload : payload?.reports ?? payload?.items ?? []
    return items.map(normalizeReport)
  },
}
