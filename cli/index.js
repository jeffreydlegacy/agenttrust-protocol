#!/usr/bin/env node
/**
 * AgentTrust CLI — command-line interface for the AgentTrust Protocol
 *
 * Usage:
 *   agenttrust reputation 0x...          — Get reputation score
 *   agenttrust entity 0x...              — Get entity details
 *   agenttrust registered 0x...          — Check if registered
 *   agenttrust reputable 0x... 150       — Check min score
 *   agenttrust score-params              — Get scoring parameters
 *   agenttrust endorse-count 0x...       — Get endorsement count
 *   agenttrust register --type AGENT --stake 0.05
 *   agenttrust endorse 0x... --stake 0.05
 *   agenttrust increase-stake --amount 0.1
 *   agenttrust escrow-count              — Get total escrows
 *   agenttrust escrow 1                  — Get escrow by ID
 *   agenttrust fee                       — Get protocol fee
 *   agenttrust open-escrow 0x... --amount 0.05 --deadline 3600 --grace 1800
 *   agenttrust deliver 1 --result 0x...
 *   agenttrust confirm 1
 *   agenttrust refund 1
 */

import { createPublicClient, createWalletClient, http, parseEther, keccak256, toBytes } from "viem";
import { baseSepolia, base } from "viem/chains";
import { privateKeyToAccount } from "viem/accounts";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const registryAbi = JSON.parse(readFileSync(join(__dirname, "abis", "ReputationRegistry.json"), "utf-8"));
const escrowAbi = JSON.parse(readFileSync(join(__dirname, "abis", "EscrowSettlement.json"), "utf-8"));
const channelAbi = JSON.parse(readFileSync(join(__dirname, "abis", "PaymentChannel.json"), "utf-8"));

// ============ Config ============

const RPC_URL = process.env.AGENTTRUST_RPC_URL ?? "http://127.0.0.1:8545";
const CHAIN_ID = parseInt(process.env.AGENTTRUST_CHAIN_ID ?? "31337");
const REGISTRY = process.env.AGENTTRUST_REGISTRY ?? "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0";
const ESCROW = process.env.AGENTTRUST_ESCROW ?? "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9";
const CHANNEL = process.env.AGENTTRUST_CHANNEL ?? "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9";
const PRIVATE_KEY = process.env.AGENTTRUST_PRIVATE_KEY;

function getChain() {
  if (CHAIN_ID === 84532) return baseSepolia;
  if (CHAIN_ID === 8453) return base;
  return { id: CHAIN_ID, name: "Anvil", rpcUrls: { default: { http: [RPC_URL] } }, nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 } };
}

const chain = getChain();
const publicClient = createPublicClient({ chain, transport: http(RPC_URL) });
const account = PRIVATE_KEY ? privateKeyToAccount(PRIVATE_KEY) : null;
const walletClient = account ? createWalletClient({ chain, transport: http(RPC_URL), account }) : null;

// ============ Helpers ============

function requireKey() {
  if (!account || !walletClient) {
    console.error("Error: Set AGENTTRUST_PRIVATE_KEY environment variable for write operations");
    process.exit(1);
  }
}

function fmt(s) { return s; }

function zeroHash() {
  return "0x0000000000000000000000000000000000000000000000000000000000000000";
}

// ============ Commands ============

const [cmd, ...rest] = process.argv.slice(2);

