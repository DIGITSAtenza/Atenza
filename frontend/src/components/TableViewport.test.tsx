// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import TableViewport from './TableViewport'

it('offers column navigation only while the table overflows and tracks native scrolling', () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  let resize: () => void
  const disconnect = vi.fn()
  vi.stubGlobal('ResizeObserver', class {
    constructor(update: () => void) { resize = update }
    observe = vi.fn()
    disconnect = disconnect
  })
  const container = document.createElement('div')
  const root = createRoot(container)
  try {
    act(() => root.render(<TableViewport label="Attendance"><table /></TableViewport>))
    const region = container.querySelector<HTMLElement>('[aria-label="Attendance"]')
    if (!region) { throw Error('Missing table region') }
    let width = 250
    Object.defineProperties(region, {
      clientWidth: { get: () => width },
      scrollWidth: { value: 450 },
    })
    region.scrollBy = vi.fn()
    act(() => resize())
    const next = container.querySelector<HTMLButtonElement>('[aria-label="Next columns"]')
    const previous = container.querySelector<HTMLButtonElement>('[aria-label="Previous columns"]')
    expect(previous?.disabled).toBe(true)
    next?.click()
    expect(region.scrollBy).toHaveBeenCalledWith({ left: 200 })
    region.scrollLeft = 200
    act(() => { region.dispatchEvent(new Event('scroll')) })
    expect(next?.disabled).toBe(true)
    expect(previous?.disabled).toBe(false)
    previous?.click()
    expect(region.scrollBy).toHaveBeenCalledWith({ left: -200 })
    width = 450
    region.scrollLeft = 0
    act(() => resize())
    expect(container.querySelector('button')).toBeNull()
    expect(region.hasAttribute('tabindex')).toBe(false)
  } finally {
    act(() => root.unmount())
    vi.unstubAllGlobals()
  }
  expect(disconnect).toHaveBeenCalledOnce()
})
