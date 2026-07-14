import {
  EscrowOpened,
  ServiceDelivered,
  DeliveryConfirmed,
  RefundClaimed,
  AutoClaimed,
  DisputeOpened,
  DisputeResolved,
} from "../generated/EscrowSettlement/EscrowSettlement";
import { Escrow } from "../generated/schema";

const STATE_NAMES = ["NONE", "OPEN", "DELIVERED", "COMPLETED", "REFUNDED", "DISPUTED", "RESOLVED"];

export function handleEscrowOpened(event: EscrowOpened): void {
  let escrow = new Escrow(event.params.escrowId.toString());
  escrow.escrowId = event.params.escrowId;
  escrow.state = 1; // OPEN
  escrow.stateName = "OPEN";
  escrow.payer = event.params.payer.toHexString();
  escrow.payee = event.params.payee.toHexString();
  escrow.token = event.params.token;
  escrow.amount = event.params.amount;
  escrow.protocolFee = event.params.amount.times(BigInt.fromI32(50)).div(BigInt.fromI32(10000));
  escrow.serviceHash = Bytes.empty();
  escrow.resultHash = Bytes.empty();
  escrow.createdAt = event.block.timestamp;
  escrow.deadline = BigInt.fromU64(event.params.deadline);
  escrow.gracePeriod = BigInt.zero();
  escrow.save();
}

export function handleServiceDelivered(event: ServiceDelivered): void {
  let escrow = Escrow.load(event.params.escrowId.toString());
  if (escrow) {
    escrow.state = 2; // DELIVERED
    escrow.stateName = "DELIVERED";
    escrow.resultHash = event.params.resultHash;
    escrow.save();
  }
}

export function handleDeliveryConfirmed(event: DeliveryConfirmed): void {
  let escrow = Escrow.load(event.params.escrowId.toString());
  if (escrow) {
    escrow.state = 3; // COMPLETED
    escrow.stateName = "COMPLETED";
    escrow.save();
  }
}

export function handleRefundClaimed(event: RefundClaimed): void {
  let escrow = Escrow.load(event.params.escrowId.toString());
  if (escrow) {
    escrow.state = 4; // REFUNDED
    escrow.stateName = "REFUNDED";
    escrow.save();
  }
}

export function handleAutoClaimed(event: AutoClaimed): void {
  let escrow = Escrow.load(event.params.escrowId.toString());
  if (escrow) {
    escrow.state = 3; // COMPLETED
    escrow.stateName = "COMPLETED";
    escrow.save();
  }
}

export function handleDisputeOpened(event: DisputeOpened): void {
  let escrow = Escrow.load(event.params.escrowId.toString());
  if (escrow) {
    escrow.state = 5; // DISPUTED
    escrow.stateName = "DISPUTED";
    escrow.save();
  }
}

export function handleDisputeResolved(event: DisputeResolved): void {
  let escrow = Escrow.load(event.params.escrowId.toString());
  if (escrow) {
    escrow.state = 6; // RESOLVED
    escrow.stateName = "RESOLVED";
    escrow.save();
  }
}