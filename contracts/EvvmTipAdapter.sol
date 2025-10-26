// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

library EvvmTypes {
    struct Tip {
        address from;
        address to;
        address token;
        uint256 amount;
        uint256 nonceId;
        uint256 deadline;
        bytes signature;
    }
}

interface IVault {
    function executeBatch(EvvmTypes.Tip[] calldata tips) external;
}

/// @notice Minimal adapter that forwards signed tips to TipVault in a single call.
/// This can be used as the on-chain target for an EVVM executor call.
contract EvvmTipAdapter {
    /// @notice Forward a batch of tips to a TipVault.
    /// @param vault Address of deployed TipVault
    /// @param tips Array of signed tips (EIP-712 per TipVault domain)
    function executeTips(address vault, EvvmTypes.Tip[] calldata tips) external {
        IVault(vault).executeBatch(tips);
    }
}


