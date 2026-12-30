import { supabase } from '../../lib/supabase'
import { memberships } from './model'

export async function discover(org: number) {
  const result = await supabase.rpc('list_my_organizations')
  const rows = result.error ? null : memberships(result.data, org)
  return { rows, status: result.status }
}

export type SwitchResult = 'confirmed' | 'rejected' | 'uncertain'

export async function switchWorkspace(target: number): Promise<SwitchResult> {
  try {
    const response = await supabase.rpc('switch_org', { p_org_id: target })
    const { error } = response
    if (error?.code === 'P0001' || error?.code === '42501') { return 'rejected' }
    const receipt: unknown = response.data
    if (!error && receipt && typeof receipt === 'object' &&
        'switched' in receipt && receipt.switched === true && 'org_id' in receipt && receipt.org_id === target) {
      return 'confirmed'
    }
  } catch {
    // A lost reply can follow a committed switch. Never repeat the write automatically.
  }
  return 'uncertain'
}
