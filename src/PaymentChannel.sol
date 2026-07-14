// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IPaymentChannel} from "./interfaces/IPaymentChannel.sol";

/**
 * @title PaymentChannel
 * @notice Streaming micropayment channels for agent-to-service transactions
 * @dev Enables many off-chain payments with on-chain settlement. The agent
 *      (payer) signs each payment increment off-chain. The provider (payee)
 *      submits the latest signed state to settle.
 *
 * Flow:
 *   1. Agent opens channel with deposit (e.g., 1 ETH) and price-per-request (e.g., 0.001 ETH)
 *   2. Agent calls provider's API N times off-chain, signing: "I've paid N × price" after each call
 *   3. Provider tracks the latest signed payment state
 *   4. Either party can request close:
 *      a. Payer requests close → challenge period starts
 *      b. Payee submits latest signed state during challenge (gets their accumulated payment)
 *      c. After challenge period, remaining deposit returns to payer
 *   5. If payee doesn't submit during challenge, payer gets full remaining deposit back
 *
 * Security:
 *   - Payer signs: channelId + totalSpent (EIP-191 style)
 *   - Payee can always submit the latest signed state during challenge
 *   - Payer can't cheat by closing with stale state (payee challenges with higher signed value)
 *   - Payee can't fake signatures (ECDSA recovery verifies payer's signature)
 */
