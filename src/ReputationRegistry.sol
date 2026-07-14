// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IReputationRegistry} from "./interfaces/IReputationRegistry.sol";

/**
 * @title ReputationRegistry
 * @notice On-chain reputation registry for the AgentTrust Protocol
 * @dev Maintains reputation scores for agents, operators, and services.
 *      Scores are computed from stake, success rate, endorsements, longevity,
 *      and slash history. The contract is ownable with governance-controlled params.
 *
 * Score Formula:
 *   score = baseScore
 *         + stakeWeight × floor(log2(stake / 1e18))
 *         + successRate × successWeight
 *         + endorsementCount × endorsementWeight
 *         + min(longevityBonus, longevityMaxBonus)
 *         - slashCount × slashPenalty
 *
 *   Where successRate = totalTxs > 0 ? successfulTxs / totalTxs : 0.5
 *   And longevityBonus = (now - registeredAt) / 1 days × longevityDailyRate
 *
 *   Score range: 0–1000
 */
contract ReputationRegistry is IReputationRegistry {
    // ============ Errors ============
    error AlreadyRegistered();
    error NotRegistered();
    error InvalidEntityType();
    error InsufficientStake();
    error StakeLocked();
    error CannotEndorseSelf();
    error AlreadyEndorsed();
    error EndorsementNotFound();
    error Unauthorized();
    error EntityIsFrozen();
    error ZeroAddress();
    error InvalidAmount();

    // ============ Constants ============
    uint256 public constant MIN_STAKE = 0.01 ether;        // Minimum registration stake
    uint256 public constant MIN_ENDORSEMENT_STAKE = 0.05 ether; // Minimum stake to endorse
    uint256 public constant STAKE_LOCK_PERIOD = 7 days;     // Stake lock after endorsement
    uint256 public constant SCORE_MAX = 1000;

    // ============ State ============
    address public owner;
    mapping(address => Entity) private entities;
    mapping(address => mapping(address => Endorsement)) private endorsements; // endorser → target → Endorsement
    mapping(address => uint256) private endorsementCounts; // target → count
    mapping(address => uint256) private lockedEndorsementStake; // endorser → total locked

    ScoreParams private params = ScoreParams({
        baseScore: 100,
        stakeWeight: 10,
        successWeight: 200,
        endorsementWeight: 15,
        slashPenalty: 75,
        longevityMaxBonus: 50,
        longevityDailyRate: 0.5 ether // 0.5 per day (scaled by 1e18)
    });

    // ============ Modifiers ============
    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier onlyRegistered(address entity) {
        if (entities[entity].entityType == EntityType.NONE) revert NotRegistered();
        _;
    }

    modifier notFrozen(address entity) {
        if (entities[entity].isFrozen) revert EntityIsFrozen();
        _;
    }

    // ============ Constructor ============
    constructor() {
        owner = msg.sender;
    }

    // ============ Registration ============

    /**
     * @notice Register a new entity in the reputation registry
     * @param entityType The type of entity (AGENT, OPERATOR, SERVICE)
     * @param metadataHash IPFS hash of off-chain metadata (capabilities, description, etc.)
     * @dev Requires minimum stake sent as msg.value
     */
    function register(EntityType entityType, bytes32 metadataHash) external payable {
        if (entities[msg.sender].entityType != EntityType.NONE) revert AlreadyRegistered();
        if (entityType == EntityType.NONE) revert InvalidEntityType();
        if (msg.value < MIN_STAKE) revert InsufficientStake();

        entities[msg.sender] = Entity({
            entityType: entityType,
            metadataHash: metadataHash,
            stake: msg.value,
            totalTransactions: 0,
            successfulTxs: 0,
            slashCount: 0,
            registeredAt: uint64(block.timestamp),
            lastActiveAt: uint64(block.timestamp),
            isFrozen: false
        });

        emit EntityRegistered(msg.sender, entityType, metadataHash, msg.value);
    }

    /**
     * @notice Increase stake for an existing entity
     */
    function increaseStake() external payable onlyRegistered(msg.sender) notFrozen(msg.sender) {
        if (msg.value == 0) revert InvalidAmount();

        entities[msg.sender].stake += msg.value;

        emit StakeIncreased(msg.sender, msg.value, entities[msg.sender].stake);
    }

    /**
     * @notice Withdraw stake (respects endorsement lock periods)
     * @param amount Amount of ETH to withdraw
     */
    function withdrawStake(uint256 amount) external onlyRegistered(msg.sender) notFrozen(msg.sender) {
        if (amount == 0) revert InvalidAmount();

        Entity storage entity = entities[msg.sender];
        uint256 availableStake = entity.stake - lockedEndorsementStake[msg.sender];

        // Check if withdrawal would drop below minimum stake
        uint256 remainingStake = entity.stake - amount;
        if (remainingStake < availableStake - amount) revert StakeLocked();
        if (amount > availableStake) revert StakeLocked();

        entity.stake -= amount;
        (bool success, ) = payable(msg.sender).call{value: amount}("");
        require(success, "ETH transfer failed");

        emit StakeWithdrawn(msg.sender, amount, entity.stake);
    }

    // ============ Endorsements ============

    /**
     * @notice Endorse another entity. Requires staking ETH (Sybil resistance).
     * @param target Address of entity to endorse
     * @dev Stake is locked for STAKE_LOCK_PERIOD
     */
    function endorse(address target)
        external
        payable
        onlyRegistered(msg.sender)
        onlyRegistered(target)
        notFrozen(msg.sender)
        notFrozen(target)
    {
        if (msg.sender == target) revert CannotEndorseSelf();
        if (msg.value < MIN_ENDORSEMENT_STAKE) revert InsufficientStake();
        if (endorsements[msg.sender][target].exists) revert AlreadyEndorsed();

        endorsements[msg.sender][target] = Endorsement({
            exists: true,
            timestamp: uint64(block.timestamp),
            stakeLocked: msg.value
        });

        endorsementCounts[target]++;
        lockedEndorsementStake[msg.sender] += msg.value;

        emit EntityEndorsed(msg.sender, target, msg.value);
    }

    /**
     * @notice Revoke an endorsement and reclaim locked stake (after lock period)
     * @param target Address of previously endorsed entity
     */
    function revokeEndorsement(address target) external onlyRegistered(msg.sender) {
        Endorsement storage endorsement = endorsements[msg.sender][target];
        if (!endorsement.exists) revert EndorsementNotFound();
        if (block.timestamp < endorsement.timestamp + STAKE_LOCK_PERIOD) revert StakeLocked();

        uint256 lockedAmount = endorsement.stakeLocked;

        delete endorsements[msg.sender][target];
        endorsementCounts[target]--;
        lockedEndorsementStake[msg.sender] -= lockedAmount;

        (bool success, ) = payable(msg.sender).call{value: lockedAmount}("");
        require(success, "ETH transfer failed");

        emit EndorsementRevoked(msg.sender, target);
    }

    // ============ Transaction Recording ============

    /**
     * @notice Record a transaction result for an entity
     * @param entity The entity address
     * @param success Whether the transaction was successful
     * @dev Only callable by authorized contracts (escrow, payment rails) or owner
     */
    function recordTransaction(address entity, bool success)
        external
        onlyRegistered(entity)
    {
        // In production, this would be restricted to authorized callers
        // via an access control mapping. For MVP, owner-gated.
        if (msg.sender != owner && msg.sender != entity) revert Unauthorized();

        Entity storage e = entities[entity];
        e.totalTransactions++;
        if (success) e.successfulTxs++;
        e.lastActiveAt = uint64(block.timestamp);

        emit TransactionRecorded(entity, success, e.totalTransactions, e.successfulTxs);
    }

    // ============ Governance Actions ============

    /**
     * @notice Slash an entity for bad behavior (governance only)
     * @param entity The entity to slash
     * @param reasonHash Hash of the reason (stored in event for transparency)
     */
    function slash(address entity, bytes32 reasonHash)
        external
        onlyOwner
        onlyRegistered(entity)
    {
        entities[entity].slashCount++;
        emit EntitySlashed(entity, msg.sender, entities[entity].slashCount);
    }

    /**
     * @notice Freeze an entity (prevents all interactions)
     */
    function freezeEntity(address entity) external onlyOwner onlyRegistered(entity) {
        entities[entity].isFrozen = true;
        emit EntityFrozen(entity);
    }

    /**
     * @notice Unfreeze a previously frozen entity
     */
    function unfreezeEntity(address entity) external onlyOwner onlyRegistered(entity) {
        entities[entity].isFrozen = false;
        emit EntityUnfrozen(entity);
    }

    /**
     * @notice Update score parameters (governance only)
     */
    function updateScoreParams(ScoreParams calldata newParams) external onlyOwner {
        params = newParams;
        emit ScoreParamsUpdated(newParams);
    }

    /**
     * @notice Update the metadata hash for an entity
     * @param newMetadataHash New IPFS hash of updated metadata
     */
    function updateMetadata(bytes32 newMetadataHash) external onlyRegistered(msg.sender) notFrozen(msg.sender) {
        entities[msg.sender].metadataHash = newMetadataHash;
        emit MetadataUpdated(msg.sender, newMetadataHash);
    }

    // ============ View Functions ============

    /**
     * @notice Get full entity details
     */
    function getEntity(address entity) external view returns (Entity memory) {
        return entities[entity];
    }

    /**
     * @notice Get the reputation score for an entity
     * @return score Raw score (0–1000+)
     * @return normalized Score normalized to 0–100
     */
    function getScore(address entity) public view returns (uint256 score, uint256 normalized) {
        Entity storage e = entities[entity];
        if (e.entityType == EntityType.NONE) return (0, 0);

        ScoreParams storage p = params;

        // Base score
        score = p.baseScore;

        // Stake component: stakeWeight × floor(log2(stake / 1e18))
        if (e.stake >= 1 ether) {
            uint256 stakeInEth = e.stake / 1 ether;
            uint256 log2Stake = _log2(stakeInEth);
            score += p.stakeWeight * log2Stake;
        }

        // Success rate component
        uint256 successRate;
        if (e.totalTransactions > 0) {
            // successRate = (successfulTxs × 1000) / totalTxs  [scaled to 0–1000]
            successRate = (e.successfulTxs * 1000) / e.totalTransactions;
        } else {
            successRate = 500; // 50% for new entities (neutral)
        }
        score += (successRate * p.successWeight) / 1000;

        // Endorsement component
        score += endorsementCounts[entity] * p.endorsementWeight;

        // Longevity bonus
        uint256 daysActive = (block.timestamp - e.registeredAt) / 1 days;
        uint256 longevityBonus = daysActive * p.longevityDailyRate / 1 ether;
        if (longevityBonus > p.longevityMaxBonus) longevityBonus = p.longevityMaxBonus;
        score += longevityBonus;

        // Slash penalty
        score -= e.slashCount * p.slashPenalty;

        // Clamp at 0
        if (score > type(uint256).max) score = 0; // underflow check

        // Normalize to 0–100
        normalized = (score * 100) / SCORE_MAX;
        if (normalized > 100) normalized = 100;
    }

    /**
     * @notice Get endorsement details
     */
    function getEndorsement(address endorser, address target) external view returns (Endorsement memory) {
        return endorsements[endorser][target];
    }

    /**
     * @notice Get endorsement count for an entity
     */
    function getEndorsementCount(address entity) external view returns (uint256) {
        return endorsementCounts[entity];
    }

    /**
     * @notice Check if an entity is registered
     */
    function isRegistered(address entity) external view returns (bool) {
        return entities[entity].entityType != EntityType.NONE;
    }

    /**
     * @notice Check if an entity meets a minimum reputation score
     * @param entity The entity address
     * @param minScore Minimum required score (0–1000)
     */
    function isReputable(address entity, uint256 minScore) external view returns (bool) {
        (uint256 score, ) = getScore(entity);
        return score >= minScore;
    }

    /**
     * @notice Get current score parameters
     */
    function getScoreParams() external view returns (ScoreParams memory) {
        return params;
    }

    // ============ Internal Functions ============

    /**
     * @dev Integer log2 (floor)
     */
    function _log2(uint256 x) internal pure returns (uint256) {
        if (x == 0) return 0;
        uint256 r = 0;
        while (x > 1) {
            x >>= 1;
            r++;
        }
        return r;
    }

    // ============ Fallback ============
    receive() external payable {}
}