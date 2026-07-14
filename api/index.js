#!/usr/bin/env node
/**
 * AgentTrust REST API Server
 *
 * Read-only REST endpoints for the AgentTrust Protocol.
 * No auth, no rate limiting — meant for dApps, explorers, and integrations.
 *
 * Endpoints:
 *   GET /health                    — Health check
 *   GET /reputation/:address       — Reputation score + entity details
 *   GET /entity/:address           — Full entity record
 *   GET /registered/:address       — Boolean registration check
 *   GET /reputable/:address/:min   — Boolean min-score check
 *   GET /endorsements/:address     — Endorsement count
 *   GET /score-params              — Scoring parameters
 *   GET /escrow/:id                — Escrow details
 *   GET /escrow/count               — Total escrows
 *   GET /escrow/fee                 — Protocol fee (bps)
 *   GET /channel/:id                — Payment channel details
 *   GET /channel/count              — Total channels
 *   GET /channel/:id/balance        — Channel balance
 *   GET /channel/:id/requests       — Request count
 *   GET /stats                      — Protocol-wide statistics
 *
 * Environment:
 *   AGENTTRUST_RPC_URL     RPC endpoint (default: http://127.0.0.1:8545)
 *   AGENTTRUST_REGISTRY    ReputationRegistry address
 *   AGENTTRUST_ESCROW      EscrowSettlement address
 *   AGENTTRUST_CHANNEL     PaymentChannel address
 *   PORT                    HTTP port (default: 3001)
 */

import { createPublicClient, http as httpTransport, getAddress } from "viem";
import { baseSepolia, base } from "viem/chains";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import http from "node:http";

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
const PORT = parseInt(process.env.PORT ?? "3001");

// ============ Client ============
function getChain() {
  if (CHAIN_ID === 84532) return baseSepolia;
  if (CHAIN_ID === 8453) return base;
  return { id: CHAIN_ID, name: "Anvil", rpcUrls: { default: { http: [RPC_URL] } }, nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 } };
}

const publicClient = createPublicClient({ chain: getChain(), transport: httpTransport(RPC_URL) });

// ============ Helpers ============
function json(res, status = 200) {
  return { status, headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }, body: JSON.stringify(res, (k, v) => typeof v === "bigint" ? v.toString() : v, 2) };
}

function error(msg, status = 400) {
  return json({ error: msg }, status);
}

function extractAddr(path, prefix) {
  const part = path.replace(prefix, "").split("/")[0];
  if (!part || !part.startsWith("0x") || part.length !== 42) return null;
  try { return getAddress(part); } catch { return null; }
}

