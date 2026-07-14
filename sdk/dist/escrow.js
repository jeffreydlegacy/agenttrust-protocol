/**
 * AgentTrust Protocol — Escrow Settlement Client
 *
 * Open, deliver, confirm, refund, and dispute escrows.
 */
import { createWalletClient, createPublicClient, http, getAddress, parseEther, } from "viem";
import { baseSepolia, base } from "viem/chains";
import escrowAbi from "./abis/EscrowSettlement.json" with { type: "json" };
const ABI = escrowAbi;
export class EscrowSettlement {
    publicClient;
    walletClient;
    address;
    account;
    constructor(params) {
        this.address = params.contractAddress;
        this.account = params.account ?? null;
        this.publicClient = createPublicClient({
            chain: this._getChain(params.rpcUrl),
            transport: http(params.rpcUrl),
        });
        this.walletClient =
            params.walletClient ??
                (params.account
                    ? createWalletClient({
                        chain: this._getChain(params.rpcUrl),
                        transport: http(params.rpcUrl),
                        account: params.account,
                    })
                    : null);
    }
    // ============ Read Functions ============
    /**
     * Get escrow details by ID
     */
    async getEscrow(escrowId) {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "getEscrow",
            args: [escrowId],
        });
        const [state, payer, payee, token, amount, protocolFee, serviceHash, resultHash, createdAt, deadline, gracePeriod, disputeId,] = result;
        return {
            state: Number(state),
            payer: payer,
            payee: payee,
            token: token,
            amount: amount,
            protocolFee: protocolFee,
            serviceHash: resultHash, // note: serviceHash is result[6], resultHash is result[7]
            resultHash: resultHash,
            createdAt: createdAt,
            deadline: deadline,
            gracePeriod: gracePeriod,
            disputeId: disputeId,
        };
    }
    /**
     * Get total escrow count
     */
    async getEscrowCount() {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "getEscrowCount",
        });
        return result;
    }
    /**
     * Get protocol fee in basis points
     */
    async getProtocolFeeBps() {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "protocolFeeBps",
        });
        return result;
    }
    // ============ Write Functions ============
    /**
     * Open a new escrow — locks funds until delivery or refund
     * @param payee Service provider address
     * @param amountEth Amount in ETH (for ETH escrows)
     * @param deadlineSeconds Delivery deadline in seconds from now
     * @param gracePeriodSeconds Grace period after delivery for confirmation
     * @param serviceHash Hash of the service agreement
     */
    async openEscrow(payee, amountEth, deadlineSeconds, gracePeriodSeconds, serviceHash) {
        this._requireWallet();
        const deadline = BigInt(Math.floor(Date.now() / 1000)) + deadlineSeconds;
        const hash = await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "openEscrow",
            args: [
                getAddress(payee),
                "0x0000000000000000000000000000000000000000", // ETH
                parseEther(amountEth),
                deadline,
                gracePeriodSeconds,
                serviceHash,
            ],
            value: parseEther(amountEth),
            account: this.account,
            chain: this.walletClient.chain,
        });
        // Wait for receipt to get the escrow ID from events
        const receipt = await this.publicClient.waitForTransactionReceipt({ hash });
        const escrowId = await this.getEscrowCount();
        return { hash, escrowId };
    }
    /**
     * Provider submits proof of service delivery
     */
    async deliverService(escrowId, resultHash) {
        this._requireWallet();
        return await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "deliverService",
            args: [escrowId, resultHash],
            account: this.account,
            chain: this.walletClient.chain,
        });
    }
    /**
     * Agent confirms delivery — releases funds to provider
     */
    async confirmDelivery(escrowId) {
        this._requireWallet();
        return await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "confirmDelivery",
            args: [escrowId],
            account: this.account,
            chain: this.walletClient.chain,
        });
    }
    /**
     * Agent claims refund if provider didn't deliver by deadline
     */
    async claimRefund(escrowId) {
        this._requireWallet();
        return await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "claimRefund",
            args: [escrowId],
            account: this.account,
            chain: this.walletClient.chain,
        });
    }
    /**
     * Auto-claim funds after grace period (anyone can call)
     */
    async autoClaim(escrowId) {
        this._requireWallet();
        return await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "autoClaim",
            args: [escrowId],
            account: this.account,
            chain: this.walletClient.chain,
        });
    }
    /**
     * Open a dispute
     */
    async openDispute(escrowId, evidenceHash) {
        this._requireWallet();
        return await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "openDispute",
            args: [escrowId, evidenceHash],
            account: this.account,
            chain: this.walletClient.chain,
        });
    }
    // ============ Private ============
    _requireWallet() {
        if (!this.walletClient || !this.account) {
            throw new Error("Wallet client required for write operations.");
        }
    }
    _getChain(rpcUrl) {
        if (rpcUrl.includes("sepolia"))
            return baseSepolia;
        if (rpcUrl.includes("127.0.0.1") || rpcUrl.includes("localhost")) {
            return {
                id: 31_337,
                name: "Anvil",
                rpcUrls: { default: { http: [rpcUrl] } },
                nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
            };
        }
        return base;
    }
    getAddress() {
        return this.address;
    }
}
//# sourceMappingURL=escrow.js.map