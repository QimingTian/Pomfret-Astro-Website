import assert from 'node:assert/strict'
import test from 'node:test'
import {
  deliveryWeatherBlockReason,
  evaluateGlobalTonightWeatherPermitted,
  findNightwideSeverePrecipitationHour,
  findNightwideSevereSnowfallHour,
  getTonightWeatherPermittedIntervalsFromSamples,
  isHourWeatherPermitted,
  NIGHTWIDE_SEVERE_SNOWFALL_CM,
  sessionWindowHourlyPrecipOk,
  weatherNotPermittedReasons,
  weatherCoverageOk,
} from '@/lib/tonight-weather-gate'

function hour(sec: number, cloud: number) {
  return {
    hourStartSec: sec,
    cloudCover: cloud,
    precipProbability: 0,
    windSpeedMs: 5,
    snowfallCm: 0,
  }
}

test('weatherNotPermittedReasons checks cloud rain wind snow', () => {
  assert.deepEqual(
    weatherNotPermittedReasons({
      cloudCover: 5,
      precipProbability: 0,
      windSpeedMs: 5,
      snowfallCm: 0,
    }),
    []
  )
  assert.deepEqual(
    weatherNotPermittedReasons({
      cloudCover: 15,
      precipProbability: 12,
      windSpeedMs: 11,
      snowfallCm: 0.2,
    }),
    ['cloud', 'rain', 'wind', 'snow']
  )
})

test('isHourWeatherPermitted fails when any snowfall is forecast', () => {
  assert.equal(
    isHourWeatherPermitted({
      cloudCover: 5,
      precipProbability: 5,
      windSpeedMs: 10,
      snowfallCm: 0,
    }),
    true
  )
  assert.equal(
    isHourWeatherPermitted({
      cloudCover: 5,
      precipProbability: 5,
      windSpeedMs: 10,
      snowfallCm: 0.1,
    }),
    false
  )
})

test('session weather coverage requires 90%, including the final NINA delivery check', () => {
  const startMs = Date.parse('2026-10-29T22:00:00.000Z')
  const endMs = startMs + 100 * 60_000
  const weather = (coveredMinutes: number) => ({
    status: 'ok' as const,
    permittedIntervals: [{ startMs, endMs: startMs + coveredMinutes * 60_000 }],
    schedulingEndMs: endMs,
  })

  assert.equal(weatherCoverageOk(weather(89).permittedIntervals, startMs, endMs), false)
  assert.match(deliveryWeatherBlockReason(weather(89), startMs, 100 * 60) ?? '', /below 90%/)
  assert.equal(weatherCoverageOk(weather(90).permittedIntervals, startMs, endMs), true)
  assert.equal(deliveryWeatherBlockReason(weather(90), startMs, 100 * 60), null)
})

test('global permitted ignores pre-dusk clear hours outside nautical gate', () => {
  const gateStartSec = 20 * 3600
  const gateEndSec = 30 * 3600
  const nowSec = gateStartSec - 2 * 3600
  const permitted = evaluateGlobalTonightWeatherPermitted({
    nowSec,
    gateStartSec,
    gateEndSec,
    hours: [
      hour(16 * 3600, 5),
      hour(17 * 3600, 5),
      hour(20 * 3600, 50),
      hour(21 * 3600, 50),
      hour(22 * 3600, 50),
    ],
  })
  assert.equal(permitted, false)
})

test('global permitted passes when consecutive clear hours fall inside nautical gate', () => {
  const gateStartSec = 20 * 3600
  const gateEndSec = 30 * 3600
  const nowSec = gateStartSec - 2 * 3600
  const permitted = evaluateGlobalTonightWeatherPermitted({
    nowSec,
    gateStartSec,
    gateEndSec,
    hours: [
      hour(16 * 3600, 5),
      hour(17 * 3600, 5),
      hour(20 * 3600, 5),
      hour(21 * 3600, 5),
      hour(22 * 3600, 50),
    ],
  })
  assert.equal(permitted, true)
})

