import { createContext, useContext } from 'react'

export const WorkspaceContext = createContext<((id: number) => void) | null>(null)

export function useWorkspace() {
  const select = useContext(WorkspaceContext)
  if (!select) { throw Error('Missing workspace provider') }
  return select
}
