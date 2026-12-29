import { currentObservatorySite } from '@/lib/observatory-site-scope'
import { currentSchedulingCustomization } from '@/lib/site-scheduling-customization'
import { getTonightSchedulingWindow } from '@/lib/sunrise-window'

const KMH_TO_MS = 1 / 3.6

export const TONIGHT_WEATHER_MAX_CLOUD_PERCENT = 10
export const TONIGHT_WEATHER_MAX_PRECIP_PROBABILITY = 10
export const NIGHTWIDE_PRECIPITATION_BLOCK_PROBABILITY = 80
/** Open-Meteo hourly snowfall (cm). At/above this → nightwide global hard block. */
export const NIGHTWIDE_SEVERE_SNOWFALL_CM = 1
export const MIN_SESSION_WEATHER_COVERAGE_FRACTION = 0.9
export const TONIGHT_WEATHER_MAX_WIND_MS = 10
/** Finish buffer before precip ≥10% or any snowfall > 0. */
export const FORECAST_PRECIPITATION_FINISH_BUFFER_MS = 2 * 60 * 60 * 1000

export type WeatherNotPermittedReason = 'cloud' | 'rain' | 'wind' | 'snow'

export type HourWeatherSample = {
  cloudCover: number
  precipProbability: number
  windSpeedMs: number
  /** Open-Meteo hourly snowfall (cm). Any forecast snow blocks the hour. */
  snowfallCm: number
}

export type HourlyForecastSample = HourWeatherSample & {
  hourStartSec: number
}

export type PrecipitationForecastHour = Pick<HourlyForecastSample, 'hourStartSec' | 'precipProbability'>

/** A severe forecast anywhere in the civil sunset-to-sunrise night vetoes the entire night. */
export function findNightwideSeverePrecipitationHour<T extends PrecipitationForecastHour>(
  samples: T[],
  sunsetSec: number,
  sunriseSec: number
): T | undefined {
  if (!Number.isFinite(sunsetSec) || !Number.isFinite(sunriseSec) || sunriseSec <= sunsetSec) return undefined
  return [...samples]
    .filter((h) => h.hourStartSec < sunriseSec && h.hourStartSec + 3600 > sunsetSec)
    .sort((a, b) => a.hourStartSec - b.hourStartSec)
    .find((h) => Number.isFinite(h.precipProbability) && h.precipProbability >= NIGHTWIDE_PRECIPITATION_BLOCK_PROBABILITY)
}

export type SnowfallForecastHour = Pick<HourlyForecastSample, 'hourStartSec' | 'snowfallCm'>

/** Severe snowfall (cm/h) anywhere in the civil sunset-to-sunrise night vetoes the entire night. */
export function findNightwideSevereSnowfallHour<T extends SnowfallForecastHour>(
  samples: T[],
  sunsetSec: number,
  sunriseSec: number
): T | undefined {
  if (!Number.isFinite(sunsetSec) || !Number.isFinite(sunriseSec) || sunriseSec <= sunsetSec) return undefined
  return [...samples]
    .filter((h) => h.hourStartSec < sunriseSec && h.hourStartSec + 3600 > sunsetSec)
    .sort((a, b) => a.hourStartSec - b.hourStartSec)
    .find((h) => Number.isFinite(h.snowfallCm) && h.snowfallCm >= NIGHTWIDE_SEVERE_SNOWFALL_CM)
}

/** True when this hour should start the 2h finish buffer (rain ≥10% or any snowfall). */
export function isFinishBufferHazardHour(
  sample: Pick<HourWeatherSample, 'precipProbability' | 'snowfallCm'>
): boolean {
  if (!Number.isFinite(sample.precipProbability) || sample.precipProbability >= TONIGHT_WEATHER_MAX_PRECIP_PROBABILITY) {
    return true
  }
  if (!Number.isFinite(sample.snowfallCm) || sample.snowfallCm > 0) {
    return true
  }
  return false
}

export function weatherNotPermittedReasons(sample: HourWeatherSample): WeatherNotPermittedReason[] {
  const reasons: WeatherNotPermittedReason[] = []
  if (!Number.isFinite(sample.cloudCover) || sample.cloudCover >= TONIGHT_WEATHER_MAX_CLOUD_PERCENT) {
    reasons.push('cloud')
  }
  if (
    !Number.isFinite(sample.precipProbability) ||
    sample.precipProbability >= TONIGHT_WEATHER_MAX_PRECIP_PROBABILITY
  ) {
    reasons.push('rain')
  }
  if (!Number.isFinite(sample.windSpeedMs) || sample.windSpeedMs > TONIGHT_WEATHER_MAX_WIND_MS) {
    reasons.push('wind')
  }
  if (!Number.isFinite(sample.snowfallCm) || sample.snowfallCm > 0) {
    reasons.push('snow')
  }
  return reasons
}

