'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { Address, Hex } from 'viem'
import { ABI, D, EXPLORER, ZERO, num, pub, same, short, snapshot, usd } from '@/lib/sonblok'
import { KEY_RE, addressOf, drip, errText, forgetKey, getKey, newKey, send, setKey } from '@/lib/wallet'
import './wallet.css'

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const GAP = 150 // ms between reads; the public RPC is rate-limited

/** Retry a read a few times when the public RPC throttles. */
async function read<T>(f: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 0; ; i++) {
    try { return await f() }
    catch (e) { if (i >= tries - 1) throw e; await sleep(600 + i * 600) }
  }
}

type BidRow = {
  id: bigint; lastBid: bigint; state: number; won: boolean; unsold: boolean
  refund: bigint; reward: bigint
}
type PosRow = { id: bigint; token: Address; amount: bigint; unlockAt: bigint }

const STATE_TEXT = ['', 'Bidding open', 'Drawing the closing block', 'Closing block drawn', 'Settled']

export default function WalletPage() {
  const [key, setK] = useState<Hex | null>(null)
  const [ready, setReady] = useState(false)
  const [mon, setMon] = useState<bigint | null>(null)
  const [cash, setCash] = useState<bigint | null>(null)
  const [demo, setDemo] = useState<bigint | null>(null)
  const [bids, setBids] = useState<BidRow[] | null>(null)
  const [scan, setScan] = useState('')
  const [pos, setPos] = useState<PosRow[] | null>(null)
  const [chainTime, setChainTime] = useState<bigint | null>(null)
  const [show, setShow] = useState(false)
  const [importing, setImporting] = useState(false)
  const [paste, setPaste] = useState('')
  const [busy, setBusy] = useState('')
  const [cool, setCool] = useState(false)
  const [msg, setMsg] = useState('')
  const run = useRef(0)

  const me = key ? addressOf(key) : null

  useEffect(() => { setK(getKey()); setReady(true) }, [])

  const balances = useCallback(async (who: Address) => {
    try {
      const [m, c, d] = await Promise.all([
        read(() => pub.getBalance({ address: who })),
        read(() => pub.readContract({ address: D.cash, abi: ABI.TestToken, functionName: 'balanceOf', args: [who] }) as Promise<bigint>),
        read(() => pub.readContract({ address: D.demo, abi: ABI.TestToken, functionName: 'balanceOf', args: [who] }) as Promise<bigint>),
      ])
      setMon(m); setCash(c); setDemo(d)
    } catch { /* keep the last values */ }
  }, [])

  // Every auction where this address bid. Sequential, GAP ms apart.
  const scanBids = useCallback(async (who: Address, token: number) => {
    setBids(null); setScan('Reading auctions…')
    try {
      const count = await read(() => pub.readContract({ address: D.auction, abi: ABI.BlockAuction, functionName: 'count' }) as Promise<bigint>)
      const rows: BidRow[] = []
      for (let id = 1n; id <= count; id++) {
        if (run.current !== token) return
        setScan(`Reading auction ${id} of ${count}…`)
        const s = await read(() => snapshot(id))
        const mine = s.bids.filter(b => same(b.bidder, who))
        if (mine.length) {
          let refund = 0n, reward = 0n
          if (s.a.state === 4) {
            await sleep(GAP)
            refund = await read(() => pub.readContract({ address: D.auction, abi: ABI.BlockAuction, functionName: 'locked', args: [id, who] }) as Promise<bigint>)
            if (s.a.leaderBlocks > 0n) {
              await sleep(GAP)
              const led = await read(() => pub.readContract({ address: D.auction, abi: ABI.BlockAuction, functionName: 'ledBlocks', args: [id, who] }) as Promise<bigint>)
              reward = s.a.leaderPool * led / s.a.leaderBlocks
            }
          }
          rows.push({
            id, lastBid: mine.at(-1)!.amount, state: s.a.state,
            won: s.a.state === 4 && same(s.a.winner, who), unsold: s.a.state === 4 && same(s.a.winner, ZERO),
            refund, reward,
          })
          if (run.current === token) setBids([...rows].reverse())
        }
        await sleep(GAP)
      }
      if (run.current !== token) return
      setBids([...rows].reverse()); setScan(`${num(count)} auctions read.`)
    } catch (e) { if (run.current === token) setScan('Could not read all auctions: ' + errText(e)) }
  }, [])

  // LockedPosition NFTs owned by this address.
  const scanPos = useCallback(async (who: Address, token: number) => {
    setPos(null)
    try {
      const [have, count, block] = await Promise.all([
        read(() => pub.readContract({ address: D.lock, abi: ABI.LockedPosition, functionName: 'balanceOf', args: [who] }) as Promise<bigint>),
        read(() => pub.readContract({ address: D.lock, abi: ABI.LockedPosition, functionName: 'count' }) as Promise<bigint>),
        read(() => pub.getBlock()),
      ])
      setChainTime(block.timestamp)
      const rows: PosRow[] = []
      for (let id = 1n; id <= count && BigInt(rows.length) < have; id++) {
        if (run.current !== token) return
        let owner: Address
        try { owner = await read(() => pub.readContract({ address: D.lock, abi: ABI.LockedPosition, functionName: 'ownerOf', args: [id] }) as Promise<Address>, 2) }
        catch { await sleep(GAP); continue } // burned
        if (same(owner, who)) {
          await sleep(GAP)
          const [t, amount, unlockAt] = await read(() => pub.readContract({ address: D.lock, abi: ABI.LockedPosition, functionName: 'positions', args: [id] }) as Promise<[Address, bigint, bigint]>)
          rows.push({ id, token: t, amount, unlockAt })
        }
        await sleep(GAP)
      }
      if (run.current === token) setPos(rows)
    } catch { if (run.current === token) setPos([]) }
  }, [])

  const loadAll = useCallback(async (who: Address) => {
    const token = ++run.current
    await balances(who)
    await scanPos(who, token)
    await scanBids(who, token)
  }, [balances, scanPos, scanBids])

  useEffect(() => { if (me) loadAll(me); else { run.current++; setBids(null); setPos(null) } }, [me, loadAll])

  // Balance refresh every 10 s while the page is visible.
  useEffect(() => {
    if (!me) return
    const t = setInterval(() => { if (document.visibilityState === 'visible') balances(me) }, 10_000)
    return () => clearInterval(t)
  }, [me, balances])

  function afterTx() {
    setCool(true); setTimeout(() => setCool(false), 1500) // a wallet under 10 MON leaves ~3 blocks between its own txs
    if (me) balances(me)
  }

  async function create() {
    setBusy('create'); setMsg('Creating wallet and asking for test money…')
    try {
      const k = getKey() || newKey()
      setKey(k); setK(k)
      const j = await drip(addressOf(k))
      setMsg(j.ok ? (j.served ? 'This wallet already got test money.' : 'Test money sent.') : 'Drip failed: ' + j.error)
      await sleep(1000); await balances(addressOf(k))
    } catch (e) { setMsg('Drip failed: ' + errText(e)) }
    setBusy('')
  }

  async function copyKey() {
    if (!key) return
    try { await navigator.clipboard.writeText(key); setMsg('Key copied.') }
    catch { setMsg('Copy failed. Use Show key and copy it by hand.') }
  }

  function importKey() {
    const k = paste.trim()
    if (!KEY_RE.test(k)) { setMsg('That is not a key. It must be 0x followed by 64 hex characters.'); return }
    if (key && !confirm('Replace the current wallet with this key? Save the current key first if it holds anything.')) return
    setKey(k as Hex); setK(k as Hex); setPaste(''); setImporting(false); setShow(false)
    setMsg(`Imported ${short(addressOf(k as Hex))}.`)
  }

  function forget() {
    if (!confirm('Remove this wallet from this browser? Without a saved key it cannot be recovered.')) return
    forgetKey(); setK(null); setShow(false); setMon(null); setCash(null); setDemo(null)
    setMsg('Wallet removed from this browser.')
  }

  async function claim(r: BidRow) {
    if (!key || !me) return
    setBusy('claim' + r.id); setMsg(`Claiming from lot ${r.id}…`)
    try {
      await send(key, { address: D.auction, abi: ABI.BlockAuction, functionName: 'claim', args: [r.id, me] })
      setMsg(`Claimed ${usd(r.refund + r.reward, 2)} tUSD from lot ${r.id}.`)
      setBids(b => b && b.map(x => x.id === r.id ? { ...x, refund: 0n, reward: 0n } : x))
    } catch (e) { setMsg(/nothing/.test(errText(e)) ? 'Already claimed.' : 'Claim failed: ' + errText(e)) }
    setBusy(''); afterTx()
  }

  async function withdraw(p: PosRow) {
    if (!key) return
    setBusy('wd' + p.id); setMsg(`Withdrawing position ${p.id}…`)
    try {
      await send(key, { address: D.lock, abi: ABI.LockedPosition, functionName: 'withdraw', args: [p.id] })
      setMsg(`Withdrew ${usd(p.amount)} ${tokenName(p.token)}.`)
      setPos(x => x && x.filter(y => y.id !== p.id))
    } catch (e) { setMsg('Withdraw failed: ' + errText(e)) }
    setBusy(''); afterTx()
  }

  const off = !!busy || cool

  return (
    <main className="wl">
      <div className="wl-top"><Link href="/">← Live auction</Link></div>
      <h1 className="wl-title">Wallet</h1>
      {msg && <p className="wl-msg" role="status">{msg}</p>}

      <section className="wl-sec">
        <h2>Your wallet</h2>
        {!ready ? <p className="wl-dim">Loading…</p> : !me ? (
          <div className="wl-stack">
            <p className="wl-dim">No wallet in this browser yet.</p>
            <button className="wl-btn wl-main" disabled={off} onClick={create}>Create wallet and get test money</button>
          </div>
        ) : (
          <>
            <p className="wl-addr"><a href={`${EXPLORER}/address/${me}`} target="_blank" rel="noreferrer">{me}</a></p>
            <dl className="wl-bal">
              <div><dt>MON</dt><dd>{mon === null ? '…' : usd(mon, 4)}</dd></div>
              <div><dt>tUSD</dt><dd>{cash === null ? '…' : usd(cash, 2)}</dd></div>
              <div><dt>DEMO</dt><dd>{demo === null ? '…' : usd(demo)}</dd></div>
            </dl>
            {mon === 0n && cash === 0n && <button className="wl-btn" disabled={off} onClick={create}>Get test money</button>}
          </>
        )}
      </section>

      <section className="wl-sec">
        <h2>Backup</h2>
        <p className="wl-dim">This is a testnet-only burner key kept in this browser. Never send real funds to it.</p>
        {me && show && <p className="wl-key"><code>{key}</code></p>}
        <div className="wl-row">
          {me && <button className="wl-btn" onClick={() => setShow(v => !v)}>{show ? 'Hide key' : 'Show key'}</button>}
          {me && <button className="wl-btn" onClick={copyKey}>Copy key</button>}
          <button className="wl-btn" onClick={() => setImporting(v => !v)}>Import key</button>
          {me && <button className="wl-btn wl-warn" onClick={forget}>Forget this wallet</button>}
        </div>
        {importing && (
          <div className="wl-import">
            <label htmlFor="wl-paste">Paste a key (0x + 64 hex characters)</label>
            <input id="wl-paste" value={paste} onChange={e => setPaste(e.target.value)} spellCheck={false} autoComplete="off" placeholder="0x…" />
            <button className="wl-btn" onClick={importKey}>Use this key</button>
          </div>
        )}
      </section>

      {me && (
        <section className="wl-sec">
          <h2>Your bids</h2>
          <p className="wl-dim wl-small">{scan}</p>
          {bids && bids.length === 0 && !scan.startsWith('Reading') && <p className="wl-dim">No bids from this wallet.</p>}
          {bids && bids.length > 0 && (
            <ul className="wl-list">
              {bids.map(r => {
                const due = r.refund + r.reward
                const outcome = r.state < 4 ? STATE_TEXT[r.state] || 'Unknown'
                  : r.won ? 'Won' : due > 0n ? 'Refund due' : r.unsold ? 'Not sold, refunded' : 'Refunded'
                return (
                  <li key={String(r.id)} className="wl-item">
                    <div className="wl-item-head">
                      <Link href={`/?id=${r.id}`} className="wl-lot">Lot {String(r.id)}</Link>
                      <span className={`wl-tag${r.won ? ' wl-won' : ''}`}>{outcome}</span>
                    </div>
                    <p className="wl-line"><span className="wl-dim">Your last bid</span> <span className="wl-num">{usd(r.lastBid)} tUSD</span></p>
                    {r.state === 4 && due > 0n && (
                      <button className="wl-btn wl-main" disabled={off} onClick={() => claim(r)}>
                        {busy === 'claim' + r.id ? 'Claiming…' : `Claim ${usd(due, 2)} tUSD`}
                      </button>
                    )}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}

      {me && (
        <section className="wl-sec">
          <h2>Your positions</h2>
          {pos === null ? <p className="wl-dim wl-small">Reading positions…</p> : pos.length === 0 ? <p className="wl-dim">No locked positions in this wallet.</p> : (
            <ul className="wl-list">
              {pos.map(p => {
                const open = chainTime !== null && chainTime >= p.unlockAt
                return (
                  <li key={String(p.id)} className="wl-item">
                    <div className="wl-item-head">
                      <span className="wl-lot">Position {String(p.id)}</span>
                      <span className="wl-num">{usd(p.amount)} {tokenName(p.token)}</span>
                    </div>
                    <p className="wl-line"><span className="wl-dim">Unlock</span> <span className="wl-num">{date(p.unlockAt)}</span></p>
                    {open ? (
                      <button className="wl-btn wl-main" disabled={off} onClick={() => withdraw(p)}>
                        {busy === 'wd' + p.id ? 'Withdrawing…' : `Withdraw ${usd(p.amount)} ${tokenName(p.token)}`}
                      </button>
                    ) : <p className="wl-dim wl-small">Unlocks on {date(p.unlockAt)}</p>}
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}
    </main>
  )
}

const tokenName = (t: Address) => same(t, D.demo) ? 'DEMO' : short(t)
const date = (ts: bigint) => new Date(Number(ts) * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
