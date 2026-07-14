"""
AgentTrust Protocol — Python SDK

On-chain reputation, wallets, and escrow for the autonomous agent economy.

Example:
    from agenttrust import AgentTrust

    # Read-only
    client = AgentTrust.read(rpc_url="http://127.0.0.1:8545")
    score = client.reputation.get_score("0x...")

    # Read + Write
    client = AgentTrust.connect(rpc_url="http://127.0.0.1:8545", private_key="0x...")
    client.reputation.register(EntityType.AGENT, stake_eth=0.05)
"""

from .client import AgentTrust
from .types import EntityType, EscrowState, ChannelState

__version__ = "0.1.0"
__all__ = ["AgentTrust", "EntityType", "EscrowState", "ChannelState"]