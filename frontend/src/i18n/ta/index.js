import common from './common'
import patient from './patient'
import admin from './admin'
import chat from './chat'
import backend, { BACKEND_PATTERNS } from './backend'

export { BACKEND_PATTERNS }

/**
 * Tamil dictionary keyed by the English source string. Keeping the English
 * copy as the key means components stay readable and missing entries fall back
 * to English automatically.
 */
export default {
  ...common,
  ...patient,
  ...admin,
  ...chat,
  ...backend,
}
