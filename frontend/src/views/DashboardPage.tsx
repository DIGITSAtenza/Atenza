import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Attendance } from '../features/dashboard/Attendance'
import { CampusFeed } from '../features/campus-feed/CampusFeed'
import type { UserProfile } from '../lib/types'
import './campus-home.css'

export default function DashboardPage() {
  const { profile, scanner, session } = useAuth()
  if (!profile) { return <p role="status">Loading your campus feed…</p> }
  return <DashboardHome key={`${profile.org_id}:${profile.id}`} profile={profile}
    canScan={!!scanner && scanner.auth_user_id === session?.user.id} />
}

function DashboardHome({ profile, canScan }: { profile: UserProfile; canScan: boolean }) {
  const [params] = useSearchParams()
  const [eventCount, setEventCount] = useState<number | null>(null)
  const onEventCount = useCallback((count: number | null) => setEventCount(count), [])
  const attendanceExpanded = params.get('view') === 'attendance'
  const attendance = <div className="campus-home"><Attendance key={attendanceExpanded ? 'expanded' : 'collapsed'} profile={profile} total={eventCount} expanded={attendanceExpanded} /></div>

  return <>
    {attendanceExpanded && attendance}
    <CampusFeed profile={profile} canScan={canScan} onEventCount={onEventCount} />
    {!attendanceExpanded && attendance}
  </>
}
