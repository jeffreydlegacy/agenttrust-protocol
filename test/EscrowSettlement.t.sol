// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {EscrowSettlement} from "../src/EscrowSettlement.sol";
import {IEscrowSettlement} from "../src/interfaces/IEscrowSettlement.sol";

contract EscrowSettlementTest is Test {
    EscrowSettlement internal escrow;

    address internal owner = address(this);
    address internal payer = makeAddr("payer");
    address internal payee = makeAddr("payee");
    address internal feeCollector = makeAddr("feeCollector");
    address internal random = makeAddr("random");

    uint64 internal constant DEADLINE_OFFSET = 1 hours;
    uint64 internal constant GRACE_PERIOD = 30 minutes;

    function setUp() public {
        escrow = new EscrowSettlement(address(0), feeCollector);
        vm.deal(payer, 100 ether);
        vm.deal(payee, 100 ether);
    }

    // ============ Open Escrow ============

    function test_OpenEscrow_ETH() public {
        uint256 escrowId = _openEscrow(payer, payee, 1 ether);

        IEscrowSettlement.Escrow memory e = escrow.getEscrow(escrowId);
        assertEq(uint256(e.state), uint256(IEscrowSettlement.EscrowState.OPEN));
        assertEq(e.payer, payer);
        assertEq(e.payee, payee);
        assertEq(e.amount, 1 ether);
        assertEq(e.protocolFee, 0.005 ether); // 0.5% of 1 ether
        assertEq(address(escrow).balance, 1 ether);
    }

    function test_Revert_OpenEscrow_ZeroPayee() public {
        vm.startPrank(payer);
        vm.expectRevert(EscrowSettlement.ZeroAddress.selector);
        escrow.openEscrow{value: 1 ether}(
            address(0),
            address(0),
            1 ether,
            uint64(block.timestamp + DEADLINE_OFFSET),
            GRACE_PERIOD,
            bytes32(0)
        );
        vm.stopPrank();
    }

    function test_Revert_OpenEscrow_ZeroAmount() public {
        vm.startPrank(payer);
        vm.expectRevert(EscrowSettlement.InvalidAmount.selector);
        escrow.openEscrow(
            payee,
            address(0),
            0,
            uint64(block.timestamp + DEADLINE_OFFSET),
            GRACE_PERIOD,
            bytes32(0)
        );
        vm.stopPrank();
    }

    function test_Revert_OpenEscrow_InvalidDeadline() public {
        vm.startPrank(payer);
        vm.expectRevert(EscrowSettlement.InvalidDeadline.selector);
        escrow.openEscrow{value: 1 ether}(
            payee,
            address(0),
            1 ether,
            uint64(block.timestamp), // deadline in the past
            GRACE_PERIOD,
            bytes32(0)
        );
        vm.stopPrank();
    }

    // ============ Full Happy Path ============

    function test_FullFlow_Open_Deliver_Confirm() public {
        uint256 escrowId = _openEscrow(payer, payee, 1 ether);
        uint256 payeeBefore = payee.balance;
        uint256 feeCollectorBefore = feeCollector.balance;

        // Provider delivers
        vm.startPrank(payee);
        escrow.deliverService(escrowId, keccak256("result"));
        vm.stopPrank();

        // Agent confirms
        vm.startPrank(payer);
        escrow.confirmDelivery(escrowId);
        vm.stopPrank();

        // Verify state
        IEscrowSettlement.Escrow memory e = escrow.getEscrow(escrowId);
        assertEq(uint256(e.state), uint256(IEscrowSettlement.EscrowState.COMPLETED));

        // Verify funds: payee gets amount - fee, feeCollector gets fee
        assertEq(payee.balance, payeeBefore + 0.995 ether);
        assertEq(feeCollector.balance, feeCollectorBefore + 0.005 ether);
    }

    // ============ Refund (Non-Delivery) ============

    function test_Refund_NoDelivery() public {
        uint256 escrowId = _openEscrow(payer, payee, 1 ether);
        uint256 payerBefore = payer.balance;

        // Fast forward past deadline
        vm.warp(block.timestamp + DEADLINE_OFFSET + 1);

        vm.startPrank(payer);
        escrow.claimRefund(escrowId);
        vm.stopPrank();

        IEscrowSettlement.Escrow memory e = escrow.getEscrow(escrowId);
        assertEq(uint256(e.state), uint256(IEscrowSettlement.EscrowState.REFUNDED));
        assertEq(payer.balance, payerBefore + 1 ether); // Full refund, no fee
    }

    function test_Revert_RefundBeforeDeadline() public {
        uint256 escrowId = _openEscrow(payer, payee, 1 ether);

        vm.startPrank(payer);
        vm.expectRevert(EscrowSettlement.DeadlineNotPassed.selector);
        escrow.claimRefund(escrowId);
        vm.stopPrank();
    }

    // ============ Auto-Claim ============

    function test_AutoClaim_AfterGracePeriod() public {
        uint256 escrowId = _openEscrow(payer, payee, 1 ether);
        uint256 payeeBefore = payee.balance;

        // Provider delivers
        vm.startPrank(payee);
        escrow.deliverService(escrowId, keccak256("result"));
        vm.stopPrank();

        // Fast forward past deadline + grace period
        vm.warp(block.timestamp + DEADLINE_OFFSET + GRACE_PERIOD + 1);

        // Anyone can trigger auto-claim
        vm.startPrank(random);
        escrow.autoClaim(escrowId);
        vm.stopPrank();

        IEscrowSettlement.Escrow memory e = escrow.getEscrow(escrowId);
        assertEq(uint256(e.state), uint256(IEscrowSettlement.EscrowState.COMPLETED));
        assertEq(payee.balance, payeeBefore + 0.995 ether);
    }

    function test_Revert_AutoClaim_BeforeGracePeriod() public {
        uint256 escrowId = _openEscrow(payer, payee, 1 ether);

        vm.startPrank(payee);
        escrow.deliverService(escrowId, keccak256("result"));
        vm.stopPrank();

        // Not past grace period yet
        vm.startPrank(random);
        vm.expectRevert(EscrowSettlement.GracePeriodNotPassed.selector);
        escrow.autoClaim(escrowId);
        vm.stopPrank();
    }

    // ============ Access Control ============

    function test_Revert_UnauthorizedDeliver() public {
        uint256 escrowId = _openEscrow(payer, payee, 1 ether);

        vm.startPrank(random);
        vm.expectRevert(EscrowSettlement.Unauthorized.selector);
        escrow.deliverService(escrowId, keccak256("result"));
        vm.stopPrank();
    }

    function test_Revert_UnauthorizedConfirm() public {
        uint256 escrowId = _openEscrow(payer, payee, 1 ether);

        vm.startPrank(payee);
        escrow.deliverService(escrowId, keccak256("result"));
        vm.stopPrank();

        vm.startPrank(random);
        vm.expectRevert(EscrowSettlement.Unauthorized.selector);
        escrow.confirmDelivery(escrowId);
        vm.stopPrank();
    }

    // ============ Dispute ============

    function test_Dispute_AndResolve_PayerFavored() public {
        uint256 escrowId = _openEscrow(payer, payee, 1 ether);
        uint256 payerBefore = payer.balance;

        // Provider delivers
        vm.startPrank(payee);
        escrow.deliverService(escrowId, keccak256("result"));
        vm.stopPrank();

        // Payer opens dispute
        vm.startPrank(payer);
        escrow.openDispute(escrowId, keccak256("evidence"));
        vm.stopPrank();

        // Owner resolves in favor of payer
        escrow.resolveDispute(escrowId, true);

        IEscrowSettlement.Escrow memory e = escrow.getEscrow(escrowId);
        assertEq(uint256(e.state), uint256(IEscrowSettlement.EscrowState.RESOLVED));
        assertEq(payer.balance, payerBefore + 1 ether); // Refunded
    }

    function test_Dispute_AndResolve_PayeeFavored() public {
        uint256 escrowId = _openEscrow(payer, payee, 1 ether);
        uint256 payeeBefore = payee.balance;

        // Provider delivers
        vm.startPrank(payee);
        escrow.deliverService(escrowId, keccak256("result"));
        vm.stopPrank();

        // Payer opens dispute
        vm.startPrank(payer);
        escrow.openDispute(escrowId, keccak256("evidence"));
        vm.stopPrank();

        // Owner resolves in favor of payee
        escrow.resolveDispute(escrowId, false);

        IEscrowSettlement.Escrow memory e = escrow.getEscrow(escrowId);
        assertEq(uint256(e.state), uint256(IEscrowSettlement.EscrowState.RESOLVED));
        assertEq(payee.balance, payeeBefore + 0.995 ether);
    }

    // ============ Admin ============

    function test_SetProtocolFee() public {
        escrow.setProtocolFee(100); // 1%
        assertEq(escrow.protocolFeeBps(), 100);
    }

    function test_Revert_SetProtocolFee_TooHigh() public {
        vm.expectRevert("Fee too high");
        escrow.setProtocolFee(1001); // > 10%
    }

    function test_Revert_SetProtocolFee_Unauthorized() public {
        vm.startPrank(random);
        vm.expectRevert(EscrowSettlement.Unauthorized.selector);
        escrow.setProtocolFee(100);
        vm.stopPrank();
    }

    // ============ Helpers ============

    function _openEscrow(address _payer, address _payee, uint256 amount) internal returns (uint256) {
        vm.startPrank(_payer);
        uint256 id = escrow.openEscrow{value: amount}(
            _payee,
            address(0), // ETH
            amount,
            uint64(block.timestamp + DEADLINE_OFFSET),
            GRACE_PERIOD,
            keccak256("service_agreement")
        );
        vm.stopPrank();
        return id;
    }
}