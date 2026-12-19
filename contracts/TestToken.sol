// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// Free testnet token with no value. Anyone can mint. The deployer can name one market that is
/// pre-approved, so a phone can bid with a single transaction.
contract TestToken is ERC20 {
    address public immutable deployer = msg.sender;
    address public market;

    constructor(string memory n, string memory s) ERC20(n, s) {}

    function mint(address to, uint256 amount) external { _mint(to, amount); }

    function setMarket(address m) external {
        require(msg.sender == deployer && market == address(0), "once");
        market = m;
    }

    function allowance(address o, address s) public view override returns (uint256) {
        return s == market && s != address(0) ? type(uint256).max : super.allowance(o, s);
    }
}
