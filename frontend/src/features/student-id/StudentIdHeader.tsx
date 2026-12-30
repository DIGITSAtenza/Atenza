import { BadgeCheck } from 'lucide-react'
import { fullName } from '../../lib/types'
import type { UserProfile } from '../../lib/types'

interface Props {
  profile: UserProfile
}

export default function StudentIdHeader({ profile }: Props) {
  const initials = `${profile.first_name[0] ?? ''}${profile.last_name[0] ?? ''}`
  return (
    <div className="id-person">
      <span className="campus-avatar">
        {profile.photo ? <img src={profile.photo} alt="" /> : initials}
      </span>
      <div>
        <h2>{fullName(profile)}</h2>
        <p>{profile.student_id} · {profile.section}</p>
        {profile.is_verified === 1 && (
          <span className="id-verified">
            <BadgeCheck aria-hidden="true" /> Verified member
          </span>
        )}
      </div>
    </div>
  )
}
