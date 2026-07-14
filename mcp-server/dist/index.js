/**
 * AgentTrust MCP Server
 *
 * Exposes AgentTrust Protocol functions as MCP tools so any MCP-compatible
 * AI agent (Claude, Cursor, etc.) can:
 *   - Query on-chain reputation scores
 *   - Register entities (agents, operators, services)
 *   - Open and settle escrows
 *   - Manage agent wallets
 *
 * Configuration via environment variables:
 *   AGENTTRUST_RPC_URL     - RPC endpoint (default: http://127.0.0.1:8545)
 *   AGENTTRUST_CHAIN_ID    - Chain ID (default: 31337)
 *   AGENTTRUST_REGISTRY    - ReputationRegistry contract address
 *   AGENTTRUST_ESCROW      - EscrowSettlement contract address
 *   AGENTTRUST_PRIVATE_KEY - Private key for write operations (optional)
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema, } from "@modelcontextprotocol/sdk/types.js";
import { createPublicClient, createWalletClient, http, parseEther, keccak256, toBytes } from "viem";
import { baseSepolia, base } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import registryAbi from "./abis/ReputationRegistry.json" with { type: "json" };
import escrowAbi from "./abis/EscrowSettlement.json" with { type: "json" };
import channelAbi from "./abis/PaymentChannel.json" with { type: "json" };
// ============ Configuration ============
const RPC_URL = process.env.AGENTTRUST_RPC_URL ?? "http://127.0.0.1:8545";
const CHAIN_ID = parseInt(process.env.AGENTTRUST_CHAIN_ID ?? "31337");
const REGISTRY_ADDR = (process.env.AGENTTRUST_REGISTRY ?? "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0");
const ESCROW_ADDR = (process.env.AGENTTRUST_ESCROW ?? "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9");
const CHANNEL_ADDR = (process.env.AGENTTRUST_CHANNEL ?? "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9");
const PRIVATE_KEY = process.env.AGENTTRUST_PRIVATE_KEY;
// ============ Chain Setup ============
function getChain() {
    if (CHAIN_ID === 84_532)
        return baseSepolia;
    if (CHAIN_ID === 8_453)
        return base;
    return {
        id: CHAIN_ID,
        name: "Anvil",
        rpcUrls: { default: { http: [RPC_URL] } },
        nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    };
}
const chain = getChain();
const publicClient = createPublicClient({ chain, transport: http(RPC_URL) });
const account = PRIVATE_KEY ? privateKeyToAccount(PRIVATE_KEY) : null;
const walletClient = account
    ? createWalletClient({ chain, transport: http(RPC_URL), account })
    : null;
// ============ Tool Definitions ============
const tools = [
    // ===== Reputation Tools =====
    {
        name: "get_reputation",
        description: "Get the reputation score for an entity (agent, operator, or service). Returns score (0-1000) and normalized percentage (0-100).",
        inputSchema: {
            type: "object",
            properties: {
                address: { type: "string", description: "EVM address (0x...)" },
            },
            required: ["address"],
        },
    },
    {
        name: "get_entity",
        description: "Get full entity details: type, stake, transaction history, slash count, registration date, frozen status.",
        inputSchema: {
            type: "object",
            properties: {
                address: { type: "string", description: "EVM address (0x...)" },
            },
            required: ["address"],
        },
    },
    {
        name: "is_registered",
        description: "Check if an address is registered in the reputation registry.",
        inputSchema: {
            type: "object",
            properties: {
                address: { type: "string", description: "EVM address (0x...)" },
            },
            required: ["address"],
        },
    },
    {
        name: "is_reputable",
        description: "Check if an entity meets a minimum reputation score threshold.",
        inputSchema: {
            type: "object",
            properties: {
                address: { type: "string", description: "EVM address (0x...)" },
                min_score: { type: "number", description: "Minimum required score (0-1000)" },
            },
            required: ["address", "min_score"],
        },
    },
    {
        name: "get_endorsement_count",
        description: "Get the number of peer endorsements for an entity.",
        inputSchema: {
            type: "object",
            properties: {
                address: { type: "string", description: "EVM address (0x...)" },
            },
            required: ["address"],
        },
    },
    {
        name: "get_score_params",
        description: "Get the current reputation scoring parameters (weights, penalties, etc.).",
        inputSchema: { type: "object", properties: {} },
    },
    {
        name: "register_entity",
        description: "Register a new entity in the reputation registry. Requires ETH stake (min 0.01 ETH). Requires AGENTTRUST_PRIVATE_KEY.",
        inputSchema: {
            type: "object",
            properties: {
                entity_type: { type: "string", enum: ["AGENT", "OPERATOR", "SERVICE"], description: "Type of entity" },
                metadata_hash: { type: "string", description: "IPFS hash or 0x-prefixed bytes32 of metadata" },
                stake_eth: { type: "string", description: "ETH stake amount (min 0.01)" },
            },
            required: ["entity_type", "stake_eth"],
        },
    },
    {
        name: "endorse_entity",
        description: "Endorse another entity. Requires stake (min 0.05 ETH) locked for 7 days. Requires AGENTTRUST_PRIVATE_KEY.",
        inputSchema: {
            type: "object",
            properties: {
                target_address: { type: "string", description: "Address of entity to endorse" },
                stake_eth: { type: "string", description: "ETH stake to lock (min 0.05)" },
            },
            required: ["target_address", "stake_eth"],
        },
    },
    {
        name: "increase_stake",
        description: "Increase your stake in the reputation registry. Requires AGENTTRUST_PRIVATE_KEY.",
        inputSchema: {
            type: "object",
            properties: {
                amount_eth: { type: "string", description: "ETH amount to add to stake" },
            },
            required: ["amount_eth"],
        },
    },
    // ===== Escrow Tools =====
    {
        name: "get_escrow",
        description: "Get escrow details by ID: state, payer, payee, amount, deadline, etc.",
        inputSchema: {
            type: "object",
            properties: {
                escrow_id: { type: "number", description: "Escrow ID" },
            },
            required: ["escrow_id"],
        },
    },
    {
        name: "get_escrow_count",
        description: "Get total number of escrows created on the protocol.",
        inputSchema: { type: "object", properties: {} },
    },
    {
        name: "get_protocol_fee",
        description: "Get the protocol fee in basis points (e.g., 50 = 0.5%).",
        inputSchema: { type: "object", properties: {} },
    },
    {
        name: "open_escrow",
        description: "Open a new escrow — locks ETH until the service provider delivers or the deadline passes. Requires AGENTTRUST_PRIVATE_KEY.",
        inputSchema: {
            type: "object",
            properties: {
                payee: { type: "string", description: "Service provider address" },
                amount_eth: { type: "string", description: "Amount to escrow in ETH" },
                deadline_seconds: { type: "number", description: "Delivery deadline in seconds from now" },
                grace_period_seconds: { type: "number", description: "Grace period after delivery for confirmation" },
                service_description: { type: "string", description: "Description of the service agreement" },
            },
            required: ["payee", "amount_eth", "deadline_seconds", "grace_period_seconds"],
        },
    },
    {
        name: "deliver_service",
        description: "Provider submits proof of service delivery. Requires AGENTTRUST_PRIVATE_KEY (must be the payee).",
        inputSchema: {
            type: "object",
            properties: {
                escrow_id: { type: "number", description: "Escrow ID" },
                result_hash: { type: "string", description: "Hash of the delivered result (0x-prefixed bytes32)" },
            },
            required: ["escrow_id", "result_hash"],
        },
    },
    {
        name: "confirm_delivery",
        description: "Agent confirms delivery — releases funds to provider. Requires AGENTTRUST_PRIVATE_KEY (must be the payer).",
        inputSchema: {
            type: "object",
            properties: {
                escrow_id: { type: "number", description: "Escrow ID" },
            },
            required: ["escrow_id"],
        },
    },
    {
        name: "claim_refund",
        description: "Claim refund for non-delivery (after deadline passes). Requires AGENTTRUST_PRIVATE_KEY (must be the payer).",
        inputSchema: {
            type: "object",
            properties: {
                escrow_id: { type: "number", description: "Escrow ID" },
            },
            required: ["escrow_id"],
        },
    },
    // ===== Payment Channel Tools =====
    {
        name: "get_channel",
        description: "Get payment channel details by ID: state, payer, payee, deposit, spent, etc.",
        inputSchema: {
            type: "object",
            properties: {
                channel_id: { type: "number", description: "Channel ID" },
            },
            required: ["channel_id"],
        },
    },
    {
        name: "get_channel_count",
        description: "Get total number of payment channels on the protocol.",
        inputSchema: { type: "object", properties: {} },
    },
    {
        name: "get_channel_balance",
        description: "Get remaining balance in a payment channel (deposit - spent).",
        inputSchema: {
            type: "object",
            properties: {
                channel_id: { type: "number", description: "Channel ID" },
            },
            required: ["channel_id"],
        },
    },
    {
        name: "get_request_count",
        description: "Get the number of requests paid through a payment channel.",
        inputSchema: {
            type: "object",
            properties: {
                channel_id: { type: "number", description: "Channel ID" },
            },
            required: ["channel_id"],
        },
    },
    {
        name: "open_channel",
        description: "Open a streaming micropayment channel. Locks ETH deposit for per-request payments. Requires AGENTTRUST_PRIVATE_KEY.",
        inputSchema: {
            type: "object",
            properties: {
                payee: { type: "string", description: "Service provider address" },
                deposit_eth: { type: "string", description: "Total deposit to lock (ETH)" },
                amount_per_request_eth: { type: "string", description: "Price per request (ETH), e.g. 0.001" },
                duration_seconds: { type: "number", description: "Channel lifetime (0 = no auto-close)" },
                challenge_period_seconds: { type: "number", description: "Close challenge period (min 3600)" },
            },
            required: ["payee", "deposit_eth", "amount_per_request_eth", "challenge_period_seconds"],
        },
    },
    // ===== Agent Wallet Tools =====
    {
        name: "deploy_agent_wallet",
        description: "Deploy a new policy-governed agent wallet. The operator (owner) sets spending policies, the agent executes within them. Requires AGENTTRUST_PRIVATE_KEY.",
        inputSchema: {
            type: "object",
            properties: {
                owner_address: { type: "string", description: "Operator/owner address (can withdraw, update policy, freeze)" },
                agent_address: { type: "string", description: "Agent address (can execute within policy)" },
                max_spend_per_tx_eth: { type: "string", description: "Max ETH per transaction (0 = unlimited)" },
                daily_spend_limit_eth: { type: "string", description: "Rolling 24h spend limit (0 = unlimited)" },
                requires_reputation: { type: "boolean", description: "If true, counterparties must meet min score" },
                min_counterparty_score: { type: "number", description: "Min reputation score for counterparties (0-1000)" },
            },
            required: ["owner_address", "agent_address"],
        },
    },
    {
        name: "request_close_channel",
        description: "Request to close a payment channel (starts challenge period). Either party can call. Requires AGENTTRUST_PRIVATE_KEY.",
        inputSchema: {
            type: "object",
            properties: {
                channel_id: { type: "number", description: "Channel ID" },
            },
            required: ["channel_id"],
        },
    },
    {
        name: "finalize_close_channel",
        description: "Finalize channel close after challenge period. Settles funds: payee gets spent amount, payer gets remainder. Requires AGENTTRUST_PRIVATE_KEY.",
        inputSchema: {
            type: "object",
            properties: {
                channel_id: { type: "number", description: "Channel ID" },
            },
            required: ["channel_id"],
        },
    },
];
// ============ Tool Handler ============
async function handleToolCall(name, args) {
    try {
        switch (name) {
            // ===== Reputation Reads =====
            case "get_reputation": {
                const result = await publicClient.readContract({
                    address: REGISTRY_ADDR,
                    abi: registryAbi,
                    functionName: "getScore",
                    args: [args.address],
                });
                const [score, normalized] = Array.isArray(result) ? result : [result.score, result.normalized];
                return text(`Reputation for ${args.address}:\n  Score: ${score} / 1000\n  Normalized: ${normalized}%`);
            }
            case "get_entity": {
                const result = await publicClient.readContract({
                    address: REGISTRY_ADDR,
                    abi: registryAbi,
                    functionName: "getEntity",
                    args: [args.address],
                });
                const e = Array.isArray(result) ? {
                    type: Number(result[0]),
                    stake: result[1].toString(),
                    totalTxs: Number(result[3]),
                    successfulTxs: Number(result[4]),
                    slashCount: Number(result[5]),
                    registeredAt: Number(result[6]),
                    isFrozen: Boolean(result[8]),
                } : {
                    type: Number(result.entityType),
                    stake: result.stake.toString(),
                    totalTxs: Number(result.totalTransactions),
                    successfulTxs: Number(result.successfulTxs),
                    slashCount: Number(result.slashCount),
                    registeredAt: Number(result.registeredAt),
                    isFrozen: Boolean(result.isFrozen),
                };
                const typeNames = ["NONE", "AGENT", "OPERATOR", "SERVICE"];
                return text(`Entity ${args.address}:\n  Type: ${typeNames[e.type] || e.type}\n  Stake: ${e.stake} wei\n  Transactions: ${e.successfulTxs}/${e.totalTxs} successful\n  Slashes: ${e.slashCount}\n  Registered: ${new Date(e.registeredAt * 1000).toISOString()}\n  Frozen: ${e.isFrozen}`);
            }
            case "is_registered": {
                const result = await publicClient.readContract({
                    address: REGISTRY_ADDR,
                    abi: registryAbi,
                    functionName: "isRegistered",
                    args: [args.address],
                });
                return text(`Registered: ${Boolean(result)}`);
            }
            case "is_reputable": {
                const result = await publicClient.readContract({
                    address: REGISTRY_ADDR,
                    abi: registryAbi,
                    functionName: "isReputable",
                    args: [args.address, BigInt(args.min_score)],
                });
                return text(`Reputable (>= ${args.min_score}): ${Boolean(result)}`);
            }
            case "get_endorsement_count": {
                const result = await publicClient.readContract({
                    address: REGISTRY_ADDR,
                    abi: registryAbi,
                    functionName: "getEndorsementCount",
                    args: [args.address],
                });
                return text(`Endorsement count: ${result}`);
            }
            case "get_score_params": {
                const result = await publicClient.readContract({
                    address: REGISTRY_ADDR,
                    abi: registryAbi,
                    functionName: "getScoreParams",
                });
                const p = Array.isArray(result) ? {
                    baseScore: Number(result[0]),
                    stakeWeight: Number(result[1]),
                    successWeight: Number(result[2]),
                    endorsementWeight: Number(result[3]),
                    slashPenalty: Number(result[4]),
                } : {
                    baseScore: Number(result.baseScore),
                    stakeWeight: Number(result.stakeWeight),
                    successWeight: Number(result.successWeight),
                    endorsementWeight: Number(result.endorsementWeight),
                    slashPenalty: Number(result.slashPenalty),
                };
                return text(`Score Parameters:\n  Base: ${p.baseScore}\n  Stake Weight: ${p.stakeWeight}\n  Success Weight: ${p.successWeight}\n  Endorsement Weight: ${p.endorsementWeight}\n  Slash Penalty: ${p.slashPenalty}`);
            }
            // ===== Reputation Writes =====
            case "register_entity": {
                requireWallet();
                const typeMap = { AGENT: 1, OPERATOR: 2, SERVICE: 3 };
                const entityType = typeMap[args.entity_type];
                if (!entityType)
                    throw new Error(`Invalid entity_type: ${args.entity_type}`);
                const metadataHash = args.metadata_hash ?? zeroHash();
                const hash = await walletClient.writeContract({
                    address: REGISTRY_ADDR,
                    abi: registryAbi,
                    functionName: "register",
                    args: [entityType, metadataHash],
                    value: parseEther(args.stake_eth),
                    account: account,
                    chain,
                });
                return text(`Registered ${args.entity_type} with ${args.stake_eth} ETH stake.\n  TX: ${hash}`);
            }
            case "endorse_entity": {
                requireWallet();
                const hash = await walletClient.writeContract({
                    address: REGISTRY_ADDR,
                    abi: registryAbi,
                    functionName: "endorse",
                    args: [args.target_address],
                    value: parseEther(args.stake_eth),
                    account: account,
                    chain,
                });
                return text(`Endorsed ${args.target_address} with ${args.stake_eth} ETH stake.\n  TX: ${hash}`);
            }
            case "increase_stake": {
                requireWallet();
                const hash = await walletClient.writeContract({
                    address: REGISTRY_ADDR,
                    abi: registryAbi,
                    functionName: "increaseStake",
                    value: parseEther(args.amount_eth),
                    account: account,
                    chain,
                });
                return text(`Increased stake by ${args.amount_eth} ETH.\n  TX: ${hash}`);
            }
            // ===== Escrow Reads =====
            case "get_escrow": {
                const result = await publicClient.readContract({
                    address: ESCROW_ADDR,
                    abi: escrowAbi,
                    functionName: "getEscrow",
                    args: [BigInt(args.escrow_id)],
                });
                const states = ["NONE", "OPEN", "DELIVERED", "COMPLETED", "REFUNDED", "DISPUTED", "RESOLVED"];
                const e = Array.isArray(result) ? {
                    state: Number(result[0]),
                    payer: result[1],
                    payee: result[2],
                    amount: result[4].toString(),
                    fee: result[5].toString(),
                    deadline: Number(result[9]),
                } : {
                    state: Number(result.state),
                    payer: result.payer,
                    payee: result.payee,
                    amount: result.amount.toString(),
                    fee: result.protocolFee.toString(),
                    deadline: Number(result.deadline),
                };
                return text(`Escrow #${args.escrow_id}:\n  State: ${states[e.state]}\n  Payer: ${e.payer}\n  Payee: ${e.payee}\n  Amount: ${e.amount} wei\n  Protocol Fee: ${e.fee} wei\n  Deadline: ${new Date(e.deadline * 1000).toISOString()}`);
            }
            case "get_escrow_count": {
                const result = await publicClient.readContract({
                    address: ESCROW_ADDR,
                    abi: escrowAbi,
                    functionName: "getEscrowCount",
                });
                return text(`Total escrows: ${result}`);
            }
            case "get_protocol_fee": {
                const result = await publicClient.readContract({
                    address: ESCROW_ADDR,
                    abi: escrowAbi,
                    functionName: "protocolFeeBps",
                });
                const bps = Number(result);
                return text(`Protocol fee: ${bps} basis points (${bps / 100}%)`);
            }
            // ===== Escrow Writes =====
            case "open_escrow": {
                requireWallet();
                const deadline = BigInt(Math.floor(Date.now() / 1000)) + BigInt(args.deadline_seconds);
                const serviceHash = args.service_description
                    ? keccak256(toBytes(args.service_description))
                    : zeroHash();
                const hash = await walletClient.writeContract({
                    address: ESCROW_ADDR,
                    abi: escrowAbi,
                    functionName: "openEscrow",
                    args: [args.payee, "0x0000000000000000000000000000000000000000", parseEther(args.amount_eth), deadline, BigInt(args.grace_period_seconds), serviceHash],
                    value: parseEther(args.amount_eth),
                    account: account,
                    chain,
                });
                return text(`Escrow opened for ${args.amount_eth} ETH.\n  Payee: ${args.payee}\n  Deadline: ${new Date(Number(deadline) * 1000).toISOString()}\n  TX: ${hash}`);
            }
            case "deliver_service": {
                requireWallet();
                const hash = await walletClient.writeContract({
                    address: ESCROW_ADDR,
                    abi: escrowAbi,
                    functionName: "deliverService",
                    args: [BigInt(args.escrow_id), args.result_hash],
                    account: account,
                    chain,
                });
                return text(`Service delivered for escrow #${args.escrow_id}.\n  TX: ${hash}`);
            }
            case "confirm_delivery": {
                requireWallet();
                const hash = await walletClient.writeContract({
                    address: ESCROW_ADDR,
                    abi: escrowAbi,
                    functionName: "confirmDelivery",
                    args: [BigInt(args.escrow_id)],
                    account: account,
                    chain,
                });
                return text(`Delivery confirmed for escrow #${args.escrow_id}. Funds released.\n  TX: ${hash}`);
            }
            case "claim_refund": {
                requireWallet();
                const hash = await walletClient.writeContract({
                    address: ESCROW_ADDR,
                    abi: escrowAbi,
                    functionName: "claimRefund",
                    args: [BigInt(args.escrow_id)],
                    account: account,
                    chain,
                });
                return text(`Refund claimed for escrow #${args.escrow_id}.\n  TX: ${hash}`);
            }
            // ===== Payment Channel Reads =====
            case "get_channel": {
                const result = await publicClient.readContract({
                    address: CHANNEL_ADDR,
                    abi: channelAbi,
                    functionName: "getChannel",
                    args: [BigInt(args.channel_id)],
                });
                const states = ["NONE", "OPEN", "CLOSING", "CLOSED", "DISPUTED"];
                const r = Array.isArray(result) ? result : result;
                const getState = () => Number(Array.isArray(r) ? r[0] : r.state);
                const getVal = (i, key) => Array.isArray(r) ? r[i] : r[key];
                return text(`Channel #${args.channel_id}:\n  State: ${states[getState()]}\n  Payer: ${getVal(1, "payer")}\n  Payee: ${getVal(2, "payee")}\n  Deposit: ${getVal(5, "totalDeposited")} wei\n  Spent: ${getVal(6, "totalSpent")} wei\n  Price/Request: ${getVal(4, "amountPerRequest")} wei`);
            }
            case "get_channel_count": {
                const result = await publicClient.readContract({
                    address: CHANNEL_ADDR,
                    abi: channelAbi,
                    functionName: "getChannelCount",
                });
                return text(`Total channels: ${result}`);
            }
            case "get_channel_balance": {
                const result = await publicClient.readContract({
                    address: CHANNEL_ADDR,
                    abi: channelAbi,
                    functionName: "getChannelBalance",
                    args: [BigInt(args.channel_id)],
                });
                return text(`Channel #${args.channel_id} balance: ${result} wei (${(Number(result) / 1e18).toFixed(6)} ETH)`);
            }
            case "get_request_count": {
                const result = await publicClient.readContract({
                    address: CHANNEL_ADDR,
                    abi: channelAbi,
                    functionName: "getRequestCount",
                    args: [BigInt(args.channel_id)],
                });
                return text(`Channel #${args.channel_id} requests: ${result}`);
            }
            // ===== Payment Channel Writes =====
            case "open_channel": {
                requireWallet();
                const hash = await walletClient.writeContract({
                    address: CHANNEL_ADDR,
                    abi: channelAbi,
                    functionName: "openChannel",
                    args: [
                        args.payee,
                        "0x0000000000000000000000000000000000000000",
                        parseEther(args.deposit_eth),
                        parseEther(args.amount_per_request_eth),
                        BigInt(args.duration_seconds || 0),
                        BigInt(args.challenge_period_seconds),
                    ],
                    value: parseEther(args.deposit_eth),
                    account: account,
                    chain,
                });
                return text(`Payment channel opened.\n  Payee: ${args.payee}\n  Deposit: ${args.deposit_eth} ETH\n  Price/request: ${args.amount_per_request_eth} ETH\n  TX: ${hash}`);
            }
            case "request_close_channel": {
                requireWallet();
                const hash = await walletClient.writeContract({
                    address: CHANNEL_ADDR,
                    abi: channelAbi,
                    functionName: "requestClose",
                    args: [BigInt(args.channel_id)],
                    account: account,
                    chain,
                });
                return text(`Close requested for channel #${args.channel_id}. Challenge period started.\n  TX: ${hash}`);
            }
            case "finalize_close_channel": {
                requireWallet();
                const hash = await walletClient.writeContract({
                    address: CHANNEL_ADDR,
                    abi: channelAbi,
                    functionName: "finalizeClose",
                    args: [BigInt(args.channel_id)],
                    account: account,
                    chain,
                });
                return text(`Channel #${args.channel_id} finalized. Funds settled.\n  TX: ${hash}`);
            }
            // ===== Agent Wallet =====
            case "deploy_agent_wallet": {
                return text(`To deploy an agent wallet, use the CLI:\n\n  agenttrust deploy-wallet --owner=${args.owner_address} --agent=${args.agent_address}${args.max_spend_per_tx_eth ? ` --max-spend=${args.max_spend_per_tx_eth}` : ""}${args.daily_spend_limit_eth ? ` --daily-limit=${args.daily_spend_limit_eth}` : ""}\n\nOr use forge directly:\n\n  forge create src/AgentWallet.sol:AgentWallet --constructor-args <owner> <agent> "<policy>" <registry> --rpc-url <rpc> --private-key <key>\n\nThe wallet will be deployed with the specified policy constraints.`);
            }
            default:
                return { content: [{ type: "text", text: `Unknown tool: ${name}` }], isError: true };
        }
    }
    catch (err) {
        return { content: [{ type: "text", text: `Error: ${err.message ?? String(err)}` }], isError: true };
    }
}
// ============ Helpers ============
function requireWallet() {
    if (!walletClient || !account) {
        throw new Error("Write operation requires AGENTTRUST_PRIVATE_KEY environment variable");
    }
}
function zeroHash() {
    return "0x0000000000000000000000000000000000000000000000000000000000000000";
}
function text(t) {
    return { content: [{ type: "text", text: t }] };
}
// ============ Server Setup ============
const server = new Server({
    name: "agenttrust",
    version: "0.1.0",
}, {
    capabilities: {
        tools: {},
    },
});
server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: tools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
    })),
}));
server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    return handleToolCall(name, args ?? {});
});
// ============ Start ============
async function main() {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    console.error(`AgentTrust MCP Server running on ${RPC_URL} (chain ${CHAIN_ID})`);
    console.error(`  Registry: ${REGISTRY_ADDR}`);
    console.error(`  Escrow:   ${ESCROW_ADDR}`);
    console.error(`  Channel:  ${CHANNEL_ADDR}`);
    console.error(`  Wallet:   ${account ? account.address : "none (read-only)"}`);
}
main().catch((err) => {
    console.error("Fatal:", err);
    process.exit(1);
});
//# sourceMappingURL=index.js.map