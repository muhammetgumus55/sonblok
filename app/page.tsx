'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { createWalletClient, decodeEventLog, parseEther, type Hex, type Address } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { Tower } from '@/components/Tower'
import {
  ABI, BOTS, D, EXPLORER, ZERO, chain, colour, leaderIdx, ledBlocks, nextBid, num, pub, same, short,
  snapshot, split, transport, usd, type Snap,
} from '@/lib/sonblok'

const KEY = 'sonblok.key'
const REWIND_MS = 2500
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
type Pos = { token: Address; amount: bigint; unlockAt: bigint } | null

export default function Page() {
  const [id, setId] = useState<bigint | null>(null)
  const [fixedId, setFixedId] = useState(false)
  const [s, setS] = useState<Snap | null>(null)
  const [pos, setPos] = useState<Pos>(null)
  const [now, setNow] = useState(0)
  const [rewindAt, setRewindAt] = useState<number | null>(null)
  const [key, setKey] = useState<Hex | null>(null)
  const [busy, setBusy] = useState('')
  const [msg, setMsg] = useState('')
  const [cool, setCool] = useState(false)
  const [url, setUrl] = useState('')
  const poll = useRef({ block: 0, at: 0, bt: 400 })
  const played = useRef<string>('')

  // Which auction: ?id= or the latest.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('id')
    const k = localStorage.getItem(KEY); if (k && /^0x[0-9a-fA-F]{64}$/.test(k)) setKey(k as Hex)
    if (q && /^\d+$/.test(q)) { setId(BigInt(q)); setFixedId(true); return }
    pub.readContract({ address: D.auction, abi: ABI.BlockAuction, functionName: 'count' }).then(c => setId(c as bigint)).catch(() => setMsg('Cannot reach the chain. Retrying.'))
  }, [])

  useEffect(() => { if (id !== null) setUrl(`${window.location.origin}/?id=${id}`) }, [id])

  // One snapshot every 500 ms while the auction is not settled. After that only check for a newer auction.
  const settled = s?.a.state === 4
  useEffect(() => {
    if (id === null || id === 0n) return
    let stop = false
    const loop = async () => {
      while (!stop) {
        const t0 = Date.now()
        try {
          if (settled && !fixedId) {
            const c = await pub.readContract({ address: D.auction, abi: ABI.BlockAuction, functionName: 'count' }) as bigint
            if (c > id) { setRewindAt(null); setS(null); setPos(null); setId(c); return }
            await sleep(3000); continue
          }
          if (settled) return
          const snap = await snapshot(id)
          if (stop) return
          const p = poll.current, b = Number(snap.blockNo), t = Date.now()
          if (p.block && b > p.block) p.bt = Math.min(1000, Math.max(150, p.bt * 0.7 + ((t - p.at) / (b - p.block)) * 0.3))
          if (b !== p.block) { p.block = b; p.at = t }
          setS(snap)
        } catch { /* rate limited, try again next tick */ }
        await sleep(Math.max(0, 500 - (Date.now() - t0)))
      }
    }
    loop()
    return () => { stop = true }
  }, [id, settled, fixedId])

  // Position details, once per auction.
  useEffect(() => {
    if (!s || pos || !same(s.a.nft, D.lock)) return
    pub.readContract({ address: D.lock, abi: ABI.LockedPosition, functionName: 'positions', args: [s.a.tokenId] })
      .then(r => { const [token, amount, unlockAt] = r as [Address, bigint, bigint]; setPos({ token, amount, unlockAt }) }).catch(() => {})
  }, [s, pos])

  // 10 fps clock for block interpolation and the rewind.
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 100); return () => clearInterval(t) }, [])

  // Start the rewind the first time this auction is seen revealed or settled.
  useEffect(() => {
    if (!s || s.a.state < 3 || s.a.closeBlock === 0n) return
    const k = String(id)
    if (played.current === k) return
    played.current = k; setRewindAt(Date.now())
  }, [s, id])

  const me = key ? privateKeyToAccount(key).address : null
  const wallet = useCallback(() => createWalletClient({ account: privateKeyToAccount(key!), chain, transport: transport() }), [key])

  async function send(req: { address: Address; abi: readonly unknown[]; functionName: string; args: readonly unknown[] }) {
    const w = wallet()
    let gas: bigint
    try { gas = (await pub.estimateContractGas({ ...req, account: w.account } as never)) * 12n / 10n }
    catch (e) {
      // A real revert stops here. A flaky public RPC (rate limit, bad gas cap) falls back to a fixed limit.
      if (/revert|raise|closed|seller|reserve|owner|bad lock/i.test(errText(e))) throw e
      gas = 400_000n
    }
    const hash = await w.writeContract({ ...req, gas } as never)
    const r = await pub.waitForTransactionReceipt({ hash, timeout: 60_000, pollingInterval: 500 })
    if (r.status !== 'success') throw Error('reverted')
    return r
  }
  const errText = (e: unknown) => String((e as { shortMessage?: string }).shortMessage || (e as Error).message || e).replace(/\s+/g, ' ').slice(0, 140)

  async function join() {
    setBusy('join'); setMsg('Getting test money…')
    try {
      const k = (localStorage.getItem(KEY) as Hex) || generatePrivateKey()
      localStorage.setItem(KEY, k); setKey(k)
      const r = await fetch('/api/drip', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address: privateKeyToAccount(k).address }) })
      const j = await r.json()
      setMsg(j.ok ? 'You have 20,000 tUSD. You can bid.' : 'Drip failed: ' + j.error)
    } catch (e) { setMsg('Drip failed: ' + errText(e)) }
    setBusy('')
  }

  // pct over the current top. If another bid lands first, re-read and try once more at the new top.
  async function bid(pct: number) {
    if (id === null) return
    setBusy('bid'); setMsg('Sending bid…')
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const amount = nextBid(await snapshot(id), pct)
        await send({ address: D.auction, abi: ABI.BlockAuction, functionName: 'bid', args: [id, amount] })
        setMsg(`Bid ${usd(amount)} tUSD landed.`); break
      } catch (e) {
        const t = errText(e)
        if (attempt === 0 && /raise|reverted/i.test(t)) { setMsg('Someone bid first. Retrying at the new price…'); await sleep(1500); continue }
        setMsg(/raise|reverted/i.test(t) ? 'Someone bid first. Tap again.' : /closed/.test(t) ? 'Bidding is over.' : 'Bid failed: ' + t)
      }
    }
    setBusy(''); setCool(true); setTimeout(() => setCool(false), 1500) // 3+ blocks between own txs
  }

  async function sell(f: { amount: string; days: string; reserve: string; safe: string; window: string }) {
    setBusy('sell')
    try {
      const amount = parseEther(f.amount)
      setMsg('1/4 Minting DEMO…')
      await send({ address: D.demo, abi: ABI.TestToken, functionName: 'mint', args: [me, amount] }); await sleep(1500)
      setMsg('2/4 Locking it…')
      const block = await pub.getBlock()
      const r = await send({ address: D.lock, abi: ABI.LockedPosition, functionName: 'lock', args: [D.demo, amount, block.timestamp + BigInt(Number(f.days) * 86400)] })
      let tokenId = 0n
      for (const l of r.logs) {
        if (!same(l.address, D.lock)) continue
        try { const ev = decodeEventLog({ abi: ABI.LockedPosition, data: l.data, topics: l.topics }) as { eventName: string; args: { id: bigint } }; if (ev.eventName === 'Locked') tokenId = ev.args.id } catch { }
      }
      await sleep(1500)
      setMsg('3/4 Approving the auction…')
      const ok = await pub.readContract({ address: D.lock, abi: ABI.LockedPosition, functionName: 'isApprovedForAll', args: [me, D.auction] })
      if (!ok) { await send({ address: D.lock, abi: ABI.LockedPosition, functionName: 'setApprovalForAll', args: [D.auction, true] }); await sleep(1500) }
      setMsg('4/4 Starting the block auction…')
      await send({ address: D.auction, abi: ABI.BlockAuction, functionName: 'start', args: [D.lock, tokenId, parseEther(f.reserve), BigInt(f.safe), BigInt(f.window)] })
      const c = await pub.readContract({ address: D.auction, abi: ABI.BlockAuction, functionName: 'count' }) as bigint
      window.location.href = `/?id=${c}`
    } catch (e) { setMsg('Sell failed: ' + errText(e)) }
    setBusy('')
  }

  if (id === 0n) return <main className="empty"><h1>Son Blok</h1><p>No auction yet.</p></main>
  if (!s) return <main className="empty"><h1>Son Blok</h1><p>{msg || 'Reading the chain…'}</p></main>

  const { a, bids } = s
  const p = poll.current
  const end = Number(a.endBlock), ws = Number(a.windowStart)
  const cur = a.state === 1 ? Math.min(p.block + Math.min((now - p.at) / p.bt, 3), end + 1) : end + 1
  const close = Number(a.closeBlock)
  const t = rewindAt === null ? 1 : Math.min(1, (now - rewindAt) / REWIND_MS)
  const ease = 1 - Math.pow(1 - t, 3)
  const revealed = a.state >= 3 && close > 0
  const marker = revealed && t < 1 ? end - (end - close) * ease : null
  const done = revealed && t >= 1
  const unsold = a.state === 4 && same(a.winner, ZERO)
  const top = bids.at(-1)
  const winIdx = revealed ? leaderIdx(bids, a.closeBlock) : -1
  const winner = a.state === 4 ? (unsold ? null : a.winner) : winIdx >= 0 ? bids[winIdx].bidder : null
  const leader = done ? winner : top?.bidder ?? null
  const shownBid = done && winIdx >= 0 ? bids[winIdx].amount : top?.amount
  const name = (x: string) => same(x, me ?? '') ? 'You' : BOTS.indexOf(x.toLowerCase()) >= 0 ? `demo bot ${BOTS.indexOf(x.toLowerCase()) + 1}` : same(x, a.seller) ? 'seller' : short(x)
  const isSeller = same(me ?? '', a.seller)

  let status = ''
  if (a.state === 1 && cur <= end) {
    status = cur < ws ? 'The auction cannot close yet.'
      : `It may already be closed. ${Math.min(100, Math.round(((Math.floor(cur) - ws + 1) / (end - ws + 1)) * 100))}% of the closing window has passed.`
  } else if (a.state <= 2 || (revealed && !done)) status = 'Bidding is over. Now the chain draws the block where the auction closed.'
  if (revealed && !done) status = 'The chain drew the closing block. Rewinding…'
  let late = ''
  if (done && winner) {
    status = `Closed at block ${num(close)}, ${end - close} blocks before the end.`
    if (top && !same(top.bidder, winner)) late = 'The last bid came too late.'
  }
  if ((a.state === 4 && unsold && (done || close === 0)) || (a.state === 3 && done && winIdx < 0)) status = bids.length ? `Not sold. Nobody had bid by the closing block ${num(close)}.` : 'Not sold. Nobody bid.'

  // Own status, computed from the same rules as settle().
  let mine = ''
  if (me && !isSeller) {
    const myBids = bids.filter(b => same(b.bidder, me))
    if (a.state <= 2 || !done) {
      if (top && same(top.bidder, me)) mine = 'You are leading.'
      else if (myBids.length && top) {
        const L = ledBlocks(bids, bids.length - 1), n = L.m.get(me.toLowerCase()) || 0n
        const pool = split(top.amount, a.reserve, L.total > 0n).pool
        mine = n > 0n ? `You led ${num(n)} blocks, ${usd(L.total ? pool * n / L.total : 0n, 1)} tUSD leader reward if you lose.` : 'You were outbid.'
      }
    } else if (winner && same(winner, me)) mine = 'You won. The position is yours.'
    else if (myBids.length) {
      const L = ledBlocks(bids, winIdx), n = L.m.get(me.toLowerCase()) || 0n
      const reward = a.state === 4 && a.leaderBlocks > 0n ? a.leaderPool * n / a.leaderBlocks : 0n
      mine = `You did not win. Your ${usd(myBids.at(-1)!.amount)} tUSD comes back${reward > 0n ? `, plus ${usd(reward, 1)} tUSD leader reward` : ''}.`
    }
  }

  const canBid = a.state === 1 && cur <= end && !!me && !isSeller && !busy && !cool
  const b2 = nextBid(s, 2), b5 = nextBid(s, 5)
  const fee = a.state === 4 && winner ? (a.price - a.reserve) * 500n / 10000n : 0n

  return (
    <main className="page">
      <header>
        <h1>Son Blok</h1>
        <span className="sub">Block auction #{String(id)} on Monad testnet</span>
      </header>

      <section className="item">
        <h2>For sale</h2>
        {pos ? <>
          <p className="big">{usd(pos.amount)} DEMO</p>
          <p>locked until {new Date(Number(pos.unlockAt) * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
          <dl>
            <dt>Nominal value</dt><dd>{usd(pos.amount)} tUSD<small>assumed at 1 tUSD per DEMO</small></dd>
            <dt>Reserve</dt><dd>{usd(a.reserve)} tUSD</dd>
          </dl>
          <p className="note">Transferable lock. Issuer rules apply.</p>
        </> : <><p className="big">Position #{String(a.tokenId)}</p><dl><dt>Reserve</dt><dd>{usd(a.reserve)} tUSD</dd></dl></>}
        <p className="note">Closing window: blocks {num(ws)} to {num(end)}.</p>
      </section>

      <section className="centre">
        <Tower s={s} cur={cur} marker={marker} closed={done} />
        <p className="state">{status}</p>
        {late && <p className="state late">{late}</p>}
      </section>

      <section className="side">
        <div className="lead">
          <h2>{done ? (winner ? 'Winner' : 'Result') : 'Leading'}</h2>
          <p className="big" style={{ color: leader ? colour(leader) : undefined }}>{leader ? name(leader) : unsold ? 'Not sold' : 'No bids yet'}</p>
          <p className="num">{shownBid ? `${usd(shownBid)} tUSD` : `reserve ${usd(a.reserve)} tUSD`}</p>
        </div>

        <div className="act">
          {!me ? <button className="primary" disabled={!!busy} onClick={join}>Join and get test money</button>
            : isSeller ? <p>You are the seller of this auction.</p>
              : a.state === 1 && cur <= end ? <>
                <button className="primary" disabled={!canBid} onClick={() => bid(2)}>Bid {usd(b2)}</button>
                {top && <button className="second" disabled={!canBid} onClick={() => bid(5)}>+5%: {usd(b5)}</button>}
              </> : null}
          {mine && <p className="mine">{mine}</p>}
          {msg && <p className="msg">{msg}</p>}
        </div>

        {done && winner && a.state === 4 && (
          <div className="receipt">
            <h2>Receipt</h2>
            <dl>
              <dt>Seller received</dt><dd>{usd(a.price - fee - a.leaderPool, 2)}</dd>
              <dt>Winner paid</dt><dd>{usd(a.price, 2)}</dd>
              <dt>Shared by leaders</dt><dd>{usd(a.leaderPool, 2)}</dd>
              <dt>Protocol fee</dt><dd>{usd(fee, 2)}</dd>
            </dl>
            <a href={`${EXPLORER}/address/${D.auction}`} target="_blank" rel="noreferrer">Contract on the explorer</a>
          </div>
        )}

        {url && <div className="qr"><QRCodeSVG value={url} size={150} bgColor="#F4F1E8" fgColor="#0E2A22" marginSize={2} /><span>Scan to bid</span></div>}

        <div className="bids">
          <h2>Last bids</h2>
          {bids.length === 0 && <p className="muted">None yet.</p>}
          <ol>
            {bids.slice(-6).reverse().map((b, i) => (
              <li key={bids.length - i} className={revealed && b.blockNo > a.closeBlock && done ? 'void' : ''}>
                <i style={{ background: colour(b.bidder) }} />
                <span>{name(b.bidder)}</span>
                <b>{usd(b.amount)}</b>
                <small>#{num(b.blockNo)}</small>
              </li>
            ))}
          </ol>
        </div>

      </section>

      <Sell disabled={!me || !!busy} onSell={sell} />
    </main>
  )
}

function Sell({ disabled, onSell }: { disabled: boolean; onSell: (f: { amount: string; days: string; reserve: string; safe: string; window: string }) => void }) {
  const [f, setF] = useState({ amount: '10000', days: '180', reserve: '5000', safe: '20', window: '100' })
  const field = (k: keyof typeof f, label: string) => (
    <label>{label}<input inputMode="numeric" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value.replace(/[^\d]/g, '') })} /></label>
  )
  return (
    <details className="sell">
      <summary>Sell a position</summary>
      <div className="grid">
        {field('amount', 'DEMO tokens')}{field('days', 'Locked for days')}{field('reserve', 'Reserve, tUSD')}
        {field('safe', 'Safe blocks')}{field('window', 'Window blocks')}
      </div>
      <p className="muted">Mints test DEMO, locks it as an NFT, approves the auction and starts it. Four transactions from your burner wallet.</p>
      <button className="second" disabled={disabled} onClick={() => onSell(f)}>Lock and start</button>
    </details>
  )
}
