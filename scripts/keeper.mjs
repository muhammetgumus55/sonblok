// Leave running during the demo. It only presses public buttons: draw, settle, claim.
// Uses its own wallet so it never fights the drip endpoint over nonces.
import { pub, wallet, botKeys, tx, sleep, abi, deployment, snapshot, STATE } from './common.mjs'
const d = deployment(), A = abi(), w = wallet(botKeys(4)[3]), once = process.argv.includes('--once')
const call = (functionName, args) => tx(w, { address: d.auction, abi: A.BlockAuction, functionName, args })
const paid = new Set()
let from = 1n
for (;;) {
  try {
    const count = await pub.readContract({ address: d.auction, abi: A.BlockAuction, functionName: 'count' })
    for (let id = from; id <= count; id++) {
      const { a, bids, blockNo } = await snapshot(id), s = STATE[a.state]
      if (s === 'Live' && blockNo > a.endBlock) { await call('draw', [id]); console.log(`#${id} bidding over, drawing the block`) }
      if (s === 'Drawing' && d.randomness === 'blockhash') {
        const seq = await pub.readContract({ address: d.entropy, abi: A.BlockhashEntropy, functionName: 'seq' })
        if (blockNo > a.requestBlock + 3n) await tx(w, { address: d.entropy, abi: A.BlockhashEntropy, functionName: 'fulfill', args: [seq] })
      }
      if (s === 'Revealed') { await call('settle', [id]); console.log(`#${id} closing block was ${a.closeBlock}, ${a.endBlock - a.closeBlock} blocks before the end`) }
      if (s === 'Settled') {
        for (const who of new Set(bids.map(b => b.bidder))) {
          const k = id + who; if (paid.has(k)) continue
          try { await call('claim', [id, who]) } catch (e) { if (!/nothing/.test(String(e))) throw e }
          paid.add(k)
        }
        if (id === from) from++
        console.log(`#${id} done, winner ${a.winner}, price ${Number(a.price) / 1e18}`)
        if (once && id === count) process.exit(0)
      }
    }
  } catch (e) { console.log('retry:', String(e.shortMessage || e).slice(0, 160)) }
  await sleep(400)
}
