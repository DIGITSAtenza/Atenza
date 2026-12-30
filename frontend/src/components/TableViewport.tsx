import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { tableWrap } from '../lib/ui'

interface Props {
  label: string
  id?: string
  children: ReactNode
}

export default function TableViewport({ label, id, children }: Props) {
  const viewport = useRef<HTMLDivElement>(null)
  const [left, setLeft] = useState(false)
  const [right, setRight] = useState(false)

  useEffect(() => {
    const element = viewport.current
    if (!element || typeof ResizeObserver === 'undefined') { return }
    const update = () => {
      setLeft(element.scrollLeft > 1)
      setRight(element.scrollWidth - element.clientWidth - element.scrollLeft > 1)
    }
    const observer = new ResizeObserver(update)
    observer.observe(element)
    if (element.firstElementChild) { observer.observe(element.firstElementChild) }
    element.addEventListener('scroll', update)
    return () => {
      observer.disconnect()
      element.removeEventListener('scroll', update)
    }
  }, [])

  function move(direction: number) {
    const element = viewport.current
    if (element) { element.scrollBy({ left: direction * element.clientWidth * 0.8 }) }
  }

  return (
    <div className="table-viewport" id={id}>
      {(left || right) && (
        <div className="table-navigation" role="group" aria-label={label + ' columns'}>
          <span>Scroll columns</span>
          <button type="button" aria-label="Previous columns" disabled={!left} onClick={() => move(-1)}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" aria-label="Next columns" disabled={!right} onClick={() => move(1)}>
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      )}
      <div ref={viewport} className={`table-responsive ${tableWrap}`} role="region" aria-label={label} tabIndex={left || right ? 0 : undefined}>
        {children}
      </div>
    </div>
  )
}
