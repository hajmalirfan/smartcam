import { apiBlob, apiRequest } from './api'

function withQuery(path, params) {
  const query = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value))
  })
  const suffix = query.toString()
  return suffix ? `${path}?${suffix}` : path
}

export const adminService = {
  /** GET /admin/overview - counters, 7-day activity, class distribution and model info. */
  async getOverview({ signal } = {}) {
    return apiRequest('/admin/overview', { signal })
  },

  /** GET /admin/users - patient and administrator accounts with screening counts. */
  async listUsers({ search = '', limit = 100, signal } = {}) {
    const payload = await apiRequest(withQuery('/admin/users', { search, limit }), { signal })
    return Array.isArray(payload) ? payload : []
  },

  /** PATCH /admin/users/:id/status - activate or deactivate an account. */
  async updateUserStatus(userId, isActive) {
    return apiRequest(`/admin/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
      body: { is_active: Boolean(isActive) },
    })
  },

  /** GET /admin/screenings - screening history across every patient. */
  async listScreenings({ decision = '', search = '', limit = 50, signal } = {}) {
    const payload = await apiRequest(
      withQuery('/admin/screenings', { decision, search, limit }),
      { signal },
    )
    return Array.isArray(payload) ? payload : []
  },

  /** GET /screenings/review-queue - HUMAN REVIEW cases awaiting a specialist. */
  async listReviewQueue({ signal } = {}) {
    const payload = await apiRequest('/screenings/review-queue', { signal })
    return Array.isArray(payload) ? payload : []
  },

  /** POST /screenings/:id/review - accept or reject a pending HUMAN REVIEW result. */
  async reviewScreening(screeningId, decision, note) {
    return apiRequest(`/screenings/${encodeURIComponent(screeningId)}/review`, {
      method: 'POST',
      body: { decision, note: note || null },
    })
  },

  /** GET /admin/screenings/:id/image - authenticated eye image for a review case. */
  async getScreeningImage(screeningId, { signal } = {}) {
    return apiBlob(`/admin/screenings/${encodeURIComponent(screeningId)}/image`, { signal })
  },
}
