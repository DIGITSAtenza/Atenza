import { supabase } from '../../lib/supabase'
import type { UserProfile } from '../../lib/types'

export async function updateProfile(profile: Pick<UserProfile, 'id' | 'auth_user_id'>, field: 'contact' | 'photo', value: string | null) {
  if (!profile.auth_user_id) { throw Error('Sign in again to update your profile.') }
  const patch = field === 'contact' ? { contact: value } : { photo: value }
  const { data, error } = await supabase.from('users').update(patch)
    .eq('id', profile.id).eq('auth_user_id', profile.auth_user_id)
    .select('id,contact,photo').single<Pick<UserProfile, 'id' | 'contact' | 'photo'>>()
  if (error || data?.id !== profile.id || data[field] !== value) {
    throw Error('Could not verify this change. Check your profile before retrying.')
  }
}