async function main() {
  switch (cmd) {
    // ===== Reputation Reads =====
    case "reputation":
    case "score": {
      const addr = rest[0];
      if (!addr) { console.error("Usage: agenttrust reputation <address>"); process.exit(1); }
      const result = await publicClient.readContract({
        address: REGISTRY, abi: registryAbi, functionName: "getScore", args: [addr],
      });
      const [score, normalized] = Array.isArray(result) ? result : [result.score, result.normalized];
      console.log(`Address:  ${addr}`);
      console.log(`Score:    ${score} / 1000`);
      console.log(`Rating:   ${normalized}%`);
      const stars = Math.round(Number(normalized) / 20);
      console.log(`Stars:    ${"★".repeat(stars)}${"☆".repeat(5 - stars)}`);
      break;
    }

    case "entity": {
      const addr = rest[0];
      if (!addr) { console.error("Usage: agenttrust entity <address>"); process.exit(1); }
      const result = await publicClient.readContract({
        address: REGISTRY, abi: registryAbi, functionName: "getEntity", args: [addr],
      });
      const e = Array.isArray(result) ? {
        type: Number(result[0]), stake: result[1].toString(), totalTxs: Number(result[3]),
        successTxs: Number(result[4]), slashes: Number(result[5]),
        registered: Number(result[6]), lastActive: Number(result[7]), frozen: Boolean(result[8]),
      } : {
        type: Number(result.entityType), stake: result.stake.toString(),
        totalTxs: Number(result.totalTransactions), successTxs: Number(result.successfulTxs),
        slashes: Number(result.slashCount), registered: Number(result.registeredAt),
        lastActive: Number(result.lastActiveAt), frozen: Boolean(result.isFrozen),
      };
      const types = ["NONE", "AGENT", "OPERATOR", "SERVICE"];
      console.log(`Address:     ${addr}`);
      console.log(`Type:        ${types[e.type] || e.type}`);
      console.log(`Stake:       ${e.stake} wei (${(Number(e.stake) / 1e18).toFixed(4)} ETH)`);
      console.log(`Transactions: ${e.successTxs}/${e.totalTxs} successful`);
      console.log(`Slashes:     ${e.slashes}`);
      console.log(`Registered:  ${new Date(e.registered * 1000).toISOString()}`);
      console.log(`Last Active: ${new Date(e.lastActive * 1000).toISOString()}`);
      console.log(`Frozen:      ${e.frozen}`);
      break;
    }

    case "registered": {
      const addr = rest[0];
      if (!addr) { console.error("Usage: agenttrust registered <address>"); process.exit(1); }
      const result = await publicClient.readContract({
        address: REGISTRY, abi: registryAbi, functionName: "isRegistered", args: [addr],
      });
      console.log(Boolean(result));
      break;
    }

    case "reputable": {
      const [addr, minScore] = rest;
      if (!addr || !minScore) { console.error("Usage: agenttrust reputable <address> <min_score>"); process.exit(1); }
      const result = await publicClient.readContract({
        address: REGISTRY, abi: registryAbi, functionName: "isReputable", args: [addr, BigInt(minScore)],
      });
      console.log(`Reputable (>= ${minScore}): ${Boolean(result)}`);
      break;
    }

    case "endorse-count": {
      const addr = rest[0];
      if (!addr) { console.error("Usage: agenttrust endorse-count <address>"); process.exit(1); }
      const result = await publicClient.readContract({
        address: REGISTRY, abi: registryAbi, functionName: "getEndorsementCount", args: [addr],
      });
      console.log(`Endorsements: ${result}`);
      break;
    }

    case "score-params": {
      const result = await publicClient.readContract({
        address: REGISTRY, abi: registryAbi, functionName: "getScoreParams",
      });
      const p = Array.isArray(result) ? {
        base: Number(result[0]), stakeW: Number(result[1]), successW: Number(result[2]),
        endorseW: Number(result[3]), slashP: Number(result[4]),
      } : {
        base: Number(result.baseScore), stakeW: Number(result.stakeWeight),
        successW: Number(result.successWeight), endorseW: Number(result.endorsementWeight),
        slashP: Number(result.slashPenalty),
      };
      console.log("Reputation Score Parameters:");
      console.log(`  Base Score:        ${p.base}`);
      console.log(`  Stake Weight:      ${p.stakeW}`);
      console.log(`  Success Weight:    ${p.successW}`);
      console.log(`  Endorsement Weight: ${p.endorseW}`);
      console.log(`  Slash Penalty:     ${p.slashP}`);
      break;
    }

    // ===== Reputation Writes =====
    case "register": {
      requireKey();
      const typeMap = { AGENT: 1, OPERATOR: 2, SERVICE: 3 };
      const type = typeMap[process.env.ENTITY_TYPE || rest.find(r => r.startsWith("--type="))?.split("=")[1] || ""];
      const stake = rest.find(r => r.startsWith("--stake="))?.split("=")[1] || process.env.STAKE;
      if (!type || !stake) {
        console.error("Usage: agenttrust register --type=AGENT --stake=0.05");
        console.error("Types: AGENT, OPERATOR, SERVICE");
        process.exit(1);
      }
      const hash = await walletClient.writeContract({
        address: REGISTRY, abi: registryAbi, functionName: "register",
        args: [type, zeroHash()], value: parseEther(stake), account, chain,
      });
      console.log(`Registered ${Object.keys(typeMap).find(k => typeMap[k] === type)} with ${stake} ETH stake`);
      console.log(`TX: ${hash}`);
      break;
    }

    case "endorse": {
      requireKey();
      const target = rest[0];
      const stake = rest.find(r => r.startsWith("--stake="))?.split("=")[1];
      if (!target || !stake) { console.error("Usage: agenttrust endorse <address> --stake=0.05"); process.exit(1); }
      const hash = await walletClient.writeContract({
        address: REGISTRY, abi: registryAbi, functionName: "endorse",
        args: [target], value: parseEther(stake), account, chain,
      });
      console.log(`Endorsed ${target} with ${stake} ETH stake`);
      console.log(`TX: ${hash}`);
      break;
    }

    case "increase-stake": {
      requireKey();
      const amount = rest.find(r => r.startsWith("--amount="))?.split("=")[1];
      if (!amount) { console.error("Usage: agenttrust increase-stake --amount=0.1"); process.exit(1); }
      const hash = await walletClient.writeContract({
        address: REGISTRY, abi: registryAbi, functionName: "increaseStake",
        value: parseEther(amount), account, chain,
      });
      console.log(`Increased stake by ${amount} ETH`);
      console.log(`TX: ${hash}`);
      break;
    }

    // ===== Escrow Reads =====
    case "escrow-count": {
      const result = await publicClient.readContract({
        address: ESCROW, abi: escrowAbi, functionName: "getEscrowCount",
      });
      console.log(`Total escrows: ${result}`);
      break;
    }

    case "escrow": {
      const id = rest[0];
      if (!id) { console.error("Usage: agenttrust escrow <id>"); process.exit(1); }
      const result = await publicClient.readContract({
        address: ESCROW, abi: escrowAbi, functionName: "getEscrow", args: [BigInt(id)],
      });
      const states = ["NONE", "OPEN", "DELIVERED", "COMPLETED", "REFUNDED", "DISPUTED", "RESOLVED"];
      const e = Array.isArray(result) ? {
        state: Number(result[0]), payer: result[1], payee: result[2],
        amount: result[4].toString(), fee: result[5].toString(), deadline: Number(result[9]),
      } : {
        state: Number(result.state), payer: result.payer, payee: result.payee,
        amount: result.amount.toString(), fee: result.protocolFee.toString(), deadline: Number(result.deadline),
      };
      console.log(`Escrow #${id}:`);
      console.log(`  State:    ${states[e.state]}`);
      console.log(`  Payer:    ${e.payer}`);
      console.log(`  Payee:    ${e.payee}`);
      console.log(`  Amount:   ${e.amount} wei (${(Number(e.amount) / 1e18).toFixed(4)} ETH)`);
      console.log(`  Fee:      ${e.fee} wei`);
      console.log(`  Deadline: ${new Date(e.deadline * 1000).toISOString()}`);
      break;
    }

    case "fee": {
      const result = await publicClient.readContract({
        address: ESCROW, abi: escrowAbi, functionName: "protocolFeeBps",
      });
      const bps = Number(result);
      console.log(`Protocol fee: ${bps} bps (${bps / 100}%)`);
      break;
    }

    // ===== Escrow Writes =====
    case "open-escrow": {
      requireKey();
      const payee = rest[0];
      const amount = rest.find(r => r.startsWith("--amount="))?.split("=")[1];
      const deadline = rest.find(r => r.startsWith("--deadline="))?.split("=")[1];
      const grace = rest.find(r => r.startsWith("--grace="))?.split("=")[1] || "1800";
      if (!payee || !amount || !deadline) {
        console.error("Usage: agenttrust open-escrow <payee> --amount=0.05 --deadline=3600 --grace=1800");
        process.exit(1);
      }
      const deadlineTs = BigInt(Math.floor(Date.now() / 1000)) + BigInt(deadline);
      const hash = await walletClient.writeContract({
        address: ESCROW, abi: escrowAbi, functionName: "openEscrow",
        args: [payee, zeroHash(), parseEther(amount), deadlineTs, BigInt(grace), zeroHash()],
        value: parseEther(amount), account, chain,
      });
      console.log(`Escrow opened: ${amount} ETH → ${payee}`);
      console.log(`  Deadline: ${new Date(Number(deadlineTs) * 1000).toISOString()}`);
      console.log(`  TX: ${hash}`);
      break;
    }

    case "deliver": {
      requireKey();
      const id = rest[0];
      const resultHash = rest.find(r => r.startsWith("--result="))?.split("=")[1] || zeroHash();
      if (!id) { console.error("Usage: agenttrust deliver <escrow_id> --result=0x..."); process.exit(1); }
      const hash = await walletClient.writeContract({
        address: ESCROW, abi: escrowAbi, functionName: "deliverService",
        args: [BigInt(id), resultHash], account, chain,
      });
      console.log(`Service delivered for escrow #${id}`);
      console.log(`  TX: ${hash}`);
      break;
    }

    case "confirm": {
      requireKey();
      const id = rest[0];
      if (!id) { console.error("Usage: agenttrust confirm <escrow_id>"); process.exit(1); }
      const hash = await walletClient.writeContract({
        address: ESCROW, abi: escrowAbi, functionName: "confirmDelivery",
        args: [BigInt(id)], account, chain,
      });
      console.log(`Delivery confirmed for escrow #${id}. Funds released.`);
      console.log(`  TX: ${hash}`);
      break;
    }

    case "refund": {
      requireKey();
      const id = rest[0];
      if (!id) { console.error("Usage: agenttrust refund <escrow_id>"); process.exit(1); }
      const hash = await walletClient.writeContract({
        address: ESCROW, abi: escrowAbi, functionName: "claimRefund",
        args: [BigInt(id)], account, chain,
      });
      console.log(`Refund claimed for escrow #${id}`);
      console.log(`  TX: ${hash}`);
      break;
    }

    // ===== Agent Wallet Deployment =====
    case "deploy-wallet": {
      requireKey();
      const owner = rest.find(r => r.startsWith("--owner="))?.split("=")[1];
      const agent = rest.find(r => r.startsWith("--agent="))?.split("=")[1];
      const maxSpend = rest.find(r => r.startsWith("--max-spend="))?.split("=")[1] || "1";
      const dailyLimit = rest.find(r => r.startsWith("--daily-limit="))?.split("=")[1] || "5";
      const registry = process.env.AGENTTRUST_REGISTRY || "0x0000000000000000000000000000000000000000";
      if (!owner || !agent) {
        console.error("Usage: agenttrust deploy-wallet --owner=0x... --agent=0x... [--max-spend=1] [--daily-limit=5]");
        process.exit(1);
      }
      // Use forge create to deploy
      const { execSync } = await import("child_process");
      const args = [
        `src/AgentWallet.sol:AgentWallet`,
        `--constructor-args`,
        owner, agent,
        parseEther(maxSpend).toString(),
        parseEther(dailyLimit).toString(),
        "[]", "[]", "0", "false", "0",
        registry,
        `--rpc-url`, RPC_URL,
        `--private-key`, process.env.AGENTTRUST_PRIVATE_KEY,
      ];
      try {
        const output = execSync(`forge create ${args.join(" ")}`, {
          cwd: process.env.PROJECT_ROOT || "/Users/jeffreydlegacysr/Desktop/agenttrust-protocol",
          encoding: "utf-8",
          timeout: 30000,
        });
        console.log(output);
      } catch (err) {
        console.error("Deploy failed:", err.message);
        process.exit(1);
      }
      break;
    }

    // ===== Payment Channel =====
    case "channel-count": {
      const result = await publicClient.readContract({
        address: CHANNEL, abi: channelAbi, functionName: "getChannelCount",
      });
      console.log(`Total channels: ${result}`);
      break;
    }

    case "channel": {
      const id = rest[0];
      if (!id) { console.error("Usage: agenttrust channel <id>"); process.exit(1); }
      const result = await publicClient.readContract({
        address: CHANNEL, abi: channelAbi, functionName: "getChannel", args: [BigInt(id)],
      });
      const states = ["NONE", "OPEN", "CLOSING", "CLOSED", "DISPUTED"];
      const r = Array.isArray(result) ? result : result;
      const getVal = (i, key) => Array.isArray(r) ? r[i] : r[key];
      console.log(`Channel #${id}:`);
      console.log(`  State:          ${states[Number(getVal(0, "state"))]}`);
      console.log(`  Payer:          ${getVal(1, "payer")}`);
      console.log(`  Payee:          ${getVal(2, "payee")}`);
      console.log(`  Deposit:        ${getVal(5, "totalDeposited")} wei (${(Number(getVal(5, "totalDeposited")) / 1e18).toFixed(6)} ETH)`);
      console.log(`  Spent:          ${getVal(6, "totalSpent")} wei`);
      console.log(`  Price/Request:  ${getVal(4, "amountPerRequest")} wei (${(Number(getVal(4, "amountPerRequest")) / 1e18).toFixed(6)} ETH)`);
      break;
    }

    case "channel-balance": {
      const id = rest[0];
      if (!id) { console.error("Usage: agenttrust channel-balance <id>"); process.exit(1); }
      const result = await publicClient.readContract({
        address: CHANNEL, abi: channelAbi, functionName: "getChannelBalance", args: [BigInt(id)],
      });
      console.log(`Balance: ${result} wei (${(Number(result) / 1e18).toFixed(6)} ETH)`);
      break;
    }

    case "request-count": {
      const id = rest[0];
      if (!id) { console.error("Usage: agenttrust request-count <channel_id>"); process.exit(1); }
      const result = await publicClient.readContract({
        address: CHANNEL, abi: channelAbi, functionName: "getRequestCount", args: [BigInt(id)],
      });
      console.log(`Requests served: ${result}`);
      break;
    }

    case "open-channel": {
      requireKey();
      const payee = rest[0];
      const deposit = rest.find(r => r.startsWith("--deposit="))?.split("=")[1];
      const price = rest.find(r => r.startsWith("--price="))?.split("=")[1];
      const challenge = rest.find(r => r.startsWith("--challenge="))?.split("=")[1] || "7200";
      const duration = rest.find(r => r.startsWith("--duration="))?.split("=")[1] || "0";
      if (!payee || !deposit || !price) {
        console.error("Usage: agenttrust open-channel <payee> --deposit=0.1 --price=0.001 --challenge=7200 [--duration=0]");
        process.exit(1);
      }
      const hash = await walletClient.writeContract({
        address: CHANNEL, abi: channelAbi, functionName: "openChannel",
        args: [payee, zeroHash(), parseEther(deposit), parseEther(price), BigInt(duration), BigInt(challenge)],
        value: parseEther(deposit), account, chain,
      });
      console.log(`Channel opened: ${deposit} ETH deposit, ${price} ETH/request`);
      console.log(`  Payee: ${payee}`);
      console.log(`  TX: ${hash}`);
      break;
    }

    case "close-channel": {
      requireKey();
      const id = rest[0];
      if (!id) { console.error("Usage: agenttrust close-channel <id>"); process.exit(1); }
      const hash = await walletClient.writeContract({
        address: CHANNEL, abi: channelAbi, functionName: "requestClose",
        args: [BigInt(id)], account, chain,
      });
      console.log(`Close requested for channel #${id}. Challenge period started.`);
      console.log(`  TX: ${hash}`);
      break;
    }

    case "finalize-channel": {
      requireKey();
      const id = rest[0];
      if (!id) { console.error("Usage: agenttrust finalize-channel <id>"); process.exit(1); }
      const hash = await walletClient.writeContract({
        address: CHANNEL, abi: channelAbi, functionName: "finalizeClose",
        args: [BigInt(id)], account, chain,
      });
      console.log(`Channel #${id} finalized. Funds settled.`);
      console.log(`  TX: ${hash}`);
      break;
    }

    // ===== Meta =====
    case "help":
    case "--help":
    case "-h":
    case undefined:
      printHelp();
      break;

    default:
      console.error(`Unknown command: ${cmd}`);
      printHelp();
      process.exit(1);
  }
}

