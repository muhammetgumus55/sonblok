# Son Blok: UI redesign brief

You are redesigning the UI of a working app. The logic works and is tested live. Your job is the look: colours, type, layout, the block tower, motion. You have full creative freedom on the visual design. You do not have freedom to break behaviour, copy rules or the data flow below.

Live: https://sonblok.vercel.app (the current design, treat it as a starting point you may replace entirely).

## What the product is
Son Blok sells one locked token package (an NFT: 10,000 DEMO tokens that cannot be withdrawn for 180 days) in a **block auction** on Monad testnet.
- Bidding is open for a window of blocks (a Monad block is ~0.4 s).
- After bidding ends, the chain draws a random **closing block** inside the window. Whoever was leading at that block wins and pays their own bid. A last-second bid can lose.
- Bidders who led for some blocks but lost share a leader reward. Seller gets cash now. Protocol takes 5% only above the reserve.

Who looks at it:
- **Desktop on a projector** in a hackathon room (this is filmed). Must read from the back of the room.
- **Phones**: strangers scan the QR, tap Join (gets a burner wallet with test money), and bid within 20 seconds.

## The signature: the block tower
The tower is the product. One brick (course) per block, from `startBlock` (bottom) to `endBlock` (top), stacking up as blocks pass.
Make the bricks beautiful. Ideas you may use or ignore: real masonry with depth or bevel, isometric blocks, glazed tiles, stacked ledger slabs, light falling on a wall. Your call.

Behaviour that must stay:
1. Future blocks: visibly empty/outlined (not yet built).
2. When a block passes, its brick appears ("drops in") in the colour of whoever led at that block. No leader yet: a neutral colour.
3. A strong marker for the **current block**, labelled with the real block number.
4. A marker where the **closing window opens** (`windowStart`). Before it: text "The auction cannot close yet." After it: "It may already be closed. N% of the closing window has passed."
5. Drawing state: tower holds still, text "Bidding is over. Now the chain draws the block where the auction closed."
6. **The rewind (key moment)**: a marker travels for ~2.5 s from `endBlock` down to `closeBlock`. Every brick above it cracks, greys out and falls away. The leader name flips from the last bidder to the real winner. Text: "Closed at block 89,506,806, 46 blocks before the end." If the last bidder lost, also: "The last bid came too late."
7. Bid flags next to the tower: small markers at the block where each bid landed (amount + bidder). Bids after the closing block shown as void.

Number of blocks per auction: typically 120 to 320, can be up to a few thousand. Bricks must still read when they are 3 px tall.

## Colours: redesign them from scratch
You choose the whole palette. Requirements only:
- **8 bidder colours** that are clearly distinct from each other and from the background, at brick size. The first 3 are reserved for the 3 demo bots, the other 5 are shared by real bidders (see `colour()` in `lib/sonblok.ts`; you may change the hex values, keep the 8-slot rule).
- **One signal colour** used only for the current block and the closing block. Must not be one of the 8 bidder colours.
- A neutral for "no leader" and for fallen bricks.
- Text contrast at least 4.5:1 for body text.
Light or dark background is your choice; it runs on a projector in a lit room and on phones outdoors.

## Avoid (these make it look AI-generated)
- Cream background + serif + terracotta/orange accent; near-black + one neon accent + glowing edges; purple/blue gradients; glassmorphism; soft-shadowed rounded cards everywhere; equal-size card grids; small uppercase tracked "eyebrow" labels above headings; emoji; stock icons; a hero section; marketing copy.
- Default system fonts as display type. Pick real faces (next/font/google is fine). Avoid the overused ones: Inter as display, Playfair, Fraunces, Cormorant, Space Grotesk, DM Sans/Serif, IBM Plex, Syne, Outfit.

