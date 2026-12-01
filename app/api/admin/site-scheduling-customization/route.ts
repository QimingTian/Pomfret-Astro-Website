import { NextRequest, NextResponse } from 'next/server'
import { isSameSiteMutation } from '@/lib/csrf-origin'
import { runWithRequestSite } from '@/lib/imaging/run-with-request-site'
import { requireImagingAdmin } from '@/lib/imaging/core/admin-auth'
import {
  getSiteSchedulingCustomizationSettings,
  setSiteSchedulingCustomizationSettings,
} from '@/lib/site-policies'
import { normalizeSiteSchedulingCustomizationSettings } from '@/lib/site-scheduling-customization'

export const runtime = 'nodejs'

/** GET — per-site automatic scheduling customization for the active observatory. */
export async function GET(request: NextRequest) {
  return runWithRequestSite(request, async (site) => {
    const auth = await requireImagingAdmin(request, site.id)
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status })
    }

    const settings = await getSiteSchedulingCustomizationSettings(site.id)
    return NextResponse.json({
      ok: true as const,
      siteId: site.id,
      siteName: site.name,
      settings,
    })
  })
}

/** PATCH — update per-site automatic scheduling customization. */
export async function PATCH(request: NextRequest) {
  return runWithRequestSite(request, async (site) => {
    const auth = await requireImagingAdmin(request, site.id)
    if (!auth.ok) {
      return NextResponse.json({ ok: false, error: auth.error }, { status: auth.status })
    }
    if (!isSameSiteMutation(request)) {
      return NextResponse.json({ ok: false, error: 'Invalid request origin.' }, { status: 403 })
    }

    let body: unknown
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ ok: false, error: 'Invalid JSON body' }, { status: 400 })
    }

    const settings = normalizeSiteSchedulingCustomizationSettings(body)
    await setSiteSchedulingCustomizationSettings(site.id, settings)
    return NextResponse.json({
      ok: true as const,
      siteId: site.id,
      settings,
    })
  })
}
