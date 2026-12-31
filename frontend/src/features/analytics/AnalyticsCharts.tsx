import { useEffect, useRef, useState } from 'react'
import type { DailyScanPoint } from './model'

export function DailyLine({ days, peak }: { days: readonly DailyScanPoint[]; peak: number }) {
  const [selected, setSelected] = useState(Math.max(0, days.length - 1))
  const scrollRef = useRef<HTMLDivElement>(null)
  const safeIndex = Math.min(Math.max(0, selected), Math.max(0, days.length - 1))
  const ceiling = Math.max(4, Math.ceil(peak / 4) * 4)
  const denom = Math.max(1, days.length - 1)
  const points = days
    .map(({ cnt }, i) => `${(i * 100) / denom},${100 - (cnt * 100) / ceiling}`)
    .join(' ')
  const active = days[safeIndex]

  useEffect(() => {
    const el = scrollRef.current
    if (el && el.scrollWidth > el.clientWidth) {
      el.scrollLeft = el.scrollWidth
    }
  }, [days.length])

  if (!active) {
    return <p className="small muted">No scans in the last 14 days.</p>
  }

  return (
    <div className="daily-line">
      <output>
        {active.d} · {active.cnt} {active.cnt === 1 ? 'scan' : 'scans'}
      </output>
      <div className="line-plot-scroll" ref={scrollRef}>
        <div className="line-plot">
        {[0, 1, 2, 3, 4].map((tick) => (
          <div className="line-rule" key={tick} style={{ bottom: `${tick * 25}%` }}>
            <span>{(ceiling * tick) / 4}</span>
          </div>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polygon points={`0,100 ${points} 100,100`} fill="currentColor" opacity=".09" />
          <polyline
            points={points}
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
        {days.map(({ d, cnt }, i) => (
          <button
            type="button"
            key={d}
            aria-label={`${d}: ${cnt} ${cnt === 1 ? 'scan' : 'scans'}`}
            aria-pressed={safeIndex === i}
            style={{ left: `${(100 * i) / denom}%` }}
            onMouseEnter={() => setSelected(i)}
            onFocus={() => setSelected(i)}
            onClick={() => setSelected(i)}
          >
            <i style={{ bottom: `${(100 * cnt) / ceiling}%` }} />
            {[0, 4, 9, 13].includes(i) && <span>{d.slice(5).replaceAll('-', '/')}</span>}
          </button>
        ))}
        </div>
      </div>
    </div>
  )
}

export function StatusPie({ present, late }: { present: number; late: number }) {
  const total = present + late
  if (!total) {
    return <p className="small muted">No present or late scans yet.</p>
  }
  const share = (100 * present) / total
  return (
    <div className="status-split">
      <div
        className="status-pie"
        aria-hidden="true"
        style={{ background: `conic-gradient(var(--maroon) ${share}%, var(--gold) 0)` }}
      />
      <div>
        <strong>
          {total.toLocaleString()} {total === 1 ? 'scan' : 'scans'}
        </strong>
        <p>
          <i className="hbar-fill present" />
          Present <b>{share.toFixed(1)}%</b>
        </p>
        <span className="small muted">{present.toLocaleString()} present</span>
        <p>
          <i className="hbar-fill late" />
          Late <b>{(100 - share).toFixed(1)}%</b>
        </p>
        <span className="small muted">{late.toLocaleString()} late</span>
      </div>
    </div>
  )
}
