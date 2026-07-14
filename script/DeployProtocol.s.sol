// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console} from "forge-std/Script.sol";
import {ReputationRegistry} from "../src/ReputationRegistry.sol";
import {AgentWallet} from "../src/AgentWallet.sol";
import {EscrowSettlement} from "../src/EscrowSettlement.sol";
import {PaymentChannel} from "../src/PaymentChannel.sol";
import {IAgentWallet} from "../src/interfaces/IAgentWallet.sol";

contract DeployProtocol is Script {
    function run() external returns (
        address reputationRegistry,
        address escrowSettlement,
        address paymentChannel
    ) {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address feeCollector = vm.envOr("FEE_COLLECTOR", msg.sender);

        vm.startBroadcast(deployerPrivateKey);

        // Layer 1: Deploy Reputation Registry
        ReputationRegistry registry = new ReputationRegistry();
        reputationRegistry = address(registry);

        // Layer 4: Deploy Escrow Settlement (linked to registry)
        EscrowSettlement escrow = new EscrowSettlement(reputationRegistry, feeCollector);
        escrowSettlement = address(escrow);

        // Layer 3: Deploy Payment Channel (same fee collector)
        PaymentChannel channel = new PaymentChannel(feeCollector);
        paymentChannel = address(channel);

        vm.stopBroadcast();

        console.log("=== AgentTrust Protocol Deployment ===");
        console.log("Chain: Base Sepolia (Testnet)");
        console.log("ReputationRegistry:", reputationRegistry);
        console.log("EscrowSettlement:", escrowSettlement);
        console.log("PaymentChannel:", paymentChannel);
        console.log("FeeCollector:", feeCollector);
        console.log("=====================================");
    }
}

/**
 * @title DeployAgentWallet
 * @notice Deploys a single AgentWallet for testing
 * @dev Run separately: forge script script/DeployAgentWallet.s.sol
 */
contract DeployAgentWallet is Script {
    function run() external returns (address wallet) {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address owner = vm.envAddress("WALLET_OWNER");
        address agent = vm.envAddress("WALLET_AGENT");
        address reputationRegistry = vm.envOr("REPUTATION_REGISTRY", address(0));

        vm.startBroadcast(deployerPrivateKey);

        // Default policy: 1 ETH max per tx, 5 ETH daily, no whitelists, no expiry
        IAgentWallet.Policy memory policy = IAgentWallet.Policy({
            maxSpendPerTx: 1 ether,
            dailySpendLimit: 5 ether,
            serviceWhitelist: new address[](0),
            tokenWhitelist: new address[](0),
            expiryTimestamp: 0,
            requiresReputation: false,
            minCounterpartyScore: 0
        });

        AgentWallet agentWallet = new AgentWallet(owner, agent, policy, reputationRegistry);
        wallet = address(agentWallet);

        vm.stopBroadcast();

        console.log("AgentWallet deployed:", wallet);
        console.log("  Owner:", owner);
        console.log("  Agent:", agent);
    }
}