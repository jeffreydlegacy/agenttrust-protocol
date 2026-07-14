/**
 * Integration test — runs against a live Anvil instance on localhost:8545
 *
 * Run: node --test dist/test/integration.test.js
 */

import { describe, it, assert } from "node:test";
import { AgentTrust, EntityType } from "../index.js";
import { privateKeyToAccount } from "viem/accounts";

const RPC_URL = "http://127.0.0.1:8545";
const CHAIN_ID = 31_337;

// Anvil default accounts (Account #0 = deployer, #1-#4 for testing)
const TEST_KEY_1 = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"; // Alice
const TEST_KEY_2 = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"; // Bob
const ALICE_ADDR = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const BOB_ADDR = "0x3C44CdDb6a900fa2b585dd299e03d12FA4293BC0";

describe("AgentTrust SDK — Integration Tests", () => {
  it("should query Alice's reputation score", async () => {
    const client = AgentTrust.read({
      chainId: CHAIN_ID,
      rpcUrl: RPC_URL,
    });

    const { score, normalized } = await client.reputation.getScore(ALICE_ADDR);
    
    console.log(`  Alice score: ${score} (${normalized}%)`);
    
    // Alice was registered with 0.05 ETH stake in the deployment script
    // Score = 100 (base) + 0 (stake < 1 ETH) + 100 (50% success rate) = 200
    assert(score > 0n, "Score should be non-zero");
    assert(normalized > 0n, "Normalized score should be non-zero");
  });

  it("should check if Alice is registered", async () => {
    const client = AgentTrust.read({
      chainId: CHAIN_ID,
      rpcUrl: RPC_URL,
    });

    const registered = await client.reputation.isRegistered(ALICE_ADDR);
    assert(registered, "Alice should be registered");
  });

  it("should get entity details", async () => {
    const client = AgentTrust.read({
      chainId: CHAIN_ID,
      rpcUrl: RPC_URL,
    });

    const entity = await client.reputation.getEntity(ALICE_ADDR);
    console.log(`  Entity type: ${entity.entityType} (expected: ${EntityType.AGENT})`);
    console.log(`  Stake: ${entity.stake} wei`);
    console.log(`  Frozen: ${entity.isFrozen}`);
    
    assert(entity.entityType === EntityType.AGENT, "Should be AGENT type");
    assert(entity.stake > 0n, "Should have stake");
    assert(!entity.isFrozen, "Should not be frozen");
  });

  it("should connect with wallet and register a new entity", async () => {
    // Use account #4 (Carol) who isn't registered yet
    const CAROL_KEY = "0x7c85262cb7c87c8a38a04b61e1d62f5d34d60c7d1f8c7e3d9e3b3b4a2f6e3c7c";
    // Actually let's use account #5
    const DAVE_KEY = "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f87336fd9f6e1f3b8e3c5";
    
    const client = AgentTrust.connect({
      chainId: CHAIN_ID,
      rpcUrl: RPC_URL,
      privateKey: DAVE_KEY,
    });

    const hash = await client.reputation.register(
      EntityType.SERVICE,
      "0x0000000000000000000000000000000000000000000000000000000000000099",
      "0.02",
    );
    console.log(`  Register tx: ${hash}`);
    assert(hash.length > 0, "Should return a transaction hash");
  });

  it("should endorse another entity", async () => {
    const client = AgentTrust.connect({
      chainId: CHAIN_ID,
      rpcUrl: RPC_URL,
      privateKey: TEST_KEY_1, // Alice endorses Bob
    });

    const hash = await client.reputation.endorse(BOB_ADDR, "0.05");
    console.log(`  Endorse tx: ${hash}`);
    assert(hash.length > 0, "Should return a transaction hash");
  });

  it("should query score params", async () => {
    const client = AgentTrust.read({
      chainId: CHAIN_ID,
      rpcUrl: RPC_URL,
    });

    const params = await client.reputation.getScoreParams();
    console.log(`  Base score: ${params.baseScore}`);
    console.log(`  Success weight: ${params.successWeight}`);
    console.log(`  Slash penalty: ${params.slashPenalty}`);
    
    assert(params.baseScore > 0n, "Base score should be set");
  });

  it("should check isReputable", async () => {
    const client = AgentTrust.read({
      chainId: CHAIN_ID,
      rpcUrl: RPC_URL,
    });

    const reputable = await client.reputation.isReputable(ALICE_ADDR, 150n);
    console.log(`  Alice reputable (>= 150): ${reputable}`);
    assert(reputable, "Alice should be reputable at 150");
  });

  it("should get escrow count", async () => {
    const client = AgentTrust.read({
      chainId: CHAIN_ID,
      rpcUrl: RPC_URL,
    });

    if (client.escrow) {
      const count = await client.escrow.getEscrowCount();
      console.log(`  Escrow count: ${count}`);
    }
  });
});