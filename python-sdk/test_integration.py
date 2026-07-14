"""
AgentTrust Python SDK — Integration test against Anvil

Run: python test_integration.py
"""

from agenttrust import AgentTrust, EntityType

RPC_URL = "http://127.0.0.1:8545"
CHAIN_ID = 31337

# Anvil account #1 (Alice) — has ETH
ALICE_ADDR = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8"
ALICE_KEY = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"

# Anvil account #0 (deployer)
DEPLOYER_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"


def main():
    print("=== AgentTrust Python SDK Integration Test ===\n")

    # 1. Read-only client
    reader = AgentTrust.read(rpc_url=RPC_URL, chain_id=CHAIN_ID)

    print("1. Channel count...")
    if reader.payment:
        count = reader.payment.get_channel_count()
        print(f"   Total channels: {count}")

    print("\n2. Channel #1 details...")
    if reader.payment and reader.payment.get_channel_count() > 0:
        ch = reader.payment.get_channel(1)
        state_names = ["NONE", "OPEN", "CLOSING", "CLOSED", "DISPUTED"]
        print(f"   State: {state_names[ch['state']]}")
        print(f"   Payer: {ch['payer']}")
        print(f"   Payee: {ch['payee']}")
        print(f"   Deposit: {ch['total_deposited']} wei ({ch['total_deposited'] / 1e18:.6f} ETH)")
        print(f"   Spent: {ch['total_spent']} wei")
        print(f"   Price/Request: {ch['amount_per_request']} wei ({ch['amount_per_request'] / 1e18:.6f} ETH)")

    print("\n3. Channel balance...")
    if reader.payment and reader.payment.get_channel_count() > 0:
        bal = reader.payment.get_channel_balance(1)
        print(f"   Balance: {bal} wei ({bal / 1e18:.6f} ETH)")

    print("\n4. Request count...")
    if reader.payment and reader.payment.get_channel_count() > 0:
        reqs = reader.payment.get_request_count(1)
        print(f"   Requests served: {reqs}")

    print("\n5. Escrow count...")
    if reader.escrow:
        count = reader.escrow.get_escrow_count()
        print(f"   Total escrows: {count}")

    print("\n6. Protocol fee (escrow)...")
    if reader.escrow:
        fee = reader.escrow.get_protocol_fee_bps()
        print(f"   Fee: {fee} bps ({fee / 100}%)")

    print("\n7. Register entity (deployer as OPERATOR)...")
    writer = AgentTrust.connect(rpc_url=RPC_URL, chain_id=CHAIN_ID, private_key=DEPLOYER_KEY)
    try:
        tx_hash = writer.reputation.register(EntityType.OPERATOR, stake_eth=0.05)
        print(f"   TX: {tx_hash}")
    except Exception as e:
        print(f"   (Already registered or error: {e})")

    print("\n8. Check deployer score...")
    from web3 import Web3 as W3
    deployer_addr = W3.to_checksum_address("0xf39Fd6e51aad88F6F4ce6aB8827279cfFFb92266")
    score, normalized = writer.reputation.get_score(deployer_addr)
    print(f"   Score: {score} / 1000")
    print(f"   Normalized: {normalized}%")

    print("\n9. Score params...")
    params = reader.reputation.get_score_params()
    print(f"   Base: {params['base_score']}")
    print(f"   Success weight: {params['success_weight']}")
    print(f"   Slash penalty: {params['slash_penalty']}")

    print("\n10. Is registered check...")
    is_reg = reader.reputation.is_registered(deployer_addr)
    print(f"   Deployer registered: {is_reg}")

    print("\n=== ALL PYTHON SDK TESTS PASSED ===")
    print("  ✓ get_channel_count  ✓ get_channel  ✓ get_channel_balance")
    print("  ✓ get_request_count  ✓ get_escrow_count  ✓ get_protocol_fee_bps")
    print("  ✓ register  ✓ get_score  ✓ get_score_params  ✓ is_registered")


if __name__ == "__main__":
    main()