// ============ Router ============
async function handle(req, res) {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const path = url.pathname;

  try {
    // Health
    if (path === "/health") {
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ status: "ok", chain: CHAIN_ID, registry: REGISTRY }));
    }

    // Stats
    if (path === "/stats") {
      const [escrowCount, channelCount] = await Promise.all([
        publicClient.readContract({ address: ESCROW, abi: escrowAbi, functionName: "getEscrowCount" }),
        publicClient.readContract({ address: CHANNEL, abi: channelAbi, functionName: "getChannelCount" }),
      ]);
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({
        chain_id: CHAIN_ID,
        registry: REGISTRY,
        escrow: ESCROW,
        channel: CHANNEL,
        total_escrows: escrowCount.toString(),
        total_channels: channelCount.toString(),
      }, null, 2));
    }

    // Score params
    if (path === "/score-params") {
      const result = await publicClient.readContract({ address: REGISTRY, abi: registryAbi, functionName: "getScoreParams" });
      const r = Array.isArray(result) ? result : result;
      const get = (i, k) => Array.isArray(r) ? r[i] : r[k];
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({
        base_score: get(0, "baseScore").toString(),
        stake_weight: get(1, "stakeWeight").toString(),
        success_weight: get(2, "successWeight").toString(),
        endorsement_weight: get(3, "endorsementWeight").toString(),
        slash_penalty: get(4, "slashPenalty").toString(),
        longevity_max_bonus: get(5, "longevityMaxBonus").toString(),
        longevity_daily_rate: get(6, "longevityDailyRate").toString(),
      }, null, 2));
    }

    // Reputation score
    if (path.startsWith("/reputation/")) {
      const addr = extractAddr(path, "/reputation/");
      if (!addr) return res.writeHead(400).end(error("Invalid address").body);
      const result = await publicClient.readContract({ address: REGISTRY, abi: registryAbi, functionName: "getScore", args: [addr] });
      const [score, normalized] = Array.isArray(result) ? result : [result.score, result.normalized];
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({
        address: addr,
        score: score.toString(),
        normalized: normalized.toString(),
        stars: Math.round(Number(normalized) / 20),
      }, null, 2));
    }

    // Entity details
    if (path.startsWith("/entity/")) {
      const addr = extractAddr(path, "/entity/");
      if (!addr) return res.writeHead(400).end(error("Invalid address").body);
      const result = await publicClient.readContract({ address: REGISTRY, abi: registryAbi, functionName: "getEntity", args: [addr] });
      const r = Array.isArray(result) ? result : result;
      const get = (i, k) => Array.isArray(r) ? r[i] : r[k];
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({
        address: addr,
        entity_type: Number(get(0, "entityType")),
        type_name: ["NONE", "AGENT", "OPERATOR", "SERVICE"][Number(get(0, "entityType"))] || "UNKNOWN",
        metadata_hash: get(1, "metadataHash"),
        stake: get(2, "stake").toString(),
        total_transactions: Number(get(3, "totalTransactions")),
        successful_txs: Number(get(4, "successfulTxs")),
        slash_count: Number(get(5, "slashCount")),
        registered_at: Number(get(6, "registeredAt")),
        last_active_at: Number(get(7, "lastActiveAt")),
        is_frozen: Boolean(get(8, "isFrozen")),
      }, null, 2));
    }

    // Registered check
    if (path.startsWith("/registered/")) {
      const addr = extractAddr(path, "/registered/");
      if (!addr) return res.writeHead(400).end(error("Invalid address").body);
      const result = await publicClient.readContract({ address: REGISTRY, abi: registryAbi, functionName: "isRegistered", args: [addr] });
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ address: addr, registered: Boolean(result) }));
    }

    // Reputable check
    if (path.startsWith("/reputable/")) {
      const parts = path.replace("/reputable/", "").split("/");
      const addr = parts[0];
      const minScore = parts[1];
      if (!addr || !minScore) return res.writeHead(400).end(error("Usage: /reputable/:address/:minScore").body);
      const result = await publicClient.readContract({ address: REGISTRY, abi: registryAbi, functionName: "isReputable", args: [getAddress(addr), BigInt(minScore)] });
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ address: addr, min_score: Number(minScore), reputable: Boolean(result) }));
    }

    // Endorsement count
    if (path.startsWith("/endorsements/")) {
      const addr = extractAddr(path, "/endorsements/");
      if (!addr) return res.writeHead(400).end(error("Invalid address").body);
      const result = await publicClient.readContract({ address: REGISTRY, abi: registryAbi, functionName: "getEndorsementCount", args: [addr] });
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ address: addr, endorsements: Number(result) }));
    }

    // Escrow
    if (path === "/escrow/count") {
      const result = await publicClient.readContract({ address: ESCROW, abi: escrowAbi, functionName: "getEscrowCount" });
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ count: Number(result) }));
    }

    if (path === "/escrow/fee") {
      const result = await publicClient.readContract({ address: ESCROW, abi: escrowAbi, functionName: "protocolFeeBps" });
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ fee_bps: Number(result), fee_percent: Number(result) / 100 }));
    }

    if (path.startsWith("/escrow/")) {
      const id = path.replace("/escrow/", "");
      if (!id || isNaN(Number(id))) return res.writeHead(400).end(error("Invalid escrow ID").body);
      const result = await publicClient.readContract({ address: ESCROW, abi: escrowAbi, functionName: "getEscrow", args: [BigInt(id)] });
      const r = Array.isArray(result) ? result : result;
      const get = (i, k) => Array.isArray(r) ? r[i] : r[k];
      const states = ["NONE", "OPEN", "DELIVERED", "COMPLETED", "REFUNDED", "DISPUTED", "RESOLVED"];
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({
        id: Number(id),
        state: states[Number(get(0, "state"))],
        payer: get(1, "payer"),
        payee: get(2, "payee"),
        token: get(3, "token"),
        amount: get(4, "amount").toString(),
        protocol_fee: get(5, "protocolFee").toString(),
        service_hash: get(6, "serviceHash"),
        result_hash: get(7, "resultHash"),
        created_at: Number(get(8, "createdAt")),
        deadline: Number(get(9, "deadline")),
        grace_period: Number(get(10, "gracePeriod")),
      }, null, 2));
    }

    // Channel
    if (path === "/channel/count") {
      const result = await publicClient.readContract({ address: CHANNEL, abi: channelAbi, functionName: "getChannelCount" });
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ count: Number(result) }));
    }

    if (path.match(/^\/channel\/\d+\/balance$/)) {
      const id = path.match(/^\/channel\/(\d+)\/balance$/)[1];
      const result = await publicClient.readContract({ address: CHANNEL, abi: channelAbi, functionName: "getChannelBalance", args: [BigInt(id)] });
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ channel_id: Number(id), balance: result.toString() }));
    }

    if (path.match(/^\/channel\/\d+\/requests$/)) {
      const id = path.match(/^\/channel\/(\d+)\/requests$/)[1];
      const result = await publicClient.readContract({ address: CHANNEL, abi: channelAbi, functionName: "getRequestCount", args: [BigInt(id)] });
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ channel_id: Number(id), request_count: Number(result) }));
    }

    if (path.match(/^\/channel\/\d+$/)) {
      const id = path.match(/^\/channel\/(\d+)$/)[1];
      const result = await publicClient.readContract({ address: CHANNEL, abi: channelAbi, functionName: "getChannel", args: [BigInt(id)] });
      const r = Array.isArray(result) ? result : result;
      const get = (i, k) => Array.isArray(r) ? r[i] : r[k];
      const states = ["NONE", "OPEN", "CLOSING", "CLOSED", "DISPUTED"];
      return res.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({
        id: Number(id),
        state: states[Number(get(0, "state"))],
        payer: get(1, "payer"),
        payee: get(2, "payee"),
        token: get(3, "token"),
        amount_per_request: get(4, "amountPerRequest").toString(),
        total_deposited: get(5, "totalDeposited").toString(),
        total_spent: get(6, "totalSpent").toString(),
        opened_at: Number(get(9, "openedAt")),
        closes_at: Number(get(10, "closesAt")),
        challenge_period: Number(get(11, "challengePeriod")),
        protocol_fee_bps: Number(get(14, "protocolFeeBps")),
      }, null, 2));
    }

    // 404
    return res.writeHead(404, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ error: "Not found", available_endpoints: ["/health", "/stats", "/score-params", "/reputation/:address", "/entity/:address", "/registered/:address", "/reputable/:address/:minScore", "/endorsements/:address", "/escrow/:id", "/escrow/count", "/escrow/fee", "/channel/:id", "/channel/count", "/channel/:id/balance", "/channel/:id/requests"] }, null, 2));

  } catch (err) {
    return res.writeHead(500, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" }).end(JSON.stringify({ error: err.message || String(err) }));
  }
}

// ============ Start ============
const server = http.createServer(handle);
server.listen(PORT, () => {
  console.log(`AgentTrust REST API running on http://localhost:${PORT}`);
  console.log(`  Chain: ${CHAIN_ID}`);
  console.log(`  Registry: ${REGISTRY}`);
  console.log(`  Escrow: ${ESCROW}`);
  console.log(`  Channel: ${CHANNEL}`);
  console.log(`  Endpoints: GET /health, /stats, /reputation/:addr, /entity/:addr, /escrow/:id, /channel/:id`);
});