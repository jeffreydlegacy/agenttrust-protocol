"""
AgentTrust Protocol — Main Client

Provides AgentTrust.read() for read-only and AgentTrust.connect() for read+write.
"""

import json
import os
from pathlib import Path
from typing import Optional

from web3 import Web3
from eth_account import Account

from .types import EntityType, EscrowState, ChannelState
from .chains import CONTRACT_ADDRESSES

_ABI_DIR = Path(__file__).parent / "abis"


def _load_abi(name: str) -> list:
    with open(_ABI_DIR / f"{name}.json") as f:
        return json.load(f)


def _addr(a: str) -> str:
    """Ensure address is EIP-55 checksummed."""
    return Web3.to_checksum_address(a)


class ReputationRegistry:
    """On-chain reputation registry client."""

    def __init__(self, w3: Web3, address: str, account: Optional[dict] = None):
        self._w3 = w3
        self._contract = w3.eth.contract(address=address, abi=_load_abi("ReputationRegistry"))
        self._account = account

    def get_score(self, address: str) -> tuple[int, int]:
        """Get reputation score (0-1000) and normalized (0-100)."""
        result = self._contract.functions.getScore(_addr(address)).call()
        return (result[0], result[1])

    def get_entity(self, address: str) -> dict:
        """Get full entity details."""
        r = self._contract.functions.getEntity(_addr(address)).call()
        return {
            "entity_type": int(r[0]),
            "metadata_hash": r[1].hex(),
            "stake": r[2],
            "total_transactions": int(r[3]),
            "successful_txs": int(r[4]),
            "slash_count": int(r[5]),
            "registered_at": int(r[6]),
            "last_active_at": int(r[7]),
            "is_frozen": bool(r[8]),
        }

    def is_registered(self, address: str) -> bool:
        return self._contract.functions.isRegistered(_addr(address)).call()

    def is_reputable(self, address: str, min_score: int) -> bool:
        return self._contract.functions.isReputable(_addr(address), min_score).call()

    def get_endorsement_count(self, address: str) -> int:
        return self._contract.functions.getEndorsementCount(_addr(address)).call()

    def get_score_params(self) -> dict:
        r = self._contract.functions.getScoreParams().call()
        return {
            "base_score": r[0],
            "stake_weight": r[1],
            "success_weight": r[2],
            "endorsement_weight": r[3],
            "slash_penalty": r[4],
            "longevity_max_bonus": r[5],
            "longevity_daily_rate": r[6],
        }

    def register(self, entity_type: EntityType, stake_eth: float, metadata_hash: str = "0x" + "00" * 32) -> str:
        """Register a new entity. Returns tx hash."""
        self._require_account()
        tx = self._contract.functions.register(
            int(entity_type), bytes.fromhex(metadata_hash[2:])
        ).build_transaction({
            "from": self._account["address"],
            "value": Web3.to_wei(stake_eth, "ether"),
            "nonce": self._w3.eth.get_transaction_count(self._account["address"]),
        })
        signed = Account.sign_transaction(tx, self._account["key"])
        return self._w3.eth.send_raw_transaction(signed.raw_transaction).hex()

    def endorse(self, target: str, stake_eth: float) -> str:
        """Endorse another entity. Returns tx hash."""
        self._require_account()
        tx = self._contract.functions.endorse(_addr(target)).build_transaction({
            "from": self._account["address"],
            "value": Web3.to_wei(stake_eth, "ether"),
            "nonce": self._w3.eth.get_transaction_count(self._account["address"]),
        })
        signed = Account.sign_transaction(tx, self._account["key"])
        return self._w3.eth.send_raw_transaction(signed.raw_transaction).hex()

    def increase_stake(self, amount_eth: float) -> str:
        self._require_account()
        tx = self._contract.functions.increaseStake().build_transaction({
            "from": self._account["address"],
            "value": Web3.to_wei(amount_eth, "ether"),
            "nonce": self._w3.eth.get_transaction_count(self._account["address"]),
        })
        signed = Account.sign_transaction(tx, self._account["key"])
        return self._w3.eth.send_raw_transaction(signed.raw_transaction).hex()

    def _require_account(self):
        if not self._account:
            raise ValueError("Private key required for write operations. Use AgentTrust.connect().")


