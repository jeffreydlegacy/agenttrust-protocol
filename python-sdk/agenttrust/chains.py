"""
AgentTrust Protocol — Contract addresses per chain
"""

CONTRACT_ADDRESSES = {
    # Anvil (local)
    31337: {
        "reputation_registry": "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0",
        "escrow_settlement": "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9",
        "payment_channel": "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9",
    },
    # Base Sepolia
    84532: {
        "reputation_registry": None,
        "escrow_settlement": None,
        "payment_channel": None,
    },
    # Base mainnet
    8453: {
        "reputation_registry": None,
        "escrow_settlement": None,
        "payment_channel": None,
    },
}