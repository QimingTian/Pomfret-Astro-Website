import { NextRequest, NextResponse } from 'next/server'
import { checkAuthRateLimitAsync, checkRateLimit, clientIpKey } from '@/lib/auth-rate-limit'
import {
  generateEmailVerificationToken,
  sendEmailVerificationEmail,
  storeEmailVerificationToken,
} from '@/lib/email-verification'
import { buildSessionCookie, createMemberSession } from '@/lib/member-auth'
import { createMember } from '@/lib/member-store'

export const runtime = 'nodejs'

const USERNAME_REGEX = /^[a-zA-Z0-9._-]{3,32}$/

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const email = typeof body.email === 'string' ? body.email : ''
  const password = typeof body.password === 'string' ? body.password : ''
  const firstName = typeof body.firstName === 'string' ? body.firstName : ''
  const lastName = typeof body.lastName === 'string' ? body.lastName : ''
  const username = typeof body.username === 'string' ? body.username : ''
  const affiliation =
    typeof body.affiliation === 'string' && body.affiliation.trim()
      ? body.affiliation.trim()
      : 'guest'

  // Reject basic format errors before consuming shared-IP rate-limit budget so a few
  // typos on campus Wi-Fi NAT cannot lock out the rest of a classroom.
  const normalizedEmail = email.trim().toLowerCase()
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return NextResponse.json({ ok: false, error: 'Valid email is required.' }, { status: 400 })
  }
  if (!firstName.trim()) {
    return NextResponse.json({ ok: false, error: 'First name is required.' }, { status: 400 })
  }
  if (!lastName.trim()) {
    return NextResponse.json({ ok: false, error: 'Last name is required.' }, { status: 400 })
  }
  if (!username.trim() || !USERNAME_REGEX.test(username.trim())) {
    return NextResponse.json(
      { ok: false, error: 'Username must be 3–32 characters (letters, numbers, ., _, -, no spaces).' },
      { status: 400 }
    )
  }
  if (password.length < 8) {
    return NextResponse.json(
      { ok: false, error: 'Password must be at least 8 characters.' },
      { status: 400 }
    )
  }

  // Campus Wi-Fi shares one public IP across a whole classroom, so keep the IP ceiling
  // high enough for a class signing up together while still throttling per-email spam.
  const ipOk = await checkAuthRateLimitAsync(request, 'signup', 100)
  const emailOk = await checkRateLimit(`signup-email:${normalizedEmail}`, 10, 15 * 60 * 1000)
  if (!ipOk || !emailOk) {
    console.warn('[auth/signup] rate limited', { ipOk, emailOk, key: clientIpKey(request, 'signup') })
    return NextResponse.json(
      { ok: false, error: 'Too many signup attempts. Try again later.' },
      { status: 429 }
    )
  }

  const result = await createMember({
    email,
    password,
    firstName,
    lastName,
    username,
    affiliation,
  })
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: 400 })
  }

  const token = generateEmailVerificationToken()
  await storeEmailVerificationToken(token, { userId: result.user.id, email: result.user.email })
  void sendEmailVerificationEmail({
    email: result.user.email,
    firstName: result.user.firstName,
    token,
  })

  const session = await createMemberSession(result.user.id)
  const response = NextResponse.json({
    ok: true,
    user: result.user,
    membershipPending: result.membershipPending === true,
    verificationEmailSent: true,
  })
  response.cookies.set(buildSessionCookie(session.token, session.maxAgeSec))
  return response
}
