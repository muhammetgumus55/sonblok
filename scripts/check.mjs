// Run first: is the wallet funded and is Pyth Entropy alive on testnet?
import { formatEther, parseAbi } from 'viem'
import { pub, wallet, deployerKey } from './common.mjs'
export const PYTH_ENTROPY = '0x825c0390f379c631f3cf11a82a37d20bddf93c07' // docs.pyth.network/entropy/chainlist
const w = wallet(deployerKey())
console.log('chain', await pub.getChainId(), 'block', await pub.getBlockNumber())
console.log('wallet', w.account.address, formatEther(await pub.getBalance({ address: w.account.address })), 'MON')
const fee = await pub.readContract({ address: PYTH_ENTROPY, abi: parseAbi(['function getFeeV2(uint32) view returns (uint128)']), functionName: 'getFeeV2', args: [300000] })
console.log('Pyth Entropy fee', formatEther(fee), 'MON')
