// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import OfflinePage from './OfflinePage'

const { useAuthMock, useScanSyncMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  useScanSyncMock: vi.fn(),
}))

vi.mock('../context/AuthContext', () => ({ useAuth: useAuthMock }))
vi.mock('../context/ScanSync', () => ({ useScanSync: useScanSyncMock }))
vi.mock('../components/ScanReviews', () => ({
  default: () => <section id="reviews">Reviews</section>,
}))
vi.mock('../lib/supabase', () => ({ supabase: {} }))

let node: HTMLDivElement
let root: ReturnType<typeof createRoot>
let scrollMock: ReturnType<typeof vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>>
let originalScrollIntoView: typeof Element.prototype.scrollIntoView

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  originalScrollIntoView = Element.prototype.scrollIntoView
  scrollMock = vi.fn<(arg?: boolean | ScrollIntoViewOptions) => void>()
  Element.prototype.scrollIntoView = scrollMock
  useAuthMock.mockReturnValue({
    scanner: { id: 9, org_id: 1, auth_user_id: 'auth-9' },
    profile: { id: 9, student_id: 'ADMIN001', is_admin: 1, org_id: 1 },
    profileUnavailable: false,
    refreshProfile: vi.fn(),
  })
  useScanSyncMock.mockReturnValue({
    online: true,
    canSend: true,
    offlineMode: false,
    syncing: false,
    message: '',
    revision: 0,
    queueSnapshot: { rows: [], error: null, replayable: 0, attention: 0 },
    refreshQueue: vi.fn(),
    getQueue: vi.fn(),
    replay: vi.fn(),
  })
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
})

afterEach(() => {
  act(() => root.unmount())
  node.remove()
  Element.prototype.scrollIntoView = originalScrollIntoView
  vi.unstubAllGlobals()
})

describe('OfflinePage initial scroll behavior', () => {
  it('stays at the top heading on plain /offline navigation', async () => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/offline']}>
          <OfflinePage />
        </MemoryRouter>,
      )
    })

    expect(node.querySelector('h1')?.textContent).toContain('Sync & reviews')
    expect(scrollMock).not.toHaveBeenCalled()
  })

  it('scrolls to #reviews when explicitly targeted via hash', async () => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/offline#reviews']}>
          <OfflinePage />
        </MemoryRouter>,
      )
    })

    expect(scrollMock).toHaveBeenCalledTimes(1)
    expect(scrollMock.mock.instances[0]).toBe(node.querySelector('#reviews'))
  })

  it('scrolls to #queued-scans when explicitly targeted via hash', async () => {
    await act(async () => {
      root.render(
        <MemoryRouter initialEntries={['/offline#queued-scans']}>
          <OfflinePage />
        </MemoryRouter>,
      )
    })

    expect(scrollMock).toHaveBeenCalledTimes(1)
    expect(scrollMock.mock.instances[0]).toBe(node.querySelector('#queued-scans'))
  })
})