contract PaymentChannel is IPaymentChannel {
    // ============ Errors ============
    error ChannelNotFound();
    error InvalidState(ChannelState expected, ChannelState actual);
    error Unauthorized();
    error ZeroAddress();
    error InvalidAmount();
    error InvalidDuration();
    error ChallengePeriodNotPassed();
    error ChallengePeriodActive();
    error InvalidSignature();
    error SpentMustIncrease();
    error ExceedsDeposit();
    error TransferFailed();
    error ChannelExpired();

    // ============ State ============
    address public owner;
    address public feeCollector;
    uint256 public protocolFeeBps = 10; // 0.1% fee on channel close (in basis points)

    uint256 private channelCount;
    mapping(uint256 => Channel) private channels;

    // ============ Constants ============
    bytes32 private constant EIP191_PREFIX = keccak256("\x19Ethereum Signed Message:\n32");

    // ============ Modifiers ============
    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier channelExists(uint256 channelId) {
        if (channels[channelId].state == ChannelState.NONE) revert ChannelNotFound();
        _;
    }

    // ============ Constructor ============
    constructor(address _feeCollector) {
        if (_feeCollector == address(0)) revert ZeroAddress();
        owner = msg.sender;
        feeCollector = _feeCollector;
    }

    // ============ Open Channel ============

    /**
     * @notice Open a new payment channel
     * @param payee Service provider address
     * @param token Payment token (address(0) = ETH)
     * @param deposit Total amount to lock in the channel
     * @param amountPerRequest Price per individual request
     * @param duration Channel lifetime in seconds (0 = no auto-close)
     * @param challengePeriod Challenge period in seconds for close (min 1 hour)
     * @return channelId The ID of the created channel
     */
    function openChannel(
        address payee,
        address token,
        uint256 deposit,
        uint256 amountPerRequest,
        uint64 duration,
        uint64 challengePeriod
    ) external payable returns (uint256 channelId) {
        if (payee == address(0)) revert ZeroAddress();
        if (deposit == 0 || amountPerRequest == 0) revert InvalidAmount();
        if (challengePeriod < 1 hours) revert InvalidDuration();

        // Handle ETH deposit
        if (token == address(0)) {
            if (msg.value != deposit) revert InvalidAmount();
        } else {
            if (msg.value != 0) revert InvalidAmount();
            _transferFrom(token, msg.sender, address(this), deposit);
        }

        channelId = ++channelCount;

        uint64 openedAt = uint64(block.timestamp);
        uint64 closesAt = duration > 0 ? openedAt + duration : 0;

        channels[channelId] = Channel({
            state: ChannelState.OPEN,
            payer: msg.sender,
            payee: payee,
            token: token,
            amountPerRequest: amountPerRequest,
            totalDeposited: deposit,
            totalSpent: 0,
            payerWithdrawn: 0,
            payeeWithdrawn: 0,
            openedAt: openedAt,
            closesAt: closesAt,
            challengePeriod: challengePeriod,
            closeInitiatedAt: 0,
            lastPaymentAt: openedAt,
            protocolFeeBps: protocolFeeBps
        });

        emit ChannelOpened(channelId, msg.sender, payee, token, deposit, amountPerRequest, closesAt, challengePeriod);
    }

    // ============ Deposit More Funds ============

    /**
     * @notice Add more funds to an existing open channel
     * @param channelId The channel ID
     */
    function depositFunds(uint256 channelId) external payable channelExists(channelId) {
        Channel storage ch = channels[channelId];
        if (ch.state != ChannelState.OPEN) revert InvalidState(ChannelState.OPEN, ch.state);
        if (msg.sender != ch.payer) revert Unauthorized();
        if (msg.value == 0) revert InvalidAmount();

        ch.totalDeposited += msg.value;

        emit FundsDeposited(channelId, msg.value, ch.totalDeposited);
    }

    // ============ Update Payment (Off-chain settlement) ============

    /**
     * @notice Submit the latest signed payment state from the payer
     * @param channelId The channel ID
     * @param newTotalSpent The cumulative amount spent (must be <= totalDeposited)
     * @param v ECDSA signature component
     * @param r ECDSA signature component
     * @param s ECDSA signature component
     * @dev The signature is over keccak256(abi.encode(channelId, newTotalSpent))
     *      with EIP-191 prefix. Only the payee benefits from submitting,
     *      but anyone can call this (e.g., a watcher).
     */
    function updatePayment(
        uint256 channelId,
        uint256 newTotalSpent,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external channelExists(channelId) {
        Channel storage ch = channels[channelId];
        if (ch.state != ChannelState.OPEN && ch.state != ChannelState.CLOSING) {
            revert InvalidState(ChannelState.OPEN, ch.state);
        }
        if (newTotalSpent > ch.totalDeposited) revert ExceedsDeposit();
        if (newTotalSpent <= ch.totalSpent) revert SpentMustIncrease();

        // Verify payer's signature
        bytes32 messageHash = keccak256(abi.encodePacked(channelId, newTotalSpent));
        bytes32 ethSignedHash = keccak256(abi.encodePacked(EIP191_PREFIX, messageHash));
        address signer = ecrecover(ethSignedHash, v, r, s);

        if (signer != ch.payer) revert InvalidSignature();

        // Update state
        uint256 oldSpent = ch.totalSpent;
        ch.totalSpent = newTotalSpent;
        ch.lastPaymentAt = uint64(block.timestamp);

        // If channel was closing, cancel the close (payee submitted newer state)
        if (ch.state == ChannelState.CLOSING) {
            ch.state = ChannelState.OPEN;
            ch.closeInitiatedAt = 0;
        }

        uint256 requestCount = newTotalSpent / ch.amountPerRequest;
        emit PaymentUpdated(channelId, newTotalSpent, requestCount);
    }

    // ============ Close Channel ============

    /**
     * @notice Request to close the channel (starts challenge period)
     * @param channelId The channel ID
     * @dev Either party can initiate close. During the challenge period,
     *      the payee should submit their latest signed payment state.
     *      After the challenge period, finalizeClose() settles the funds.
     */
    function requestClose(uint256 channelId) external channelExists(channelId) {
        Channel storage ch = channels[channelId];
        if (ch.state != ChannelState.OPEN) revert InvalidState(ChannelState.OPEN, ch.state);
        if (msg.sender != ch.payer && msg.sender != ch.payee) revert Unauthorized();

        ch.state = ChannelState.CLOSING;
        ch.closeInitiatedAt = uint64(block.timestamp);

        uint64 challengeEndsAt = uint64(block.timestamp) + ch.challengePeriod;
        emit CloseRequested(channelId, ch.closeInitiatedAt, challengeEndsAt);
    }

    /**
     * @notice Challenge a closing channel with a higher signed payment
     * @param channelId The channel ID
     * @param higherSpent A higher totalSpent value than the current state
     * @param v ECDSA signature component
     * @param r ECDSA signature component
     * @param s ECDSA signature component
     * @dev This is called by the payee if the payer tries to close with
     *      a stale (lower) payment state. Updates totalSpent and reopens channel.
     */
    function challengeClose(
        uint256 channelId,
        uint256 higherSpent,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external channelExists(channelId) {
        Channel storage ch = channels[channelId];
        if (ch.state != ChannelState.CLOSING) revert InvalidState(ChannelState.CLOSING, ch.state);
        if (higherSpent <= ch.totalSpent) revert SpentMustIncrease();
        if (higherSpent > ch.totalDeposited) revert ExceedsDeposit();

        // Verify payer's signature
        bytes32 messageHash = keccak256(abi.encodePacked(channelId, higherSpent));
        bytes32 ethSignedHash = keccak256(abi.encodePacked(EIP191_PREFIX, messageHash));
        address signer = ecrecover(ethSignedHash, v, r, s);

        if (signer != ch.payer) revert InvalidSignature();

        // Update to higher value and reopen channel
        ch.totalSpent = higherSpent;
        ch.state = ChannelState.OPEN;
        ch.closeInitiatedAt = 0;

        emit ChannelChallenged(channelId, ch.totalSpent, higherSpent);
    }

    /**
     * @notice Finalize channel close after challenge period
     * @param channelId The channel ID
     * @dev Anyone can call this after the challenge period ends.
     *      Settles: payee gets totalSpent (minus protocol fee), payer gets remainder.
     */
    function finalizeClose(uint256 channelId) external channelExists(channelId) {
        Channel storage ch = channels[channelId];
        if (ch.state != ChannelState.CLOSING) revert InvalidState(ChannelState.CLOSING, ch.state);
        if (block.timestamp < ch.closeInitiatedAt + ch.challengePeriod) {
            revert ChallengePeriodNotPassed();
        }

        // Calculate settlement
        uint256 toPayee = ch.totalSpent;
        uint256 fee = (toPayee * ch.protocolFeeBps) / 10000;
        uint256 payeeAmount = toPayee - fee;
        uint256 payerAmount = ch.totalDeposited - ch.totalSpent;

        ch.state = ChannelState.CLOSED;

        // Transfer funds
        if (payeeAmount > 0) {
            _transfer(ch.token, ch.payee, payeeAmount);
        }
        if (payerAmount > 0) {
            _transfer(ch.token, ch.payer, payerAmount);
        }
        if (fee > 0) {
            _transfer(ch.token, feeCollector, fee);
        }

        emit ChannelClosed(channelId, payerAmount, payeeAmount, fee);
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

    // ============ View Functions ============

    function getChannel(uint256 channelId) external view returns (Channel memory) {
        return channels[channelId];
    }

    function getChannelCount() external view returns (uint256) {
        return channelCount;
    }

    function getChannelBalance(uint256 channelId) external view returns (uint256 remaining) {
        Channel storage ch = channels[channelId];
        if (ch.state == ChannelState.NONE) return 0;
        return ch.totalDeposited - ch.totalSpent;
    }

    function getRequestCount(uint256 channelId) external view returns (uint256) {
        Channel storage ch = channels[channelId];
        if (ch.state == ChannelState.NONE) return 0;
        return ch.totalSpent / ch.amountPerRequest;
    }

    // ============ Internal: Transfers ============

    function _transfer(address token, address to, uint256 amount) internal {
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

    function _transferFrom(address token, address from, address to, uint256 amount) internal {
        (bool success, bytes memory data) = token.call(
            abi.encodeWithSignature("transferFrom(address,address,uint256)", from, to, amount)
        );
        if (!success || (data.length > 0 && !abi.decode(data, (bool)))) revert TransferFailed();
    }

    // ============ Fallback ============
    receive() external payable {}
}