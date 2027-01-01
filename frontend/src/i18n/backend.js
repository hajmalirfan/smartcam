// Dictionaries are populated at runtime by ensureTamilLoaded() in ./index.js so
// the Tamil translations can be code-split into their own chunk.
let backend = {}
let backendPatterns = []

export function setBackendDictionary(dictionary, patterns) {
  backend = dictionary || {}
  backendPatterns = patterns || []
}

const normalize = (value) => (value === 'ta' ? 'ta' : 'en')

/**
 * Translate a backend-generated screening string into Tamil.
 *
 * Exact static messages come from `ta/backend.js`; sentences that embed class
 * names, percentages or reviewer notes are matched by pattern. Anything not
 * recognised (for example a free-text reviewer note) is returned unchanged.
 */
export function translateBackendText(text, language) {
  if (text === null || text === undefined) return ''
  const source = String(text)
  if (normalize(language) !== 'ta' || !source.trim()) return source

  if (typeof backend[source] === 'string') return backend[source]

  for (const { pattern, template } of backendPatterns) {
    const match = source.match(pattern)
    if (match) return template(match)
  }

  return source
}
