// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IEscrowSettlement} from "./interfaces/IEscrowSettlement.sol";

/**
 * @title EscrowSettlement
 * @notice On-chain escrow for agent-to-service transactions
 * @dev Ensures providers get paid after delivery, agents get refunds for non-delivery.
 *      Integrates with ReputationRegistry to record transaction outcomes.
 *
 * Flow:
 *   1. Agent opens escrow (locks funds)
 *   2. Provider delivers service (submits result hash)
 *   3. Agent confirms delivery (funds released to provider)
 *   4. If no delivery by deadline → agent can claim refund
 *   5. If no confirmation after delivery + grace → provider can auto-claim
 *   6. Either party can dispute → governance resolves
 */
contract EscrowSettlement is IEscrowSettlement {
    // ============ Errors ============
    error Unauthorized();
    error EscrowNotFound();
    error InvalidState(EscrowState expected, EscrowState actual);
    error DeadlineNotPassed();
    error GracePeriodNotPassed();
    error ZeroAddress();
    error InvalidAmount();
    error InvalidDeadline();
    error TransferFailed();
    error AlreadyDelivered();
    error NoActiveDispute();

    // ============ State ============
    address public owner;
    address public reputationRegistry;
    address public feeCollector;
    uint256 public protocolFeeBps = 50; // 0.5% fee (in basis points)

    uint256 private escrowCount;
    mapping(uint256 => Escrow) private escrows;

    // ============ Modifiers ============
    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier escrowExists(uint256 escrowId) {
        if (escrows[escrowId].state == EscrowState.NONE) revert EscrowNotFound();
        _;
    }

    // ============ Constructor ============
    constructor(address _reputationRegistry, address _feeCollector) {
        if (_feeCollector == address(0)) revert ZeroAddress();
        owner = msg.sender;
        reputationRegistry = _reputationRegistry;
        feeCollector = _feeCollector;
    }

    // ============ Core Escrow Flow ============

    /**
     * @notice Open a new escrow — locks funds until delivery or refund
     * @param payee Service provider address
     * @param token Payment token (address(0) = ETH)
     * @param amount Amount to escrow
     * @param deadline Delivery deadline (seconds from now)
     * @param gracePeriod Grace period after delivery for agent to confirm
     * @param serviceHash Hash of the service agreement
     * @return escrowId The ID of the created escrow
     */
    function openEscrow(
        address payee,
        address token,
        uint256 amount,
        uint64 deadline,
        uint64 gracePeriod,
        bytes32 serviceHash
    ) external payable returns (uint256 escrowId) {
        if (payee == address(0)) revert ZeroAddress();
        if (amount == 0) revert InvalidAmount();
        if (deadline <= block.timestamp) revert InvalidDeadline();

        // Calculate protocol fee
        uint256 fee = (amount * protocolFeeBps) / 10000;

        // Transfer funds from payer to escrow
        if (token == address(0)) {
            if (msg.value != amount) revert InvalidAmount();
        } else {
            (bool success, bytes memory data) = token.call(
                abi.encodeWithSignature("transferFrom(address,address,uint256)", msg.sender, address(this), amount)
            );
            if (!success || (data.length > 0 && !abi.decode(data, (bool)))) revert TransferFailed();
        }

        escrowId = ++escrowCount;

        escrows[escrowId] = Escrow({
            state: EscrowState.OPEN,
            payer: msg.sender,
            payee: payee,
            token: token,
            amount: amount,
            protocolFee: fee,
            serviceHash: serviceHash,
            resultHash: bytes32(0),
            createdAt: uint64(block.timestamp),
            deadline: deadline,
            gracePeriod: gracePeriod,
            disputeId: 0
        });

        emit EscrowOpened(escrowId, msg.sender, payee, token, amount, deadline);
    }

    /**
     * @notice Provider submits proof of service delivery
     * @param escrowId The escrow ID
     * @param resultHash Hash of the delivered result (IPFS hash, data hash, etc.)
     */
    function deliverService(uint256 escrowId, bytes32 resultHash)
        external
        escrowExists(escrowId)
    {
        Escrow storage e = escrows[escrowId];
        if (msg.sender != e.payee) revert Unauthorized();
        if (e.state != EscrowState.OPEN) revert InvalidState(EscrowState.OPEN, e.state);

        e.resultHash = resultHash;
        e.state = EscrowState.DELIVERED;

        emit ServiceDelivered(escrowId, resultHash);
    }

    /**
     * @notice Agent confirms delivery — releases funds to provider
     * @param escrowId The escrow ID
     */
    function confirmDelivery(uint256 escrowId) external escrowExists(escrowId) {
        Escrow storage e = escrows[escrowId];
        if (msg.sender != e.payer) revert Unauthorized();
        if (e.state != EscrowState.DELIVERED) revert InvalidState(EscrowState.DELIVERED, e.state);

        _releaseFunds(e, escrowId);

        // Record successful transaction in reputation registry
        _recordTransaction(e.payer, true);
        _recordTransaction(e.payee, true);
    }

    /**
     * @notice Agent claims refund if provider didn't deliver by deadline
     * @param escrowId The escrow ID
     */
    function claimRefund(uint256 escrowId) external escrowExists(escrowId) {
        Escrow storage e = escrows[escrowId];
        if (msg.sender != e.payer) revert Unauthorized();
        if (e.state != EscrowState.OPEN) revert InvalidState(EscrowState.OPEN, e.state);
        if (block.timestamp < e.deadline) revert DeadlineNotPassed();

        // Refund full amount to payer (no fee on refunds)
        _transferToken(e.token, e.payer, e.amount);
        e.state = EscrowState.REFUNDED;

        // Record failed transaction for provider
        _recordTransaction(e.payee, false);

        emit RefundClaimed(escrowId, e.amount);
    }

    /**
     * @notice Provider auto-claims funds if agent didn't confirm after grace period
     * @param escrowId The escrow ID
     */
    function autoClaim(uint256 escrowId) external escrowExists(escrowId) {
        Escrow storage e = escrows[escrowId];
        if (e.state != EscrowState.DELIVERED) revert InvalidState(EscrowState.DELIVERED, e.state);
        if (block.timestamp < e.deadline + e.gracePeriod) revert GracePeriodNotPassed();

        // Anyone can trigger auto-claim after grace period (provider gets paid)
        _releaseFunds(e, escrowId);

        // Record successful transaction
        _recordTransaction(e.payer, true);
        _recordTransaction(e.payee, true);
    }

    // ============ Dispute Resolution ============

    /**
     * @notice Open a dispute (either party can initiate)
     * @param escrowId The escrow ID
     * @param evidenceHash Hash of evidence (IPFS doc, logs, etc.)
     */
    function openDispute(uint256 escrowId, bytes32 evidenceHash) external escrowExists(escrowId) {
        Escrow storage e = escrows[escrowId];
        if (msg.sender != e.payer && msg.sender != e.payee) revert Unauthorized();
        if (e.state != EscrowState.DELIVERED && e.state != EscrowState.OPEN) {
            revert InvalidState(EscrowState.OPEN, e.state);
        }

        e.state = EscrowState.DISPUTED;
        e.disputeId = uint64(escrowId); // Simplified — production would use separate dispute registry

        emit DisputeOpened(escrowId, e.disputeId, msg.sender);
    }

    /**
     * @notice Resolve a dispute (governance only in Phase 1)
     * @param escrowId The escrow ID
     * @param favorPayer If true, refund payer. If false, pay provider.
     */
    function resolveDispute(uint256 escrowId, bool favorPayer) external onlyOwner escrowExists(escrowId) {
        Escrow storage e = escrows[escrowId];
        if (e.state != EscrowState.DISPUTED) revert InvalidState(EscrowState.DISPUTED, e.state);

        if (favorPayer) {
            // Refund payer
            _transferToken(e.token, e.payer, e.amount);
            _recordTransaction(e.payee, false);
        } else {
            // Pay provider
            _releaseFunds(e, escrowId);
            _recordTransaction(e.payer, false);
            _recordTransaction(e.payee, true);
        }

        e.state = EscrowState.RESOLVED;
        emit DisputeResolved(escrowId, e.disputeId, favorPayer);
    }

    // ============ Admin ============

    function setProtocolFee(uint256 feeBps) external onlyOwner {
        require(feeBps <= 1000, "Fee too high"); // Max 10%
        protocolFeeBps = feeBps;
    }

    function setFeeCollector(address newCollector) external onlyOwner {
        if (newCollector == address(0)) revert ZeroAddress();
        feeCollector = newCollector;
    }

    function setReputationRegistry(address newRegistry) external onlyOwner {
        reputationRegistry = newRegistry;
    }

    // ============ View ============

    function getEscrow(uint256 escrowId) external view returns (Escrow memory) {
        return escrows[escrowId];
    }

    function getEscrowCount() external view returns (uint256) {
        return escrowCount;
    }

    // ============ Internal ============

    function _releaseFunds(Escrow storage e, uint256 escrowId) internal {
        uint256 toProvider = e.amount - e.protocolFee;

        // Pay provider
        _transferToken(e.token, e.payee, toProvider);

        // Pay protocol fee
        if (e.protocolFee > 0) {
            _transferToken(e.token, feeCollector, e.protocolFee);
        }

        e.state = EscrowState.COMPLETED;
        emit DeliveryConfirmed(escrowId, toProvider, e.protocolFee);
    }

    function _transferToken(address token, address to, uint256 amount) internal {
        if (token == address(0)) {
            (bool success, ) = payable(to).call{value: amount}("");
            if (!success) revert TransferFailed();
        } else {
            (bool success, bytes memory data) = token.call(
                abi.encodeWithSignature("transfer(address,uint256)", to, amount)
            );
            if (!success || (data.length > 0 && !abi.decode(data, (bool)))) revert TransferFailed();
        }
    }

    function _recordTransaction(address entity, bool success) internal {
        if (reputationRegistry == address(0)) return;
        (bool ok, ) = reputationRegistry.call(
            abi.encodeWithSignature("recordTransaction(address,bool)", entity, success)
        );
        // Silent fail — reputation recording shouldn't block escrow settlement
    }

    // ============ Fallback ============
    receive() external payable {}
}