class EscrowSettlement:
    """Escrow and settlement client."""

    def __init__(self, w3: Web3, address: str, account: Optional[dict] = None):
        self._w3 = w3
        self._contract = w3.eth.contract(address=address, abi=_load_abi("EscrowSettlement"))
        self._account = account

    def get_escrow(self, escrow_id: int) -> dict:
        r = self._contract.functions.getEscrow(escrow_id).call()
        return {
            "state": int(r[0]),
            "payer": r[1],
            "payee": r[2],
            "token": r[3],
            "amount": r[4],
            "protocol_fee": r[5],
            "service_hash": r[6].hex(),
            "result_hash": r[7].hex(),
            "created_at": int(r[8]),
            "deadline": int(r[9]),
            "grace_period": int(r[10]),
            "dispute_id": int(r[11]),
        }

    def get_escrow_count(self) -> int:
        return self._contract.functions.getEscrowCount().call()

    def get_protocol_fee_bps(self) -> int:
        return self._contract.functions.protocolFeeBps().call()

    def open_escrow(self, payee: str, amount_eth: float, deadline_seconds: int, grace_period_seconds: int, service_hash: str = "0x" + "00" * 32) -> str:
        self._require_account()
        import time
        deadline = int(time.time()) + deadline_seconds
        tx = self._contract.functions.openEscrow(
            payee, "0x0000000000000000000000000000000000000000",
            Web3.to_wei(amount_eth, "ether"), deadline, grace_period_seconds,
            bytes.fromhex(service_hash[2:]),
        ).build_transaction({
            "from": self._account["address"],
            "value": Web3.to_wei(amount_eth, "ether"),
            "nonce": self._w3.eth.get_transaction_count(self._account["address"]),
        })
        signed = Account.sign_transaction(tx, self._account["key"])
        return self._w3.eth.send_raw_transaction(signed.raw_transaction).hex()

    def deliver_service(self, escrow_id: int, result_hash: str) -> str:
        self._require_account()
        tx = self._contract.functions.deliverService(
            escrow_id, bytes.fromhex(result_hash[2:])
        ).build_transaction({
            "from": self._account["address"],
            "nonce": self._w3.eth.get_transaction_count(self._account["address"]),
        })
        signed = Account.sign_transaction(tx, self._account["key"])
        return self._w3.eth.send_raw_transaction(signed.raw_transaction).hex()

    def confirm_delivery(self, escrow_id: int) -> str:
        self._require_account()
        tx = self._contract.functions.confirmDelivery(escrow_id).build_transaction({
            "from": self._account["address"],
            "nonce": self._w3.eth.get_transaction_count(self._account["address"]),
        })
        signed = Account.sign_transaction(tx, self._account["key"])
        return self._w3.eth.send_raw_transaction(signed.raw_transaction).hex()

    def claim_refund(self, escrow_id: int) -> str:
        self._require_account()
        tx = self._contract.functions.claimRefund(escrow_id).build_transaction({
            "from": self._account["address"],
            "nonce": self._w3.eth.get_transaction_count(self._account["address"]),
        })
        signed = Account.sign_transaction(tx, self._account["key"])
        return self._w3.eth.send_raw_transaction(signed.raw_transaction).hex()

    def _require_account(self):
        if not self._account:
            raise ValueError("Private key required. Use AgentTrust.connect().")


