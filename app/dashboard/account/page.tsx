'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { AdminAccountDashboard } from '@/app/dashboard/account/admin-dashboard'
import { MemberAccountDashboard } from '@/app/dashboard/account/member-account-dashboard'
import { useMember } from '@/hooks/use-member'

export default function AccountPage() {
  const member = useMember()
  const router = useRouter()

  useEffect(() => {
    if (member.status === 'guest') {
      router.replace(`/login?next=${encodeURIComponent('/dashboard/account')}`)
    }
  }, [member.status, router])

  if (member.status === 'loading' || member.status === 'guest') {
    return <p className="text-gray-400">Loading…</p>
  }

  const { user } = member
  if (member.isAdmin) {
    return <AdminAccountDashboard user={user} />
  }

  return <MemberAccountDashboard user={user} />
}