test('global permitted ignores fully ended gate hours after nautical dusk', () => {
  const gateStartSec = 20 * 3600
  const gateEndSec = 30 * 3600
  const nowSec = 22 * 3600 + 1000
  const permitted = evaluateGlobalTonightWeatherPermitted({
    nowSec,
    gateStartSec,
    gateEndSec,
    hours: [
      hour(20 * 3600, 50),
      hour(21 * 3600, 50),
      hour(22 * 3600, 5),
      hour(23 * 3600, 5),
      hour(24 * 3600, 5),
    ],
  })
  assert.equal(permitted, true)
})

test('scheduler keeps a consecutive clear run from the same forecast snapshot', async () => {
  const sunsetSec = 1_800_000
  const result = await getTonightWeatherPermittedIntervalsFromSamples(
    [hour(sunsetSec, 5), hour(sunsetSec + 3600, 5), hour(sunsetSec + 7200, 5)],
    sunsetSec,
    sunsetSec + 10_800,
    'UTC',
    0
  )
  assert.equal(result.globalHardBlocked, false)
  assert.equal(result.permittedIntervals.length, 3)
})

test('forecast precipitation permits an earlier run that finishes two hours before the hit', async () => {
  const sunsetSec = 1_800_000
  const result = await getTonightWeatherPermittedIntervalsFromSamples(
    [
      hour(sunsetSec, 5),
      hour(sunsetSec + 3600, 5),
      hour(sunsetSec + 7200, 5),
      hour(sunsetSec + 10_800, 5),
      { ...hour(sunsetSec + 14_400, 5), precipProbability: 12 },
    ],
    sunsetSec,
    sunsetSec + 18_000,
    'UTC',
    0
  )
  assert.equal(result.globalHardBlocked, false)
  assert.equal(result.schedulingEndMs, (sunsetSec + 7200) * 1000)
  assert.equal(result.permittedIntervals.length, 2)
})

test('precipitation buffer shortens the scheduling end without hard-blocking the night', async () => {
  const sunsetSec = 1_800_000
  const result = await getTonightWeatherPermittedIntervalsFromSamples(
    [hour(sunsetSec, 5), hour(sunsetSec + 3600, 5), { ...hour(sunsetSec + 7200, 5), precipProbability: 12 }],
    sunsetSec,
    sunsetSec + 10_800,
    'UTC',
    0
  )
  assert.equal(result.globalHardBlocked, false)
  assert.equal(result.schedulingEndMs, sunsetSec * 1000)
  assert.equal(result.precipitationHourStartMs, (sunsetSec + 7200) * 1000)
})

test('light snowfall applies the same two-hour finish buffer without hard-blocking', async () => {
  const sunsetSec = 1_800_000
  const result = await getTonightWeatherPermittedIntervalsFromSamples(
    [
      hour(sunsetSec, 5),
      hour(sunsetSec + 3600, 5),
      hour(sunsetSec + 7200, 5),
      hour(sunsetSec + 10_800, 5),
      { ...hour(sunsetSec + 14_400, 5), snowfallCm: 0.3 },
    ],
    sunsetSec,
    sunsetSec + 18_000,
    'UTC',
    0
  )
  assert.equal(result.globalHardBlocked, false)
  assert.equal(result.severeSnowfallHourStartMs, undefined)
  assert.equal(result.precipitationHourStartMs, (sunsetSec + 14_400) * 1000)
  assert.equal(result.schedulingEndMs, (sunsetSec + 7200) * 1000)
  assert.equal(result.permittedIntervals.length, 2)
})

