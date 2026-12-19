# SON BLOK: build brief for Claude Code

Hackathon: Monad Blitz Kayseri, 19 Dec 2026. **Submission freezes at 16:30.** Feature freeze at 15:30.
The contracts and scripts in this folder are finished and tested. Do not rewrite or reformat them. Your job is to deploy them and build the frontend. Keep replies short, do not restate this file, do not create extra docs.

## What is being sold (the one item in the demo)
**A locked token package: 10,000 DEMO tokens that cannot be withdrawn for 180 days.** It lives in `contracts/LockedPosition.sol` as an NFT. Whoever holds the NFT on the unlock date withdraws the tokens.
- Seller: owns the package, needs money today, sets a reserve of 5,000 tUSD.
- Nominal value shown in the UI: 10,000 tUSD, labelled "assumed at 1 tUSD per DEMO". It is a demo assumption, not a market price.
- Buyer: pays less today, waits 180 days, then withdraws 10,000 DEMO. Takes the price risk until then.
- The auction contract accepts other ERC-721 positions too (vesting streams, LP positions). That is the roadmap. The UI and the video show only the locked token package.

Worked example, sold at 6,000 tUSD: seller 5,850, losing leaders share 100, protocol 50.

**Why this product (decided, do not reopen):** it is the one digital asset that needs an auction. BTC and liquid tokens have a live price. Locked tokens already trade privately, at a median discount of about 40% for schedules of 12 months or less (OFFX, quoted by The Block, April 2026). That is why the demo uses 180 days and a 5,000 reserve on 10,000 nominal.
First users: employees, contributors and early participants with packages too small for an OTC desk. Only packages whose issuer allows transfer. Show that line in the UI under the item: "Transferable lock. Issuer rules apply."

## Product in three lines
- A locked token package is worth money but has no market price.
- Son Blok ("last block") sells it in a **block auction**: bidding is open for a window of Monad blocks, and the block that really closed the auction is drawn only after bidding ends.
- Seller gets cash now. Winner gets the package. Bidders who led but lost share a leader reward. The protocol takes a cut only above the reserve.

Wording: always "block auction" and "closing block". Do not use candle, flame or wax in the UI, code or commits.

## How the auction works (contracts/BlockAuction.sol)
1. `start(nft, tokenId, reserve, safeBlocks, windowBlocks)` escrows the NFT. The auction cannot close during `safeBlocks`.
2. `bid(id, amount)`: full amount, at least +1% over the top bid. Money stays locked until settlement, because an outbid bidder can still win.
3. `draw(id)` after `endBlock`: requests randomness from Pyth Entropy. Anyone can call.
4. Pyth calls back. `closeBlock` = random block in `[windowStart, endBlock]`. State becomes Revealed.
5. `settle(id)`: whoever led at `closeBlock` wins and pays their own bid.
6. `claim(id, who)`: refund plus leader reward. Anyone can call it for anyone.

The seller does not pick the closing block on purpose. A seller who knows it can bid from a second wallet or tell a friend.

Split of `price - reserve`: 10% to losing leaders by blocks led, 5% to the protocol, the rest to the seller. The seller also gets the full reserve.
`snapshot(id)` returns `(Auction, Bid[], blockNumber)`. The UI needs only this call. Do not use event logs or an indexer.
States: 0 None, 1 Live, 2 Drawing, 3 Revealed, 4 Settled. `winner == 0x0` in Settled means unsold.

## Step 1: deploy (target: 14:25)
```
git init && git add -A && git commit -m "contracts, tests and demo scripts"
npm install
npm run compile && npm run test:contracts     # expect PASS
cp .env.example .env                          # the human pastes a fresh testnet key
npm run check                                 # balance and Pyth fee
npm run deploy
npm run keeper                                # terminal 2, leave running
npm run show -- 10 40                         # terminal 3, short trial auction
```
- A deploy with default funding uses about 6-7 MON. If the wallet has less, set `FEE_FUND`, `DRIP_FUND`, `KEEPER_FUND` (MON) as env vars.
- `npm run check` fails on the Pyth call, or an auction stays in Drawing for more than 30 s: run `npm run deploy -- blockhash` and continue. The README must then say "randomness: blockhash fallback, not Pyth".
- Commit `lib/abi.json` and `lib/deployment.json`. Never commit `.env` or `.keys.json`. Never print a private key.
- `npm run verify` is optional. If it fails once, move on.

## Monad facts that will bite you
- Chain 10143, RPC `https://testnet-rpc.monad.xyz`, explorer `https://testnet.monadvision.com`. Block time is about 0.3 s.
- Gas is billed on the gas **limit**. Use estimate + 20%, never a big default.
- A wallet under 10 MON should leave at least 3 blocks between its own transactions. After a receipt, disable the bid button for 1.5 s.
- Public RPC is rate limited. One `snapshot` poll every 500 ms per client. Interpolate the current block between polls. No other polling.

