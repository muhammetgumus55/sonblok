'use client'
// The tower is masonry: one course of bricks per block, laid in running bond, bottom up.
// A height staff on the left reads block numbers; flags on the right mark where bids landed.
// After the draw a marker travels down to the closing block and every course above it falls away.
import { memo } from 'react'
import { colour, leaderIdx, num, usd, type Snap } from '@/lib/sonblok'

type Props = { s: Snap; cur: number; marker: number | null; closed: boolean; compact?: boolean; label?: (a: string) => string }

const GREY = '#3E5A50'

function step(n: number, want: number) {
  const raw = n / want, p = 10 ** Math.floor(Math.log10(raw))
  for (const m of [1, 2, 5, 10]) if (raw <= m * p) return m * p
  return 10 * p
}

function TowerImpl({ s, cur, marker, closed, compact, label }: Props) {
  const { a, bids } = s
  const start = Number(a.startBlock), end = Number(a.endBlock), n = end - start + 1
  const H = 1000, u = H / n
  const mortarY = Math.min(u * 0.22, 2.4)
  const bond = n <= 240 // vertical joints only while a course is tall enough to show them
  const top = (b: number) => H - (b - start + 1) * u
  const pct = (y: number) => `${(Math.max(0, Math.min(H, y)) / H) * 100}%`
  const close = Number(a.closeBlock)
  const cut = marker ?? (closed && close ? close : Infinity)
  const live = a.state === 1 && cur <= end + 1

  const courses = []
  for (let b = start; b <= end; b++) {
    const passed = b <= Math.floor(cur) || a.state > 1
    const i = passed ? leaderIdx(bids, BigInt(b)) : -1
    const gone = b > cut
    const fill = gone ? GREY : passed ? (i >= 0 ? colour(bids[i].bidder) : GREY) : 'none'
    const cls = gone ? 'course gone' : passed ? 'course laid' : 'course scaffold'
    const y = top(b) + mortarY / 2, h = Math.max(u - mortarY, 0.5)
    const joints = !bond ? [[0, 100]] : (b - start) % 2 ? [[0, 49.4], [50.6, 100]] : [[0, 24.4], [25.6, 74.4], [75.6, 100]]
    courses.push(
      <g key={b} className={cls} style={gone ? { animationDelay: `${Math.min(b - cut, 40) * 18}ms` } : undefined}>
        {joints.map(([x0, x1], j) => <rect key={j} x={x0} y={y} width={x1 - x0} height={h} fill={fill} />)}
      </g>,
    )
  }

  // Height staff: a tick every k blocks, labelled.
  const k = step(n, compact ? 4 : 9)
  const ticks = []
  for (let b = Math.ceil(start / k) * k; b <= end; b += k) ticks.push(b)

  // Bid flags: where each bid landed, newest last. Skip flags that would collide.
  const flags: { b: number; i: number }[] = []
  if (!compact) {
    let lastY = Infinity
    for (let i = bids.length - 1; i >= 0 && flags.length < 9; i--) {
      const y = top(Number(bids[i].blockNo))
      if (Math.abs(y - lastY) < 34) continue
      flags.push({ b: Number(bids[i].blockNo), i }); lastY = y
    }
  }

  const ws = Number(a.windowStart)
  return (
    <div className={compact ? 'tower compact' : 'tower'}>
      <div className="staff" aria-hidden>
        {ticks.map((b, j) => <span key={b} className={j ? '' : 'first'} style={{ top: pct(top(b) + u / 2) }}>{j ? '…' + String(b).slice(-3) : num(b)}</span>)}
      </div>
      <div className="wall">
        <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" role="img" aria-label={`Block tower, blocks ${num(start)} to ${num(end)}`}>
          {courses}
        </svg>
        {ws > start && <div className="line window" style={{ top: pct(top(ws - 1)) }}><span>closing window opens</span></div>}
        {live && cur >= start && <div className="line now" style={{ top: pct(H - (cur - start + 1) * u) }}><span>{num(Math.floor(cur))}</span></div>}
        {marker !== null && <div className="line closing" style={{ top: pct(top(Math.round(marker))) }}><span>{num(Math.round(marker))}</span></div>}
        {marker === null && closed && close > 0 && <div className="line closing" style={{ top: pct(top(close)) }}><span>{num(close)}</span></div>}
      </div>
      {!compact && (
        <div className="flags" aria-hidden>
          {flags.map(({ b, i }) => {
            const late = closed && close > 0 && b > close
            return (
              <span key={i} className={late ? 'late' : ''} style={{ top: pct(top(b) + u / 2) }}>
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
