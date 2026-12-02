'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useId, useState } from 'react'
import {
  authLabelClass,
  authLineInputClass,
  authPanelClass,
  authPrimaryButtonClass,
  authSecondaryButtonClass,
} from '@/components/auth-ui'
import { SiteCopyrightFooter } from '@/components/site-copyright-footer'

function LoginForm() {
  const id = useId()
  const router = useRouter()
  const searchParams = useSearchParams()
  const nextPath = searchParams.get('next') || '/dashboard/account'

  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ login: login.trim(), password }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || data?.ok !== true) {
        setError(typeof data.error === 'string' ? data.error : 'Invalid email, username, or password.')
        return
      }
      router.push(nextPath)
      router.refresh()
    } catch {
      setError('Log in failed.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#09090a]">
      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-6">
        <div className={authPanelClass}>
          <p className="mb-2 text-center text-lg font-semibold text-white">Pomfret Astro</p>
          <p className="mb-8 text-center text-xl font-semibold sm:text-2xl">Log In</p>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <label htmlFor={`${id}-login`} className={authLabelClass}>
                  Email or username
                </label>
                <input
                  id={`${id}-login`}
                  type="text"
                  value={login}
                  onChange={(e) => setLogin(e.target.value)}
                  autoComplete="username"
                  required
                  autoFocus
                  className={authLineInputClass}
                />
              </div>
              <div>
                <label htmlFor={`${id}-password`} className={authLabelClass}>
                  Password
                </label>
                <input
                  id={`${id}-password`}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                  className={authLineInputClass}
                />
              </div>
            </div>

            {error ? <p className="text-center text-sm text-white">{error}</p> : null}

            <div className="flex justify-center">
              <button
                type="submit"
                disabled={submitting || !login.trim() || !password}
                className={authPrimaryButtonClass}
              >
                {submitting ? 'Logging in…' : 'Log In'}
              </button>
            </div>
          </form>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <p className="text-sm text-white">No account?</p>
            <Link
              href={`/signup?next=${encodeURIComponent(nextPath)}`}
              className={authSecondaryButtonClass}
            >
              Sign Up
            </Link>
          </div>
        </div>
      </div>
      <SiteCopyrightFooter compact tone="onDark" />
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  )
}
