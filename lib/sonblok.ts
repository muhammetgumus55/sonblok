// Shared by the page and /api/drip. One snapshot() call is all the UI reads while an auction runs.
import { createPublicClient, defineChain, fallback, http, formatUnits, type Address } from 'viem'
import abiJson from './abi.json'
import dep from './deployment.json'
import botList from './bots.json'

export const ABI = abiJson as unknown as {
  BlockAuction: readonly unknown[]; LockedPosition: readonly unknown[]; TestToken: readonly unknown[]; Dripper: readonly unknown[]
}
export const D = dep as { chainId: number; auction: Address; lock: Address; cash: Address; demo: Address; dripper: Address; entropy: Address; randomness: string }
export const EXPLORER = 'https://testnet.monadvision.com'

// Public Monad RPC first (rate limit is per IP, so per phone), Ankr as fallback.
// Not dRPC: it rejects eth_estimateGas that carries fee fields ("user-specified gas exceeds provider limit").
const RPCS = (process.env.NEXT_PUBLIC_RPC_URL || 'https://testnet-rpc.monad.xyz,https://rpc.ankr.com/monad_testnet').split(',')
export const chain = defineChain({
  id: D.chainId, name: 'Monad Testnet', nativeCurrency: { name: 'MON', symbol: 'MON', decimals: 18 },
  rpcUrls: { default: { http: RPCS } }, blockExplorers: { default: { name: 'MonadVision', url: EXPLORER } },
})
// In the browser, our own /api/rpc relay (server-side private RPC) sits right after the public RPC.
const browserRpcs = () => typeof window === 'undefined' ? RPCS : [RPCS[0], '/api/rpc', ...RPCS.slice(1)]
export const transport = () => fallback(browserRpcs().map(u => http(u, { retryCount: u.startsWith('/') ? 2 : 0, timeout: 8000 })))
export const pub = createPublicClient({ chain, transport: transport(), pollingInterval: 500, cacheTime: 0 })

export const STATE = ['None', 'Live', 'Drawing', 'Revealed', 'Settled'] as const
export type Bid = { bidder: Address; blockNo: bigint; amount: bigint }
export type Auction = {
  seller: Address; nft: Address; tokenId: bigint; reserve: bigint; price: bigint; leaderPool: bigint
  startBlock: bigint; windowStart: bigint; endBlock: bigint; requestBlock: bigint; closeBlock: bigint
  leaderBlocks: bigint; winner: Address; state: number
}
export type Snap = { a: Auction; bids: Bid[]; blockNo: bigint }

export async function snapshot(id: bigint): Promise<Snap> {
  const [a, bids, blockNo] = await pub.readContract({ address: D.auction, abi: ABI.BlockAuction, functionName: 'snapshot', args: [id] }) as [Auction, Bid[], bigint]
  return { a, bids: [...bids], blockNo }
}

export const ZERO = '0x0000000000000000000000000000000000000000'
export const BOTS = (botList as string[]).map(a => a.toLowerCase())
export const same = (x?: string, y?: string) => !!x && !!y && x.toLowerCase() === y.toLowerCase()
export const short = (a: string) => a.slice(0, 6) + '…' + a.slice(-4)

// 8 fixed colours, picked from the address. Orange is reserved for the current and the closing block.
export const COLOURS = ['#5DA9E9', '#F2D16B', '#E07A9A', '#8EE3C8', '#F4F1E8', '#C49A6C', '#E85D5D', '#9AA8FF']
// The three demo bots get the first three; real bidders share the other five, so nobody looks like a bot.
export const colour = (a: string) => { const b = BOTS.indexOf(a.toLowerCase()); return b >= 0 && b < 3 ? COLOURS[b] : COLOURS[3 + parseInt(a.slice(2, 10), 16) % 5] }

/** Index of the bid that led at block b (last bid with blockNo <= b), or -1. Same rule as settle(). */
export function leaderIdx(bids: Bid[], b: bigint) {
  let w = -1
  for (let i = 0; i < bids.length && bids[i].blockNo <= b; i++) w = i
  return w
}

/** Blocks each non-winner led, if bid `winIdx` wins. Mirrors settle(). */
export function ledBlocks(bids: Bid[], winIdx: number) {
  const m = new Map<string, bigint>(); let total = 0n
  if (winIdx < 0) return { m, total }
  const winner = bids[winIdx].bidder.toLowerCase()
  for (let i = 0; i < winIdx; i++) {
    const led = bids[i + 1].blockNo - bids[i].blockNo, who = bids[i].bidder.toLowerCase()
    if (led === 0n || who === winner) continue
    m.set(who, (m.get(who) || 0n) + led); total += led
  }
  return { m, total }
}

/** Money split if `price` wins. */
export function split(price: bigint, reserve: bigint, anyLeaders: boolean) {
  const gain = price - reserve
  const fee = gain * 500n / 10000n
  const pool = anyLeaders ? gain * 1000n / 10000n : 0n
  return { fee, pool, seller: price - fee - pool }
}

export const usd = (x: bigint, dp = 0) => Number(formatUnits(x, 18)).toLocaleString('en-US', { maximumFractionDigits: dp, minimumFractionDigits: dp })
export const num = (x: bigint | number) => Number(x).toLocaleString('en-US')

/** Next bid: top + pct%, rounded up to a whole tUSD. First bid is the reserve. */
export function nextBid(s: Snap, pct: number) {
  const top = s.bids.at(-1)
  if (!top) return s.a.reserve
  const one = 10n ** 18n
  return ((top.amount * BigInt(100 + pct)) / 100n + one - 1n) / one * one
}
