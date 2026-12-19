// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// PLAN B ONLY, if Pyth Entropy does not answer on testnet. Same interface, weaker security:
/// the proposer of the target block can influence the result. Disclose it if you use it.
contract BlockhashEntropy {
    struct Req { address consumer; uint64 target; }
    uint64 public seq;
    mapping(uint64 => Req) public reqs;

    function getFeeV2(uint32) external pure returns (uint128) { return 0; }

    function requestV2(uint32) external payable returns (uint64) {
        reqs[++seq] = Req(msg.sender, uint64(block.number) + 2);
        return seq;
    }

    function fulfill(uint64 s) external {
        Req memory r = reqs[s];
        bytes32 h = blockhash(r.target);
        require(r.consumer != address(0) && h != 0, "not ready or expired");
        delete reqs[s];
        (bool ok,) = r.consumer.call(
            abi.encodeWithSignature("_entropyCallback(uint64,address,bytes32)", s, address(this), keccak256(abi.encode(h, s)))
        );
        require(ok, "callback failed");
    }
}
