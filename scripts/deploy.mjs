// node scripts/deploy.mjs            -> Pyth Entropy
// node scripts/deploy.mjs blockhash  -> plan B randomness (disclose it)
import fs from 'node:fs'
import { parseEther, formatEther, encodeDeployData } from 'viem'
import { pub, wallet, deployerKey, sleep, tx, botKeys } from './common.mjs'
import { build } from './compile.mjs'
const C = build(), w = wallet(deployerKey()), planB = process.argv[2] === 'blockhash'
const FEES = process.env.FEE_FUND || '1.2', DRIP_FUND = process.env.DRIP_FUND || '3', DRIP = process.env.DRIP || '0.25'
async function dep(name, args = []) {
  const gas = (await pub.estimateGas({ account: w.account, data: encodeDeployData({ ...C[name], args }) })) * 11n / 10n
  const hash = await w.deployContract({ ...C[name], args, gas })
  const r = await pub.waitForTransactionReceipt({ hash }); if (r.status !== 'success') throw Error(name + ' failed')
  console.log(name, r.contractAddress); await sleep(1500); return r.contractAddress
}
const fund = async (to, mon) => { const hash = await w.sendTransaction({ to, value: parseEther(mon), gas: 60000n }); const r = await pub.waitForTransactionReceipt({ hash }); if (r.status !== 'success') throw Error('funding failed'); await sleep(1500) }
console.log('balance', formatEther(await pub.getBalance({ address: w.account.address })))
const cash = await dep('TestToken', ['Test Dollar', 'tUSD'])
const demo = await dep('TestToken', ['Demo Project Token', 'DEMO'])
const lock = await dep('LockedPosition')
const entropy = planB ? await dep('BlockhashEntropy') : '0x825c0390f379c631f3cf11a82a37d20bddf93c07'
const auction = await dep('BlockAuction', [cash, entropy, w.account.address])
const dripper = await dep('Dripper', [cash, parseEther(DRIP)])
await tx(w, { address: cash, abi: C.TestToken.abi, functionName: 'setMarket', args: [auction] })
await tx(w, { address: demo, abi: C.TestToken.abi, functionName: 'setMarket', args: [lock] })
await tx(w, { address: lock, abi: C.LockedPosition.abi, functionName: 'setApprovalForAll', args: [auction, true] })
if (!planB) await fund(auction, FEES)
await fund(dripper, DRIP_FUND)
await fund(wallet(botKeys(4)[3]).account.address, process.env.KEEPER_FUND || '1.2')
fs.mkdirSync('lib', { recursive: true })
fs.writeFileSync('lib/deployment.json', JSON.stringify({ chainId: await pub.getChainId(), auction, lock, cash, demo, dripper, entropy, randomness: planB ? 'blockhash' : 'pyth' }, null, 2))
fs.mkdirSync('out', { recursive: true }); fs.writeFileSync('out/standard-input.json', JSON.stringify(C._input)) // for explorer verification
for (const k of botKeys(3)) await tx(w, { address: dripper, abi: C.Dripper.abi, functionName: 'drip', args: [wallet(k).account.address] })
console.log('saved lib/deployment.json, left', formatEther(await pub.getBalance({ address: w.account.address })))