## Screen content (all must stay findable)
Desktop:
- The item: "10,000 DEMO", "Locked until <date>", Nominal value "10,000 tUSD" with the note "assumed at 1 tUSD per DEMO", Reserve, closing window block range, and the exact line "Transferable lock. Issuer rules apply."
- Short rules: bids open until block X; then the chain draws the closing block; whoever led at the closing block wins, leaders who lose share a reward.
- The tower, centred, full height.
- Current bid (very large) + leader name with their colour swatch.
- Bid button ("Bid <top + 2%>") and "+5%" button; Join button if no wallet yet.
- Own status line, e.g. "You are leading.", "You led 14 blocks, 12.4 tUSD leader reward if you lose.", "You did not win. Your 5,100 tUSD comes back, plus 26.4 tUSD leader reward."
- Bid log, last 6: block | bidder | amount.
- After settlement: receipt with 4 lines: Seller received, Winner paid, Shared by leaders, Protocol fee; links "Winner on the explorer", "Contract on the explorer".
- Unsold: say so plainly ("Not sold. Nobody bid.").
- QR code to the page ("Scan to bid from your phone. No wallet needed.").
- "Sell a position" collapsible panel at the bottom (5 numeric fields + "Lock and start").
Phone (<900 px):
- Small tower, current bid, one large Bid button, smaller +5%, own status. QR hidden. Item details below.

## Copy rules (hard)
- Always "block auction" and "closing block". Never the words candle, flame or wax anywhere (UI, code, commits).
- Scripted bidders are labelled "demo bot 1/2/3". The user is "You".
- Short sentences, plain English, no marketing words, no invented numbers. Every number comes from chain data.

## Files
You may edit:
- `app/globals.css` (all styles, plain CSS, one file)
- `components/Tower.tsx` (the SVG tower; you may rewrite it fully)
- `app/page.tsx` (markup/JSX only; see below)
- `app/layout.tsx` (fonts)
- the hex values in `COLOURS` in `lib/sonblok.ts`

Do not touch: `contracts/`, `scripts/`, `app/api/drip/`, `lib/abi.json`, `lib/deployment.json`, `lib/bots.json`, `.env`, `package.json` dependencies (no new libraries), and the logic in `lib/sonblok.ts`.

In `app/page.tsx` keep all state, effects and functions as they are: polling (`snapshot` every 500 ms, nothing else polled), block interpolation (`cur`), rewind timing (`rewindAt`, `marker`, `done`), `join`, `bid`, `send`, `sell`, and the derived values (`status`, `late`, `mine`, `winner`, `leader`, `fee`, `b2`, `b5`, `canBid`). Change only the returned JSX and class names.

Tower props available: `s` (snapshot: `a.startBlock, a.windowStart, a.endBlock, a.closeBlock, a.state, bids[{bidder, blockNo, amount}]`), `cur` (fractional current block), `marker` (rewind position or null), `closed` (rewind finished), `label(address)` (display name). Helpers in `lib/sonblok.ts`: `colour(addr)`, `leaderIdx(bids, block)`, `num()`, `usd()`.
States: 0 None, 1 Live, 2 Drawing, 3 Revealed, 4 Settled. Settled with winner `0x000…0` means unsold.

## Technical constraints
- Next.js app router + TypeScript, plain CSS in `app/globals.css`. No Tailwind, no component library, no animation library, no wallet library.
- The page re-renders every 100 ms. Keep the tower cheap: one SVG, simple shapes, CSS animations; no per-frame JS layout work.
- Respect `prefers-reduced-motion`.
- Square or rounded corners, your choice, but be consistent.

## How to run and check
```
npm install
npm run dev                 # http://localhost:3000
```
A live auction needs the keeper and the demo script (they use the `.env` that is already on this machine):
```
npm run keeper              # terminal 1, leave running. Only ONE keeper may run: if one is already running on this machine, do not start another.
npm run show -- 20 100      # terminal 2, one auction with demo bots, ~50 s
```
Check before you finish:
- Desktop 1440x900 and 1920x1080, phone 375x812: live auction, the rewind, the settled receipt, an unsold auction (`/?id=4`).
- `npx tsc --noEmit -p .` and `npm run build` pass.
- Work on a git branch named `redesign`. Do not push to `main`; `main` deploys to production.
