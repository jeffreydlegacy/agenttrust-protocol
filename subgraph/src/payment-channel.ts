import {
  ChannelOpened,
  PaymentUpdated,
  CloseRequested,
  ChannelClosed,
  FundsDeposited,
  ChannelChallenged,
} from "../generated/PaymentChannel/PaymentChannel";
import { Channel } from "../generated/schema";

const STATE_NAMES = ["NONE", "OPEN", "CLOSING", "CLOSED", "DISPUTED"];

export function handleChannelOpened(event: ChannelOpened): void {
  let channel = new Channel(event.params.channelId.toString());
  channel.channelId = event.params.channelId;
  channel.state = 1; // OPEN
  channel.stateName = "OPEN";
  channel.payer = event.params.payer.toHexString();
  channel.payee = event.params.payee.toHexString();
  channel.token = event.params.token;
  channel.amountPerRequest = event.params.amountPerRequest;
  channel.totalDeposited = event.params.deposit;
  channel.totalSpent = BigInt.zero();
  channel.requestCount = BigInt.zero();
  channel.openedAt = event.block.timestamp;
  channel.closesAt = BigInt.fromU64(event.params.closesAt);
  channel.challengePeriod = BigInt.fromU64(event.params.challengePeriod);
  channel.protocolFeeBps = BigInt.fromI32(10);
  channel.save();
}

export function handlePaymentUpdated(event: PaymentUpdated): void {
  let channel = Channel.load(event.params.channelId.toString());
  if (channel) {
    channel.totalSpent = event.params.newTotalSpent;
    channel.requestCount = event.params.requestCount;
    channel.save();
  }
}

export function handleCloseRequested(event: CloseRequested): void {
  let channel = Channel.load(event.params.channelId.toString());
  if (channel) {
    channel.state = 2; // CLOSING
    channel.stateName = "CLOSING";
    channel.save();
  }
}

export function handleChannelClosed(event: ChannelClosed): void {
  let channel = Channel.load(event.params.channelId.toString());
  if (channel) {
    channel.state = 3; // CLOSED
    channel.stateName = "CLOSED";
    channel.save();
  }
}

export function handleFundsDeposited(event: FundsDeposited): void {
  let channel = Channel.load(event.params.channelId.toString());
  if (channel) {
    channel.totalDeposited = event.params.totalDeposited;
    channel.save();
  }
}

export function handleChannelChallenged(event: ChannelChallenged): void {
  let channel = Channel.load(event.params.channelId.toString());
  if (channel) {
    channel.state = 1; // OPEN (reopened)
    channel.stateName = "OPEN";
    channel.totalSpent = event.params.newTotalSpent;
    channel.save();
  }
}