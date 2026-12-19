// Compiles contracts/ with solc-js. No Foundry needed. Writes ABIs for the frontend.
import fs from 'node:fs'; import path from 'node:path'; import solc from 'solc'
export function build(extra = {}) {
  const sources = { ...extra }
  for (const f of fs.readdirSync('contracts')) sources['contracts/' + f] = { content: fs.readFileSync('contracts/' + f, 'utf8') }
  const seen = {}
  const input = { language: 'Solidity', sources, settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: 'cancun', outputSelection: { '*': { '*': ['abi', 'evm.bytecode.object'] } } } }
  const out = JSON.parse(solc.compile(JSON.stringify(input), { import: p => { const content = fs.readFileSync(path.join('node_modules', p), 'utf8'); seen[p] = { content }; return { contents: content } } }))
  const errs = (out.errors || []).filter(e => e.severity === 'error')
  if (errs.length) throw Error(errs.map(e => e.formattedMessage).join('\n'))
  const C = {}
  for (const file of Object.values(out.contracts)) for (const [n, c] of Object.entries(file)) C[n] = { abi: c.abi, bytecode: '0x' + c.evm.bytecode.object }
  C._input = { ...input, sources: { ...sources, ...seen } }
  return C
}
if (process.argv[1]?.endsWith('compile.mjs')) {
  const C = build()
  fs.mkdirSync('lib', { recursive: true })
  const pick = ['BlockAuction', 'LockedPosition', 'TestToken', 'Dripper', 'BlockhashEntropy']
  fs.writeFileSync('lib/abi.json', JSON.stringify(Object.fromEntries(pick.map(n => [n, C[n].abi]))))
  console.log('ok: lib/abi.json')
}