test(`snowfall at least ${NIGHTWIDE_SEVERE_SNOWFALL_CM} cm/h anywhere from sunset to sunrise blocks the entire night`, async () => {
  const sunsetSec = 1_800_000
  const samples = [
    { ...hour(sunsetSec - 3600, 5), snowfallCm: 5 }, // before sunset
    { ...hour(sunsetSec, 5), snowfallCm: NIGHTWIDE_SEVERE_SNOWFALL_CM },
    hour(sunsetSec + 3600, 5),
    hour(sunsetSec + 7200, 5),
    hour(sunsetSec + 10_800, 5),
  ]
  const result = await getTonightWeatherPermittedIntervalsFromSamples(
    samples, sunsetSec, sunsetSec + 14_400, 'UTC', 0,
    { startMs: (sunsetSec + 3600) * 1000, endMs: (sunsetSec + 14_400) * 1000 }
  )
  assert.equal(result.globalHardBlocked, true)
  assert.equal(result.severeSnowfallHourStartMs, sunsetSec * 1000)
  assert.equal(result.severeSnowfallCm, NIGHTWIDE_SEVERE_SNOWFALL_CM)
  assert.match(result.globalHardBlockReason ?? '', /snowfall.*Entire night blocked/)
  assert.equal(
    findNightwideSevereSnowfallHour(samples, sunsetSec, sunsetSec + 14_400)?.snowfallCm,
    NIGHTWIDE_SEVERE_SNOWFALL_CM
  )
})

test('weather beyond a site nautical dawn cannot block the site imaging night', async () => {
  const sunsetSec = 1_800_000
  const samples = [
    hour(sunsetSec, 5),
    hour(sunsetSec + 3600, 5),
    hour(sunsetSec + 7200, 5),
    { ...hour(sunsetSec + 10_800, 5), precipProbability: 12 },
  ]
  const pomfret = await getTonightWeatherPermittedIntervalsFromSamples(
    samples, sunsetSec, sunsetSec + 14_400, 'UTC', 0,
    { startMs: sunsetSec * 1000, endMs: (sunsetSec + 10_800) * 1000 }
  )
  const cygnus = await getTonightWeatherPermittedIntervalsFromSamples(
    samples, sunsetSec, sunsetSec + 14_400, 'UTC', 0,
    { startMs: sunsetSec * 1000, endMs: (sunsetSec + 14_400) * 1000 }
  )
  assert.equal(pomfret.globalHardBlocked, false)
  assert.equal(pomfret.precipitationHourStartMs, undefined)
  assert.equal(cygnus.globalHardBlocked, false)
  assert.equal(cygnus.precipitationHourStartMs, (sunsetSec + 10_800) * 1000)
  assert.equal(cygnus.schedulingEndMs, (sunsetSec + 10_800) * 1000 - 2 * 60 * 60 * 1000)
})

test('precipitation at least 80% anywhere from sunset to sunrise blocks the entire night', async () => {
  const sunsetSec = 1_800_000
  const samples = [
    { ...hour(sunsetSec - 3600, 5), precipProbability: 99 }, // before sunset
    { ...hour(sunsetSec, 5), precipProbability: 80 }, // before nautical dusk
    hour(sunsetSec + 3600, 5),
    hour(sunsetSec + 7200, 5),
    hour(sunsetSec + 10_800, 5),
  ]
  const result = await getTonightWeatherPermittedIntervalsFromSamples(
    samples, sunsetSec, sunsetSec + 14_400, 'UTC', 0,
    { startMs: (sunsetSec + 3600) * 1000, endMs: (sunsetSec + 14_400) * 1000 }
  )
  assert.equal(result.globalHardBlocked, true)
  assert.equal(result.severePrecipitationHourStartMs, sunsetSec * 1000)
  assert.equal(result.severePrecipitationProbability, 80)
  assert.match(result.globalHardBlockReason ?? '', /80%.*sunset-to-sunrise.*Entire night blocked/)
  assert.match(deliveryWeatherBlockReason(result, (sunsetSec + 3600) * 1000, 3600) ?? '', /80%/)
})

