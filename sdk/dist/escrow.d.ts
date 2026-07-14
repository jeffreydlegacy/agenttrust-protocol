/**
 * AgentTrust Protocol — Escrow Settlement Client
 *
 * Open, deliver, confirm, refund, and dispute escrows.
 */
import { type Account, type Hash } from "viem";
import { type Address, type Escrow } from "./types.js";
export declare class EscrowSettlement {
    private publicClient;
    private walletClient;
    private address;
    private account;
    constructor(params: {
        rpcUrl: string;
        contractAddress: Address;
        account?: Account;
        walletClient?: any;
    });
    /**
     * Get escrow details by ID
     */
    getEscrow(escrowId: bigint): Promise<Escrow>;
    /**
     * Get total escrow count
     */
    getEscrowCount(): Promise<bigint>;
    /**
     * Get protocol fee in basis points
     */
    getProtocolFeeBps(): Promise<bigint>;
    /**
     * Open a new escrow — locks funds until delivery or refund
     * @param payee Service provider address
     * @param amountEth Amount in ETH (for ETH escrows)
     * @param deadlineSeconds Delivery deadline in seconds from now
     * @param gracePeriodSeconds Grace period after delivery for confirmation
     * @param serviceHash Hash of the service agreement
     */
    openEscrow(payee: Address, amountEth: string, deadlineSeconds: bigint, gracePeriodSeconds: bigint, serviceHash: Hash): Promise<{
        hash: Hash;
        escrowId: bigint;
    }>;
    /**
     * Provider submits proof of service delivery
     */
    deliverService(escrowId: bigint, resultHash: Hash): Promise<Hash>;
    /**
     * Agent confirms delivery — releases funds to provider
     */
    confirmDelivery(escrowId: bigint): Promise<Hash>;
    /**
     * Agent claims refund if provider didn't deliver by deadline
     */
    claimRefund(escrowId: bigint): Promise<Hash>;
    /**
     * Auto-claim funds after grace period (anyone can call)
     */
    autoClaim(escrowId: bigint): Promise<Hash>;
    /**
     * Open a dispute
     */
    openDispute(escrowId: bigint, evidenceHash: Hash): Promise<Hash>;
    private _requireWallet;
    private _getChain;
    getAddress(): Address;
}
//# sourceMappingURL=escrow.d.ts.map