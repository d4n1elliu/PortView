import { useCallback, useState } from 'react'
import { Link } from 'react-router'

import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Card from '../../components/ui/Card'
import ViewSwitch from '../../components/ui/ViewSwitch'
import { useApiQuery } from '../../hooks/useApiQuery'
import PageHeader from '../../layouts/PageHeader'
import { formatDate } from '../../lib/format'
import {
  FOCUS_OUTLINE,
  HEADER_LINK,
  HEADER_SHORTCUT,
  MUTED_TEXT,
  TEXT_INPUT,
  TEXT_LINK,
} from '../../lib/styles'
import { HEALTH_SETTINGS, ROUTES } from '../../routes'
import HistoryCard from '../alerts/HistoryCard'
import HistoryLayout from '../alerts/HistoryLayout'
import HistoryRow from '../alerts/HistoryRow'
import { getHealthAlerts } from './api'
import type { AlertFilter, AlertKind, HistoryAlert } from './api'
import { describeHealthAlert, healthTones, issueLabels } from './issues'

const emailLabels = {
  off: '',
  pending: 'Email pending',
  sent: 'Email sent',
  failed: 'Email delivery failed',
  cancelled: 'Email cancelled',
}
const emptyMessages = {
  all: 'No health alerts recorded yet.',
  active: 'No active health alerts.',
  resolved: 'No resolved health alerts yet.',
}

function HealthRow({ item }: { item: HistoryAlert }) {
  const { title, detail, action, path, severity } = describeHealthAlert(item.details)
  const resolved = item.resolved_on
  return (
    <HistoryRow
      category="health"
      action={
        !resolved && (
          <Link className={TEXT_LINK + ' inline-block py-1'} to={path}>
            {action}
          </Link>
        )
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="font-semibold">{title}</h4>
        {resolved ? (
          <Badge tone="positive">Resolved</Badge>
        ) : item.awaiting_data ? (
          <Badge tone="neutral">Awaiting data</Badge>
        ) : (
          <Badge tone={healthTones[severity]}>Active · {severity}</Badge>
        )}
      </div>
      <p className="text-slate-700">{detail}</p>
      {item.awaiting_data && (
        <p className={MUTED_TEXT}>This alert stays active until PortView can check it again.</p>
      )}
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        {(item.opened_on !== item.last_seen_on || item.awaiting_data) && (
          <span>Last seen {formatDate(item.last_seen_on)}</span>
        )}
        {resolved && <span>Resolved {formatDate(resolved)}</span>}
        {item.email_status !== 'off' && <span>{emailLabels[item.email_status]}</span>}
      </div>
    </HistoryRow>
  )
}

export default function HealthAlertsScreen() {
  const [filter, setFilter] = useState<AlertFilter>('all')
  const [kind, setKind] = useState<AlertKind | ''>('')
  const [offset, setOffset] = useState(0)
  const load = useCallback(
    (signal: AbortSignal) => getHealthAlerts(filter, offset, signal, kind),
    [filter, offset, kind],
  )
  const { state, reload, isRefreshing } = useApiQuery(load, { keepPreviousData: 'reload' })
  const page = state.status === 'loaded' ? state.data : null
  const filtered = filter !== 'all' || kind

  function change(status: AlertFilter, issue: AlertKind | '') {
    setOffset(0)
    setFilter(status)
    setKind(issue)
  }

  function refresh() {
    setOffset(0)
    reload()
  }

  return (
    <>
      <PageHeader
        title="Portfolio health alerts"
        description="History updates after price refreshes. The dashboard shows live checks."
      >
        {page?.available && (
          <Link className={HEADER_SHORTCUT} to={HEALTH_SETTINGS}>
            Email preferences
          </Link>
        )}
        <Link className={HEADER_LINK} to={ROUTES.dashboard}>
          Back to dashboard
        </Link>
      </PageHeader>
      {page && !page.available ? (
        <Card
          title="Alert history"
          aside={
            <Button variant="secondary" disabled={isRefreshing} onClick={refresh}>
              Refresh
            </Button>
          }
        >
          <p className={MUTED_TEXT}>
            Personal alert history is unavailable for this account. You can still check portfolio
            health on the dashboard.
          </p>
        </Card>
      ) : (
        <HistoryLayout
          view="health"
          count={filter === 'resolved' ? page?.total : page?.active}
          label={filter === 'resolved' ? 'resolved in this view' : 'active in this view'}
          onClear={filtered ? () => change('all', '') : undefined}
          filters={
            <>
              <div className="min-w-0 space-y-1.5">
                <p className="font-medium">Alert status</p>
                <ViewSwitch<AlertFilter>
                  label="Filter health alerts"
                  options={['all', 'active', 'resolved']}
                  labels={{
                    all: 'All',
                    active: page ? `Active (${page.active})` : 'Active',
                    resolved: 'Resolved',
                  }}
                  value={filter}
                  onChange={(status) => change(status, kind)}
                />
              </div>
              <label className="min-w-0 space-y-1.5 font-medium max-sm:w-full">
                <span className="block">Issue type</span>
                <select
                  value={kind}
                  onChange={(event) => change(filter, event.target.value as AlertKind | '')}
                  className={`${TEXT_INPUT} ${FOCUS_OUTLINE} font-normal`}
                >
                  <option value="">All issue types</option>
                  {Object.entries(issueLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            </>
          }
        >
          <HistoryCard
            title="Alert history"
            listLabel="Health alerts"
            context={[
              kind && issueLabels[kind],
              filter === 'active' && 'Active only',
              filter === 'resolved' && 'Resolved only',
            ]
              .filter(Boolean)
              .join(' · ')}
            state={state}
            dayOf={(item) => item.opened_on}
            datePrefix="Opened "
            busy={isRefreshing}
            onRefresh={refresh}
            onPage={setOffset}
            empty={
              <p>
                {!page?.checked_on
                  ? 'Your first check will run after the next price refresh.'
                  : kind
                    ? 'No health alerts match these filters.'
                    : emptyMessages[filter]}
              </p>
            }
          >
            {(item) => <HealthRow item={item} />}
          </HistoryCard>
          {page?.checked_on && (
            <p className={MUTED_TEXT + ' mt-3'}>Last checked {formatDate(page.checked_on)}</p>
          )}
        </HistoryLayout>
      )}
    </>
  )
}
