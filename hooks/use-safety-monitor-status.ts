'use client'

import { useCallback, useEffect, useState } from 'react'
import { observatorySiteFetch, useObservatorySite } from '@/components/observatory-site-provider'
import { useAdaptivePoll } from '@/hooks/use-adaptive-poll'

/** Match mount telemetry: hide Safety Status when the last sample is older than this. */
const SAFETY_TELEMETRY_STALE_MS = 15_000

export type SafetyStatusUi = 'safe' | 'unsafe'

type SafetySample = {
  connected?: boolean
  isSafe?: boolean | null
  receivedAtUtc?: string
}

/**
 * Live NINA safety-monitor status for the selected observatory.
 * Returns null when there is no fresh connected sample (do not show the UI row).
 */
export function useSafetyMonitorStatus(): SafetyStatusUi | null {
  const { siteId } = useObservatorySite()
  const [status, setStatus] = useState<SafetyStatusUi | null>(null)

  const load = useCallback(async () => {
    try {
      // Pomfret plugin posts into the default station bucket; other sites use site id.
      const path =
        siteId === 'pomfret'
          ? '/api/imaging/safety-monitor'
          : `/api/imaging/safety-monitor?stationId=${encodeURIComponent(siteId)}`
      const res = await observatorySiteFetch(path, siteId, { cache: 'no-store' })
      if (!res.ok) {
        setStatus(null)
        return
      }
      const payload = (await res.json()) as {
        ok?: boolean
        sample?: SafetySample | null
        serverNowUtc?: string
      }
      if (payload.ok !== true || !payload.sample) {
        setStatus(null)
        return
      }
      const sample = payload.sample
      const receivedAtMs = sample.receivedAtUtc ? Date.parse(sample.receivedAtUtc) : NaN
      const serverNowMs = payload.serverNowUtc ? Date.parse(payload.serverNowUtc) : NaN
      const nowMs = Number.isFinite(serverNowMs) ? serverNowMs : Date.now()
      const stale =
        !Number.isFinite(receivedAtMs) || nowMs - receivedAtMs > SAFETY_TELEMETRY_STALE_MS
      if (stale || sample.connected !== true || typeof sample.isSafe !== 'boolean') {
        setStatus(null)
        return
      }
      setStatus(sample.isSafe ? 'safe' : 'unsafe')
    } catch {
      setStatus(null)
    }
  }, [siteId])

  useEffect(() => {
    setStatus(null)
  }, [siteId])

  useAdaptivePoll('mount', load, { resetKey: siteId })

  return status
}
