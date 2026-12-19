// Server only. A narrow JSON-RPC relay so browsers on a busy network (one Wi-Fi, one projector)
// fall back to the server's private RPC instead of failing on public rate limits.
// Only read methods and already-signed transactions pass. RPC_URL never reaches the browser.
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ALLOWED = new Set([
  'eth_chainId', 'eth_blockNumber', 'eth_call', 'eth_getBalance', 'eth_estimateGas', 'eth_gasPrice',
  'eth_maxPriorityFeePerGas', 'eth_feeHistory', 'eth_getBlockByNumber', 'eth_getTransactionCount',
  'eth_getTransactionReceipt', 'eth_getTransactionByHash', 'eth_sendRawTransaction', 'eth_getCode', 'net_version',
])

const upstream = () => (process.env.RPC_URL || '').split(',').map(u => u.trim()).filter(Boolean)[0] || 'https://testnet-rpc.monad.xyz'

type Req = { jsonrpc?: string; id?: unknown; method?: string; params?: unknown }

export async function POST(req: Request) {
  const body = await req.json().catch(() => null) as Req | Req[] | null
  if (!body) return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }, { status: 400 })
  const list = Array.isArray(body) ? body : [body]
  if (list.length > 20 || list.some(r => !r || typeof r.method !== 'string' || !ALLOWED.has(r.method)))
    return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32601, message: 'method not allowed' } }, { status: 403 })
  const r = await fetch(upstream(), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  return new Response(await r.text(), { status: r.status, headers: { 'content-type': 'application/json' } })
}
