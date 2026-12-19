// Server only. Gives a new burner wallet 0.25 MON and 20,000 tUSD via Dripper.drip().
import { createWalletClient, isAddress, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { ABI, D, chain, pub, transport } from '@/lib/sonblok'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))

export async function POST(req: Request) {
  const key = process.env.DEPLOYER_KEY
  if (!key || !/^0x[0-9a-fA-F]{64}$/.test(key)) return Response.json({ error: 'server has no DEPLOYER_KEY' }, { status: 500 })
  const { address } = await req.json().catch(() => ({}))
  if (typeof address !== 'string' || !isAddress(address)) return Response.json({ error: 'bad address' }, { status: 400 })

  const account = privateKeyToAccount(key as Hex)
  const w = createWalletClient({ account, chain, transport: transport() })
  const already = await pub.readContract({ address: D.dripper, abi: ABI.Dripper, functionName: 'served', args: [address] })
  if (already) return Response.json({ ok: true, served: true })

  let last = ''
  for (let i = 0; i < 4; i++) {
    try {
      const req = { address: D.dripper, abi: ABI.Dripper, functionName: 'drip', args: [address] } as const
      const gas = (await pub.estimateContractGas({ ...req, account })) * 12n / 10n // Monad bills the gas limit
      const hash = await w.writeContract({ ...req, gas })
      const r = await pub.waitForTransactionReceipt({ hash, timeout: 30_000 })
      if (r.status !== 'success') throw Error('drip reverted ' + hash)
      return Response.json({ ok: true, hash })
    } catch (e) {
      last = String((e as { shortMessage?: string }).shortMessage || e)
      if (/served/.test(last)) return Response.json({ ok: true, served: true })
      if (/empty/.test(last)) return Response.json({ error: 'dripper is out of MON' }, { status: 503 })
      if (!/nonce|replacement|underpriced|already known|429|rate|timed out/i.test(last) || i === 3) break
      await sleep(300 + Math.random() * 600)
    }
  }
  return Response.json({ error: last.slice(0, 200) }, { status: 502 })
}
