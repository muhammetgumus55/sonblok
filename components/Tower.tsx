'use client'
// One brick per block from startBlock to endBlock, stacking up. Passed bricks take the colour of
// whoever led at that block. After the draw a marker travels down to the closing block and every
// brick above it falls away.
import { memo } from 'react'
import { colour, leaderIdx, num, type Snap } from '@/lib/sonblok'

type Props = { s: Snap; cur: number; marker: number | null; closed: boolean }

function TowerImpl({ s, cur, marker, closed }: Props) {
  const { a, bids } = s
  const start = Number(a.startBlock), end = Number(a.endBlock), n = end - start + 1
  const H = 1000, u = H / n, gap = Math.min(u * 0.18, 3)
  const y = (b: number) => H - (b - start + 1) * u // top edge of brick for block b
  const live = a.state === 1 && cur <= end + 1
  const close = Number(a.closeBlock)
  const cut = marker ?? (closed ? close : Infinity) // bricks above this block are gone
  const bricks = []
  for (let b = start; b <= end; b++) {
    const passed = b <= Math.floor(cur) || a.state > 1
    const i = passed ? leaderIdx(bids, BigInt(b)) : -1
    const gone = b > cut
    const cls = gone ? 'brick gone' : passed ? 'brick on' : 'brick future'
    const fill = gone ? '#5C6B65' : passed ? (i >= 0 ? colour(bids[i].bidder) : '#5C6B65') : 'none'
    bricks.push(<rect key={b} className={cls} x={4} y={y(b) + gap / 2} width={92} height={Math.max(u - gap, 0.6)} fill={fill}
      style={gone ? { animationDelay: `${((b - cut) % 7) * 40}ms` } : undefined} />)
  }
  const pct = (b: number) => `${(Math.max(0, Math.min(H, y(b))) / H) * 100}%`
  const curTop = `${(Math.max(0, Math.min(H, H - (cur - start + 1) * u)) / H) * 100}%`
  const ws = Number(a.windowStart)
  return (
    <div className="tower">
      <svg viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" aria-label="block tower">
        <rect x={0} y={0} width={100} height={H} fill="none" />
        {bricks}
      </svg>
      {ws > start && <div className="mark window" style={{ top: pct(ws - 1) }}><span>can close from here</span></div>}
      {live && cur >= start && <div className="mark now" style={{ top: curTop }}><span>block {num(Math.floor(cur))}</span></div>}
      {marker !== null && <div className="mark closing" style={{ top: pct(Math.round(marker)) }}><span>block {num(Math.round(marker))}</span></div>}
      {marker === null && closed && close > 0 && <div className="mark closing" style={{ top: pct(close) }}><span>closed {num(close)}</span></div>}
    </div>
  )
}
export const Tower = memo(TowerImpl)
