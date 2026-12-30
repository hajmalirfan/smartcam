/**
 * Save a Blob as a file through a temporary object URL + invisible anchor.
 * Works for the authenticated PDF report fetched through apiBlob().
 */
export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.rel = 'noopener'
  link.style.display = 'none'
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

/** Make sure a fetched PDF comes back as a Blob with the right MIME type. */
export function asPdfBlob(data) {
  if (data instanceof Blob) {
    return data.type === 'application/pdf' ? data : new Blob([data], { type: 'application/pdf' })
  }
  return new Blob([data], { type: 'application/pdf' })
}
