import { NextRequest, NextResponse } from 'next/server'
import { runWithRequestSite } from '@/lib/imaging/run-with-request-site'
import {
  imagingCorsHeadersResolved,
  imagingCorsOptions,
  imagingQueueOrMemberAuthorized,
  imagingUnauthorized,
} from '@/lib/imaging-queue-auth'
import { getRequestById } from '@/lib/imaging-queue-store'
import { buildNinaSequenceJson } from '@/lib/build-nina-sequence-json'
import { scheduledSessionEndMs } from '@/lib/imaging/nina/sequence-json'
import { variableStarTargetAduFromAmplitude } from '@/lib/imaging/nina/variable-star-target-adu'
import { resolveVariableStarFrameIntervalMinutes } from '@/lib/imaging/nina/variable-star-frame-interval'
import { exoplanetTargetAduFromDepthPct } from '@/lib/imaging/nina/exoplanet-target-adu'
import { resolveExoplanetFrameIntervalSeconds } from '@/lib/exoplanet/frame-interval'
import {
  imagingSequenceTemplate,
  usesVariableStarSequenceTemplate,
} from '@/lib/imaging/sequence-template'

export const runtime = 'nodejs'

export function OPTIONS() {
  return imagingCorsOptions()
}

/** Returns NINA sequence JSON for this queue item (member or observatory Bearer). */
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  return runWithRequestSite(request, async () => {
  if (!(await imagingQueueOrMemberAuthorized(request))) {
    return imagingUnauthorized()
  }

  const id = params.id
  if (!id) {
    return NextResponse.json({ error: 'Missing id' }, { status: 400, headers: imagingCorsHeadersResolved() })
  }

  const row = await getRequestById(id)
  if (!row) {
    return NextResponse.json(
      { error: 'Session not found' },
      { status: 404, headers: imagingCorsHeadersResolved() }
    )
  }

  const templateKind = imagingSequenceTemplate(row.sequenceTemplate)
  let sequenceJson = usesVariableStarSequenceTemplate(templateKind)
    ? undefined
    : row.ninaSequenceJson
  if (!sequenceJson && row.raHours != null && row.decDeg != null && row.filter) {
    try {
      sequenceJson = buildNinaSequenceJson({
        raHoursDecimal: row.raHours,
        decDegDecimal: row.decDeg,
        filterName: row.filter,
        exposureSeconds: row.exposureSeconds,
        exposureCount: row.count,
        pomfretQueueId: row.id,
        templateKind,
        outputMode: row.outputMode,
        ditherEnabled: row.ditherEnabled === true,
        cameraCoolingTempC: row.cameraCoolingTempC,
        targetName: row.target ?? undefined,
        variableStarSessionEndMs: scheduledSessionEndMs(row) ?? undefined,
        variableStarTargetAdu:
          templateKind === 'variable_star'
            ? variableStarTargetAduFromAmplitude(row.variableStarAmplitudeMag)
            : templateKind === 'exoplanet'
              ? exoplanetTargetAduFromDepthPct(row.exoplanetDepthPct)
              : undefined,
        variableStarFrameIntervalMinutes:
          templateKind === 'variable_star'
            ? resolveVariableStarFrameIntervalMinutes(row.variableStarFrameIntervalMinutes)
            : undefined,
        frameIntervalSeconds:
          templateKind === 'exoplanet'
            ? resolveExoplanetFrameIntervalSeconds(row.frameIntervalSeconds)
            : undefined,
      })
    } catch {
      sequenceJson = undefined
    }
  }

  if (!sequenceJson) {
    return NextResponse.json(
      { error: 'NINA sequence not available for this session' },
      { status: 404, headers: imagingCorsHeadersResolved() }
    )
  }

  return new NextResponse(sequenceJson, {
    status: 200,
    headers: {
      ...imagingCorsHeadersResolved(),
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
  })
}
