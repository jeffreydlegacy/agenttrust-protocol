// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title IEscrowSettlement
 * @notice Interface for AgentTrust escrow and settlement contract
 */
interface IEscrowSettlement {
    enum EscrowState {
        NONE,       // 0
        OPEN,       // 1 — funds locked, awaiting delivery
        DELIVERED,  // 2 — provider submitted delivery proof
        COMPLETED,  // 3 — agent confirmed, funds released
        REFUNDED,   // 4 — agent claimed refund (non-delivery)
        DISPUTED,   // 5 — under dispute resolution
        RESOLVED    // 6 — dispute resolved
    }

    struct Escrow {
        EscrowState state;
        address payer;          // Agent wallet
        address payee;          // Service provider
        address token;          // Payment token (address(0) = ETH)
        uint256 amount;         // Escrowed amount
        uint256 protocolFee;    // Fee charged on completion
        bytes32 serviceHash;    // Hash of service agreement
        bytes32 resultHash;     // Hash of delivered result
        uint64 createdAt;       // Creation timestamp
        uint64 deadline;        // Delivery deadline
        uint64 gracePeriod;     // Grace period after delivery for confirmation
        uint64 disputeId;       // Active dispute ID (0 = none)
    }

    event EscrowOpened(uint256 indexed escrowId, address indexed payer, address indexed payee, address token, uint256 amount, uint64 deadline);
    event ServiceDelivered(uint256 indexed escrowId, bytes32 resultHash);
    event DeliveryConfirmed(uint256 indexed escrowId, uint256 amountReleased, uint256 fee);
    event RefundClaimed(uint256 indexed escrowId, uint256 amountRefunded);
    event AutoClaimed(uint256 indexed escrowId, uint256 amountReleased, uint256 fee);
    event DisputeOpened(uint256 indexed escrowId, uint256 disputeId, address indexed initiator);
    event DisputeResolved(uint256 indexed escrowId, uint256 disputeId, bool payerFavored);

    function openEscrow(
        address payee,
        address token,
        uint256 amount,
        uint64 deadline,
        uint64 gracePeriod,
        bytes32 serviceHash
    ) external payable returns (uint256 escrowId);

    function deliverService(uint256 escrowId, bytes32 resultHash) external;
    function confirmDelivery(uint256 escrowId) external;
    function claimRefund(uint256 escrowId) external;
    function autoClaim(uint256 escrowId) external;
    function openDispute(uint256 escrowId, bytes32 evidenceHash) external;
    function resolveDispute(uint256 escrowId, bool favorPayer) external;

    function getEscrow(uint256 escrowId) external view returns (Escrow memory);
    function getEscrowCount() external view returns (uint256);
}