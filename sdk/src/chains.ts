/**
 * AgentTrust Protocol — Chain configurations
 */

export const CHAINS = {
  baseSepolia: {
    id: 84_532,
    name: "Base Sepolia",
    rpcUrl: "https://sepolia.base.org",
    blockExplorer: "https://sepolia.basescan.org",
  },
  base: {
    id: 8_453,
    name: "Base",
    rpcUrl: "https://mainnet.base.org",
    blockExplorer: "https://basescan.org",
  },
  anvil: {
    id: 31_337,
    name: "Anvil (Local)",
    rpcUrl: "http://127.0.0.1:8545",
    blockExplorer: "",
  },
} as const;

export type ChainId = keyof typeof CHAINS;
export type ChainConfig = (typeof CHAINS)[ChainId];

/**
 * Known contract addresses per chain.
 * Updated after deployment.
 */
export const CONTRACT_ADDRESSES: Record<
  number,
  { reputationRegistry: `0x${string}` | null; escrowSettlement: `0x${string}` | null; paymentChannel: `0x${string}` | null }
> = {
  // Anvil (local) — from test deployment
  31_337: {
    reputationRegistry: "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0",
    escrowSettlement: "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9",
    paymentChannel: "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9",
  },
  // Base Sepolia — will be set after deployment
  84_532: {
    reputationRegistry: null,
    escrowSettlement: null,
    paymentChannel: null,
  },
  // Base mainnet
  8_453: {
    reputationRegistry: null,
    escrowSettlement: null,
    paymentChannel: null,
  },
};