/**
 * AgentTrust Protocol — Agent Wallet Client
 *
 * Deploy and manage policy-governed agent wallets.
 */
import { createWalletClient, createPublicClient, http, getAddress, parseEther, } from "viem";
import { baseSepolia, base } from "viem/chains";
import agentWalletAbi from "./abis/AgentWallet.json" with { type: "json" };
const ABI = agentWalletAbi;
export class AgentWalletClient {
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
    async getPolicy() {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "getPolicy",
        });
        const [maxSpendPerTx, dailySpendLimit, serviceWhitelist, tokenWhitelist, expiryTimestamp, requiresReputation, minCounterpartyScore] = result;
        return {
            maxSpendPerTx: maxSpendPerTx,
            dailySpendLimit: dailySpendLimit,
            serviceWhitelist: serviceWhitelist,
            tokenWhitelist: tokenWhitelist,
            expiryTimestamp: expiryTimestamp,
            requiresReputation: Boolean(requiresReputation),
            minCounterpartyScore: minCounterpartyScore,
        };
    }
    async getBalance(token) {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "getBalance",
            args: [token],
        });
        return result;
    }
    async getDailySpend() {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "getDailySpend",
        });
        const [spentToday, resetAt] = result;
        return { spentToday, resetAt };
    }
    async isFrozen() {
        const result = await this.publicClient.readContract({
            address: this.address,
            abi: ABI,
            functionName: "isFrozen",
        });
        return Boolean(result);
    }
    // ============ Write Functions ============
    /**
     * Execute a payment from the wallet (agent or owner only)
     */
    async execute(to, amountEth, data = "0x") {
        this._requireWallet();
        return await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "execute",
            args: [getAddress(to), "0x0000000000000000000000000000000000000000", parseEther(amountEth), data],
            account: this.account,
            chain: this.walletClient.chain,
        });
    }
    /**
     * Deposit ETH into the wallet
     */
    async depositEth(amountEth) {
        this._requireWallet();
        return await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "deposit",
            args: ["0x0000000000000000000000000000000000000000", parseEther(amountEth)],
            value: parseEther(amountEth),
            account: this.account,
            chain: this.walletClient.chain,
        });
    }
    /**
     * Withdraw funds (owner only)
     */
    async withdraw(token, amountEth, to) {
        this._requireWallet();
        return await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "withdraw",
            args: [token, parseEther(amountEth), getAddress(to)],
            account: this.account,
            chain: this.walletClient.chain,
        });
    }
    /**
     * Update the spending policy (owner only)
     */
    async updatePolicy(policy) {
        this._requireWallet();
        return await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "updatePolicy",
            args: [
                policy.maxSpendPerTx,
                policy.dailySpendLimit,
                policy.serviceWhitelist,
                policy.tokenWhitelist,
                policy.expiryTimestamp,
                policy.requiresReputation,
                policy.minCounterpartyScore,
            ],
            account: this.account,
            chain: this.walletClient.chain,
        });
    }
    /**
     * Freeze the wallet immediately (owner only)
     */
    async emergencyStop() {
        this._requireWallet();
        return await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "emergencyStop",
            account: this.account,
            chain: this.walletClient.chain,
        });
    }
    /**
     * Unfreeze the wallet (owner only)
     */
    async unfreeze() {
        this._requireWallet();
        return await this.walletClient.writeContract({
            address: this.address,
            abi: ABI,
            functionName: "unfreeze",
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
//# sourceMappingURL=wallet.js.map