## Step 2: frontend (target: working 15:00, polished 15:30)
Next.js app router + TypeScript, added **into this folder** by hand (`npm i next react react-dom qrcode.react` and `npm i -D typescript @types/react @types/node`). Do not run create-next-app, it refuses non-empty folders. Plain CSS in one file. No Tailwind, no component library, no wallet library.

Files: `app/layout.tsx`, `app/page.tsx`, `app/api/drip/route.ts`, `app/globals.css`, `components/Tower.tsx`, `lib/sonblok.ts`.

**Burner wallet.** On first "Join" tap create a key with viem `generatePrivateKey`, keep it in localStorage, then POST its address to `/api/drip`. Nobody installs a wallet.
**`/api/drip`.** Server only. Validates the address, calls `Dripper.drip(address)` with `DEPLOYER_KEY`, waits for the receipt. On a nonce error retry 3 times with a random 300-900 ms delay. "served" counts as success. That call gives 0.25 MON and 20,000 tUSD. The token is pre-approved, so a bid is one transaction.

**One page, responsive.** `/` shows the latest auction (`count`). `/?id=3` shows a specific one.
- Desktop (the one we film): block tower in the centre at full height. Left: what is for sale ("10,000 DEMO, locked until <date>", nominal value, reserve). Right: current leader, top bid, last 6 bids, QR code to this page.
- Phone: small tower, top bid, one large button "Bid <top + 2%>", a smaller "+5%", and own status ("You are leading", "You led 14 blocks, 12.4 tUSD leader reward if you lose").
- "Sell a position" panel: token amount, unlock date, reserve, safe/window blocks, then mint, lock, setApprovalForAll, start, from the same burner wallet. Build it last.

**The tower is the signature.** SVG column, one brick per block from `startBlock` to `endBlock`, stacking from the bottom up.
- Future bricks are thin outlines. Once a block passes, its brick drops in and takes the colour of whoever led at that block (colour from the address hash, 8 fixed colours). No leader yet: grey.
- A bright line marks the current block, with its real block number.
- Before `windowStart` show "The auction cannot close yet". After it show "It may already be closed" and the share of window blocks already passed.
- Drawing: the tower holds still, text "Bidding is over. Now the chain draws the block where the auction closed."
- **Revealed/Settled, the key moment:** a marker travels for about 2.5 s from `endBlock` down to `closeBlock`. Every brick above it cracks, greys out and falls away. The leader name flips from the last bidder to the real winner. Text: "Closed at block 48,210,512, 20 blocks before the end." If the last bidder lost: "The last bid came too late."
- Then a four-line receipt, computed from chain data: seller received, winner paid, shared by leaders, protocol fee. Link the contract on the explorer.
- If unsold say so plainly.

**Look.** Auction house meets block explorer. Deep ink green background, paper white, one signal orange for the current block and the closing block. A serif for numbers and the title, a plain sans for the rest. No purple gradients, no glass cards, no emoji, no feature grid, no hero section. Text must be readable from the back of a room.
Copy rules: short sentences in English, no marketing words, no invented numbers. Label scripted bidders "demo bot" (their addresses are whatever `.keys.json` holds; write only the addresses to `lib/bots.json`).

Commit after each working piece with a plain message. Judges read the history.

## Step 3: ship (target: 15:40)
- Deploy to Vercel with `DEPLOYER_KEY` as a server env var. Open the link on a phone on mobile data, join, bid, and check that it lands.
- README, max 60 lines: what it is, how it works, contract addresses with explorer links, how to run, test result, limits, what was made with AI. Leave `<!-- description: written by hand -->` at the top for the human.

## Limits the README must state
- Testnet only, no audit, test tokens without value.
- Demo bidders are scripts. The keeper only presses public buttons.
- A seller can still bid from a second wallet. Anyone who leads must be ready to pay.
- A random ending can give the item to someone other than the highest bidder. That is the price of removing the last-second advantage.
- Front-running inside a single block and censorship by a block proposer are not solved.
- The random ending comes from candle auctions, which are centuries old. Polkadot used one for parachain slots. New here: selling locked position NFTs, paying bidders per block led, sub-minute auctions.

## If time runs short, cut in this order
Sell panel, receipt animation, `?id=`, phone polish. Never cut: the live tower, bidding from a phone, the rewind, the keeper.

## Done means
1. A stranger scans the QR, bids within 20 seconds, and sees their colour on the tower.
2. `npm run show` runs start to finish and the page shows the rewind without a refresh.
3. The winner owns the NFT on the explorer and every loser has their money back.