function printHelp() {
  console.log(`
AgentTrust CLI — On-chain reputation and escrow for the agent economy

Environment:
  AGENTTRUST_RPC_URL     RPC endpoint (default: http://127.0.0.1:8545)
  AGENTTRUST_CHAIN_ID    Chain ID (default: 31337)
  AGENTTRUST_REGISTRY    ReputationRegistry address
  AGENTTRUST_ESCROW      EscrowSettlement address
  AGENTTRUST_PRIVATE_KEY Private key (required for write operations)

Commands (Read):
  reputation <addr>           Get reputation score with stars
  entity <addr>               Get full entity details
  registered <addr>           Check if registered
  reputable <addr> <min>      Check min score threshold
  endorse-count <addr>        Get endorsement count
  score-params                Get scoring parameters
  escrow-count                Get total escrows
  escrow <id>                 Get escrow details
  fee                         Get protocol fee

Commands (Write — requires PRIVATE_KEY):
  register --type=AGENT --stake=0.05    Register new entity
  endorse <addr> --stake=0.05           Endorse an entity
  increase-stake --amount=0.1           Increase your stake
  open-escrow <payee> --amount=0.05 --deadline=3600 --grace=1800
  deliver <id> --result=0x...           Submit delivery proof
  confirm <id>                          Confirm delivery (release funds)
  refund <id>                           Claim refund (non-delivery)
`);
}

main().catch((err) => {
  console.error("Error:", err.message || err);
  process.exit(1);
});