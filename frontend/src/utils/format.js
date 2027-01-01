import { getLocale } from '../i18n'

export function formatDateTime(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString(getLocale(), {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleDateString(getLocale(), { month: 'short', day: 'numeric', year: 'numeric' })
}

export function formatPercent(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '—'
  return `${Math.round(value * 100)}%`
}

export function initialsFor(name, email) {
  const source = (name || email || 'A').trim()
  const parts = source.split(/[\s@._-]+/).filter(Boolean)
  const letters = parts
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
  return (letters || source[0] || 'A').toUpperCase()
}
