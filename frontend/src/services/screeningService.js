import { apiBlob, apiRequest } from './api'

function buildImageForm(file, source) {
  const formData = new FormData()
  formData.append('file', file, file.name)
  formData.append('source', source)
  return formData
}

export const screeningService = {
  /**
   * POST /screenings - stores the image and runs the four-stage pipeline
   * (quality checks -> AI classification -> ACCEPT / REVIEW / REJECT).
   * Returns the saved screening result, class probabilities, quality report
   * and the report that was created (if any).
   */
  async createScreening(file, { source = 'upload', signal } = {}) {
    return apiRequest('/screenings', {
      method: 'POST',
      body: buildImageForm(file, source),
      signal,
    })
  },

  /** GET /screenings/:id - reload one of the signed-in patient's screenings. */
  async getScreening(screeningId, { signal } = {}) {
    return apiRequest(`/screenings/${encodeURIComponent(screeningId)}`, { signal })
  },

  /** GET /screenings?limit= - the signed-in patient's screening history. */
  async list({ limit = 20, signal } = {}) {
    const payload = await apiRequest(`/screenings?limit=${encodeURIComponent(limit)}`, { signal })
    return Array.isArray(payload) ? payload : []
  },

  /** GET /screenings/:id/image - the stored eye photo as a Blob (auth required). */
  async getScreeningImage(screeningId, { signal } = {}) {
    return apiBlob(`/screenings/${encodeURIComponent(screeningId)}/image`, { signal })
  },

  /**
   * GET /screenings/:id/report.pdf - the PDF report generated from the stored
   * analysis (quality checks, classifier output and decision) as a Blob.
   */
  async getReportPdf(screeningId, { signal } = {}) {
    return apiBlob(`/screenings/${encodeURIComponent(screeningId)}/report.pdf`, { signal })
  },

  /**
   * POST /images/upload - stores a camera-captured photo or a chosen
   * JPG / PNG / PDF file without running the screening pipeline.
   */
  async uploadImage(file, { source = 'upload', signal } = {}) {
    return apiRequest('/images/upload', {
      method: 'POST',
      body: buildImageForm(file, source),
      signal,
    })
  },
}
