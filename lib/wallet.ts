// Burner wallet helpers shared by client pages. The key lives in localStorage only.
import { createWalletClient, type Address, type Hex } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { chain, pub, transport } from '@/lib/sonblok'

export const KEY = 'sonblok.key'
export const KEY_RE = /^0x[0-9a-fA-F]{64}$/

export function getKey(): Hex | null {
  if (typeof window === 'undefined') return null
  const k = localStorage.getItem(KEY)
  return k && KEY_RE.test(k) ? (k as Hex) : null
}
export function setKey(k: Hex) { localStorage.setItem(KEY, k) }
export function forgetKey() { localStorage.removeItem(KEY) }
export const newKey = () => generatePrivateKey()
export const addressOf = (k: Hex) => privateKeyToAccount(k).address

export const walletClient = (k: Hex) => createWalletClient({ account: privateKeyToAccount(k), chain, transport: transport() })

export const errText = (e: unknown) =>
  String((e as { shortMessage?: string }).shortMessage || (e as Error).message || e).replace(/\s+/g, ' ').slice(0, 140)

export type Call = { address: Address; abi: readonly unknown[]; functionName: string; args: readonly unknown[] }

/** Estimate gas +20%. A real revert stops here; a flaky public RPC falls back to a fixed limit. */
export async function send(k: Hex, req: Call) {
  const w = walletClient(k)
  let gas: bigint
  try { gas = (await pub.estimateContractGas({ ...req, account: w.account } as never)) * 12n / 10n }
  catch (e) {
    if (/revert|raise|closed|seller|reserve|owner|bad lock|nothing|settled|locked/i.test(errText(e))) throw e
    gas = 400_000n
  }
  const hash = await w.writeContract({ ...req, gas } as never)
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 60_000, pollingInterval: 500 })
  if (r.status !== 'success') throw Error('reverted')
  return r
}

/** POST the address to /api/drip. Returns the JSON reply. */
export async function drip(address: Address): Promise<{ ok?: boolean; served?: boolean; hash?: string; error?: string }> {
  const r = await fetch('/api/drip', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address }) })
  return r.json()
}
