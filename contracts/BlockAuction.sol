// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// Subset of Pyth Entropy V2 that we call.
interface IEntropy {
    function getFeeV2(uint32 gasLimit) external view returns (uint128);
    function requestV2(uint32 gasLimit) external payable returns (uint64);
}

/// @title Son Blok: auctions that close on a block nobody knows in advance.
/// Bidding stays open until `endBlock`. Only AFTER that is a random number requested, and it picks
/// the block in [windowStart, endBlock] where the auction had already closed. Whoever led at that
/// block wins. Until then the closing block does not exist anywhere, so nobody can leak it,
/// not even the seller. (Same family as historic candle auctions.)
contract BlockAuction {
    using SafeERC20 for IERC20;

    enum State { None, Live, Drawing, Revealed, Settled }

    struct Bid { address bidder; uint64 blockNo; uint128 amount; }

    struct Auction {
        address seller;
        address nft;
        uint256 tokenId;
        uint128 reserve;
        uint128 price;       // winning bid, 0 if unsold
        uint128 leaderPool;     // paid to bidders who led but did not win
        uint64 startBlock;
        uint64 windowStart;     // first block where the auction can close
        uint64 endBlock;     // last block that accepts bids
        uint64 requestBlock;   // block where randomness was requested
        uint64 closeBlock;   // revealed afterwards
        uint64 leaderBlocks;    // total blocks led by non-winners
        address winner;
        State state;
    }

    uint32 public constant CALLBACK_GAS = 300_000;
    uint256 public constant MIN_RAISE_BPS = 100; // 1%
    uint256 public constant LEADER_BPS = 1_000;     // 10% of (price - reserve) to losing leaders
    uint256 public constant FEE_BPS = 500;       // 5% of (price - reserve) to the protocol
    uint256 public constant STUCK_AFTER = 1_000; // blocks to wait for randomness

    IERC20 public immutable cash;
    IEntropy public immutable entropy;
    address public immutable treasury;

    uint256 public count;
    mapping(uint256 => Auction) private _auctions;
    mapping(uint256 => Bid[]) private _bids;
    mapping(uint256 => mapping(address => uint256)) public locked;
    mapping(uint256 => mapping(address => uint256)) public ledBlocks;
    mapping(uint64 => uint256) private _seqToId;

    event Started(uint256 indexed id, address indexed seller, address nft, uint256 tokenId, uint256 reserve, uint64 windowStart, uint64 endBlock);
    event BidPlaced(uint256 indexed id, address indexed bidder, uint256 amount, uint64 blockNo);
    event Drawing(uint256 indexed id, uint64 seq);
    event Revealed(uint256 indexed id, uint64 closeBlock, bytes32 random);
    event SettledAuction(uint256 indexed id, address winner, uint256 price, uint256 leaderPool);
    event Claimed(uint256 indexed id, address indexed who, uint256 refund, uint256 reward);

    constructor(IERC20 cash_, IEntropy entropy_, address treasury_) {
        cash = cash_;
        entropy = entropy_;
        treasury = treasury_;
    }

    receive() external payable {} // prepaid randomness fees

    /// Escrow a position and start the auction.
    function start(address nft, uint256 tokenId, uint128 reserve, uint64 safeBlocks, uint64 windowBlocks)
        external returns (uint256 id)
    {
        require(reserve > 0, "reserve");
        require(windowBlocks >= 10 && windowBlocks <= 100_000 && safeBlocks <= 100_000, "length");
        id = ++count;
        Auction storage a = _auctions[id];
        a.seller = msg.sender;
        a.nft = nft;
        a.tokenId = tokenId;
        a.reserve = reserve;
        a.startBlock = uint64(block.number);
        a.windowStart = uint64(block.number) + safeBlocks;
        a.endBlock = a.windowStart + windowBlocks - 1;
        a.state = State.Live;
        IERC721(nft).transferFrom(msg.sender, address(this), tokenId);
        emit Started(id, msg.sender, nft, tokenId, reserve, a.windowStart, a.endBlock);
    }

    /// `amount` is the full bid, not the top-up. Funds stay locked until settlement because
    /// an outbid bidder can still win if the closing block falls where they were leading.
    function bid(uint256 id, uint128 amount) external {
        Auction storage a = _auctions[id];
        require(a.state == State.Live && block.number <= a.endBlock, "closed");
        require(msg.sender != a.seller, "seller");
        Bid[] storage bs = _bids[id];
        uint256 n = bs.length;
        if (n == 0) require(amount >= a.reserve, "below reserve");
        else {
            uint256 top = bs[n - 1].amount;
            require(amount >= top + (top * MIN_RAISE_BPS + 9_999) / 10_000, "raise 1%");
        }
        uint256 topUp = amount - locked[id][msg.sender];
        locked[id][msg.sender] = amount;
        bs.push(Bid(msg.sender, uint64(block.number), amount));
        cash.safeTransferFrom(msg.sender, address(this), topUp);
        emit BidPlaced(id, msg.sender, amount, uint64(block.number));
    }

    /// Bidding is over: ask for the random number. Anyone can call.
    function draw(uint256 id) external payable {
        Auction storage a = _auctions[id];
        require(a.state == State.Live && block.number > a.endBlock, "still open");
        if (_bids[id].length == 0) { _unsold(id, a); return; }
        a.state = State.Drawing;
        a.requestBlock = uint64(block.number);
        uint256 fee = entropy.getFeeV2(CALLBACK_GAS);
        require(address(this).balance >= fee, "fund fee");
        uint64 seq = entropy.requestV2{value: fee}(CALLBACK_GAS);
        _seqToId[seq] = id;
        emit Drawing(id, seq);
    }

    /// Called by Pyth Entropy. Name and signature are fixed by IEntropyConsumer.
    function _entropyCallback(uint64 seq, address, bytes32 random) external {
        require(msg.sender == address(entropy), "only entropy");
        uint256 id = _seqToId[seq];
        Auction storage a = _auctions[id];
        if (a.state != State.Drawing) return;
        a.closeBlock = a.windowStart + uint64(uint256(random) % (a.endBlock - a.windowStart + 1));
        a.state = State.Revealed;
        emit Revealed(id, a.closeBlock, random);
    }

    /// Rewind to the closing block, hand over the position, pay the seller. Anyone can call.
    function settle(uint256 id) external {
        Auction storage a = _auctions[id];
        require(a.state == State.Revealed, "not revealed");
        Bid[] storage bs = _bids[id];
        uint256 close = a.closeBlock;

        uint256 w = type(uint256).max;
        for (uint256 i; i < bs.length && bs[i].blockNo <= close; ++i) w = i;
        if (w == type(uint256).max) { _unsold(id, a); return; }

        address winner = bs[w].bidder;
        uint256 price = bs[w].amount;
        uint256 others;
        for (uint256 i; i < w; ++i) {
            uint256 led = bs[i + 1].blockNo - bs[i].blockNo;
            if (led == 0 || bs[i].bidder == winner) continue;
            ledBlocks[id][bs[i].bidder] += led;
            others += led;
        }

        uint256 gain = price - a.reserve;
        uint256 fee = gain * FEE_BPS / 10_000;
        uint256 reward = others == 0 ? 0 : gain * LEADER_BPS / 10_000;
        a.winner = winner;
        a.price = uint128(price);
        a.leaderPool = uint128(reward);
        a.leaderBlocks = uint64(others);
        a.state = State.Settled;
        locked[id][winner] -= price;

        cash.safeTransfer(a.seller, price - fee - reward);
        if (fee > 0) cash.safeTransfer(treasury, fee);
        IERC721(a.nft).transferFrom(address(this), winner, a.tokenId);
        emit SettledAuction(id, winner, price, reward);
    }

    /// Refund plus leader reward. Anyone can trigger it for anyone; money goes to `who`.
    function claim(uint256 id, address who) external {
        Auction storage a = _auctions[id];
        require(a.state == State.Settled, "not settled");
        uint256 refund = locked[id][who];
        uint256 reward = a.leaderBlocks == 0 ? 0 : uint256(a.leaderPool) * ledBlocks[id][who] / a.leaderBlocks;
        require(refund + reward > 0, "nothing");
        locked[id][who] = 0;
        ledBlocks[id][who] = 0;
        cash.safeTransfer(who, refund + reward);
        emit Claimed(id, who, refund, reward);
    }

    /// Randomness never arrived, or the NFT refuses to move: nobody wins, every bid is refunded.
    function rescue(uint256 id) external {
        Auction storage a = _auctions[id];
        require(a.state == State.Drawing || a.state == State.Revealed, "not stuck");
        require(block.number > a.requestBlock + STUCK_AFTER, "not stuck");
        _unsold(id, a);
    }

    function _unsold(uint256 id, Auction storage a) private {
        a.state = State.Settled;
        // A hostile NFT must not be able to trap the bidders' money.
        try IERC721(a.nft).transferFrom(address(this), a.seller, a.tokenId) {} catch {}
        emit SettledAuction(id, address(0), 0, 0);
    }

    /// Everything the UI needs in one call.
    function snapshot(uint256 id) external view returns (Auction memory a, Bid[] memory bids, uint256 blockNo) {
        return (_auctions[id], _bids[id], block.number);
    }
}
