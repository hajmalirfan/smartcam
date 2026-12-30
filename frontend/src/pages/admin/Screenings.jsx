import { useCallback, useEffect, useState } from 'react'
import Loader from '../../components/common/Loader'
import ScreeningTable from '../../components/admin/ScreeningTable'
import { AlertIcon, DocumentIcon } from '../../components/common/icons'
import { adminService } from '../../services/adminService'

const DECISION_OPTIONS = [
  { value: '', label: 'All decisions' },
  { value: 'accept', label: 'Accepted' },
  { value: 'review', label: 'Human review' },
  { value: 'reject', label: 'Rejected' },
]

export default function Screenings() {
  const [screenings, setScreenings] = useState([])
  const [decision, setDecision] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('loading') // loading | ready | error
  const [error, setError] = useState('')

  const loadScreenings = useCallback(
    async (signal) => {
      setStatus('loading')
      setError('')
      try {
        const items = await adminService.listScreenings({
          decision,
          search: query,
          limit: 100,
          signal,
        })
        if (signal?.aborted) return
        setScreenings(items)
        setStatus('ready')
      } catch (err) {
        if (signal?.aborted) return
        setError(err?.message || 'Unable to load screenings. Please try again.')
        setStatus('error')
      }
    },
    [decision, query],
  )

  useEffect(() => {
    const controller = new AbortController()
    loadScreenings(controller.signal)
    return () => controller.abort()
  }, [loadScreenings])

  function handleSearch(event) {
    event.preventDefault()
    const next = searchInput.trim()
    if (next === query) loadScreenings()
    else setQuery(next)
  }

  return (
    <div className="patient-page admin-page">
      <div className="page-heading">
        <div>
          <h2>Screenings</h2>
          <p>Every AI eye-screening run across all patients, newest first.</p>
        </div>
        {status === 'ready' ? (
          <span className="count-pill">
            {screenings.length} {screenings.length === 1 ? 'screening' : 'screenings'}
          </span>
        ) : null}
      </div>

      <section className="panel-card" aria-labelledby="admin-screenings-heading">
        <div className="panel-card__header">
          <div>
            <h3 id="admin-screenings-heading">Screening history</h3>
            <p>Latest 100 runs matching the filters below.</p>
          </div>
        </div>

        <div className="admin-toolbar">
          <div className="admin-toolbar__filters">
            <select
              className="admin-select"
              aria-label="Filter by decision"
              value={decision}
              onChange={(event) => setDecision(event.target.value)}
            >
              {DECISION_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <form className="admin-toolbar__search" onSubmit={handleSearch} role="search">
              <input
                type="search"
                className="admin-input"
                placeholder="Search by patient name or email"
                aria-label="Search screenings by patient name or email"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
              />
              <button type="submit" className="btn btn--soft">
                Search
              </button>
            </form>
          </div>
        </div>

        {status === 'loading' ? (
          <div className="admin-table-state" aria-busy="true">
            <Loader label="Loading screenings..." />
          </div>
        ) : null}

        {status === 'error' ? (
          <div className="empty-state" role="alert">
            <span className="empty-state__icon empty-state__icon--danger">
              <AlertIcon />
            </span>
            <h4>Could not load screenings</h4>
            <p>{error}</p>
            <div className="empty-state__actions">
              <button type="button" className="btn btn--primary" onClick={() => loadScreenings()}>
                Try Again
              </button>
            </div>
          </div>
        ) : null}

        {status === 'ready' && screenings.length === 0 ? (
          <div className="empty-state">
            <span className="empty-state__icon">
              <DocumentIcon />
            </span>
            <h4>No screenings found</h4>
            <p>
              {decision || query
                ? 'No screening matches these filters. Try changing the decision or search.'
                : 'Patient screening runs will appear here once images are submitted.'}
            </p>
          </div>
        ) : null}

        {status === 'ready' && screenings.length > 0 ? (
          <ScreeningTable items={screenings} />
        ) : null}
      </section>
    </div>
  )
}
