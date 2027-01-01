import { translateCurrent } from '../i18n'

export const UPLOAD_ACCEPT_ATTR = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf'
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024 // 10 MB

const ALLOWED_EXTENSIONS = ['jpg', 'jpeg', 'png', 'pdf']
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'application/pdf']
const GENERIC_MIME_TYPES = ['', 'application/octet-stream']

export function fileExtension(filename = '') {
  const match = /\.([a-z0-9]+)$/i.exec(filename)
  return match ? match[1].toLowerCase() : ''
}

export function isPdfFile(file) {
  if (!file) return false
  return file.type === 'application/pdf' || fileExtension(file.name) === 'pdf'
}

/**
 * Validates a file selected for upload. Only JPG, PNG and PDF files up to 10 MB
 * are accepted, matching the backend rules.
 *
 * @param {File} file
 * @returns {{ valid: boolean, error: string }}
 */
export function validateImageFile(file) {
  if (!file) {
    return { valid: false, error: translateCurrent('Please select a file to upload.') }
  }

  const extension = fileExtension(file.name)
  const mime = String(file.type || '').toLowerCase()
  const mimeAllowed = GENERIC_MIME_TYPES.includes(mime) || ALLOWED_MIME_TYPES.includes(mime)

  if (!ALLOWED_EXTENSIONS.includes(extension) || !mimeAllowed) {
    return { valid: false, error: translateCurrent('Only JPG, PNG or PDF files are allowed.') }
  }

  if (file.size === 0) {
    return { valid: false, error: translateCurrent('The selected file is empty.') }
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return { valid: false, error: translateCurrent('File is too large. Maximum size is 10 MB.') }
  }

  return { valid: true, error: '' }
}

export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
