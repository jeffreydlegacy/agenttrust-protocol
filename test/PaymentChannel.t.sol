// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {PaymentChannel} from "../src/PaymentChannel.sol";
import {IPaymentChannel} from "../src/interfaces/IPaymentChannel.sol";

contract PaymentChannelTest is Test {
    PaymentChannel internal channel;

    address internal owner = address(this);
    address internal feeCollector = makeAddr("feeCollector");
    address internal random = makeAddr("random");

    // Derive payer/payee addresses from keys so signatures match
    uint256 internal payerKey = 0xA1;
    uint256 internal payeeKey = 0xB1;
    address internal payer = vm.addr(payerKey);
    address internal payee = vm.addr(payeeKey);

    uint64 internal constant CHALLENGE_PERIOD = 2 hours;

    function setUp() public {
        channel = new PaymentChannel(feeCollector);
        vm.deal(payer, 100 ether);
        vm.deal(payee, 100 ether);
    }

    // ============ Open Channel ============

    function test_OpenChannel_ETH() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        IPaymentChannel.Channel memory ch = channel.getChannel(channelId);
        assertEq(uint256(ch.state), uint256(IPaymentChannel.ChannelState.OPEN));
        assertEq(ch.payer, payer);
        assertEq(ch.payee, payee);
        assertEq(ch.totalDeposited, 1 ether);
        assertEq(ch.amountPerRequest, 0.001 ether);
        assertEq(ch.totalSpent, 0);
        assertEq(ch.protocolFeeBps, 10); // 0.1%
    }

    function test_Revert_OpenChannel_ZeroPayee() public {
        vm.startPrank(payer);
        vm.expectRevert(PaymentChannel.ZeroAddress.selector);
        channel.openChannel{value: 1 ether}(address(0), address(0), 1 ether, 0.001 ether, 0, CHALLENGE_PERIOD);
        vm.stopPrank();
    }

    function test_Revert_OpenChannel_ZeroDeposit() public {
        vm.startPrank(payer);
        vm.expectRevert(PaymentChannel.InvalidAmount.selector);
        channel.openChannel(payee, address(0), 0, 0.001 ether, 0, CHALLENGE_PERIOD);
        vm.stopPrank();
    }

    function test_Revert_OpenChannel_ChallengePeriodTooShort() public {
        vm.startPrank(payer);
        vm.expectRevert(PaymentChannel.InvalidDuration.selector);
        channel.openChannel{value: 1 ether}(payee, address(0), 1 ether, 0.001 ether, 0, 30 minutes);
        vm.stopPrank();
    }

    function test_OpenChannel_WithAutoClose() public {
        vm.startPrank(payer);
        uint256 channelId = channel.openChannel{value: 1 ether}(
            payee, address(0), 1 ether, 0.001 ether, 7 days, CHALLENGE_PERIOD
        );
        vm.stopPrank();

        IPaymentChannel.Channel memory ch = channel.getChannel(channelId);
        assertEq(ch.closesAt, ch.openedAt + 7 days);
    }

    // ============ Deposit More Funds ============

    function test_DepositFunds() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        vm.startPrank(payer);
        channel.depositFunds{value: 0.5 ether}(channelId);
        vm.stopPrank();

        IPaymentChannel.Channel memory ch = channel.getChannel(channelId);
        assertEq(ch.totalDeposited, 1.5 ether);
    }

    function test_Revert_DepositFunds_Unauthorized() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        vm.startPrank(random);
        vm.expectRevert();
        channel.depositFunds{value: 0.5 ether}(channelId);
        vm.stopPrank();
    }

    // ============ Update Payment ============

    function test_UpdatePayment_ValidSignature() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        // Payer signs: channelId=1, totalSpent=0.005 ether (5 requests)
        uint256 newSpent = 0.005 ether;
        (uint8 v, bytes32 r, bytes32 s) = _signPayment(payerKey, channelId, newSpent);

        // Payee submits the signed state
        vm.startPrank(payee);
        channel.updatePayment(channelId, newSpent, v, r, s);
        vm.stopPrank();

        IPaymentChannel.Channel memory ch = channel.getChannel(channelId);
        assertEq(ch.totalSpent, newSpent);
    }

    function test_UpdatePayment_MultipleUpdates() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        // Update to 0.003 ether
        (uint8 v1, bytes32 r1, bytes32 s1) = _signPayment(payerKey, channelId, 0.003 ether);
        vm.prank(payee);
        channel.updatePayment(channelId, 0.003 ether, v1, r1, s1);

        // Update to 0.007 ether
        (uint8 v2, bytes32 r2, bytes32 s2) = _signPayment(payerKey, channelId, 0.007 ether);
        vm.prank(payee);
        channel.updatePayment(channelId, 0.007 ether, v2, r2, s2);

        IPaymentChannel.Channel memory ch = channel.getChannel(channelId);
        assertEq(ch.totalSpent, 0.007 ether);
    }

    function test_Revert_UpdatePayment_InvalidSignature() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        // Sign with payee's key (wrong signer)
        (uint8 v, bytes32 r, bytes32 s) = _signPayment(payeeKey, channelId, 0.005 ether);

        vm.startPrank(payee);
        vm.expectRevert(PaymentChannel.InvalidSignature.selector);
        channel.updatePayment(channelId, 0.005 ether, v, r, s);
        vm.stopPrank();
    }

    function test_Revert_UpdatePayment_SpentMustIncrease() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        // First update to 0.005
        (uint8 v1, bytes32 r1, bytes32 s1) = _signPayment(payerKey, channelId, 0.005 ether);
        vm.prank(payee);
        channel.updatePayment(channelId, 0.005 ether, v1, r1, s1);

        // Try to update to lower value
        (uint8 v2, bytes32 r2, bytes32 s2) = _signPayment(payerKey, channelId, 0.003 ether);
        vm.prank(payee);
        vm.expectRevert(PaymentChannel.SpentMustIncrease.selector);
        channel.updatePayment(channelId, 0.003 ether, v2, r2, s2);
    }

    function test_Revert_UpdatePayment_ExceedsDeposit() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        // Try to spend more than deposited
        (uint8 v, bytes32 r, bytes32 s) = _signPayment(payerKey, channelId, 2 ether);
        vm.prank(payee);
        vm.expectRevert(PaymentChannel.ExceedsDeposit.selector);
        channel.updatePayment(channelId, 2 ether, v, r, s);
    }

    // ============ Close Flow ============

    function test_FullCloseFlow_PayeeGetsPaid() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        // Update to 0.05 ether (50 requests)
        (uint8 v, bytes32 r, bytes32 s) = _signPayment(payerKey, channelId, 0.05 ether);
        vm.prank(payee);
        channel.updatePayment(channelId, 0.05 ether, v, r, s);

        // Request close
        vm.prank(payer);
        channel.requestClose(channelId);

        // Fast forward past challenge
        vm.warp(block.timestamp + CHALLENGE_PERIOD + 1);

        uint256 payeeBefore = payee.balance;
        uint256 payerBefore = payer.balance;
        uint256 feeBefore = feeCollector.balance;

        // Finalize
        vm.prank(random);
        channel.finalizeClose(channelId);

        // Verify settlement
        // payee gets 0.05 - fee (0.1% = 0.00005)
        // payer gets 1 - 0.05 = 0.95
        // fee = 0.00005
        assertEq(payee.balance, payeeBefore + 0.04995 ether);
        assertEq(payer.balance, payerBefore + 0.95 ether);
        assertEq(feeCollector.balance, feeBefore + 0.00005 ether);

        IPaymentChannel.Channel memory ch = channel.getChannel(channelId);
        assertEq(uint256(ch.state), uint256(IPaymentChannel.ChannelState.CLOSED));
    }

    function test_Close_NoPayment_PayerGetsFullRefund() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        // Request close (no payment was made)
        vm.prank(payer);
        channel.requestClose(channelId);

        vm.warp(block.timestamp + CHALLENGE_PERIOD + 1);

        uint256 payerBefore = payer.balance;
        uint256 payeeBefore = payee.balance;

        vm.prank(random);
        channel.finalizeClose(channelId);

        // Payer gets full 1 ETH back, payee gets nothing
        assertEq(payer.balance, payerBefore + 1 ether);
        assertEq(payee.balance, payeeBefore);
    }

    function test_Revert_FinalizeBeforeChallengeEnds() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        vm.prank(payer);
        channel.requestClose(channelId);

        // Try to finalize immediately
        vm.prank(random);
        vm.expectRevert(PaymentChannel.ChallengePeriodNotPassed.selector);
        channel.finalizeClose(channelId);
    }

    // ============ Challenge ============

    function test_Challenge_ReopensChannel() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        // Payee has accumulated 0.05 ether of payments
        (uint8 v1, bytes32 r1, bytes32 s1) = _signPayment(payerKey, channelId, 0.05 ether);
        vm.prank(payee);
        channel.updatePayment(channelId, 0.05 ether, v1, r1, s1);

        // Payer tries to close (hoping payee doesn't challenge)
        vm.prank(payer);
        channel.requestClose(channelId);

        // But current state already has 0.05, so payer would lose nothing
        // Let's test the case where on-chain state is stale (0) and payee challenges

        // Actually in our contract, updatePayment already set totalSpent to 0.05
        // So challenge with higher value (0.08)
        (uint8 v2, bytes32 r2, bytes32 s2) = _signPayment(payerKey, channelId, 0.08 ether);
        vm.prank(payee);
        channel.challengeClose(channelId, 0.08 ether, v2, r2, s2);

        // Channel should be back to OPEN
        IPaymentChannel.Channel memory ch = channel.getChannel(channelId);
        assertEq(uint256(ch.state), uint256(IPaymentChannel.ChannelState.OPEN));
        assertEq(ch.totalSpent, 0.08 ether);
        assertEq(ch.closeInitiatedAt, 0);
    }

    function test_Revert_Challenge_LowerSpent() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        // Set state to 0.05
        (uint8 v1, bytes32 r1, bytes32 s1) = _signPayment(payerKey, channelId, 0.05 ether);
        vm.prank(payee);
        channel.updatePayment(channelId, 0.05 ether, v1, r1, s1);

        // Request close
        vm.prank(payer);
        channel.requestClose(channelId);

        // Try to challenge with lower value
        (uint8 v2, bytes32 r2, bytes32 s2) = _signPayment(payerKey, channelId, 0.03 ether);
        vm.prank(payee);
        vm.expectRevert(PaymentChannel.SpentMustIncrease.selector);
        channel.challengeClose(channelId, 0.03 ether, v2, r2, s2);
    }

    function test_Revert_Challenge_InvalidSignature() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        vm.prank(payer);
        channel.requestClose(channelId);

        // Sign with wrong key
        (uint8 v, bytes32 r, bytes32 s) = _signPayment(payeeKey, channelId, 0.05 ether);
        vm.prank(payee);
        vm.expectRevert(PaymentChannel.InvalidSignature.selector);
        channel.challengeClose(channelId, 0.05 ether, v, r, s);
    }

    // ============ Either Party Can Close ============

    function test_PayeeCanRequestClose() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        vm.prank(payee);
        channel.requestClose(channelId);

        IPaymentChannel.Channel memory ch = channel.getChannel(channelId);
        assertEq(uint256(ch.state), uint256(IPaymentChannel.ChannelState.CLOSING));
    }

    function test_Revert_RandomCannotClose() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        vm.prank(random);
        vm.expectRevert(PaymentChannel.Unauthorized.selector);
        channel.requestClose(channelId);
    }

    // ============ Update Payment Cancels Close ============

    function test_UpdatePaymentCancelsClose() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        // Set initial payment
        (uint8 v1, bytes32 r1, bytes32 s1) = _signPayment(payerKey, channelId, 0.02 ether);
        vm.prank(payee);
        channel.updatePayment(channelId, 0.02 ether, v1, r1, s1);

        // Request close
        vm.prank(payer);
        channel.requestClose(channelId);

        // Payee submits newer payment during challenge
        (uint8 v2, bytes32 r2, bytes32 s2) = _signPayment(payerKey, channelId, 0.05 ether);
        vm.prank(payee);
        channel.updatePayment(channelId, 0.05 ether, v2, r2, s2);

        // Channel should be back to OPEN
        IPaymentChannel.Channel memory ch = channel.getChannel(channelId);
        assertEq(uint256(ch.state), uint256(IPaymentChannel.ChannelState.OPEN));
        assertEq(ch.totalSpent, 0.05 ether);
    }

    // ============ View Functions ============

    function test_GetChannelBalance() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        assertEq(channel.getChannelBalance(channelId), 1 ether);

        // After spending 0.3
        (uint8 v, bytes32 r, bytes32 s) = _signPayment(payerKey, channelId, 0.3 ether);
        vm.prank(payee);
        channel.updatePayment(channelId, 0.3 ether, v, r, s);

        assertEq(channel.getChannelBalance(channelId), 0.7 ether);
    }

    function test_GetRequestCount() public {
        uint256 channelId = _openChannel(payer, payee, 1 ether, 0.001 ether);

        // 0.005 ether / 0.001 per request = 5 requests
        (uint8 v, bytes32 r, bytes32 s) = _signPayment(payerKey, channelId, 0.005 ether);
        vm.prank(payee);
        channel.updatePayment(channelId, 0.005 ether, v, r, s);

        assertEq(channel.getRequestCount(channelId), 5);
    }

    function test_GetChannelCount() public {
        assertEq(channel.getChannelCount(), 0);

        _openChannel(payer, payee, 1 ether, 0.001 ether);
        _openChannel(payer, payee, 0.5 ether, 0.0005 ether);

        assertEq(channel.getChannelCount(), 2);
    }

    // ============ Admin ============

    function test_SetProtocolFee() public {
        channel.setProtocolFee(50); // 0.5%
        assertEq(channel.protocolFeeBps(), 50);
    }

    function test_Revert_SetProtocolFee_TooHigh() public {
        vm.expectRevert("Fee too high");
        channel.setProtocolFee(1001);
    }

    function test_Revert_SetProtocolFee_Unauthorized() public {
        vm.startPrank(random);
        vm.expectRevert(PaymentChannel.Unauthorized.selector);
        channel.setProtocolFee(50);
        vm.stopPrank();
    }

    // ============ Helpers ============

    function _openChannel(
        address _payer,
        address _payee,
        uint256 deposit,
        uint256 pricePerRequest
    ) internal returns (uint256) {
        vm.startPrank(_payer);
        uint256 id = channel.openChannel{value: deposit}(
            _payee,
            address(0), // ETH
            deposit,
            pricePerRequest,
            0, // no auto-close
            CHALLENGE_PERIOD
        );
        vm.stopPrank();
        return id;
    }

    function _signPayment(
        uint256 privateKey,
        uint256 channelId,
        uint256 totalSpent
    ) internal pure returns (uint8 v, bytes32 r, bytes32 s) {
        bytes32 messageHash = keccak256(abi.encodePacked(channelId, totalSpent));
        bytes32 ethSignedHash = keccak256(abi.encodePacked(
            keccak256("\x19Ethereum Signed Message:\n32"),
            messageHash
        ));
        (v, r, s) = vm.sign(privateKey, ethSignedHash);
    }
}