test('severe rain after nautical dawn or already past still vetoes the civil night', async () => {
  const sunsetSec = 1_800_000
  const samples = [
    { ...hour(sunsetSec, 5), precipProbability: 85 },
    hour(sunsetSec + 3600, 5),
    hour(sunsetSec + 7200, 5),
    { ...hour(sunsetSec + 10_800, 5), precipProbability: 95 },
  ]
  const result = await getTonightWeatherPermittedIntervalsFromSamples(
    samples, sunsetSec, sunsetSec + 14_400, 'UTC', (sunsetSec + 3600) * 1000,
    { startMs: sunsetSec * 1000, endMs: (sunsetSec + 10_800) * 1000 }
  )
  assert.equal(result.globalHardBlocked, true)
  assert.equal(result.severePrecipitationHourStartMs, sunsetSec * 1000)
  assert.equal(findNightwideSeverePrecipitationHour(samples.slice(1), sunsetSec, sunsetSec + 14_400)?.precipProbability, 95)
})

test('below 80% and forecast hours outside sunset-to-sunrise do not trigger the nightwide veto', async () => {
  const sunsetSec = 1_800_000
  const samples = [
    { ...hour(sunsetSec - 3600, 5), precipProbability: 99 },
    hour(sunsetSec, 5),
    hour(sunsetSec + 3600, 5),
    hour(sunsetSec + 7200, 5),
    hour(sunsetSec + 10_800, 5),
    { ...hour(sunsetSec + 14_400, 5), precipProbability: 79 },
    { ...hour(sunsetSec + 18_000, 5), precipProbability: 99 },
  ]
  const result = await getTonightWeatherPermittedIntervalsFromSamples(
    samples, sunsetSec, sunsetSec + 18_000, 'UTC', 0,
    { startMs: sunsetSec * 1000, endMs: (sunsetSec + 14_400) * 1000 }
  )
  assert.equal(result.globalHardBlocked, false)
  assert.equal(result.severePrecipitationHourStartMs, undefined)
  assert.equal(findNightwideSeverePrecipitationHour(samples, sunsetSec, sunsetSec + 18_000), undefined)
})

