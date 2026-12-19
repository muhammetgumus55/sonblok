'use client'
import { useEffect, useState } from 'react'
import type { Address } from 'viem'
import { Nav } from '@/components/Nav'
import { ABI, BOTS, D, ZERO, colour, leaderIdx, num, pub, same, short, snapshot, usd, type Snap } from '@/lib/sonblok'
import './lots.css'

const GAP_MS = 150
const REFRESH_MS = 5000
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
type Pos = { amount: bigint; unlockAt: bigint }
type Row = { id: bigint; s: Snap; pos: Pos | null }

const name = (x: string) => { const b = BOTS.indexOf(x.toLowerCase()); return b >= 0 ? `demo bot ${b + 1}` : short(x) }
const day = (t: bigint) => new Date(Number(t) * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

// Retries a read until it works, flagging the busy state after the first failure.
async function tryRead<T>(f: () => Promise<T>, busy: (b: boolean) => void, stop: () => boolean): Promise<T | null> {
  for (let i = 0; !stop(); i++) {
    try { const r = await f(); busy(false); return r }
    catch { busy(true); await sleep(Math.min(5000, 1200 * (i + 1))) }
  }
  return null
}

export default function Lots() {
  const [count, setCount] = useState<bigint | null>(null)
  const [rows, setRows] = useState<Map<string, Row>>(new Map())
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let stopped = false
    const stop = () => stopped
    const pos = new Map<string, Pos | null>()
    const put = (r: Row) => setRows(m => new Map(m).set(String(r.id), r))

    const readPos = async (s: Snap): Promise<Pos | null> => {
      if (!same(s.a.nft, D.lock)) return null
      const k = String(s.a.tokenId)
      if (pos.has(k)) return pos.get(k)!
      const r = await tryRead(() => pub.readContract({ address: D.lock, abi: ABI.LockedPosition, functionName: 'positions', args: [s.a.tokenId] }), setBusy, stop)
      if (!r) return null
      const [, amount, unlockAt] = r as [Address, bigint, bigint]
      // A withdrawn position is deleted on chain; show it by number instead.
      const p = amount > 0n ? { amount, unlockAt } : null
      pos.set(k, p); return p
    }

    ;(async () => {
      const c = await tryRead(() => pub.readContract({ address: D.auction, abi: ABI.BlockAuction, functionName: 'count' }) as Promise<bigint>, setBusy, stop)
      if (c === null || stopped) return
      setCount(c)
      const open: bigint[] = []
      for (let id = c; id >= 1n && !stopped; id--) {
        const s = await tryRead(() => snapshot(id), setBusy, stop)
        if (!s || stopped) return
        await sleep(GAP_MS)
        const p = await readPos(s)
        if (stopped) return
        put({ id, s, pos: p })
        if (s.a.state !== 4) open.push(id)
        await sleep(GAP_MS)
      }
      // Only lots that can still change are read again.
      while (!stopped && open.length) {
        const t0 = Date.now()
        for (const id of [...open]) {
          if (stopped) return
          try {
            const s = await snapshot(id)
            setBusy(false)
            put({ id, s, pos: await readPos(s) })
            if (s.a.state === 4) open.splice(open.indexOf(id), 1)
          } catch { setBusy(true) }
          await sleep(GAP_MS)
        }
        await sleep(Math.max(0, REFRESH_MS - (Date.now() - t0)))
      }
    })()
    return () => { stopped = true }
  }, [])

  const list = [...rows.values()].sort((x, y) => (x.id < y.id ? 1 : -1))
  const loading = count === null || (count > 0n && list.length < Number(count))

  return (
    <main className="lots-page">
      <Nav />
      <header className="lots-head">
        <h1>All lots</h1>
        {count !== null && count > 0n && <p>{num(count)} block auction{count === 1n ? '' : 's'} on Monad testnet</p>}
      </header>

      {busy && <p className="lots-note" role="status">The public RPC is busy. Retrying.</p>}
      {count === 0n && <p className="lots-note">No lots yet.</p>}
      {count === null && !busy && <p className="lots-note">Reading the chain…</p>}

      {list.length > 0 && (
        <ol className="lots-list">
          <li className="lots-row lots-labels" aria-hidden="true">
            <span>Lot</span><span>Item</span><span>State</span><span className="num">tUSD</span><span className="num">Bids</span><span>Winner or leader</span>
          </li>
          {list.map(r => <LotRow key={String(r.id)} r={r} />)}
        </ol>
      )}
      {loading && list.length > 0 && <p className="lots-note">Reading older lots…</p>}
    </main>
  )
}

function LotRow({ r }: { r: Row }) {
  const { a, bids } = r.s
  const top = bids.at(-1)
  const item = r.pos ? `${usd(r.pos.amount)} DEMO, locked until ${day(r.pos.unlockAt)}` : `Position #${String(a.tokenId)}`
  const unsold = a.state === 4 && same(a.winner, ZERO)

  let state = '', amount: bigint | null = top?.amount ?? null, who: string | null = top?.bidder ?? null, whoLabel = 'Leader'
  if (a.state === 1) state = `Bidding open, ends at block ${num(a.endBlock)}`
  else if (a.state === 2) state = 'Drawing the closing block'
  else if (a.state === 3) {
    state = 'Closing block drawn'
    const w = leaderIdx(bids, a.closeBlock)
    amount = w >= 0 ? bids[w].amount : null; who = w >= 0 ? bids[w].bidder : null; whoLabel = 'Winner'
  } else if (a.state === 4) {
    state = unsold ? 'Not sold' : `Sold for ${usd(a.price)} tUSD`
    amount = unsold ? null : a.price; who = unsold ? null : a.winner; whoLabel = 'Winner'
  }

  return (
    <li className={`lots-row s${a.state}`}>
      <a href={`/?id=${String(r.id)}`} aria-label={`Lot ${String(r.id)}: ${item}. ${state}.`}>
        <span className="lots-lot">Lot {String(r.id)}</span>
        <span className="lots-item">{item}</span>
        <span className="lots-state">{state}</span>
        <span className="num lots-amount">{amount !== null ? <>{usd(amount)}<em> tUSD</em></> : '—'}</span>
        <span className="num lots-bids">{num(bids.length)}<em> bid{bids.length === 1 ? '' : 's'}</em></span>
        <span className="lots-who">{who ? <><i style={{ background: colour(who) }} /><em>{whoLabel} </em>{name(who)}</> : <em className="none">—</em>}</span>
      </a>
    </li>
  )
}
