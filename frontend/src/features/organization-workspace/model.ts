export interface Workspace {
  id: number
  name: string
  is_active: boolean
  is_admin: boolean
  current: boolean
}

function valid(row: unknown): row is Workspace {
  return !!row && typeof row === 'object' &&
    'id' in row && typeof row.id === 'number' && Number.isSafeInteger(row.id) && row.id > 0 &&
    'name' in row && typeof row.name === 'string' &&
    'is_active' in row && typeof row.is_active === 'boolean' &&
    'is_admin' in row && typeof row.is_admin === 'boolean' &&
    'current' in row && typeof row.current === 'boolean'
}

export function memberships(data: unknown, org: number): Workspace[] | null {
  if (!Array.isArray(data) || !data.every(valid)) { return null }
  const rows: Workspace[] = data
  if (new Set(rows.map(row => row.id)).size !== rows.length ||
      rows.some(row => row.current !== (org === row.id))) { return null }
  return rows
}

export function activeWorkspace(rows: Workspace[]) {
  return rows.find(row => row.current && row.is_active)
}
