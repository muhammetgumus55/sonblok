// Server only. Gives a new burner wallet 0.25 MON and 20,000 tUSD via Dripper.drip().
import { createWalletClient, formatEther, isAddress, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { ABI, D, chain } from '@/lib/sonblok'
import { serverPub as pub, serverTransport } from '@/lib/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

// Per-IP limit: 3 drips per 10 minutes. In-memory, so on serverless each warm instance keeps its
// own count and a cold start resets it. Good enough to slow down a demo-room abuser, not a real
// rate limiter; move it to a shared store (KV/Redis) if the pool ever matters.
const LIMIT = 3, WINDOW_MS = 10 * 60_000
const hits = new Map<string, number[]>()
function ipOf(req: Request) {
  const fwd = req.headers.get('x-forwarded-for')
  return (fwd?.split(',')[0] || req.headers.get('x-real-ip') || 'unknown').trim()
}
function overLimit(ip: string) {
  const now = Date.now(), recent = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS)
  hits.set(ip, recent)
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < WINDOW_MS)) hits.delete(k)
  return recent.length >= LIMIT
}
const record = (ip: string) => hits.get(ip)!.push(Date.now())

export async function GET() {
  try {
    const bal = await pub.getBalance({ address: D.dripper })
    return Response.json({ ok: true, dripperBalance: formatEther(bal), served: false })
  } catch {
    return Response.json({ ok: false, error: 'chain unreachable' }, { status: 502 })
  }
}

export async function POST(req: Request) {
  const key = process.env.DEPLOYER_KEY
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) return Response.json({ error: 'server has no DEPLOYER_KEY' }, { status: 500 })
  const { address } = await req.json().catch(() => ({}))
  if (typeof address !== 'string' || !isAddress(address)) return Response.json({ error: 'bad address' }, { status: 400 })

  const already = await pub.readContract({ address: D.dripper, abi: ABI.Dripper, functionName: 'served', args: [address] })
  if (already) return Response.json({ ok: true, served: true })

  // Counted only for wallets that would actually receive MON.
  const ip = ipOf(req)
  if (overLimit(ip)) return Response.json({ error: 'Too many wallets from this network. Try again in a few minutes.' }, { status: 429 })
  record(ip)

  const account = privateKeyToAccount(key as Hex)
  const w = createWalletClient({ account, chain, transport: serverTransport() })

  let last = ''
  for (let i = 0; i < 4; i++) { // first try + up to 3 retries
    try {
      const call = { address: D.dripper, abi: ABI.Dripper, functionName: 'drip', args: [address] } as const
      const gas = (await pub.estimateContractGas({ ...call, account })) * 12n / 10n // Monad bills the gas limit
      const hash = await w.writeContract({ ...call, gas })
      const r = await pub.waitForTransactionReceipt({ hash, timeout: 30_000 })
      if (r.status !== 'success') throw Error('drip reverted ' + hash)
      return Response.json({ ok: true, hash })
    } catch (e) {
      last = String((e as { shortMessage?: string }).shortMessage || e)
      if (/served/.test(last)) return Response.json({ ok: true, served: true })
      if (/empty/.test(last)) return Response.json({ error: 'dripper is out of MON' }, { status: 503 })
      if (!/nonce|replacement|underpriced|already known|429|rate|timed out|RPC Request failed|HTTP request failed|fetch failed/i.test(last) || i === 3) break
      await sleep(300 + Math.random() * 600)
    }
  }
  return Response.json({ error: last.slice(0, 200) }, { status: 502 })
}