class PaymentChannel:
    """Streaming micropayment channel client."""

    def __init__(self, w3: Web3, address: str, account: Optional[dict] = None):
        self._w3 = w3
        self._contract = w3.eth.contract(address=address, abi=_load_abi("PaymentChannel"))
        self._account = account

    def get_channel(self, channel_id: int) -> dict:
        r = self._contract.functions.getChannel(channel_id).call()
        return {
            "state": int(r[0]),
            "payer": r[1],
            "payee": r[2],
            "token": r[3],
            "amount_per_request": r[4],
            "total_deposited": r[5],
            "total_spent": r[6],
            "payer_withdrawn": r[7],
            "payee_withdrawn": r[8],
            "opened_at": int(r[9]),
            "closes_at": int(r[10]),
            "challenge_period": int(r[11]),
            "close_initiated_at": int(r[12]),
            "last_payment_at": int(r[13]),
            "protocol_fee_bps": int(r[14]),
        }

    def get_channel_count(self) -> int:
        return self._contract.functions.getChannelCount().call()

    def get_channel_balance(self, channel_id: int) -> int:
        return self._contract.functions.getChannelBalance(channel_id).call()

    def get_request_count(self, channel_id: int) -> int:
        return self._contract.functions.getRequestCount(channel_id).call()

    def open_channel(self, payee: str, deposit_eth: float, price_per_request_eth: float,
                     challenge_period_seconds: int, duration_seconds: int = 0) -> str:
        self._require_account()
        tx = self._contract.functions.openChannel(
            payee, "0x0000000000000000000000000000000000000000",
            Web3.to_wei(deposit_eth, "ether"),
            Web3.to_wei(price_per_request_eth, "ether"),
            duration_seconds, challenge_period_seconds,
        ).build_transaction({
            "from": self._account["address"],
            "value": Web3.to_wei(deposit_eth, "ether"),
            "nonce": self._w3.eth.get_transaction_count(self._account["address"]),
        })
        signed = Account.sign_transaction(tx, self._account["key"])
        return self._w3.eth.send_raw_transaction(signed.raw_transaction).hex()

    def request_close(self, channel_id: int) -> str:
        self._require_account()
        tx = self._contract.functions.requestClose(channel_id).build_transaction({
            "from": self._account["address"],
            "nonce": self._w3.eth.get_transaction_count(self._account["address"]),
        })
        signed = Account.sign_transaction(tx, self._account["key"])
        return self._w3.eth.send_raw_transaction(signed.raw_transaction).hex()

    def finalize_close(self, channel_id: int) -> str:
        self._require_account()
        tx = self._contract.functions.finalizeClose(channel_id).build_transaction({
            "from": self._account["address"],
            "nonce": self._w3.eth.get_transaction_count(self._account["address"]),
        })
        signed = Account.sign_transaction(tx, self._account["key"])
        return self._w3.eth.send_raw_transaction(signed.raw_transaction).hex()

    def _require_account(self):
        if not self._account:
            raise ValueError("Private key required. Use AgentTrust.connect().")


class AgentTrust:
    """Main AgentTrust client. Use .read() or .connect() to create."""

    def __init__(self, w3: Web3, registry_addr: str, escrow_addr: Optional[str] = None,
                 channel_addr: Optional[str] = None, account: Optional[dict] = None):
        self.reputation = ReputationRegistry(w3, registry_addr, account)
        self.escrow = EscrowSettlement(w3, escrow_addr, account) if escrow_addr else None
        self.payment = PaymentChannel(w3, channel_addr, account) if channel_addr else None
        self._w3 = w3

    @classmethod
    def read(cls, rpc_url: str = "http://127.0.0.1:8545", chain_id: int = 31337,
             registry_address: Optional[str] = None, escrow_address: Optional[str] = None,
             channel_address: Optional[str] = None) -> "AgentTrust":
        """Create a read-only client (no wallet needed)."""
        w3 = Web3(Web3.HTTPProvider(rpc_url))
        addrs = CONTRACT_ADDRESSES.get(chain_id, {})
        return cls(
            w3,
            registry_address or addrs.get("reputation_registry"),
            escrow_address or addrs.get("escrow_settlement"),
            channel_address or addrs.get("payment_channel"),
        )

    @classmethod
    def connect(cls, rpc_url: str = "http://127.0.0.1:8545", chain_id: int = 31337,
                private_key: str = None,
                registry_address: Optional[str] = None, escrow_address: Optional[str] = None,
                channel_address: Optional[str] = None) -> "AgentTrust":
        """Create a read + write client with wallet."""
        if not private_key:
            raise ValueError("private_key required for AgentTrust.connect()")
        w3 = Web3(Web3.HTTPProvider(rpc_url))
        acct = Account.from_key(private_key)
        account = {"address": acct.address, "key": private_key}
        addrs = CONTRACT_ADDRESSES.get(chain_id, {})
        return cls(
            w3,
            registry_address or addrs.get("reputation_registry"),
            escrow_address or addrs.get("escrow_settlement"),
            channel_address or addrs.get("payment_channel"),
            account=account,
        )