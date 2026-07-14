// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title IAgentWallet
 * @notice Interface for AgentTrust policy-governed agent wallet
 */
interface IAgentWallet {
    struct Policy {
        uint256 maxSpendPerTx;        // Max tokens per single transaction (0 = unlimited)
        uint256 dailySpendLimit;      // Rolling 24h spend limit (0 = unlimited)
        address[] serviceWhitelist;   // Allowed service addresses (empty = any)
        address[] tokenWhitelist;     // Allowed payment tokens (empty = any)
        uint64 expiryTimestamp;       // When policy expires (0 = never)
        bool requiresReputation;      // If true, counterparty must meet min score
        uint256 minCounterpartyScore; // Minimum reputation score for counterparties
    }

    event WalletDeployed(address indexed owner, address indexed agent, Policy policy);
    event PolicyUpdated(Policy newPolicy);
    event Executed(address indexed to, address token, uint256 amount, bytes data);
    event Deposited(address indexed from, address token, uint256 amount);
    event Withdrawn(address indexed to, address token, uint256 amount);
    event EmergencyStop();
    event WalletUnfrozen();
    event DailySpendReset(uint256 spentToday, uint64 resetTimestamp);

    function updatePolicy(Policy calldata newPolicy) external;
    function execute(address to, address token, uint256 amount, bytes calldata data) external;
    function deposit(address token, uint256 amount) external payable;
    function withdraw(address token, uint256 amount, address to) external;
    function emergencyStop() external;
    function unfreeze() external;
    function getPolicy() external view returns (Policy memory);
    function getDailySpend() external view returns (uint256 spentToday, uint64 resetAt);
    function getBalance(address token) external view returns (uint256);
}