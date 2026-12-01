'use client'

import { useCallback, useEffect, useState } from 'react'
import { DashboardPanel } from '@/app/dashboard/account/dashboard-panel'
import { useAdminSiteScope } from '@/hooks/use-admin-site-scope'
import {
  glassPillToggleActive,
  glassPillToggleIdle,
} from '@/lib/glass-ui'
import {
  defaultSiteSchedulingCustomizationSettings,
  type SiteSchedulingCustomizationSettings,
} from '@/lib/site-scheduling-customization'

const pillActive = glassPillToggleActive
const pillIdle = glassPillToggleIdle

const numberInputClass =
  'glass-pill glass-pill-idle inline-flex h-[2.375rem] w-[4.5rem] shrink-0 items-center justify-center px-3 text-center text-sm tabular-nums text-white disabled:opacity-50'

const sectionStackClass = 'space-y-3'
const labelClass = 'shrink-0 text-sm font-medium text-white'
const controlRowClass = 'flex flex-wrap items-center gap-2'
const titledRowClass = 'flex flex-wrap items-center gap-x-3 gap-y-2'

export function AutomaticSchedulingCustomizationSection() {
  const { siteFetch, adminSiteId } = useAdminSiteScope()
  const [settings, setSettings] = useState<SiteSchedulingCustomizationSettings | null>(null)
  const [altitudeInput, setAltitudeInput] = useState('30')
  const [weatherPctInput, setWeatherPctInput] = useState('90')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const applySettings = useCallback((next: SiteSchedulingCustomizationSettings) => {
    setSettings(next)
    setAltitudeInput(String(next.minAltitudeDeg))
    setWeatherPctInput(String(Math.round(next.weatherCoverageFraction * 100)))
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    setSettings(null)
    try {
      const res = await siteFetch('/api/admin/site-scheduling-customization')
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.ok !== true || !data.settings) {
        setError(
          typeof data.error === 'string' ? data.error : 'Could not load scheduling customization.'
        )
        applySettings(defaultSiteSchedulingCustomizationSettings())
        return
      }
      applySettings(data.settings as SiteSchedulingCustomizationSettings)
    } catch {
      setError('Could not load scheduling customization.')
      applySettings(defaultSiteSchedulingCustomizationSettings())
    } finally {
      setLoading(false)
    }
  }, [siteFetch, applySettings])

  useEffect(() => {
    void load()
  }, [load, adminSiteId])

  const persist = useCallback(
    async (next: SiteSchedulingCustomizationSettings) => {
      setSaving(true)
      setError(null)
      setMessage(null)
      try {
        const res = await siteFetch('/api/admin/site-scheduling-customization', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(next),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || data?.ok !== true || !data.settings) {
          setError(
            typeof data.error === 'string' ? data.error : 'Could not save scheduling customization.'
          )
          return
        }
        applySettings(data.settings as SiteSchedulingCustomizationSettings)
        setMessage('Saved.')
      } catch {
        setError('Could not save scheduling customization.')
      } finally {
        setSaving(false)
      }
    },
    [siteFetch, applySettings]
  )

  const update = useCallback(
    (patch: Partial<SiteSchedulingCustomizationSettings>) => {
      const base = settings ?? defaultSiteSchedulingCustomizationSettings()
      const next = { ...base, ...patch }
      applySettings(next)
      void persist(next)
    },
    [settings, applySettings, persist]
  )

  function commitAltitude() {
    const n = Number(altitudeInput)
    if (!Number.isFinite(n) || n < 0 || n > 90) {
      setError('Altitude must be between 0 and 90°.')
      setAltitudeInput(String(settings?.minAltitudeDeg ?? 30))
      return
    }
    update({ minAltitudeDeg: Math.round(n * 10) / 10 })
  }

  function commitWeatherPct() {
    const n = Number(weatherPctInput)
    if (!Number.isFinite(n) || n < 10 || n > 100) {
      setError('Weather coverage must be between 10 and 100%.')
      setWeatherPctInput(String(Math.round((settings?.weatherCoverageFraction ?? 0.9) * 100)))
      return
    }
    update({ weatherCoverageFraction: Math.round(n) / 100 })
  }

  return (
    <DashboardPanel title="Automatic Scheduling Customization">
      {error ? <p className="mb-2 text-sm text-red-400">{error}</p> : null}
      {message ? <p className="mb-2 text-sm text-emerald-400">{message}</p> : null}
      {!settings && loading ? (
        <p className="text-sm text-gray-500">Loading…</p>
      ) : settings ? (
        <div className="boxed-fields space-y-4">
          <div className={sectionStackClass}>
            <div className={titledRowClass}>
              <p className={labelClass}>Moon avoidance</p>
              <div className={controlRowClass}>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => update({ moonAvoidanceEnabled: true })}
                  className={settings.moonAvoidanceEnabled ? pillActive : pillIdle}
                >
                  On
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => update({ moonAvoidanceEnabled: false })}
                  className={!settings.moonAvoidanceEnabled ? pillActive : pillIdle}
                >
                  Off
                </button>
              </div>
            </div>
          </div>

          <div className={`${sectionStackClass} border-t border-gray-800 pt-4`}>
            <div className={titledRowClass}>
              <p className={labelClass}>Minimum altitude</p>
              <div className={controlRowClass}>
                <input
                  type="text"
                  inputMode="decimal"
                  value={altitudeInput}
                  disabled={saving}
                  onChange={(e) => setAltitudeInput(e.target.value)}
                  onBlur={() => commitAltitude()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur()
                    }
                  }}
                  className={numberInputClass}
                  aria-label="Minimum altitude in degrees"
                />
                <span className="text-sm text-gray-400">°</span>
              </div>
            </div>
          </div>

          <div className={`${sectionStackClass} border-t border-gray-800 pt-4`}>
            <div className={titledRowClass}>
              <p className={labelClass}>Weather coverage required</p>
              <div className={controlRowClass}>
                <input
                  type="text"
                  inputMode="numeric"
                  value={weatherPctInput}
                  disabled={saving}
                  onChange={(e) => setWeatherPctInput(e.target.value)}
                  onBlur={() => commitWeatherPct()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.currentTarget.blur()
                    }
                  }}
                  className={numberInputClass}
                  aria-label="Weather coverage percent"
                />
                <span className="text-sm text-gray-400">%</span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </DashboardPanel>
  )
}
