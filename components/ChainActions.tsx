'use client'
// Fallback for the keeper. scripts/keeper.mjs normally presses draw, settle and claim.
// If it is late or offline, anyone in the room can press the one button that is needed right now.
import { useEffect, useState } from 'react'
import type { Address } from 'viem'
import { ABI, D, pub, type Snap } from '@/lib/sonblok'
import './chain-actions.css'

type Req = { address: Address; abi: readonly unknown[]; functionName: string; args: readonly unknown[] }
type Props = { s: Snap; id: bigint; me: Address | null; send: (req: Req) => Promise<unknown>; busy: string | boolean }

const GRACE = 8n          // blocks the keeper gets before the button shows
const SLOW_RANDOM = 60n   // blocks before we say the random number is late
const STUCK_AFTER = 1000n // same as BlockAuction.STUCK_AFTER: rescue() opens after this

export default function ChainActions({ s, id, me, send, busy }: Props) {
  const { a, blockNo } = s
  const [mineLocked, setMineLocked] = useState<bigint>(0n)
  const [running, setRunning] = useState(false)
  const [err, setErr] = useState('')
  // When the state first reaches Revealed we note the block, because the contract does not store it.
  const [revealedAt, setRevealedAt] = useState<bigint | null>(null)

  useEffect(() => { setErr('') }, [a.state, id])
  useEffect(() => {
    if (a.state === 3) setRevealedAt(r => r ?? blockNo)
    else setRevealedAt(null)
  }, [a.state, id, blockNo])

  // Read my locked balance once when the auction is settled.
  useEffect(() => {
    if (a.state !== 4 || !me) { setMineLocked(0n); return }
    let live = true
    pub.readContract({ address: D.auction, abi: ABI.BlockAuction, functionName: 'locked', args: [id, me] })
      .then(v => { if (live) setMineLocked(v as bigint) }).catch(() => {})
    return () => { live = false }
  }, [a.state, id, me])

  async function press(functionName: string, args: readonly unknown[], after?: () => void) {
    setRunning(true); setErr('')
    try { await send({ address: D.auction, abi: ABI.BlockAuction, functionName, args }); after?.() }
    catch (e) { setErr(String((e as { shortMessage?: string }).shortMessage || (e as Error).message || e).replace(/\s+/g, ' ').slice(0, 120)) }
    setRunning(false)
  }

  const off = running || !!busy || !me
  let note = '', label = '', go: (() => void) | null = null

  if (a.state === 1 && blockNo > a.endBlock + GRACE) {
    note = 'Bidding is over. Anyone can ask for the random number that picks the closing block.'
    label = 'Draw the closing block'; go = () => press('draw', [id])
  } else if (a.state === 2 && blockNo > a.requestBlock + SLOW_RANDOM) {
    if (blockNo > a.requestBlock + STUCK_AFTER) {
      note = 'The random number never came. Nobody wins and every bid goes back.'
      label = 'Refund everyone'; go = () => press('rescue', [id])
    } else {
      note = 'Waiting for the random number.'
    }
  } else if (a.state === 3 && revealedAt !== null && blockNo > revealedAt + GRACE) {
    note = 'The closing block is known. Settling hands the position to the winner and pays the seller.'
    label = 'Settle'; go = () => press('settle', [id])
  } else if (a.state === 4 && me && mineLocked > 0n) {
    note = 'The block auction is settled. Your locked bid is waiting for you.'
    label = 'Claim my refund'; go = () => press('claim', [id, me], () => setMineLocked(0n))
  }

  if (!note) return null
  return (
    <div className="chain-actions" role="status">
      <p className="chain-actions__note">{note}</p>
      {go && <button type="button" className="chain-actions__btn" disabled={off} onClick={go}>{running ? 'Sending…' : label}</button>}
      {!me && go && <p className="chain-actions__hint">Join first to press this.</p>}
      {err && <p className="chain-actions__err">{err}</p>}
    </div>
  )
}

export { ChainActions }
