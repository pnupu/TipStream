// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title TipVault — async nonce micro‑tipping with batched execution
/// @notice Users deposit ERC20 (e.g., PYUSD). Tips are accounted internally and withdrawn by recipients.
contract TipVault is EIP712 {
    using SafeERC20 for IERC20;

    struct Tip {
        address from;
        address to;
        address token; // ERC20
        uint256 amount;
        uint256 nonceId;   // async nonce (any unique uint)
        uint256 deadline;  // unix ts
        bytes signature;   // EIP-712 signer = from
    }

    event Deposited(address indexed user, address indexed token, uint256 amount);
    event Tipped(address indexed from, address indexed to, address indexed token, uint256 amount, uint256 nonceId);
    event Withdrawn(address indexed to, address indexed token, uint256 amount);

    // balances[token][user] => amount
    mapping(address => mapping(address => uint256)) public balances;

    // async nonce bitmap: used[from][word] => 256-bit bitmap
    mapping(address => mapping(uint256 => uint256)) internal _nonceBitmap;

    bytes32 public constant TIP_TYPEHASH = keccak256(
        "Tip(address from,address to,address token,uint256 amount,uint256 nonceId,uint256 deadline)"
    );

    constructor() EIP712("TipStream", "1") {}

    function deposit(address token, uint256 amount) external {
        require(amount > 0, "amount=0");
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        balances[token][msg.sender] += amount;
        emit Deposited(msg.sender, token, amount);
    }

    function withdraw(address token, uint256 amount) external {
        require(balances[token][msg.sender] >= amount, "insufficient");
        balances[token][msg.sender] -= amount;
        IERC20(token).safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, token, amount);
    }

    /// @notice Execute multiple tips in one tx. Anyone can call (relayer/executor).
    function executeBatch(Tip[] calldata tips) external {
        for (uint256 i = 0; i < tips.length; i++) {
            _execute(tips[i]);
        }
    }

    function _execute(Tip calldata t) internal {
        require(block.timestamp <= t.deadline, "expired");
        require(!_isUsed(t.from, t.nonceId), "nonce used");

        bytes32 digest = _hashTypedDataV4(
            keccak256(abi.encode(TIP_TYPEHASH, t.from, t.to, t.token, t.amount, t.nonceId, t.deadline))
        );
        address signer = ECDSA.recover(digest, t.signature);
        require(signer == t.from, "bad sig");

        // effects
        _markUsed(t.from, t.nonceId);
        require(balances[t.token][t.from] >= t.amount, "insufficient from bal");
        unchecked {
            balances[t.token][t.from] -= t.amount;
            balances[t.token][t.to] += t.amount;
        }
        emit Tipped(t.from, t.to, t.token, t.amount, t.nonceId);
    }

    // --- async nonce bitmap helpers ---
    function _isUsed(address user, uint256 nonceId) internal view returns (bool) {
        uint256 word = nonceId >> 8; // /256
        uint256 bit = nonceId & 255; // %256
        uint256 mask = (1 << bit);
        return _nonceBitmap[user][word] & mask != 0;
    }

    function _markUsed(address user, uint256 nonceId) internal {
        uint256 word = nonceId >> 8;
        uint256 bit = nonceId & 255;
        _nonceBitmap[user][word] |= (1 << bit);
    }
}


