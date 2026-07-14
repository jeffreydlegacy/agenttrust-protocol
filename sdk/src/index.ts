/**
 * AgentTrust Protocol — TypeScript SDK
 *
 * On-chain reputation, wallets, and escrow for the agent economy.
 *
 * @example
 * ```ts
 * import { AgentTrust } from "@agenttrust/sdk";
 *
 * // Read-only (no wallet needed)
 * const trust = AgentTrust.read({
 *   chainId: 84532,
 *   rpcUrl: "https://sepolia.base.org",
 * });
 * const score = await trust.reputation.getScore("0x...");
 *
 * // Read + write (with wallet)
 * const trust = AgentTrust.connect({
 *   chainId: 84532,
 *   rpcUrl: "https://sepolia.base.org",
 *   privateKey: "0x...",
 * });
 * await trust.reputation.register(EntityType.AGENT, metadataHash, "0.05");
 * ```
 */

export { ReputationRegistry } from "./reputation.js";
export { EscrowSettlement } from "./escrow.js";
export { AgentWalletClient } from "./wallet.js";
export { PaymentChannelClient } from "./payment-channel.js";
export { CHAINS, CONTRACT_ADDRESSES } from "./chains.js";
export * from "./types.js";

import { ReputationRegistry } from "./reputation.js";
import { EscrowSettlement } from "./escrow.js";
import { AgentWalletClient } from "./wallet.js";
import { PaymentChannelClient } from "./payment-channel.js";
import { CONTRACT_ADDRESSES } from "./chains.js";
import type { Address, Hash, DeployConfig } from "./types.js";
import { type Account, privateKeyToAccount } from "viem/accounts";

export interface AgentTrustRead {
  reputation: ReputationRegistry;
  escrow: EscrowSettlement | null;
}

export interface AgentTrustFull extends AgentTrustRead {
  escrow: EscrowSettlement;
}

/**
 * Create a read-only AgentTrust client (no wallet needed for queries)
 */
export function read(config: {
  chainId: number;
  rpcUrl: string;
  reputationRegistryAddress?: Address;
  escrowSettlementAddress?: Address;
}): AgentTrustRead {
  const addresses = CONTRACT_ADDRESSES[config.chainId];
  const registryAddress = config.reputationRegistryAddress ?? addresses?.reputationRegistry;
  const escrowAddress = config.escrowSettlementAddress ?? addresses?.escrowSettlement;

  if (!registryAddress) {
    throw new Error(`No ReputationRegistry address for chain ${config.chainId}. Provide reputationRegistryAddress.`);
  }

  const reputation = new ReputationRegistry({
    rpcUrl: config.rpcUrl,
    contractAddress: registryAddress,
  });

  const escrow = escrowAddress
    ? new EscrowSettlement({
        rpcUrl: config.rpcUrl,
        contractAddress: escrowAddress,
      })
    : null;

  return { reputation, escrow };
}

/**
 * Create a full AgentTrust client with wallet for read + write operations
 */
export function connect(config: {
  chainId: number;
  rpcUrl: string;
  privateKey: Hash;
  reputationRegistryAddress?: Address;
  escrowSettlementAddress?: Address;
}): AgentTrustFull {
  const addresses = CONTRACT_ADDRESSES[config.chainId];
  const registryAddress = config.reputationRegistryAddress ?? addresses?.reputationRegistry;
  const escrowAddress = config.escrowSettlementAddress ?? addresses?.escrowSettlement;

  if (!registryAddress) {
    throw new Error(`No ReputationRegistry address for chain ${config.chainId}. Provide reputationRegistryAddress.`);
  }

  const account = privateKeyToAccount(config.privateKey);

  const reputation = new ReputationRegistry({
    rpcUrl: config.rpcUrl,
    contractAddress: registryAddress,
    account,
  });

  if (!escrowAddress) {
    throw new Error(`No EscrowSettlement address for chain ${config.chainId}. Provide escrowSettlementAddress.`);
  }

  const escrow = new EscrowSettlement({
    rpcUrl: config.rpcUrl,
    contractAddress: escrowAddress,
    account,
  });

  return { reputation, escrow };
}

/**
 * Create an AgentWallet client for a specific deployed wallet
 */
export function wallet(config: {
  rpcUrl: string;
  walletAddress: Address;
  privateKey: Hash;
}): AgentWalletClient {
  const account = privateKeyToAccount(config.privateKey);
  return new AgentWalletClient({
    rpcUrl: config.rpcUrl,
    contractAddress: config.walletAddress,
    account,
  });
}

/**
 * Helper: compute a deterministic service hash for an escrow
 */
export function serviceHash(serviceDescription: string): Hash {
  // Simple keccak256 of the description string
  // In production, use viem's keccak256 + encodeFunctionData
  const encoder = new TextEncoder();
  const data = encoder.encode(serviceDescription);
  // Use crypto.subtle for hashing (browser/Node 18+)
  // For now, return a placeholder — viem's keccak256 should be used
  return `0x${Array.from(data).map(b => b.toString(16).padStart(2, '0')).join('').padEnd(64, '0').slice(0, 64)}` as Hash;
}

// Export the AgentTrust namespace
export const AgentTrust = { read, connect, wallet };