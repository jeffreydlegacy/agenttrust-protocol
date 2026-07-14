/**
 * AgentTrust Protocol — Agent Wallet Client
 *
 * Deploy and manage policy-governed agent wallets.
 */
import { type Account, type Hash } from "viem";
import { type Address, type WalletPolicy } from "./types.js";
export declare class AgentWalletClient {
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
    getPolicy(): Promise<WalletPolicy>;
    getBalance(token: Address): Promise<bigint>;
    getDailySpend(): Promise<{
        spentToday: bigint;
        resetAt: bigint;
    }>;
    isFrozen(): Promise<boolean>;
    /**
     * Execute a payment from the wallet (agent or owner only)
     */
    execute(to: Address, amountEth: string, data?: string): Promise<Hash>;
    /**
     * Deposit ETH into the wallet
     */
    depositEth(amountEth: string): Promise<Hash>;
    /**
     * Withdraw funds (owner only)
     */
    withdraw(token: Address, amountEth: string, to: Address): Promise<Hash>;
    /**
     * Update the spending policy (owner only)
     */
    updatePolicy(policy: WalletPolicy): Promise<Hash>;
    /**
     * Freeze the wallet immediately (owner only)
     */
    emergencyStop(): Promise<Hash>;
    /**
     * Unfreeze the wallet (owner only)
     */
    unfreeze(): Promise<Hash>;
    private _requireWallet;
    private _getChain;
    getAddress(): Address;
}
//# sourceMappingURL=wallet.d.ts.map