export function isHourWeatherPermitted(sample: HourWeatherSample): boolean {
  return weatherNotPermittedReasons(sample).length === 0
}

/**
 * Remote header "Tonight's weather prediction: Permitted".
 * True only when a remaining nautical dusk → dawn hour is weather-clear (and still inside
 * the precip/snow finish-buffer cutoff). Pre-dusk strip hours do not count. An all-cloud
 * night is Not permitted even when no nightwide hard block fires.
 */
export function evaluateGlobalTonightWeatherPermitted(input: {
  hours: HourlyForecastSample[]
  gateStartSec: number
  gateEndSec: number
  nowSec: number
}): boolean {
  const { hours, gateStartSec, gateEndSec, nowSec } = input
  if (!Number.isFinite(gateStartSec) || !Number.isFinite(gateEndSec) || gateEndSec <= gateStartSec) {
    return false
  }
  const beforeGate = nowSec < gateStartSec
  const gateHours = hours.filter(
    (h) => h.hourStartSec < gateEndSec && h.hourStartSec + 3600 > gateStartSec
  ).sort((a, b) => a.hourStartSec - b.hourStartSec)
  if (gateHours.length === 0) return false

  const countsToward = (hourStartSec: number): boolean => {
    const hourFullyEnded = hourStartSec + 3600 <= nowSec
    return beforeGate || !hourFullyEnded
  }

  const firstBufferHazard = gateHours.find(
    (h) => countsToward(h.hourStartSec) && isFinishBufferHazardHour(h)
  )
  const cutoffSec = Math.min(
    gateEndSec,
    firstBufferHazard == null
      ? gateEndSec
      : firstBufferHazard.hourStartSec - FORECAST_PRECIPITATION_FINISH_BUFFER_MS / 1000
  )
  const windOver10HourCount = gateHours.filter((h) =>
    countsToward(h.hourStartSec) && h.hourStartSec < cutoffSec &&
    (!Number.isFinite(h.windSpeedMs) || h.windSpeedMs > TONIGHT_WEATHER_MAX_WIND_MS)
  ).length
  if (windOver10HourCount > 3) return false
  for (const h of gateHours) {
    if (!countsToward(h.hourStartSec) || !isHourWeatherPermitted(h)) continue
    const start = Math.max(h.hourStartSec, gateStartSec, nowSec)
    const end = Math.min(h.hourStartSec + 3600, cutoffSec)
    if (end > start) return true
  }
  return false
}

type OpenMeteoResponse = {
  hourly?: {
    time?: number[]
    cloud_cover?: number[]
    precipitation_probability?: number[]
    wind_speed_10m?: number[]
    snowfall?: number[]
  }
  daily?: {
    sunrise?: number[]
    sunset?: number[]
  }
}

export type TonightWeatherGateResult = {
  status: 'permitted' | 'not_permitted' | 'unknown'
  reason: string
}

export type TimeInterval = { startMs: number; endMs: number }

export type TonightWeatherIntervalsResult = {
  status: 'ok' | 'unknown'
  permittedIntervals: TimeInterval[]
  nightStartMs?: number
  nightEndMs?: number
  /** Latest permitted session finish, including all estimated sequence overhead. */
  schedulingEndMs?: number
  /** First hour that triggers the 2h finish buffer (precip ≥10% or any snowfall). */
  precipitationHourStartMs?: number
  severePrecipitationHourStartMs?: number
  severePrecipitationProbability?: number
  severeSnowfallHourStartMs?: number
  severeSnowfallCm?: number
  globalHardBlocked?: boolean
  globalHardBlockReason?: string
  reason?: string
}

