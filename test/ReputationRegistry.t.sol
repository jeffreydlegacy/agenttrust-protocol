// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ReputationRegistry} from "../src/ReputationRegistry.sol";
import {IReputationRegistry} from "../src/interfaces/IReputationRegistry.sol";

contract ReputationRegistryTest is Test {
    ReputationRegistry internal registry;

    address internal owner = address(this);
    address internal alice = makeAddr("alice");
    address internal bob = makeAddr("bob");
    address internal carol = makeAddr("carol");

    function setUp() public {
        registry = new ReputationRegistry();
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
        vm.deal(carol, 100 ether);
    }

    // ============ Registration ============

    function test_Register_AsAgent() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));

        IReputationRegistry.Entity memory entity = registry.getEntity(alice);
        assertEq(uint256(entity.entityType), uint256(IReputationRegistry.EntityType.AGENT));
        assertEq(entity.stake, 0.01 ether);
        assertEq(entity.totalTransactions, 0);
        assertEq(entity.successfulTxs, 0);
        assertEq(entity.slashCount, 0);
        assertFalse(entity.isFrozen);
        vm.stopPrank();
    }

    function test_Register_AsOperator() public {
        vm.startPrank(bob);
        registry.register{value: 0.05 ether}(IReputationRegistry.EntityType.OPERATOR, bytes32(uint256(1)));
        vm.stopPrank();

        assertTrue(registry.isRegistered(bob));
    }

    function test_Register_AsService() public {
        vm.startPrank(carol);
        registry.register{value: 0.02 ether}(IReputationRegistry.EntityType.SERVICE, bytes32(uint256(2)));
        vm.stopPrank();

        assertTrue(registry.isRegistered(carol));
    }

    function test_Revert_InsufficientStake() public {
        vm.startPrank(alice);
        vm.expectRevert(ReputationRegistry.InsufficientStake.selector);
        registry.register{value: 0.005 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();
    }

    function test_Revert_AlreadyRegistered() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.expectRevert(ReputationRegistry.AlreadyRegistered.selector);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.OPERATOR, bytes32(0));
        vm.stopPrank();
    }

    function test_Revert_InvalidEntityType() public {
        vm.startPrank(alice);
        vm.expectRevert(ReputationRegistry.InvalidEntityType.selector);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.NONE, bytes32(0));
        vm.stopPrank();
    }

    // ============ Score Computation ============

    function test_Score_NewEntity() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        (uint256 score, uint256 normalized) = registry.getScore(alice);
        // Base (100) + stake (0, since 0.01 ETH < 1 ETH → log2(0) = 0)
        // + successRate (500/1000 * 200 = 100) + endorsements (0) + longevity (0) - slashes (0)
        // = 200
        assertEq(score, 200);
        assertEq(normalized, 20); // 200/1000 * 100 = 20
    }

    function test_Score_WithHighStake() public {
        vm.startPrank(alice);
        registry.register{value: 10 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        (uint256 score, ) = registry.getScore(alice);
        // Base (100) + stake (10 * floor(log2(10)) = 10 * 3 = 30)
        // + successRate (100) + 0 + 0 - 0 = 230
        assertEq(score, 230);
    }

    function test_Score_WithSuccessfulTransactions() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));

        // Record 10 transactions: 9 success, 1 fail
        for (uint256 i = 0; i < 9; i++) {
            registry.recordTransaction(alice, true);
        }
        registry.recordTransaction(alice, false);
        vm.stopPrank();

        (uint256 score, ) = registry.getScore(alice);
        // Base (100) + stake (0) + successRate (900/1000 * 200 = 180) + 0 + 0 - 0 = 280
        assertEq(score, 280);
    }

    function test_Score_WithEndorsements() public {
        // Register alice and bob
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        vm.startPrank(bob);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.OPERATOR, bytes32(0));
        // Bob endorses Alice
        registry.endorse{value: 0.05 ether}(alice);
        vm.stopPrank();

        (uint256 score, ) = registry.getScore(alice);
        // Base (100) + stake (0) + successRate (100) + endorsement (15) + 0 - 0 = 215
        assertEq(score, 215);
    }

    function test_Score_WithSlash() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        // Slash alice (owner only)
        registry.slash(alice, keccak256("bad behavior"));

        (uint256 score, ) = registry.getScore(alice);
        // Base (100) + stake (0) + successRate (100) + 0 + 0 - slash (75) = 125
        assertEq(score, 125);
    }

    function test_Score_AfterLongevity() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        // Fast forward 100 days
        vm.warp(block.timestamp + 100 days);

        (uint256 score, ) = registry.getScore(alice);
        // Base (100) + stake (0) + successRate (100) + 0 + longevity (min(100*0.5, 50) = 50) - 0 = 250
        assertEq(score, 250);
    }

    function test_Score_LongevityCapped() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        // Fast forward 200 days (longevity = 200 * 0.5 = 100, but cap is 50)
        vm.warp(block.timestamp + 200 days);

        (uint256 score, ) = registry.getScore(alice);
        // Base (100) + stake (0) + successRate (100) + 0 + longevity (50 cap) - 0 = 250
        assertEq(score, 250);
    }

    // ============ Endorsements ============

    function test_Endorse_Success() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        vm.startPrank(bob);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.OPERATOR, bytes32(0));
        registry.endorse{value: 0.05 ether}(alice);
        vm.stopPrank();

        assertEq(registry.getEndorsementCount(alice), 1);

        IReputationRegistry.Endorsement memory endorsement = registry.getEndorsement(bob, alice);
        assertTrue(endorsement.exists);
        assertEq(endorsement.stakeLocked, 0.05 ether);
    }

    function test_Revert_EndorseSelf() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.expectRevert(ReputationRegistry.CannotEndorseSelf.selector);
        registry.endorse{value: 0.05 ether}(alice);
        vm.stopPrank();
    }

    function test_Revert_EndorseInsufficientStake() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        vm.startPrank(bob);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.OPERATOR, bytes32(0));
        vm.expectRevert(ReputationRegistry.InsufficientStake.selector);
        registry.endorse{value: 0.01 ether}(alice);
        vm.stopPrank();
    }

    function test_Revert_EndorseAlreadyEndorsed() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        vm.startPrank(bob);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.OPERATOR, bytes32(0));
        registry.endorse{value: 0.05 ether}(alice);
        vm.expectRevert(ReputationRegistry.AlreadyEndorsed.selector);
        registry.endorse{value: 0.05 ether}(alice);
        vm.stopPrank();
    }

    function test_RevokeEndorsement_AfterLockPeriod() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        vm.startPrank(bob);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.OPERATOR, bytes32(0));
        registry.endorse{value: 0.05 ether}(alice);
        vm.stopPrank();

        // Fast forward past lock period
        vm.warp(block.timestamp + 8 days);

        uint256 bobBalanceBefore = bob.balance;
        vm.startPrank(bob);
        registry.revokeEndorsement(alice);
        vm.stopPrank();

        assertEq(bob.balance, bobBalanceBefore + 0.05 ether);
        assertEq(registry.getEndorsementCount(alice), 0);
    }

    function test_Revert_RevokeBeforeLockPeriod() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        vm.startPrank(bob);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.OPERATOR, bytes32(0));
        registry.endorse{value: 0.05 ether}(alice);
        vm.stopPrank();

        // Try to revoke immediately (before lock period)
        vm.startPrank(bob);
        vm.expectRevert(ReputationRegistry.StakeLocked.selector);
        registry.revokeEndorsement(alice);
        vm.stopPrank();
    }

    // ============ Governance ============

    function test_FreezeAndUnfreeze() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        registry.freezeEntity(alice);
        IReputationRegistry.Entity memory entity = registry.getEntity(alice);
        assertTrue(entity.isFrozen);

        registry.unfreezeEntity(alice);
        entity = registry.getEntity(alice);
        assertFalse(entity.isFrozen);
    }

    function test_Revert_FreezeUnauthorized() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        vm.startPrank(bob);
        vm.expectRevert(ReputationRegistry.Unauthorized.selector);
        registry.freezeEntity(alice);
        vm.stopPrank();
    }

    function test_UpdateMetadata() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(uint256(1)));
        registry.updateMetadata(bytes32(uint256(2)));
        vm.stopPrank();

        IReputationRegistry.Entity memory entity = registry.getEntity(alice);
        assertEq(entity.metadataHash, bytes32(uint256(2)));
    }

    function test_UpdateScoreParams() public {
        IReputationRegistry.ScoreParams memory newParams = IReputationRegistry.ScoreParams({
            baseScore: 200,
            stakeWeight: 20,
            successWeight: 300,
            endorsementWeight: 25,
            slashPenalty: 100,
            longevityMaxBonus: 75,
            longevityDailyRate: 1 ether
        });
        registry.updateScoreParams(newParams);

        IReputationRegistry.ScoreParams memory params = registry.getScoreParams();
        assertEq(params.baseScore, 200);
        assertEq(params.stakeWeight, 20);
        assertEq(params.successWeight, 300);
    }

    // ============ IsReputable ============

    function test_IsReputable() public {
        vm.startPrank(alice);
        registry.register{value: 10 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        // Score should be 230 (100 base + 30 stake + 100 successRate)
        assertTrue(registry.isReputable(alice, 200));
        assertFalse(registry.isReputable(alice, 300));
    }

    function test_NotReputable_Unregistered() public {
        assertFalse(registry.isReputable(alice, 100));
    }

    // ============ Stake Management ============

    function test_IncreaseStake() public {
        vm.startPrank(alice);
        registry.register{value: 0.01 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        registry.increaseStake{value: 1 ether}();
        vm.stopPrank();

        IReputationRegistry.Entity memory entity = registry.getEntity(alice);
        assertEq(entity.stake, 1.01 ether);
    }

    function test_WithdrawStake() public {
        vm.startPrank(alice);
        registry.register{value: 1 ether}(IReputationRegistry.EntityType.AGENT, bytes32(0));
        vm.stopPrank();

        uint256 balanceBefore = alice.balance;
        vm.startPrank(alice);
        registry.withdrawStake(0.5 ether);
        vm.stopPrank();

        assertEq(alice.balance, balanceBefore + 0.5 ether);
        IReputationRegistry.Entity memory entity = registry.getEntity(alice);
        assertEq(entity.stake, 0.5 ether);
    }
}