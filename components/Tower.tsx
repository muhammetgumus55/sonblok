'use client'
// Architectural masonry elevation: one glazed ashlar course per block from startBlock (plinth) to endBlock (cornice).
// Front elevation + shaded 3D right flank give the tower physical volume at any course height.
import { memo } from 'react'
import { COLOURS, colour, leaderIdx, num, usd, type Snap } from '@/lib/sonblok'

type Props = { s: Snap; cur: number; marker: number | null; closed: boolean; compact?: boolean; label?: (a: string) => string }

const BASALT = '#4A586E'

function shade(hex: string, pct: number) {
  const n = parseInt(hex.slice(1), 16)
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(pct >= 0 ? c + (255 - c) * pct : c * (1 + pct))))
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255)
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`
}

const PALETTE = [...COLOURS, BASALT]
const GRADS = PALETTE.map((hex, id) => ({
  id,
  hi: shade(hex, 0.3),
  mid: hex,
  lo: shade(hex, -0.24),
  fHi: shade(hex, -0.12),
  fMid: shade(hex, -0.3),
  fLo: shade(hex, -0.46),
}))
const GRAD_IDX = new Map<string, number>(PALETTE.map((h, i) => [h.toLowerCase(), i]))
const BASALT_IDX = COLOURS.length

function step(n: number, want: number) {
  const raw = Math.max(1, n / want), p = 10 ** Math.floor(Math.log10(raw))
  for (const m of [1, 2, 5, 10]) if (raw <= m * p) return m * p
  return 10 * p
}

function bondJoints(offset: number, useBond: boolean): readonly (readonly [number, number])[] {
  if (!useBond) return [[2, 95]]
  const r = offset % 3
  if (r === 0) return [[2, 47.6], [49.4, 95]]
  if (r === 1) return [[2, 27.6], [29.4, 71.6], [73.4, 95]]
  return [[2, 63.6], [65.4, 95]]
}

function TowerImpl({ s, cur, marker, closed, compact, label }: Props) {
  const { a, bids } = s
  const start = Number(a.startBlock), end = Number(a.endBlock), n = Math.max(1, end - start + 1)
  const ws = Number(a.windowStart), close = Number(a.closeBlock)
  const H = 1000, u = H / n
  const mortarY = n > 600 ? 0.25 : Math.min(u * 0.2, 2.3)
  const useBond = n <= 340
  const scaffoldStride = n > 420 ? Math.ceil(n / 220) : 1

  const top = (b: number) => H - (b - start + 1) * u
  const pct = (y: number) => `${(Math.max(0, Math.min(H, y)) / H) * 100}%`
  const cut = marker ?? (closed && close ? close : Infinity)
  const live = a.state === 1 && cur <= end + 1

  const bidBlocks = new Set<number>()
  for (let i = 0; i < bids.length; i++) bidBlocks.add(Number(bids[i].blockNo))

  const courses = []
  let bPtr = -1
  for (let b = start; b <= end; b++) {
    while (bPtr + 1 < bids.length && Number(bids[bPtr + 1].blockNo) <= b) bPtr++
    const passed = b <= Math.floor(cur) || a.state > 1
    const gone = passed && b > cut
    const y = top(b) + mortarY / 2
    const h = Math.max(u - mortarY, 0.45)
    const offset = b - start

    if (!passed) {
      if (offset % scaffoldStride !== 0) continue
      const bandBlocks = Math.min(scaffoldStride, end - b + 1)
      const bandTop = top(b + bandBlocks - 1) + mortarY / 2
      const bandH = Math.max(bandBlocks * u - mortarY, 0.6)
      const inWin = b >= ws
      courses.push(
        <g key={b} className={inWin ? 'course scaffold in-win' : 'course scaffold'}>
          <rect x={2} y={bandTop} width={93} height={bandH} />
          <rect x={96.6} y={bandTop} width={21.4} height={bandH} />
        </g>,
      )
      continue
    }

    const hex = bPtr >= 0 ? colour(bids[bPtr].bidder) : BASALT
    const gIdx = GRAD_IDX.get(hex.toLowerCase()) ?? BASALT_IDX
    const joints = bondJoints(offset, useBond)
    const isBid = !gone && bidBlocks.has(b)
    const cls = gone
      ? (offset % 2 ? 'course gone gone-r' : 'course gone gone-l')
      : 'course laid'

    courses.push(
      <g key={b} className={cls}>
        {joints.map(([x0, x1], j) => (
          <rect key={j} x={x0} y={y} width={x1 - x0} height={h} fill={`url(#g-${gIdx})`} />
        ))}
        <rect x={96.6} y={y} width={21.4} height={h} fill={`url(#f-${gIdx})`} />
        {isBid && (
          <>
            <rect x={2} y={y} width={2.8} height={h} fill="#FFFFFF" fillOpacity={0.9} />
            <rect x={115.2} y={y} width={2.8} height={h} fill="#FFFFFF" fillOpacity={0.85} />
          </>
        )}
      </g>,
    )
  }

  // Calibrated elevation staff ticks
  const k = step(n, compact ? 4 : 9)
  const ticks: number[] = []
  for (let b = Math.ceil(start / k) * k; b <= end; b += k) ticks.push(b)

  // Bid callout flags on the right: guarantee winning bid visibility after reveal
  const flags: { b: number; i: number; y: number }[] = []
  if (!compact && bids.length > 0) {
    const winIdx = closed && close > 0 ? leaderIdx(bids, a.closeBlock) : -1
    const order: number[] = []
    if (winIdx >= 0) order.push(winIdx)
    for (let i = bids.length - 1; i >= 0; i--) if (i !== winIdx) order.push(i)

    const minGap = 38
    for (const i of order) {
      if (flags.length >= 9) break
      const b = Number(bids[i].blockNo)
      let y = top(b) + u / 2
      if (closed && i === bids.length - 1 && winIdx >= 0 && i !== winIdx && flags.some(f => Math.abs(f.y - y) < minGap)) {
        y = Math.max(18, flags[0].y - minGap)
      }
      if (flags.some(f => Math.abs(f.y - y) < minGap)) continue
      flags.push({ b, i, y })
    }
    flags.sort((x, y) => x.b - y.b)
  }

  const winTopY = ws > start ? top(ws - 1) : 0
  const nowBlock = Math.min(end, Math.max(start, Math.floor(cur)))

  return (
    <div className={compact ? 'tower compact' : 'tower'}>
      <div className="staff" aria-hidden>
        {ticks.map((b, j) => (
          <span key={b} className={j === 0 ? 'first' : ''} style={{ top: pct(top(b) + u / 2) }}>
            {j === 0 ? num(b) : '…' + String(b).slice(-3)}
          </span>
        ))}
      </div>

      <div className="wall">
        <svg viewBox={`0 0 120 ${H}`} preserveAspectRatio="none" role="img" aria-label={`Block tower, blocks ${num(start)} to ${num(end)}`}>
          <defs>
            <pattern id="win-hatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(35)">
              <line x1="0" y1="0" x2="0" y2="12" stroke="#D9E3F0" strokeOpacity="0.06" strokeWidth="1.5" />
            </pattern>
            <linearGradient id="shaft-sheen" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.1" />
              <stop offset="12%" stopColor="#FFFFFF" stopOpacity="0.02" />
              <stop offset="78%" stopColor="#000000" stopOpacity="0" />
              <stop offset="79.5%" stopColor="#000000" stopOpacity="0.22" />
              <stop offset="81%" stopColor="#FFFFFF" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0.16" />
            </linearGradient>
            {GRADS.map(g => (
              <linearGradient key={`g-${g.id}`} id={`g-${g.id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={g.hi} />
                <stop offset="22%" stopColor={g.mid} />
                <stop offset="78%" stopColor={g.mid} />
                <stop offset="100%" stopColor={g.lo} />
              </linearGradient>
            ))}
            {GRADS.map(g => (
              <linearGradient key={`f-${g.id}`} id={`f-${g.id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={g.fHi} />
                <stop offset="25%" stopColor={g.fMid} />
                <stop offset="100%" stopColor={g.fLo} />
              </linearGradient>
            ))}
          </defs>

          {/* Closing window chamber background */}
          {ws > start && (
            <g aria-hidden="true">
              <rect x={0} y={0} width={120} height={winTopY} fill="#182234" />
              <rect x={0} y={0} width={120} height={winTopY} fill="url(#win-hatch)" />
              <rect x={0} y={0} width={2} height={winTopY} fill="#D91638" fillOpacity={0.55} />
            </g>
          )}

          {/* Architectural plumb hairlines */}
          <line x1={48.5} y1={0} x2={48.5} y2={H} stroke="#FFFFFF" strokeOpacity={0.04} strokeWidth={1} vectorEffect="non-scaling-stroke" />
          <line x1={95.8} y1={0} x2={95.8} y2={H} stroke="#06090F" strokeOpacity={0.75} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />

          {/* Masonry courses */}
          {courses}

          {/* Raking architectural light across the 3D shaft */}
          <rect x={0} y={0} width={120} height={H} fill="url(#shaft-sheen)" pointerEvents="none" />
        </svg>

        {ws > start && (
          <div className="line window" style={{ top: pct(winTopY) }}>
            <span>Closing window opens</span>
          </div>
        )}

        {live && cur >= start && (
          <div className="line now" style={{ top: pct(H - (cur - start + 1) * u) }}>
            <span>{num(nowBlock)}</span>
          </div>
        )}

        {marker !== null && (
          <div className="line closing" style={{ top: pct(top(marker)) }}>
            <span>{num(Math.round(marker))}</span>
          </div>
        )}

        {marker === null && closed && close > 0 && (
          <div className="line closing settled" style={{ top: pct(top(close)) }}>
            <span>{num(close)}</span>
            <em>Closing block</em>
          </div>
        )}
      </div>

      {!compact && (
        <div className="flags" aria-hidden>
          {flags.map(({ b, i, y }) => {
            const late = closed && close > 0 && b > close
            return (
              <span key={i} className={late ? 'flag late' : 'flag'} style={{ top: pct(y) }}>
                <i style={{ background: colour(bids[i].bidder) }} />
                <b>{usd(bids[i].amount)}</b>
                {label && <small>{label(bids[i].bidder)}</small>}
              </span>
            )
          })}
        </div>
      )}
    </div>
  )
}

export const Tower = memo(TowerImpl)
