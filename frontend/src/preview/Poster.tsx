// Project the rings of a twisted loop onto the event print.
const rings = Array.from({ length: 84 }, (_, i) => {
  const t = (2 * Math.PI * i) / 84
  const x = 715 + 165 * Math.cos(t) + 27 * Math.cos(3 * t)
  const y = 208 + 135 * Math.sin(t) - 35 * Math.sin(2 * t)
  return { x, y, angle: (1.5 * i * 360) / 84, width: 98 + 22 * Math.sin(3 * t), depth: Math.cos(t + 0.7) }
}).sort((a, b) => a.depth - b.depth)

export default function Poster() {
  return (
    <svg
      viewBox="0 0 960 420"
      role="img"
      aria-label="DIGITS IT Week 2027. January 18 to 22 at LNU. Build beyond the screen."
      className="poster"
    >
      <defs>
        <linearGradient id="paper" x2=".96" y2=".5">
          <stop stopColor="#41001d" />
          <stop offset=".65" stopColor="#8c052f" />
          <stop offset="1" stopColor="#b31a38" />
        </linearGradient>
        <linearGradient id="ink" x2=".6" y2="1">
          <stop stopColor="#fff7b6" />
          <stop offset=".38" stopColor="#ffbd49" />
          <stop offset="1" stopColor="#f96145" />
        </linearGradient>
        <pattern id="grid" width="38" height="38" patternUnits="userSpaceOnUse">
          <path d="M38 0H0V38" fill="none" stroke="#ffaba0" strokeWidth="1" />
        </pattern>
        <pattern id="dots" width="5" height="5" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r=".95" fill="#fcb36f" />
        </pattern>
      </defs>
      <path fill="url(#paper)" d="M0 0h960v420H0z" />
      <path opacity=".25" fill="url(#grid)" d="M440 0h520v420H440z" />
      <circle cx="80" cy="475" r="176" fill="url(#dots)" opacity=".22" />
      <g fill="#640322" stroke="url(#ink)" strokeWidth="3.5">
        {rings.map((r) => (
          <ellipse
            key={r.angle}
            cx={r.x}
            cy={r.y}
            rx={r.width}
            ry="47"
            transform={`rotate(${r.angle} ${r.x} ${r.y})`}
          />
        ))}
      </g>
      <g fill="#fff7d9" fontFamily="Arial, sans-serif" fontWeight="900">
        <text x="54" y="65" fontSize="19" letterSpacing="4">
          DIGITS / LNU
        </text>
        <g transform="translate(65 0) skewX(-6)" letterSpacing="-7" strokeWidth="4" fontSize="113">
          <text x="0" y="190" stroke="#fff7d9">
            IT WEEK
          </text>
          <text x="0" y="299" fill="#ffd15d" stroke="#ffd15d" fontSize="138">
            2027
          </text>
        </g>
        <text x="55" y="368" fontSize="22" letterSpacing=".6">
          BUILD BEYOND THE SCREEN
        </text>
        <path d="M534 26l7 30 29 7-29 7-7 31-7-31-29-7 29-7zm316 227 11 41 38 10-38 10-11 41-11-41-38-10 38-10z" />
      </g>
    </svg>
  )
}
