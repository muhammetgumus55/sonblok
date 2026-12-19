// Starts one auction and runs demo bidders. node scripts/show.mjs [safe=20] [window=100] [--no-bots] [--no-sniper]
// These are scripted bidders. Say so in the video and in the README.
import { parseEther, formatEther } from 'viem'
import { pub, wallet, deployerKey, tx, sleep, abi, deployment, snapshot, botKeys } from './common.mjs'
const d = deployment(), A = abi(), w = wallet(deployerKey()), f = new Set(process.argv.filter(x => x.startsWith('--')))
const [open, span] = [process.argv[2], process.argv[3]].map((x, i) => BigInt(/^\d+$/.test(x || '') ? x : [20, 100][i]))
const auc = { address: d.auction, abi: A.BlockAuction }, lck = { address: d.lock, abi: A.LockedPosition }
await tx(w, { address: d.demo, abi: A.TestToken, functionName: 'mint', args: [w.account.address, parseEther('10000')] })
const unlockAt = (await pub.getBlock()).timestamp + BigInt(process.env.LOCK_SECONDS || 180 * 86400)
await tx(w, { ...lck, functionName: 'lock', args: [d.demo, parseEther('10000'), unlockAt] })
const tokenId = await pub.readContract({ ...lck, functionName: 'count' })
await tx(w, { ...auc, functionName: 'start', args: [d.lock, tokenId, parseEther('5000'), open, span] })
const id = await pub.readContract({ ...auc, functionName: 'count' })
console.log(`auction #${id} started: position #${tokenId}, reserve 5000 tUSD`)
const top = s => s.bids.length ? s.bids.at(-1) : null
const next = (s, pct) => { const t = top(s); return t ? (t.amount * BigInt(1000 + pct) / 1000n / 10n ** 18n + 1n) * 10n ** 18n : parseEther('5000') }
async function bot(key, name, max) {
  const b = wallet(key)
  for (;;) {
    const s = await snapshot(id)
    if (s.blockNo + 12n >= s.a.endBlock) return
    const amt = next(s, 15 + Math.floor(Math.random() * 25))
    if (amt <= parseEther(max) && top(s)?.bidder !== b.account.address)
      try { await tx(b, { ...auc, functionName: 'bid', args: [id, amt] }); console.log(name, 'bids', formatEther(amt)) } catch { /* outbid first, try again */ }
    await sleep(1500 + Math.random() * 3500)
  }
}
async function sniper(key) {
  const b = wallet(key)
  for (;;) {
    const s = await snapshot(id)
    if (s.blockNo + 5n >= s.a.endBlock) {
      const amt = next(s, 50)
      try { const r = await tx(b, { ...auc, functionName: 'bid', args: [id, amt] }); console.log(`SNIPER bids ${formatEther(amt)} at block ${r.blockNumber}, ${s.a.endBlock - r.blockNumber} blocks before the end`) } catch (e) { console.log('sniper missed', String(e.shortMessage || e).slice(0, 80)) }
      return
    }
    await sleep(s.blockNo + 20n < s.a.endBlock ? 800 : 120)
  }
}
const [k1, k2, k3] = botKeys(3)
await Promise.all([...(f.has('--no-bots') ? [] : [bot(k1, 'Ayse', '6100'), bot(k2, 'Mert', '6400')]), ...(f.has('--no-sniper') ? [] : [sniper(k3)])])
