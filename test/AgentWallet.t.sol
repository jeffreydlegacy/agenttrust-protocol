// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {AgentWallet} from "../src/AgentWallet.sol";
import {IAgentWallet} from "../src/interfaces/IAgentWallet.sol";

contract AgentWalletTest is Test {
    AgentWallet internal wallet;

    address internal owner = makeAddr("owner");
    address internal agent = makeAddr("agent");
    address internal service = makeAddr("service");
    address internal attacker = makeAddr("attacker");

    function setUp() public {
        IAgentWallet.Policy memory policy = IAgentWallet.Policy({
            maxSpendPerTx: 1 ether,
            dailySpendLimit: 5 ether,
            serviceWhitelist: new address[](0),
            tokenWhitelist: new address[](0),
            expiryTimestamp: 0,
            requiresReputation: false,
            minCounterpartyScore: 0
        });

        wallet = new AgentWallet(owner, agent, policy, address(0));
        vm.deal(owner, 100 ether);
        vm.deal(agent, 100 ether);

        // Fund the wallet
        vm.startPrank(owner);
        wallet.deposit{value: 10 ether}(address(0), 0);
        vm.stopPrank();
    }

    // ============ Execute (Happy Path) ============

    function test_Execute_ETH() public {
        uint256 serviceBefore = service.balance;
        vm.startPrank(agent);
        wallet.execute(service, address(0), 0.5 ether, "");
        vm.stopPrank();

        assertEq(service.balance, serviceBefore + 0.5 ether);
    }

    function test_Execute_WithCalldata() public {
        // Deploy a simple mock contract that receives ETH + calldata
        MockReceiver receiver = new MockReceiver();
        address[] memory whitelist = new address[](1);
        whitelist[0] = address(receiver);

        // Update policy to whitelist the receiver
        IAgentWallet.Policy memory policy = wallet.getPolicy();
        policy.serviceWhitelist = whitelist;
        vm.startPrank(owner);
        wallet.updatePolicy(policy);
        vm.stopPrank();

        bytes memory data = abi.encodeWithSignature("receiveCall(uint256)", 42);
        vm.startPrank(agent);
        wallet.execute(address(receiver), address(0), 0.1 ether, data);
        vm.stopPrank();

        assertEq(receiver.lastValue(), 42);
        assertEq(receiver.receivedCount(), 1);
    }

    // ============ Policy Enforcement ============

    function test_Revert_ExceedsMaxSpend() public {
        vm.startPrank(agent);
        vm.expectRevert();
        wallet.execute(service, address(0), 2 ether, "");
        vm.stopPrank();
    }

    function test_Revert_ExceedsDailyLimit() public {
        // Daily limit is 5 ether, max per tx is 1 ether
        vm.startPrank(agent);
        for (uint256 i = 0; i < 5; i++) {
            wallet.execute(service, address(0), 1 ether, "");
        }
        // 6th tx should fail (5 ether daily limit exceeded)
        vm.expectRevert();
        wallet.execute(service, address(0), 0.1 ether, "");
        vm.stopPrank();
    }

    function test_DailySpendResets() public {
        vm.startPrank(agent);
        wallet.execute(service, address(0), 0.5 ether, "");
        wallet.execute(service, address(0), 0.5 ether, "");
        vm.stopPrank();

        // Fast forward 24 hours
        vm.warp(block.timestamp + 1 days + 1);

        vm.startPrank(agent);
        // Should succeed — daily spend reset
        wallet.execute(service, address(0), 0.5 ether, "");
        vm.stopPrank();
    }

    function test_Revert_ServiceNotWhitelisted() public {
        // Set whitelist to only allow `service` address
        address[] memory whitelist = new address[](1);
        whitelist[0] = service;

        IAgentWallet.Policy memory policy = wallet.getPolicy();
        policy.serviceWhitelist = whitelist;
        vm.startPrank(owner);
        wallet.updatePolicy(policy);
        vm.stopPrank();

        vm.startPrank(agent);
        vm.expectRevert();
        wallet.execute(attacker, address(0), 0.1 ether, "");
        vm.stopPrank();
    }

    function test_Revert_PolicyExpired() public {
        IAgentWallet.Policy memory policy = wallet.getPolicy();
        policy.expiryTimestamp = uint64(block.timestamp + 1 hours);
        vm.startPrank(owner);
        wallet.updatePolicy(policy);
        vm.stopPrank();

        // Fast forward past expiry
        vm.warp(block.timestamp + 2 hours);

        vm.startPrank(agent);
        vm.expectRevert(AgentWallet.PolicyExpired.selector);
        wallet.execute(service, address(0), 0.1 ether, "");
        vm.stopPrank();
    }

    // ============ Access Control ============

    function test_Revert_UnauthorizedExecution() public {
        vm.startPrank(attacker);
        vm.expectRevert(AgentWallet.Unauthorized.selector);
        wallet.execute(service, address(0), 0.1 ether, "");
        vm.stopPrank();
    }

    function test_OwnerCanExecute() public {
        uint256 serviceBefore = service.balance;
        vm.startPrank(owner);
        wallet.execute(service, address(0), 0.1 ether, "");
        vm.stopPrank();

        assertEq(service.balance, serviceBefore + 0.1 ether);
    }

    function test_Revert_UnauthorizedPolicyUpdate() public {
        IAgentWallet.Policy memory pol = wallet.getPolicy();
        vm.startPrank(attacker);
        vm.expectRevert(AgentWallet.Unauthorized.selector);
        wallet.updatePolicy(pol);
        vm.stopPrank();
    }

    // ============ Emergency Controls ============

    function test_EmergencyStop() public {
        vm.startPrank(owner);
        wallet.emergencyStop();
        vm.stopPrank();

        vm.startPrank(agent);
        vm.expectRevert(AgentWallet.WalletFrozen.selector);
        wallet.execute(service, address(0), 0.1 ether, "");
        vm.stopPrank();
    }

    function test_Unfreeze() public {
        vm.startPrank(owner);
        wallet.emergencyStop();
        wallet.unfreeze();
        vm.stopPrank();

        // Should work again
        uint256 serviceBefore = service.balance;
        vm.startPrank(agent);
        wallet.execute(service, address(0), 0.1 ether, "");
        vm.stopPrank();

        assertEq(service.balance, serviceBefore + 0.1 ether);
    }

    // ============ Withdrawal ============

    function test_OwnerWithdraw() public {
        uint256 ownerBefore = owner.balance;
        vm.startPrank(owner);
        wallet.withdraw(address(0), 5 ether, owner);
        vm.stopPrank();

        assertEq(owner.balance, ownerBefore + 5 ether);
    }

    function test_Revert_AgentCannotWithdraw() public {
        vm.startPrank(agent);
        vm.expectRevert(AgentWallet.Unauthorized.selector);
        wallet.withdraw(address(0), 1 ether, agent);
        vm.stopPrank();
    }

    // ============ Views ============

    function test_GetBalance() public {
        assertEq(wallet.getBalance(address(0)), 10 ether);
    }

    function test_GetDailySpend() public {
        vm.startPrank(agent);
        wallet.execute(service, address(0), 0.5 ether, "");
        vm.stopPrank();

        (uint256 spent, ) = wallet.getDailySpend();
        assertEq(spent, 0.5 ether);
    }
}

// ============ Mock Contract ============

contract MockReceiver {
    uint256 public lastValue;
    uint256 public receivedCount;

    receive() external payable {}

    function receiveCall(uint256 value) external payable {
        lastValue = value;
        receivedCount++;
    }
}