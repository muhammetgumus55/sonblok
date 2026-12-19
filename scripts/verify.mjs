// Best effort source verification through Sourcify. Not blocking for the demo.
import fs from 'node:fs'; import solc from 'solc'
const d = JSON.parse(fs.readFileSync('lib/deployment.json')), stdJsonInput = JSON.parse(fs.readFileSync('out/standard-input.json'))
const compilerVersion = solc.version().replace('.Emscripten.clang', '')
for (const [addr, name] of [[d.auction, 'BlockAuction'], [d.lock, 'LockedPosition'], [d.cash, 'TestToken'], [d.dripper, 'Dripper']]) {
  const r = await fetch(`https://sourcify.dev/server/v2/verify/${d.chainId}/${addr}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ stdJsonInput, compilerVersion, contractIdentifier: `contracts/${name}.sol:${name}` }) })
  console.log(name, r.status, (await r.text()).slice(0, 200))
}
