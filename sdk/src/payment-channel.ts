/**
 * AgentTrust Protocol — Payment Channel Client
 *
 * Streaming micropayment channels for per-request agent-to-service payments.
 */

import {
  createWalletClient,
  createPublicClient,
  http,
  type Account,
  getAddress,
  parseEther,
  type Hash,
} from "viem";
import { baseSepolia, base } from "viem/chains";
import type { Chain } from "viem";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import type { Address } from "./types.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const channelAbi = JSON.parse(readFileSync(join(__dirname, "abis", "PaymentChannel.json"), "utf-8"));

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

export class PaymentChannelClient {
  private publicClient: any;
  private walletClient: any;
  private address: Address;
  private account: Account | null;

  constructor(params: {
    rpcUrl: string;
    contractAddress: Address;
    account?: Account;
  }) {
    this.address = params.contractAddress;
    this.account = params.account ?? null;

    const chain = this._getChain(params.rpcUrl);
    this.publicClient = createPublicClient({ chain, transport: http(params.rpcUrl) });
    this.walletClient = params.account
      ? createWalletClient({ chain, transport: http(params.rpcUrl), account: params.account })
      : null;
  }

  // ============ Read ============

  async getChannel(channelId: bigint): Promise<PaymentChannelData> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: channelAbi,
      functionName: "getChannel",
      args: [channelId],
    }) as any;
    const r = Array.isArray(result) ? result : result;
    return {
      state: Number(Array.isArray(r) ? r[0] : r.state),
      payer: Array.isArray(r) ? r[1] : r.payer,
      payee: Array.isArray(r) ? r[2] : r.payee,
      token: Array.isArray(r) ? r[3] : r.token,
      amountPerRequest: Array.isArray(r) ? r[4] : r.amountPerRequest,
      totalDeposited: Array.isArray(r) ? r[5] : r.totalDeposited,
      totalSpent: Array.isArray(r) ? r[6] : r.totalSpent,
      payerWithdrawn: Array.isArray(r) ? r[7] : r.payerWithdrawn,
      payeeWithdrawn: Array.isArray(r) ? r[8] : r.payeeWithdrawn,
      openedAt: Array.isArray(r) ? r[9] : r.openedAt,
      closesAt: Array.isArray(r) ? r[10] : r.closesAt,
      challengePeriod: Array.isArray(r) ? r[11] : r.challengePeriod,
      closeInitiatedAt: Array.isArray(r) ? r[12] : r.closeInitiatedAt,
      lastPaymentAt: Array.isArray(r) ? r[13] : r.lastPaymentAt,
      protocolFeeBps: Array.isArray(r) ? r[14] : r.protocolFeeBps,
    };
  }

  async getChannelCount(): Promise<bigint> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: channelAbi,
      functionName: "getChannelCount",
    });
    return result as bigint;
  }

  async getChannelBalance(channelId: bigint): Promise<bigint> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: channelAbi,
      functionName: "getChannelBalance",
      args: [channelId],
    });
    return result as bigint;
  }

  async getRequestCount(channelId: bigint): Promise<bigint> {
    const result = await this.publicClient.readContract({
      address: this.address,
      abi: channelAbi,
      functionName: "getRequestCount",
      args: [channelId],
    });
    return result as bigint;
  }

  // ============ Write ============

  async openChannel(
    payee: Address,
    depositEth: string,
    amountPerRequestEth: string,
    durationSeconds: bigint,
    challengePeriodSeconds: bigint,
  ): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient.writeContract({
      address: this.address,
      abi: channelAbi,
      functionName: "openChannel",
      args: [
        getAddress(payee),
        "0x0000000000000000000000000000000000000000",
        parseEther(depositEth),
        parseEther(amountPerRequestEth),
        durationSeconds,
        challengePeriodSeconds,
      ],
      value: parseEther(depositEth),
      account: this.account!,
      chain: this.walletClient.chain,
    });
  }

  async depositFunds(channelId: bigint, amountEth: string): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient.writeContract({
      address: this.address,
      abi: channelAbi,
      functionName: "depositFunds",
      args: [channelId],
      value: parseEther(amountEth),
      account: this.account!,
      chain: this.walletClient.chain,
    });
  }

  async updatePayment(
    channelId: bigint,
    newTotalSpent: bigint,
    v: number,
    r: `0x${string}`,
    s: `0x${string}`,
  ): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient.writeContract({
      address: this.address,
      abi: channelAbi,
      functionName: "updatePayment",
      args: [channelId, newTotalSpent, v, r, s],
      account: this.account!,
      chain: this.walletClient.chain,
    });
  }

  async requestClose(channelId: bigint): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient.writeContract({
      address: this.address,
      abi: channelAbi,
      functionName: "requestClose",
      args: [channelId],
      account: this.account!,
      chain: this.walletClient.chain,
    });
  }

  async challengeClose(
    channelId: bigint,
    higherSpent: bigint,
    v: number,
    r: `0x${string}`,
    s: `0x${string}`,
  ): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient.writeContract({
      address: this.address,
      abi: channelAbi,
      functionName: "challengeClose",
      args: [channelId, higherSpent, v, r, s],
      account: this.account!,
      chain: this.walletClient.chain,
    });
  }

  async finalizeClose(channelId: bigint): Promise<Hash> {
    this._requireWallet();
    return await this.walletClient.writeContract({
      address: this.address,
      abi: channelAbi,
      functionName: "finalizeClose",
      args: [channelId],
      account: this.account!,
      chain: this.walletClient.chain,
    });
  }

  getAddress(): Address { return this.address; }

  // ============ Private ============

  private _requireWallet(): void {
    if (!this.walletClient || !this.account) {
      throw new Error("Wallet client required for write operations.");
    }
  }

  private _getChain(rpcUrl: string): Chain {
    if (rpcUrl.includes("sepolia")) return baseSepolia;
    if (rpcUrl.includes("127.0.0.1") || rpcUrl.includes("localhost")) {
      return { id: 31_337, name: "Anvil", rpcUrls: { default: { http: [rpcUrl] } }, nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 } } as Chain;
    }
    return base;
  }
}