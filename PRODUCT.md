# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- Sellers: employees, contributors and early participants holding locked token packages too small for an OTC desk, who need money today. Only packages whose issuer allows transfer.
- Bidders: people in a room (hackathon judges, audience) who scan a QR on a phone, get a burner wallet with test money, and bid within 20 seconds.
- Viewers: the same room watching the desktop page on a projector; it must read from the back of the room.

## Product Purpose
Son Blok ("last block") sells a locked token position (an NFT: 10,000 DEMO locked 180 days in the demo) in a block auction on Monad testnet. Bidding is open for a window of blocks; the block that really closed the auction is drawn by Pyth Entropy only after bidding ends. Whoever led at that block wins and pays their own bid. Seller gets cash now; losing leaders share a reward; the protocol takes 5% only above the reserve. Success: a stranger bids from a phone and sees their colour on the tower; the rewind to the closing block lands live; winner owns the NFT and losers are refunded.

## Positioning
The one digital asset that needs an auction: locked tokens have no live price. The closing block is unknowable to anyone, the seller included, which removes the last-second advantage. Bidders who led but lost are paid per block led.

## Operating Context
Live demo on a projector plus phones on mobile data. Monad blocks are ~0.4 s; the page polls one snapshot every 500 ms. Burner wallets, no wallet install.

## Capabilities and Constraints
- Wording: always "block auction" and "closing block". Never candle, flame or wax.
- Nominal value labelled "assumed at 1 tUSD per DEMO". Show "Transferable lock. Issuer rules apply." under the item.
- Scripted bidders are labelled "demo bot".
- Testnet only, no audit, test tokens without value. Copy: short English sentences, no marketing words, no invented numbers.
- Next.js app router, plain CSS in one file, no Tailwind, no component library, no wallet library.

## Brand Commitments
Binding look from the brief: auction house meets block explorer. Deep ink green background, paper white, one signal orange for the current block and the closing block only. A serif for numbers and the title, a plain sans for the rest. No purple gradients, no glass cards, no emoji, no feature grid, no hero section. Text readable from the back of a room.

## Evidence on Hand
All figures come from chain data (snapshot()). No testimonials, customers or market prices exist; none may be invented.

## Product Principles
- The tower is the product: every block visible, every leader visible, the closing block revealed in public.
- Nothing is claimed that the chain does not show.
- One tap to bid from a phone.
