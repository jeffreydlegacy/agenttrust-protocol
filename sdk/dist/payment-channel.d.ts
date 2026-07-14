/**
 * AgentTrust Protocol — Payment Channel Client
 *
 * Streaming micropayment channels for per-request agent-to-service payments.
 */
import { type Account, type Hash } from "viem";
import type { Address } from "./types.js";
export interface PaymentChannelData {
    state: number;
    payer: Address;
    payee: Address;
    token: Address;
    amountPerRequest: bigint;
    totalDeposited: bigint;
    totalSpent: bigint;
    payerWithdrawn: bigint;
    payeeWithdrawn: bigint;
    openedAt: bigint;
    closesAt: bigint;
    challengePeriod: bigint;
    closeInitiatedAt: bigint;
    lastPaymentAt: bigint;
    protocolFeeBps: bigint;
}
export declare class PaymentChannelClient {
    private publicClient;
    private walletClient;
    private address;
    private account;
    constructor(params: {
        rpcUrl: string;
        contractAddress: Address;
        account?: Account;
    });
    getChannel(channelId: bigint): Promise<PaymentChannelData>;
    getChannelCount(): Promise<bigint>;
    getChannelBalance(channelId: bigint): Promise<bigint>;
    getRequestCount(channelId: bigint): Promise<bigint>;
    openChannel(payee: Address, depositEth: string, amountPerRequestEth: string, durationSeconds: bigint, challengePeriodSeconds: bigint): Promise<Hash>;
    depositFunds(channelId: bigint, amountEth: string): Promise<Hash>;
    updatePayment(channelId: bigint, newTotalSpent: bigint, v: number, r: `0x${string}`, s: `0x${string}`): Promise<Hash>;
    requestClose(channelId: bigint): Promise<Hash>;
    challengeClose(channelId: bigint, higherSpent: bigint, v: number, r: `0x${string}`, s: `0x${string}`): Promise<Hash>;
    finalizeClose(channelId: bigint): Promise<Hash>;
    getAddress(): Address;
    private _requireWallet;
    private _getChain;
}
//# sourceMappingURL=payment-channel.d.ts.map