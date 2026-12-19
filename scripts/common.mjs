import fs from 'node:fs'
import { createPublicClient, createWalletClient, http, defineChain } from 'viem'
import { privateKeyToAccount, generatePrivateKey } from 'viem/accounts'
if (fs.existsSync('.env')) process.loadEnvFile('.env')
const url = process.env.RPC_URL || 'https://testnet-rpc.monad.xyz'
export const chain = defineChain({ id: Number(process.env.CHAIN_ID || 10143), name: 'Monad Testnet', nativeCurrency: { name: 'MON', symbol: 'MON', decimals: 18 }, rpcUrls: { default: { http: [url] } } })
export const pub = createPublicClient({ chain, transport: http(url, { retryCount: 5 }), cacheTime: 0, pollingInterval: 250 })
export const sleep = ms => new Promise(r => setTimeout(r, ms))
export const wallet = key => createWalletClient({ account: privateKeyToAccount(key), chain, transport: http(url, { retryCount: 5 }) })
export const deployerKey = () => { if (!/^0x[0-9a-fA-F]{64}$/.test(process.env.DEPLOYER_KEY || '')) throw Error('Put DEPLOYER_KEY in .env'); return process.env.DEPLOYER_KEY }
export const abi = () => JSON.parse(fs.readFileSync('lib/abi.json', 'utf8'))
export const deployment = () => JSON.parse(fs.readFileSync('lib/deployment.json', 'utf8'))
export function botKeys(n) {
  const k = fs.existsSync('.keys.json') ? JSON.parse(fs.readFileSync('.keys.json', 'utf8')) : []
  while (k.length < n) k.push(generatePrivateKey())
  fs.writeFileSync('.keys.json', JSON.stringify(k)); return k.slice(0, n)
}
// Monad bills the gas LIMIT, so use estimate + 20% instead of a huge default.
// A wallet under 10 MON should leave 3+ blocks between its own transactions (reserve balance rule).
const last = new Map()
export async function tx(w, req) {
  const who = w.account.address
  const wait = (last.get(who) || 0) + 1500 - Date.now(); if (wait > 0) await sleep(wait)
  const gas = (await pub.estimateContractGas({ ...req, account: w.account })) * 12n / 10n
  const hash = await w.writeContract({ ...req, gas })
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 60_000 })
  last.set(who, Date.now())
  if (r.status !== 'success') throw Error(`${req.functionName} reverted ${hash}`)
  return r
}
export const snapshot = async id => {
  const [a, bids, blockNo] = await pub.readContract({ address: deployment().auction, abi: abi().BlockAuction, functionName: 'snapshot', args: [id] })
  return { a, bids, blockNo }
}
export const STATE = ['None', 'Live', 'Drawing', 'Revealed', 'Settled']
