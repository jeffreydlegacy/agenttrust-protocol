// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IAgentWallet} from "./interfaces/IAgentWallet.sol";

/**
 * @title AgentWallet
 * @notice Policy-governed smart contract wallet for autonomous AI agents
 * @dev Gives agents controlled access to funds with spend limits, whitelists,
 *      reputation gating, and operator emergency controls.
 *
 * Security model:
 *   - Operator (owner): full control — update policy, withdraw, freeze
 *   - Agent: can call execute() within policy constraints
 *   - No backdoor: agent cannot bypass policy checks
 */
contract AgentWallet is IAgentWallet {
    // ============ Errors ============
    error Unauthorized();
    error WalletFrozen();
    error PolicyExpired();
    error ServiceNotWhitelisted(address target);
    error TokenNotWhitelisted(address token);
    error ExceedsMaxSpend(uint256 requested, uint256 max);
    error ExceedsDailyLimit(uint256 requested, uint256 wouldSpend, uint256 limit);
    error InsufficientBalance(uint256 available, uint256 needed);
    error TransferFailed();
    error ZeroAddress();
    error InvalidPolicy();
    error NotReputable(address counterparty, uint256 score, uint256 minRequired);

    // ============ State ============
    address public owner;
    address public agent;
    bool public isFrozen;

    Policy private policy;
    uint256 private dailySpendAccumulator;
    uint64 private dailySpendResetAt;

    // ============ Modifiers ============
    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier onlyAgent() {
        if (msg.sender != agent && msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier notFrozen() {
        if (isFrozen) revert WalletFrozen();
        _;
    }

    // ============ Constants ============
    uint64 public constant DAY = 1 days;

    // ============ External Dependencies ============
    // Reputation registry for counterparty checks (address set at deploy)
    address public reputationRegistry;

    // ============ Constructor ============
    /**
     * @notice Deploy a new agent wallet
     * @param _owner The operator (human) who controls policy and can withdraw
     * @param _agent The agent address that can execute within policy
     * @param _policy Initial policy settings
     * @param _reputationRegistry Address of ReputationRegistry contract (optional, address(0) to skip)
     */
    constructor(
        address _owner,
        address _agent,
        Policy memory _policy,
        address _reputationRegistry
    ) payable {
        if (_owner == address(0) || _agent == address(0)) revert ZeroAddress();
        owner = _owner;
        agent = _agent;
        policy = _policy;
        reputationRegistry = _reputationRegistry;
        isFrozen = false;
        dailySpendResetAt = uint64(block.timestamp);

        emit WalletDeployed(_owner, _agent, _policy);
    }

    // ============ Core: Execute ============

    /**
     * @notice Execute a transaction within policy constraints
     * @param to Recipient address (must be whitelisted if whitelist is set)
     * @param token Token address (address(0) = ETH; must be whitelisted if whitelist is set)
     * @param amount Amount to transfer
     * @param data Optional calldata to pass to `to` (for contract interactions)
     */
    function execute(address to, address token, uint256 amount, bytes calldata data)
        external
        onlyAgent
        notFrozen
    {
        if (to == address(0)) revert ZeroAddress();

        // 1. Check policy not expired
        if (policy.expiryTimestamp != 0 && block.timestamp > policy.expiryTimestamp) {
            revert PolicyExpired();
        }

        // 2. Check service whitelist
        if (policy.serviceWhitelist.length > 0) {
            if (!_isWhitelisted(policy.serviceWhitelist, to)) {
                revert ServiceNotWhitelisted(to);
            }
        }

        // 3. Check token whitelist
        if (policy.tokenWhitelist.length > 0) {
            if (!_isWhitelisted(policy.tokenWhitelist, token)) {
                revert TokenNotWhitelisted(token);
            }
        }

        // 4. Check max spend per transaction
        if (policy.maxSpendPerTx != 0 && amount > policy.maxSpendPerTx) {
            revert ExceedsMaxSpend(amount, policy.maxSpendPerTx);
        }

        // 5. Check daily spend limit (reset if 24h passed)
        _maybeResetDailySpend();
        uint256 wouldSpend = dailySpendAccumulator + amount;
        if (policy.dailySpendLimit != 0 && wouldSpend > policy.dailySpendLimit) {
            revert ExceedsDailyLimit(amount, wouldSpend, policy.dailySpendLimit);
        }

        // 6. Check counterparty reputation if required
        if (policy.requiresReputation && reputationRegistry != address(0)) {
            (uint256 score, ) = IReputationChecker(reputationRegistry).getScore(to);
            if (score < policy.minCounterpartyScore) {
                revert NotReputable(to, score, policy.minCounterpartyScore);
            }
        }

        // 7. Check sufficient balance
        uint256 balance = _getBalance(token);
        if (balance < amount) revert InsufficientBalance(balance, amount);

        // 8. Execute transfer
        _transfer(token, to, amount);

        // 9. Track spend
        dailySpendAccumulator += amount;

        // 10. Optional call
        if (data.length > 0) {
            (bool success, ) = to.call(data);
            require(success, "Call failed");
        }

        emit Executed(to, token, amount, data);
    }

    // ============ Fund Management ============

    /**
     * @notice Deposit ETH or ERC20 tokens into the wallet
     * @param token Token address (address(0) = ETH)
     * @param amount Amount to deposit (ignored for ETH — uses msg.value)
     */
    function deposit(address token, uint256 amount) external payable notFrozen {
        if (token == address(0)) {
            // ETH deposit — msg.value is the amount
            emit Deposited(msg.sender, address(0), msg.value);
        } else {
            // ERC20 deposit — pull from caller
            (bool success, bytes memory data) = token.call(
                abi.encodeWithSignature("transferFrom(address,address,uint256)", msg.sender, address(this), amount)
            );
            if (!success || (data.length > 0 && !abi.decode(data, (bool)))) revert TransferFailed();
            emit Deposited(msg.sender, token, amount);
        }
    }

    /**
     * @notice Operator-only withdrawal to any address
     */
    function withdraw(address token, uint256 amount, address to) external onlyOwner {
        if (to == address(0)) revert ZeroAddress();
        _transfer(token, to, amount);
        emit Withdrawn(to, token, amount);
    }

    // ============ Emergency Controls ============

    /**
     * @notice Freeze the wallet immediately (operator only)
     */
    function emergencyStop() external onlyOwner {
        isFrozen = true;
        emit EmergencyStop();
    }

    /**
     * @notice Unfreeze the wallet (operator only)
     */
    function unfreeze() external onlyOwner {
        isFrozen = false;
        emit WalletUnfrozen();
    }

    // ============ Policy Management ============

    /**
     * @notice Update the spending policy (operator only)
     */
    function updatePolicy(Policy calldata newPolicy) external onlyOwner {
        policy = newPolicy;
        emit PolicyUpdated(newPolicy);
    }

    // ============ View Functions ============

    function getPolicy() external view returns (Policy memory) {
        return policy;
    }

    function getDailySpend() external view returns (uint256 spentToday, uint64 resetAt) {
        if (block.timestamp >= dailySpendResetAt + DAY) {
            return (0, uint64(block.timestamp));
        }
        return (dailySpendAccumulator, dailySpendResetAt);
    }

    function getBalance(address token) external view returns (uint256) {
        return _getBalance(token);
    }

    // ============ Internal Functions ============

    function _isWhitelisted(address[] storage whitelist, address target) internal view returns (bool) {
        for (uint256 i = 0; i < whitelist.length; i++) {
            if (whitelist[i] == target) return true;
        }
        return false;
    }

    function _maybeResetDailySpend() internal {
        if (block.timestamp >= dailySpendResetAt + DAY) {
            uint256 previousSpend = dailySpendAccumulator;
            dailySpendAccumulator = 0;
            dailySpendResetAt = uint64(block.timestamp);
            emit DailySpendReset(previousSpend, dailySpendResetAt);
        }
    }

    function _getBalance(address token) internal view returns (uint256) {
        if (token == address(0)) {
            return address(this).balance;
        }
        (bool success, bytes memory data) = token.staticcall(
            abi.encodeWithSignature("balanceOf(address)", address(this))
        );
        if (!success) return 0;
        return abi.decode(data, (uint256));
    }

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

    // ============ Fallback ============
    receive() external payable {}
}

/**
 * @dev Minimal interface for reputation score lookup
 */
interface IReputationChecker {
    function getScore(address entity) external view returns (uint256 score, uint256 normalized);
}