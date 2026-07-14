"""
AgentTrust Protocol — Types
"""

from enum import IntEnum


class EntityType(IntEnum):
    NONE = 0
    AGENT = 1
    OPERATOR = 2
    SERVICE = 3


class EscrowState(IntEnum):
    NONE = 0
    OPEN = 1
    DELIVERED = 2
    COMPLETED = 3
    REFUNDED = 4
    DISPUTED = 5
    RESOLVED = 6


class ChannelState(IntEnum):
    NONE = 0
    OPEN = 1
    CLOSING = 2
    CLOSED = 3
    DISPUTED = 4