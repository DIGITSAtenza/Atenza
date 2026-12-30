// @vitest-environment jsdom
import type { SupabaseClient } from '@supabase/supabase-js'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it, vi } from 'vitest'
import type { UserProfile } from '../../lib/types'

vi.mock('../../lib/supabase', () => ({ supabase: {} }))

import { useAnnouncements } from './useAnnouncements'

function makeProfile(id: number, org_id: number): Pick<UserProfile, 'id' | 'org_id'> {
  return { id, org_id }
}

describe('useAnnouncements', () => {
  it('clears state and drafts on organization switch and guards duplicate submits', async () => {
    ;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    let resolveRpc: ((value: { error: null }) => void) | null = null
    const rpc = vi.fn(
      () => new Promise<{ error: null }>((resolve) => {
        resolveRpc = resolve
      }),
    )

    const annQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      returns: vi.fn().mockResolvedValue({ data: [], error: null }),
    }
    const eventsQuery = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      returns: vi.fn().mockResolvedValue({
        data: [{ event_id: 'EVT-1', event_name: 'Assembly', event_date: '2026-08-20' }],
        error: null,
      }),
    }
    const client = {
      from: vi.fn((table: string) => (table === 'announcements' ? annQuery : eventsQuery)),
      rpc,
    } as unknown as SupabaseClient

    const onPublished = vi.fn()
    let latest!: ReturnType<typeof useAnnouncements>
    function Harness({ profile }: { profile: Pick<UserProfile, 'id' | 'org_id'> | null }) {
      latest = useAnnouncements(profile, onPublished, client)
      return null
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(<Harness profile={makeProfile(1, 1)} />)
    })
    expect(latest.loading).toBe(false)
    expect(annQuery.eq).toHaveBeenLastCalledWith('org_id', 1)
    expect(eventsQuery.eq).toHaveBeenLastCalledWith('org_id', 1)

    await act(async () => {
      latest.openComposer()
      latest.updateDraft({ event_id: 'EVT-1', title: 'Room 401', message: 'Be early' })
    })

    // Fire two concurrent submits; only one RPC should execute.
    let first: Promise<boolean> = Promise.resolve(false)
    let second: Promise<boolean> = Promise.resolve(false)
    await act(async () => {
      first = latest.submit()
      second = latest.submit()
    })
    expect(rpc).toHaveBeenCalledTimes(1)
    expect(await second).toBe(false)

    await act(async () => {
      resolveRpc?.({ error: null })
      expect(await first).toBe(true)
    })
    expect(onPublished).toHaveBeenCalledTimes(1)
    expect(latest.showComposer).toBe(false)
    expect(latest.draft.title).toBe('')

    // Open composer with a draft, then switch organization -> draft & modal must reset.
    await act(async () => {
      latest.openComposer()
      latest.updateDraft({ title: 'Unsaved org 1 draft' })
    })
    expect(latest.showComposer).toBe(true)

    await act(async () => {
      root.render(<Harness profile={makeProfile(1, 2)} />)
    })
    expect(annQuery.eq).toHaveBeenLastCalledWith('org_id', 2)
    expect(eventsQuery.eq).toHaveBeenLastCalledWith('org_id', 2)
    expect(latest.showComposer).toBe(false)
    expect(latest.draft.title).toBe('')

    await act(async () => {
      root.unmount()
    })
    host.remove()
  })
})
