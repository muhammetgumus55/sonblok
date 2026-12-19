<!-- description: written by hand -->
# Son Blok

A block auction for locked token packages on Monad testnet. Live: https://sonblok.vercel.app

## What it is
A locked token package (here: 10,000 DEMO that cannot be withdrawn for 180 days) is an NFT. It is worth money but has no market price. Son Blok sells it in a block auction: bidding is open for a window of Monad blocks, and the block that really closed the auction is drawn only after bidding ends. The seller gets cash now, the winner gets the package, and bidders who led but lost share a leader reward.

## How it works
1. `start` escrows the position NFT. The auction cannot close during the first `safeBlocks`.
2. `bid` locks the full amount in tUSD, at least 1% over the top bid. Outbid money stays locked, because an outbid bidder can still win.
3. After `endBlock`, `draw` asks Pyth Entropy for a random number. The callback picks the closing block in `[windowStart, endBlock]`.
4. `settle`: whoever led at the closing block wins, pays their own (already locked) bid and receives the NFT.
5. `claim`: refund plus leader reward. Anyone can call it for anyone. A keeper script calls draw, settle and claim; the page shows the same buttons if the keeper is late.

Split of `price - reserve`: 10% to losing leaders by blocks led, 5% protocol fee, the rest to the seller, who also gets the full reserve. MON only pays gas.

## The app
- `/` live auction: block tower, bidding, rewind to the closing block, settlement receipt, QR code, "Sell a position" panel. `/?id=N` shows lot N.
- `/lots` every auction with state, price and winner. `/wallet` balances, key backup, past bids with a claim fallback, owned positions with withdraw once unlocked.
- Join creates a burner wallet in the browser; `/api/drip` sends it 0.25 MON and 20,000 tUSD (limit: 3 wallets per IP per 10 minutes). No wallet install.
- The page reads one call, `snapshot(id)`, every 500 ms. No indexer, no event logs. When the public RPC rate-limits, the browser falls back to `/api/rpc`, a relay to the server's private RPC (read methods and signed transactions only).

## Contracts (Monad testnet, chain 10143)
| | |
|---|---|
| BlockAuction | [0x64f2ca0c…52e4](https://testnet.monadvision.com/address/0x64f2ca0ca7ad482df4f501927e1db98b366352e4) |
| LockedPosition (NFT) | [0xd2c13313…d4af](https://testnet.monadvision.com/address/0xd2c13313e76ac0ff59543f9a28ce7843ad28d4af) |
| tUSD / DEMO (test tokens) | [0xfbe74022…aad2](https://testnet.monadvision.com/address/0xfbe74022d1243abd2c1fb7523e635a182624aad2) / [0xa993aaf9…2aeb](https://testnet.monadvision.com/address/0xa993aaf9d8a0cc0a9408409a6fa2175fd5a72aeb) |
| Dripper | [0x711a5529…dd42](https://testnet.monadvision.com/address/0x711a5529ed4f55c4c12dfdf199c90a80dbdcdd42) |

Randomness: Pyth Entropy (`0x825c0390…3c07`).

## Run it
```
npm install                   # on Windows add --script-shell pointing at Git Bash (anvil's install script is POSIX)
npm run compile && npm run test:contracts
cp .env.example .env          # DEPLOYER_KEY: fresh testnet-only key; RPC_URL: a private RPC (e.g. Alchemy, Monad testnet)
npm run deploy                # writes lib/deployment.json
npm run keeper                # leave running: draw, settle, claim (only one at a time)
npm run show -- 20 100        # one auction with demo bots
npm run dev                   # http://localhost:3000
```
Vercel: set `DEPLOYER_KEY` (and optionally `RPC_URL`) as server environment variables.

## Test result
`npm run test:contracts`: PASS. 60 random auctions checked against an independent reference model, plus attack and rescue cases, on a local anvil. Live on testnet: join, bid from a phone, rewind, settlement and refunds checked end to end.

## Limits
- Testnet only, no audit, test tokens without value. Demo bidders are scripts, labelled "demo bot". The keeper only presses public buttons.
- A seller can still bid from a second wallet. Anyone who leads must be ready to pay.
- A random ending can give the item to someone other than the highest bidder. That is the price of removing the last-second advantage.
- Front-running inside a single block and censorship by a block proposer are not solved. The drip limit is per server instance, not global.
- The random ending comes from candle auctions, which are centuries old. Polkadot used one for parachain slots. New here: selling locked position NFTs, paying bidders per block led, sub-minute auctions.

## Made with AI
Contracts, tests and scripts came in the starter folder and were not changed here, except one line in the test harness (a longer local RPC timeout for Windows). The frontend, the API routes, deployment and this README were built with Claude Code during the hackathon; the visual redesign was made with Antigravity.