test('admin force-run precipitation check catches severe rain outside its session window', async () => {
  const nowSec = Math.floor(Date.now() / 3600_000) * 3600
  const sunsetSec = nowSec - 3600
  const sunriseSec = nowSec + 8 * 3600
  const originalFetch = globalThis.fetch
  let severeProbability = 81
  globalThis.fetch = async () => new Response(JSON.stringify({
    daily: {
      sunset: [sunsetSec, sunriseSec + 10 * 3600],
      sunrise: [sunsetSec - 10 * 3600, sunriseSec, sunriseSec + 24 * 3600],
    },
    hourly: {
      time: [nowSec, nowSec + 3600, nowSec + 5 * 3600],
      precipitation_probability: [0, 0, severeProbability],
      snowfall: [0, 0, 0],
    },
  }))
  try {
    const startMs = nowSec * 1000
    const endMs = (nowSec + 3600) * 1000
    const blocked = await sessionWindowHourlyPrecipOk(startMs, endMs)
    assert.equal(blocked.ok, false)
    if (!blocked.ok) assert.match(blocked.reason, /81%.*Entire night blocked/)
    severeProbability = 80
    const boundaryBlocked = await sessionWindowHourlyPrecipOk(startMs, endMs)
    assert.equal(boundaryBlocked.ok, false)
    if (!boundaryBlocked.ok) assert.match(boundaryBlocked.reason, /80%.*Entire night blocked/)
    severeProbability = 79
    const permitted = await sessionWindowHourlyPrecipOk(startMs, endMs)
    assert.deepEqual(permitted, { ok: true })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('session window blocks when overlapping hour has snowfall', async () => {
  const nowSec = Math.floor(Date.now() / 3600_000) * 3600
  const sunsetSec = nowSec - 3600
  const sunriseSec = nowSec + 8 * 3600
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({
    daily: {
      sunset: [sunsetSec, sunriseSec + 10 * 3600],
      sunrise: [sunsetSec - 10 * 3600, sunriseSec, sunriseSec + 24 * 3600],
    },
    hourly: {
      time: [nowSec, nowSec + 3600],
      precipitation_probability: [0, 0],
      snowfall: [0.3, 0],
    },
  }))
  try {
    const blocked = await sessionWindowHourlyPrecipOk(nowSec * 1000, (nowSec + 3600) * 1000)
    assert.equal(blocked.ok, false)
    if (!blocked.ok) assert.match(blocked.reason, /snowfall/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('admin force-run catches severe snowfall outside its session window', async () => {
  const nowSec = Math.floor(Date.now() / 3600_000) * 3600
  const sunsetSec = nowSec - 3600
  const sunriseSec = nowSec + 8 * 3600
  const originalFetch = globalThis.fetch
  let severeSnowCm = 1.2
  globalThis.fetch = async () => new Response(JSON.stringify({
    daily: {
      sunset: [sunsetSec, sunriseSec + 10 * 3600],
      sunrise: [sunsetSec - 10 * 3600, sunriseSec, sunriseSec + 24 * 3600],
    },
    hourly: {
      time: [nowSec, nowSec + 3600, nowSec + 5 * 3600],
      precipitation_probability: [0, 0, 0],
      snowfall: [0, 0, severeSnowCm],
    },
  }))
  try {
    const startMs = nowSec * 1000
    const endMs = (nowSec + 3600) * 1000
    const blocked = await sessionWindowHourlyPrecipOk(startMs, endMs)
    assert.equal(blocked.ok, false)
    if (!blocked.ok) assert.match(blocked.reason, /snowfall.*Entire night blocked/)
    severeSnowCm = 0.4
    const permitted = await sessionWindowHourlyPrecipOk(startMs, endMs)
    assert.deepEqual(permitted, { ok: true })
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('NINA delivery uses the latest site forecast and two-hour cutoff', () => {
  const startMs = 1_800_000_000
  const weather = {
    status: 'ok' as const,
    globalHardBlocked: false,
    schedulingEndMs: startMs + 3 * 3600_000,
    permittedIntervals: [{ startMs, endMs: startMs + 3 * 3600_000 }],
  }
  assert.equal(deliveryWeatherBlockReason(weather, startMs, 2 * 3600), null)
  assert.match(deliveryWeatherBlockReason(weather, startMs, 4 * 3600) ?? '', /2 hours before/)
  assert.match(
    deliveryWeatherBlockReason({ ...weather, globalHardBlocked: true, globalHardBlockReason: 'site blocked' }, startMs, 3600) ?? '',
    /site blocked/
  )
  assert.match(
    deliveryWeatherBlockReason({ ...weather, permittedIntervals: [] }, startMs, 3600) ?? '',
    /below 90%/
  )
})

test('cloudy hours alone do not hard-block the night', async () => {
  const sunsetSec = 1_800_000
  const result = await getTonightWeatherPermittedIntervalsFromSamples(
    [hour(sunsetSec, 22), hour(sunsetSec + 3600, 5), hour(sunsetSec + 7200, 18)],
    sunsetSec,
    sunsetSec + 10_800,
    'UTC',
    0
  )
  assert.equal(result.globalHardBlocked, false)
  assert.equal(result.permittedIntervals.length, 1)
})

test('global permitted accepts a single remaining clear hour', () => {
  const gateStartSec = 20 * 3600
  const gateEndSec = 30 * 3600
  const nowSec = 22 * 3600 + 1000
  const permitted = evaluateGlobalTonightWeatherPermitted({
    nowSec,
    gateStartSec,
    gateEndSec,
    hours: [
      hour(20 * 3600, 50),
      hour(21 * 3600, 50),
      hour(22 * 3600, 5),
      hour(23 * 3600, 50),
    ],
  })
  assert.equal(permitted, true)
})

test('global permitted fails when every remaining gate hour is cloudy', () => {
  const gateStartSec = 20 * 3600
  const gateEndSec = 30 * 3600
  const nowSec = gateStartSec - 3600
  const permitted = evaluateGlobalTonightWeatherPermitted({
    nowSec,
    gateStartSec,
    gateEndSec,
    hours: [
      hour(20 * 3600, 55),
      hour(21 * 3600, 40),
      hour(22 * 3600, 22),
      hour(23 * 3600, 18),
      hour(24 * 3600, 33),
    ],
  })
  assert.equal(permitted, false)
})
