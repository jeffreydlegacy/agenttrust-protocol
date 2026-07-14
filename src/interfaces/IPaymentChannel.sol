// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title IPaymentChannel
 * @notice Interface for AgentTrust streaming micropayment channels
 * @dev Payment channels allow off-chain tracking of many small payments
 *      with on-chain settlement. This enables $0.001-$0.10 micropayments
 *      for per-request agent-to-service transactions without per-call gas.
 */
interface IPaymentChannel {
    enum ChannelState {
        NONE,       // 0 — doesn't exist
        OPEN,       // 1 — active, accepting payments
        CLOSING,    // 2 — close requested, in challenge period
        CLOSED,     // 3 — settled, funds withdrawn
        DISPUTED    // 4 — under dispute
    }

    struct Channel {
        ChannelState state;
        address payer;              // Agent wallet (deposits funds)
        address payee;              // Service provider (receives payments)
        address token;              // Payment token (address(0) = ETH)
        uint256 amountPerRequest;   // Fixed price per request
        uint256 totalDeposited;     // Total locked in channel
        uint256 totalSpent;         // Cumulative spent (latest signed state)
        uint256 payerWithdrawn;     // Amount payer has withdrawn (after close)
        uint256 payeeWithdrawn;     // Amount payee has withdrawn (after close)
        uint64 openedAt;            // Channel creation timestamp
        uint64 closesAt;            // When channel auto-closes (0 = no auto-close)
        uint64 challengePeriod;     // Challenge period for close (seconds)
        uint64 closeInitiatedAt;    // When close was initiated (0 = not closing)
        uint64 lastPaymentAt;       // Last payment timestamp
        uint256 protocolFeeBps;     // Fee snapshot at creation (basis points)
    }

    event ChannelOpened(uint256 indexed channelId, address indexed payer, address indexed payee, address token, uint256 deposit, uint256 amountPerRequest, uint64 closesAt, uint64 challengePeriod);
    event PaymentUpdated(uint256 indexed channelId, uint256 newTotalSpent, uint256 requestCount);
    event CloseRequested(uint256 indexed channelId, uint64 closeInitiatedAt, uint64 challengeEndsAt);
    event ChannelClosed(uint256 indexed channelId, uint256 payerAmount, uint256 payeeAmount, uint256 protocolFee);
    event ChannelDisputed(uint256 indexed channelId, address indexed disputingParty, uint256 disputedSpent);
    event FundsDeposited(uint256 indexed channelId, uint256 amount, uint256 totalDeposited);
    event ChannelChallenged(uint256 indexed channelId, uint256 challengedSpent, uint256 newTotalSpent);

    function openChannel(
        address payee,
        address token,
        uint256 deposit,
        uint256 amountPerRequest,
        uint64 duration,
        uint64 challengePeriod
    ) external payable returns (uint256 channelId);

    function depositFunds(uint256 channelId) external payable;

    function updatePayment(
        uint256 channelId,
        uint256 newTotalSpent,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;

    function requestClose(uint256 channelId) external;

    function challengeClose(uint256 channelId, uint256 higherSpent, uint8 v, bytes32 r, bytes32 s) external;

    function finalizeClose(uint256 channelId) external;

    function getChannel(uint256 channelId) external view returns (Channel memory);
    function getChannelCount() external view returns (uint256);
    function getChannelBalance(uint256 channelId) external view returns (uint256 remaining);
    function getRequestCount(uint256 channelId) external view returns (uint256);
}