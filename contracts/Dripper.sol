// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {TestToken} from "./TestToken.sol";

/// Gives a new phone wallet gas and test dollars in one transaction.
contract Dripper {
    address public immutable owner = msg.sender;
    TestToken public immutable cash;
    uint256 public immutable gasGift;
    mapping(address => bool) public served;

    constructor(TestToken c, uint256 g) { cash = c; gasGift = g; }
    receive() external payable {}

    function drip(address payable to) external {
        require(msg.sender == owner, "owner");
        require(!served[to], "served");
        served[to] = true;
        cash.mint(to, 20_000 ether);
        (bool ok,) = to.call{value: gasGift}("");
        require(ok, "empty");
    }

    function sweep() external {
        require(msg.sender == owner, "owner");
        (bool ok,) = payable(owner).call{value: address(this).balance}("");
        require(ok);
    }
}