/** Final forecast check before handing a fresh sequence to NINA. */
export function deliveryWeatherBlockReason(
  weather: TonightWeatherIntervalsResult,
  startMs: number,
  durationSeconds: number
): string | null {
  if (weather.status !== 'ok') return weather.reason ?? 'Weather forecast unavailable.'
  if (weather.globalHardBlocked) return weather.globalHardBlockReason ?? 'Tonight blocked by global weather trigger.'
  if (!Number.isFinite(startMs) || !Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    return 'Session has no valid planned duration.'
  }
  const endMs = startMs + durationSeconds * 1000
  if (endMs > (weather.schedulingEndMs ?? weather.nightEndMs ?? 0)) {
    const cutoffMs = weather.schedulingEndMs ?? weather.nightEndMs ?? 0
    const cutoffLabel = new Date(cutoffMs).toLocaleString('en-US', {
      timeZone: currentObservatorySite().timezone,
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
    const rainCutoff =
      weather.precipitationHourStartMs != null ||
      weather.nightEndMs == null ||
      cutoffMs < weather.nightEndMs
    return rainCutoff
      ? `The session would finish after ${cutoffLabel}, the cutoff 2 hours before forecast rain or snow.`
      : `The session would finish after the scheduling cutoff at ${cutoffLabel}.`
  }
  if (!weatherCoverageOk(weather.permittedIntervals, startMs, endMs)) {
    const pct = Math.round(currentSchedulingCustomization().weatherCoverageFraction * 100)
    return `Weather-permitted coverage is below ${pct}% for the session after the latest forecast.`
  }
  return null
}

function localHourLabel(hourStartSec: number, timeZone: string): string {
  return new Date(hourStartSec * 1000).toLocaleTimeString('en-US', {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
  })
}

function globalWeatherBlockReason(
  checkedHours: HourlyForecastSample[],
  timeZone: string,
  evaluatedAtMs: number
): string {
  const stamp = new Date(evaluatedAtMs).toLocaleString('en-US', { timeZone, dateStyle: 'short', timeStyle: 'short' })
  const highWind = checkedHours.filter((h) => !Number.isFinite(h.windSpeedMs) || h.windSpeedMs > TONIGHT_WEATHER_MAX_WIND_MS)
  if (highWind.length > 3) {
    return `Global weather trigger: wind >${TONIGHT_WEATHER_MAX_WIND_MS} m/s in ${highWind.length} night hours (${highWind.map((h) => `${localHourLabel(h.hourStartSec, timeZone)}: ${Number.isFinite(h.windSpeedMs) ? `${h.windSpeedMs.toFixed(1)} m/s` : 'unavailable'}`).join(', ')}). Forecast checked ${stamp}.`
  }
  return `Global weather trigger: night blocked. Forecast checked ${stamp}.`
}

/** Build the scheduler's weather decision from the exact forecast snapshot used by the schedule UI. */
export async function getTonightWeatherPermittedIntervalsFromSamples(
  samples: HourlyForecastSample[],
  sunsetSec: number,
  sunriseSec: number,
  timeZone: string,
  nowMs = Date.now(),
  schedulingWindow?: { startMs: number; endMs: number }
): Promise<TonightWeatherIntervalsResult> {
  if (!Number.isFinite(sunsetSec) || !Number.isFinite(sunriseSec) || sunriseSec <= sunsetSec) {
    return { status: 'unknown', permittedIntervals: [], reason: 'Invalid forecast night bounds' }
  }
  const nightStartMs = schedulingWindow?.startMs ?? sunsetSec * 1000
  const nightEndMs = schedulingWindow?.endMs ?? sunriseSec * 1000
  if (!Number.isFinite(nightStartMs) || !Number.isFinite(nightEndMs) || nightEndMs <= nightStartMs) {
    return { status: 'unknown', permittedIntervals: [], reason: 'Invalid scheduling night bounds' }
  }
  const nightSamples = samples
    .filter((sample) => sample.hourStartSec * 1000 < nightEndMs && (sample.hourStartSec + 3600) * 1000 > nightStartMs)
    .sort((a, b) => a.hourStartSec - b.hourStartSec)
  if (nightSamples.length === 0) {
    return { status: 'unknown', permittedIntervals: [], reason: 'No forecast samples for tonight window' }
  }
  const beforeNight = nowMs < nightStartMs
  const checkedHours = nightSamples.filter((h) => beforeNight || (h.hourStartSec + 3600) * 1000 > nowMs)
  const severePrecipitationHour = findNightwideSeverePrecipitationHour(samples, sunsetSec, sunriseSec)
  const severeSnowfallHour = findNightwideSevereSnowfallHour(samples, sunsetSec, sunriseSec)
  const bufferHazardHour = checkedHours.find(isFinishBufferHazardHour)
  const precipitationHourStartMs = bufferHazardHour ? bufferHazardHour.hourStartSec * 1000 : undefined
  const schedulingEndMs = Math.min(
    nightEndMs,
    precipitationHourStartMs == null
      ? nightEndMs
      : precipitationHourStartMs - FORECAST_PRECIPITATION_FINISH_BUFFER_MS
  )
  const permittedIntervals = nightSamples
    .filter(isHourWeatherPermitted)
    .map((h) => ({
      startMs: Math.max(h.hourStartSec * 1000, nightStartMs),
      endMs: Math.min((h.hourStartSec + 3600) * 1000, schedulingEndMs),
    }))
    .filter((interval) => interval.endMs > interval.startMs)
  const usableHours = checkedHours.filter((h) =>
    h.hourStartSec * 1000 < schedulingEndMs && (h.hourStartSec + 3600) * 1000 > Math.max(nowMs, nightStartMs)
  )
  const highWindHours = usableHours.filter((h) => !Number.isFinite(h.windSpeedMs) || h.windSpeedMs > TONIGHT_WEATHER_MAX_WIND_MS).length
  const globalHardBlocked =
    severePrecipitationHour != null || severeSnowfallHour != null || highWindHours > 3

  let globalHardBlockReason = ''
  if (globalHardBlocked) {
    if (severePrecipitationHour) {
      globalHardBlockReason = `Global weather trigger: precipitation probability ${severePrecipitationHour.precipProbability}% at ${localHourLabel(severePrecipitationHour.hourStartSec, timeZone)} is at least 80% during the sunset-to-sunrise night. Entire night blocked.`
    } else if (severeSnowfallHour) {
      globalHardBlockReason = `Global weather trigger: snowfall ${severeSnowfallHour.snowfallCm} cm at ${localHourLabel(severeSnowfallHour.hourStartSec, timeZone)} is at least ${NIGHTWIDE_SEVERE_SNOWFALL_CM} cm/h during the sunset-to-sunrise night. Entire night blocked.`
    } else {
      globalHardBlockReason = globalWeatherBlockReason(usableHours, timeZone, nowMs)
    }
  }

  return {
    status: 'ok',
    permittedIntervals,
    nightStartMs,
    nightEndMs,
    schedulingEndMs,
    precipitationHourStartMs,
    severePrecipitationHourStartMs: severePrecipitationHour == null ? undefined : severePrecipitationHour.hourStartSec * 1000,
    severePrecipitationProbability: severePrecipitationHour?.precipProbability,
    severeSnowfallHourStartMs: severeSnowfallHour == null ? undefined : severeSnowfallHour.hourStartSec * 1000,
    severeSnowfallCm: severeSnowfallHour?.snowfallCm,
    globalHardBlocked,
    globalHardBlockReason,
  }
}

/**
 * Rule: precipitation ≥80% or snowfall ≥1 cm/h in any sunset-to-sunrise hour blocks the night.
 * Otherwise keep a two-hour finish buffer before precipitation ≥10% or any snowfall > 0,
 * and no more than three usable high-wind hours. Sessions still place only into
 * weather-permitted hours.
 *
 * Forward-looking wind gate: before sunset, all forecast night hours count. After sunset,
 * hours that have fully ended do not count — a bad past hour cannot veto the rest of the night.
 */
export async function evaluateTonightWeatherGate(): Promise<TonightWeatherGateResult> {
  const intervals = await getTonightWeatherPermittedIntervals()
  if (intervals.status !== 'ok') {
    return { status: 'unknown', reason: intervals.reason ?? 'Weather forecast unavailable' }
  }
  if (intervals.globalHardBlocked) {
    return {
      status: 'not_permitted',
      reason: intervals.globalHardBlockReason ?? 'Tonight blocked by global weather trigger.',
    }
  }
  const nowMs = Date.now()
  const gateStartMs = intervals.nightStartMs ?? 0
  const gateEndMs = intervals.schedulingEndMs ?? intervals.nightEndMs ?? Infinity
  const hasSchedulableWindow = intervals.permittedIntervals.some((interval) => {
    const start = Math.max(interval.startMs, gateStartMs, nowMs)
    const end = Math.min(interval.endMs, gateEndMs)
    return end > start
  })
  if (!hasSchedulableWindow) {
    return {
      status: 'not_permitted',
      reason: 'No weather-permitted scheduling window remains tonight.',
    }
  }
  return {
    status: 'permitted',
    reason: 'Tonight has at least one weather-permitted scheduling window.',
  }
}

export function weatherPermittedCoverageMs(
  permittedIntervals: TimeInterval[],
  startMs: number,
  endMs: number
): number {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) return 0
  let covered = 0
  for (const interval of permittedIntervals) {
    const overlapStart = Math.max(startMs, interval.startMs)
    const overlapEnd = Math.min(endMs, interval.endMs)
    if (overlapEnd > overlapStart) covered += overlapEnd - overlapStart
  }
  return covered
}

export function weatherCoverageOk(
  permittedIntervals: TimeInterval[],
  startMs: number,
  endMs: number,
  requiredFraction = currentSchedulingCustomization().weatherCoverageFraction
): boolean {
  const duration = endMs - startMs
  if (!Number.isFinite(duration) || duration <= 0) return false
  const covered = weatherPermittedCoverageMs(permittedIntervals, startMs, endMs)
  return covered >= duration * requiredFraction
}

/**
 * Open-Meteo daily sunrise[i]/sunset[i] are civil events for local calendar day i.
 * The imaging night that begins on the evening of day i is sunset[i] → sunrise[i+1].
 *
 * After local midnight we are still in that night — do NOT use sunset[0]/sunrise[1] of
 * "today's" calendar row (that is tomorrow evening's night).
 */
export function pickOpenMeteoImagingNightBounds(
  sunsetsSec: number[],
  sunrisesSec: number[],
  nowMs = Date.now()
): { sunsetSec: number; sunriseSec: number } | null {
  const nowSec = nowMs / 1000
  let upcoming: { sunsetSec: number; sunriseSec: number } | null = null

  for (let i = 0; i < sunsetsSec.length; i++) {
    const sunsetSec = Number(sunsetsSec[i])
    const sunriseSec = Number(sunrisesSec[i + 1])
    if (!Number.isFinite(sunsetSec) || !Number.isFinite(sunriseSec) || sunriseSec <= sunsetSec) {
      continue
    }
    if (sunsetSec <= nowSec && nowSec < sunriseSec) {
      return { sunsetSec, sunriseSec }
    }
    if (sunsetSec > nowSec && upcoming == null) {
      upcoming = { sunsetSec, sunriseSec }
    }
  }

  return upcoming
}

export async function getTonightWeatherPermittedIntervals(): Promise<TonightWeatherIntervalsResult> {
  const site = currentObservatorySite()
  // past_days=1 keeps yesterday's sunset after local midnight so the current imaging night
  // (previous evening → this morning) is still present in daily[].
  const url =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${site.weatherLat}&longitude=${site.weatherLon}` +
    '&hourly=cloud_cover,precipitation_probability,wind_speed_10m,snowfall' +
    '&daily=sunrise,sunset' +
    `&past_days=1&forecast_days=2&timezone=${site.timezone}&timeformat=unixtime`

  try {
    const [res] = await Promise.all([
      fetch(url, { cache: 'no-store' }),
    ])
    if (!res.ok) {
      return { status: 'unknown', permittedIntervals: [], reason: 'Weather forecast unavailable' }
    }
    const data = (await res.json()) as OpenMeteoResponse
    const times = data.hourly?.time ?? []
    const clouds = data.hourly?.cloud_cover ?? []
    const precip = data.hourly?.precipitation_probability ?? []
    const wind = data.hourly?.wind_speed_10m ?? []
    const snowfall = data.hourly?.snowfall ?? []
    const nightBounds = pickOpenMeteoImagingNightBounds(
      data.daily?.sunset ?? [],
      data.daily?.sunrise ?? []
    )
    if (
      !nightBounds ||
      times.length === 0 ||
      clouds.length !== times.length ||
      precip.length !== times.length ||
      wind.length !== times.length ||
      snowfall.length !== times.length
    ) {
      return { status: 'unknown', permittedIntervals: [], reason: 'Weather forecast data incomplete' }
    }

    const samples: HourlyForecastSample[] = times.map((hourStartSec, i) => {
      const windKmh = Number(wind[i])
      return {
        hourStartSec,
        cloudCover: Number(clouds[i]),
        precipProbability: Number(precip[i]),
        windSpeedMs: Number.isFinite(windKmh) ? windKmh * KMH_TO_MS : Number.NaN,
        snowfallCm: Number(snowfall[i]),
      }
    })
    const schedulingWindow = getTonightSchedulingWindow(new Date(), site)
    return getTonightWeatherPermittedIntervalsFromSamples(
      samples,
      nightBounds.sunsetSec,
      nightBounds.sunriseSec,
      site.timezone,
      Date.now(),
      {
        startMs: schedulingWindow.nauticalDuskUtc.getTime(),
        endMs: schedulingWindow.nauticalDawnUtc.getTime(),
      }
    )
  } catch {
    return { status: 'unknown', permittedIntervals: [], reason: 'Weather forecast evaluation failed' }
  }
}

/** Every forecast hour overlapping [startMs, endMs) must have precipitation_probability < 10% and no snowfall. */
export async function sessionWindowHourlyPrecipOk(
  startMs: number,
  endMs: number
): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
    return { ok: false, reason: 'Invalid session window.' }
  }
  const site = currentObservatorySite()
  const url =
    'https://api.open-meteo.com/v1/forecast' +
    `?latitude=${site.weatherLat}&longitude=${site.weatherLon}` +
    '&hourly=precipitation_probability,snowfall' +
    '&daily=sunrise,sunset' +
    `&past_days=1&forecast_days=2&timezone=${site.timezone}&timeformat=unixtime`
  try {
    const res = await fetch(url, { cache: 'no-store' })
    if (!res.ok) {
      return { ok: false, reason: 'Weather forecast unavailable.' }
    }
    const data = (await res.json()) as OpenMeteoResponse
    const times = data.hourly?.time ?? []
    const precip = data.hourly?.precipitation_probability ?? []
    const snowfall = data.hourly?.snowfall ?? []
    if (times.length === 0 || precip.length !== times.length || snowfall.length !== times.length) {
      return { ok: false, reason: 'Weather forecast data incomplete.' }
    }
    const nightBounds = pickOpenMeteoImagingNightBounds(data.daily?.sunset ?? [], data.daily?.sunrise ?? [])
    if (!nightBounds) return { ok: false, reason: 'Sunset-to-sunrise forecast bounds unavailable.' }
    const hourSamples = times.map((hourStartSec, i) => ({
      hourStartSec,
      precipProbability: Number(precip[i]),
      snowfallCm: Number(snowfall[i]),
    }))
    const severePrecipitationHour = findNightwideSeverePrecipitationHour(
      hourSamples,
      nightBounds.sunsetSec,
      nightBounds.sunriseSec
    )
    if (severePrecipitationHour) {
      return {
        ok: false,
        reason: `Global weather trigger: precipitation probability ${severePrecipitationHour.precipProbability}% at ${localHourLabel(severePrecipitationHour.hourStartSec, site.timezone)} is at least 80% during the sunset-to-sunrise night. Entire night blocked.`,
      }
    }
    const severeSnowfallHour = findNightwideSevereSnowfallHour(
      hourSamples,
      nightBounds.sunsetSec,
      nightBounds.sunriseSec
    )
    if (severeSnowfallHour) {
      return {
        ok: false,
        reason: `Global weather trigger: snowfall ${severeSnowfallHour.snowfallCm} cm at ${localHourLabel(severeSnowfallHour.hourStartSec, site.timezone)} is at least ${NIGHTWIDE_SEVERE_SNOWFALL_CM} cm/h during the sunset-to-sunrise night. Entire night blocked.`,
      }
    }
    for (let i = 0; i < times.length; i += 1) {
      const hourStartMs = times[i]! * 1000
      const hourEndMs = hourStartMs + 60 * 60 * 1000
      const overlapStart = Math.max(startMs, hourStartMs)
      const overlapEnd = Math.min(endMs, hourEndMs)
      if (overlapEnd <= overlapStart) continue
      const p = Number(precip[i])
      if (!Number.isFinite(p) || p >= 10) {
        return {
          ok: false,
          reason: 'At least one hour in the session window has precipitation probability >= 10%.',
        }
      }
      const snowCm = Number(snowfall[i])
      if (!Number.isFinite(snowCm) || snowCm > 0) {
        return {
          ok: false,
          reason: 'At least one hour in the session window has forecast snowfall.',
        }
      }
    }
    return { ok: true }
  } catch {
    return { ok: false, reason: 'Weather forecast evaluation failed.' }
  }
}

/**
 * Admin force-run weather gate: nightwide severe precipitation/snowfall plus
 * precipitation/snowfall in the session window. Cloud cover is ignored —
 * operators may force-run under cloudy skies when rain stays below 10% and there
 * is no snowfall for every overlapping hour.
 */
export async function validateAdminRunWeatherWindow(
  startMs: number,
  endMs: number
): Promise<{ ok: true } | { ok: false; reason: string }> {
  return sessionWindowHourlyPrecipOk(startMs, endMs)
}
