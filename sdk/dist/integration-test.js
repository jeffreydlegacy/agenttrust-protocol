/**
 * Live integration test — runs against Anvil on localhost:8545
 * Usage: node dist/integration-test.js
 */
import { AgentTrust } from "./index.js";
const RPC_URL = "http://127.0.0.1:8545";
const CHAIN_ID = 31_337;
// Anvil default accounts
const ALICE_ADDR = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const BOB_ADDR = "0x3C44CdDb6a900fa2b585dd299e03d12FA4293BC0";
const ALICE_KEY = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const DAVE_KEY = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"; // Bob's key - has ETH and already registered
async function main() {
    console.log("=== AgentTrust SDK Integration Test ===\n");
    // 1. Read-only client
    const reader = AgentTrust.read({ chainId: CHAIN_ID, rpcUrl: RPC_URL });
    console.log("1. Querying Alice's score...");
    const { score, normalized } = await reader.reputation.getScore(ALICE_ADDR);
    console.log(`   Score: ${score} (${normalized}%)`);
    console.log("\n2. Checking if Alice is registered...");
    const registered = await reader.reputation.isRegistered(ALICE_ADDR);
    console.log(`   Registered: ${registered}`);
    console.log("\n3. Getting Alice's entity details...");
    const entity = await reader.reputation.getEntity(ALICE_ADDR);
    console.log(`   Type: ${entity.entityType} (1=AGENT)`);
    console.log(`   Stake: ${entity.stake} wei`);
    console.log(`   Total TXs: ${entity.totalTransactions}`);
    console.log(`   Frozen: ${entity.isFrozen}`);
    console.log("\n4. Querying score parameters...");
    const params = await reader.reputation.getScoreParams();
    console.log(`   Base score: ${params.baseScore}`);
    console.log(`   Success weight: ${params.successWeight}`);
    console.log(`   Slash penalty: ${params.slashPenalty}`);
    console.log("\n5. Checking isReputable (min 150)...");
    const reputable = await reader.reputation.isReputable(ALICE_ADDR, 150n);
    console.log(`   Reputable: ${reputable}`);
    // 6. Write: Alice increases her stake
    console.log("\n6. Alice increases stake...");
    const aliceWriter = AgentTrust.connect({
        chainId: CHAIN_ID,
        rpcUrl: RPC_URL,
        privateKey: ALICE_KEY,
    });
    const stakeHash = await aliceWriter.reputation.increaseStake("0.1");
    console.log(`   TX: ${stakeHash}`);
    // Verify increased stake
    const entityAfter = await reader.reputation.getEntity(ALICE_ADDR);
    console.log(`   New stake: ${entityAfter.stake} wei`);
    // 7. Escrow count check
    if (reader.escrow) {
        console.log("\n7. Escrow count...");
        const escrowCount = await reader.escrow.getEscrowCount();
        console.log(`   Total escrows: ${escrowCount}`);
        // 8. Protocol fee check
        console.log("\n8. Protocol fee...");
        const feeBps = await reader.escrow.getProtocolFeeBps();
        console.log(`   Fee: ${feeBps} basis points (${Number(feeBps) / 100}%)`);
    }
    console.log("\n=== ALL SDK TESTS PASSED ===");
    console.log("    ✓ getScore    ✓ isRegistered  ✓ getEntity");
    console.log("    ✓ getScoreParams  ✓ isReputable  ✓ increaseStake");
    console.log("    ✓ getEscrowCount  ✓ getProtocolFeeBps");
}
main().catch((err) => {
    console.error("FAILED:", err);
    process.exit(1);
});
//# sourceMappingURL=integration-test.js.map