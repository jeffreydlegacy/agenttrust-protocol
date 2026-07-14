/**
 * AgentTrust Protocol — Chain configurations
 */
export declare const CHAINS: {
    readonly baseSepolia: {
        readonly id: 84532;
        readonly name: "Base Sepolia";
        readonly rpcUrl: "https://sepolia.base.org";
        readonly blockExplorer: "https://sepolia.basescan.org";
    };
    readonly base: {
        readonly id: 8453;
        readonly name: "Base";
        readonly rpcUrl: "https://mainnet.base.org";
        readonly blockExplorer: "https://basescan.org";
    };
    readonly anvil: {
        readonly id: 31337;
        readonly name: "Anvil (Local)";
        readonly rpcUrl: "http://127.0.0.1:8545";
        readonly blockExplorer: "";
    };
};
export type ChainId = keyof typeof CHAINS;
export type ChainConfig = (typeof CHAINS)[ChainId];
/**
 * Known contract addresses per chain.
 * Updated after deployment.
 */
export declare const CONTRACT_ADDRESSES: Record<number, {
    reputationRegistry: `0x${string}` | null;
    escrowSettlement: `0x${string}` | null;
    paymentChannel: `0x${string}` | null;
}>;
//# sourceMappingURL=chains.d.ts.map