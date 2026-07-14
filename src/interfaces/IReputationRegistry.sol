// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/**
 * @title IReputationRegistry
 * @notice Interface for the AgentTrust Reputation Registry
 * @dev The foundational trust layer for the agent economy. Maintains
 *      on-chain reputation scores for agents, operators, and service providers.
 */
interface IReputationRegistry {
    // ============ Enums ============

    enum EntityType {
        NONE,     // 0 — default unregistered
        AGENT,    // 1 — autonomous AI agent
        OPERATOR, // 2 — human operator / node operator
        SERVICE   // 3 — service provider (compute, inference, data)
    }

    // ============ Structs ============

    struct Entity {
        EntityType entityType;
        bytes32 metadataHash;       // IPFS hash of off-chain metadata
        uint256 stake;              // Staked collateral (boosts score, Sybil resistance)
        uint256 totalTransactions;  // Lifetime transaction count
        uint256 successfulTxs;      // Successfully completed transactions
        uint256 slashCount;         // Number of penalties applied
        uint64 registeredAt;        // Registration timestamp
        uint64 lastActiveAt;        // Last activity timestamp
        bool isFrozen;              // Frozen entities cannot transact
    }

    struct Endorsement {
        bool exists;
        uint64 timestamp;
        uint256 stakeLocked; // Stake locked by endorser (Sybil resistance)
    }

    struct ScoreParams {
        uint256 baseScore;
        uint256 stakeWeight;
        uint256 successWeight;
        uint256 endorsementWeight;
        uint256 slashPenalty;
        uint256 longevityMaxBonus;
        uint256 longevityDailyRate;
    }

    // ============ Events ============

    event EntityRegistered(address indexed entity, EntityType entityType, bytes32 metadataHash, uint256 stake);
    event StakeIncreased(address indexed entity, uint256 amount, uint256 totalStake);
    event StakeWithdrawn(address indexed entity, uint256 amount, uint256 totalStake);
    event EntityEndorsed(address indexed endorser, address indexed target, uint256 stakeLocked);
    event EndorsementRevoked(address indexed endorser, address indexed target);
    event TransactionRecorded(address indexed entity, bool success, uint256 totalTxs, uint256 successfulTxs);
    event EntityFrozen(address indexed entity);
    event EntityUnfrozen(address indexed entity);
    event MetadataUpdated(address indexed entity, bytes32 newMetadataHash);
    event ScoreParamsUpdated(ScoreParams newParams);

    // Fix: proper event name
    event EntitySlashed(address indexed entity, address indexed slashedBy, uint256 slashCount);

    // ============ Functions ============

    function register(EntityType entityType, bytes32 metadataHash) external payable;
    function increaseStake() external payable;
    function withdrawStake(uint256 amount) external;
    function endorse(address target) external payable;
    function revokeEndorsement(address target) external;
    function recordTransaction(address entity, bool success) external;
    function slash(address entity, bytes32 reasonHash) external;
    function freezeEntity(address entity) external;
    function unfreezeEntity(address entity) external;
    function updateMetadata(bytes32 newMetadataHash) external;

    // ============ View Functions ============

    function getEntity(address entity) external view returns (Entity memory);
    function getScore(address entity) external view returns (uint256 score, uint256 normalized);
    function getEndorsement(address endorser, address target) external view returns (Endorsement memory);
    function getEndorsementCount(address entity) external view returns (uint256);
    function isRegistered(address entity) external view returns (bool);
    function isReputable(address entity, uint256 minScore) external view returns (bool);
    function getScoreParams() external view returns (ScoreParams memory);
}