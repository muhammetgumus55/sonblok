// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// A time-locked token position as a transferable NFT. No admin, no early exit.
contract LockedPosition is ERC721("Son Blok Locked Position", "LOCK") {
    using SafeERC20 for IERC20;

    struct Position { address token; uint128 amount; uint64 unlockAt; }

    uint256 public count;
    mapping(uint256 => Position) public positions;

    event Locked(uint256 indexed id, address indexed owner, address token, uint256 amount, uint64 unlockAt);
    event Withdrawn(uint256 indexed id, address indexed owner, uint256 amount);

    function lock(address token, uint128 amount, uint64 unlockAt) external returns (uint256 id) {
        require(amount > 0 && unlockAt > block.timestamp, "bad lock");
        id = ++count;
        positions[id] = Position(token, amount, unlockAt);
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        _mint(msg.sender, id);
        emit Locked(id, msg.sender, token, amount, unlockAt);
    }

    function withdraw(uint256 id) external {
        require(ownerOf(id) == msg.sender, "not owner");
        Position memory p = positions[id];
        require(block.timestamp >= p.unlockAt, "still locked");
        delete positions[id];
        _burn(id);
        IERC20(p.token).safeTransfer(msg.sender, p.amount);
        emit Withdrawn(id, msg.sender, p.amount);
    }
}
