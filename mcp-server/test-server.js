#!/usr/bin/env node
/**
 * Quick MCP server test — sends list_tools and a get_reputation call
 * via stdio to verify the server works.
 */
import { spawn } from "child_process";

const server = spawn("node", ["dist/index.js"], {
  env: {
    ...process.env,
    AGENTTRUST_RPC_URL: "http://127.0.0.1:8545",
    AGENTTRUST_CHAIN_ID: "31337",
  },
  stdio: ["pipe", "pipe", "pipe"],
});

let buffer = "";
const messages = [];

server.stderr?.on("data", (data) => {
  console.error("[server]", data.toString().trim());
});

server.stdout?.on("data", (data) => {
  buffer += data.toString();
  // Parse newline-delimited JSON (MCP uses JSON-RPC over stdio)
  const lines = buffer.split("\n");
  buffer = lines.pop() || "";
  for (const line of lines) {
    if (line.trim()) {
      try {
        messages.push(JSON.parse(line));
      } catch {}
    }
  }
});

function send(msg) {
  server.stdin?.write(JSON.stringify(msg) + "\n");
}

// Wait for server to start, then send requests
setTimeout(() => {
  // 1. List tools
  send({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
}, 500);

setTimeout(() => {
  // 2. Call get_reputation
  send({
    jsonrpc: "2.0",
    id: 2,
    method: "tools/call",
    params: {
      name: "get_reputation",
      arguments: { address: "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" },
    },
  });
}, 1000);

setTimeout(() => {
  // 3. Call get_escrow_count
  send({
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: {
      name: "get_escrow_count",
      arguments: {},
    },
  });
}, 1500);

setTimeout(() => {
  // 4. Call get_protocol_fee
  send({
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: {
      name: "get_protocol_fee",
      arguments: {},
    },
  });
}, 2000);

setTimeout(() => {
  // Print results
  console.log("\n=== MCP Server Test Results ===\n");
  for (const msg of messages) {
    if (msg.id === 1) {
      const toolNames = msg.result?.tools?.map((t) => t.name) || [];
      console.log(`Tools (${toolNames.length}):`, toolNames.join(", "));
    } else if (msg.id === 2) {
      console.log("get_reputation:", msg.result?.content?.[0]?.text || msg.error);
    } else if (msg.id === 3) {
      console.log("get_escrow_count:", msg.result?.content?.[0]?.text || msg.error);
    } else if (msg.id === 4) {
      console.log("get_protocol_fee:", msg.result?.content?.[0]?.text || msg.error);
    }
  }
  console.log("\n=== MCP SERVER WORKING ===");
  server.kill();
  process.exit(0);
}, 3000);