import "dotenv/config";
import TelegramBot from "node-telegram-bot-api";
import { enqueue } from "../relayer/queue.ts";
import { ethers } from "ethers";
import { getAddressByUsername, setUserAddress, getAddressByChatId, normalizeUsername, setWithdrawKey, getWithdrawKey } from "./registry.ts";
import { createRequire } from "module";

function normalizePrivateKey(privateKey?: string): string {
  if (!privateKey) throw new Error("TIPPER_PRIVATE_KEY or PRIVATE_KEY missing");
  const prefixed = privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(prefixed)) {
    throw new Error("Private key must be 0x + 64 hex chars");
  }
  return prefixed;
}

const bot = new TelegramBot(process.env.TELEGRAM_BOT_TOKEN!, { polling: true });
const req = createRequire(import.meta.url);

async function sendTipFlow(to: `0x${string}`, amountStr: string, msg: any): Promise<void> {
  const rpc = process.env.SEPOLIA_RPC_URL!;
  const provider = new ethers.JsonRpcProvider(rpc);
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== 11155111) throw new Error("RPC must be Sepolia");

  const tipperKey = normalizePrivateKey(process.env.TIPPER_PRIVATE_KEY || process.env.PRIVATE_KEY);
  const tipper = new ethers.Wallet(tipperKey, provider);

  const token = process.env.PYUSD_ADDRESS as `0x${string}`;
  const dec = await new ethers.Contract(token, ["function decimals() view returns(uint8)"], provider).decimals();
  const amount = ethers.parseUnits(amountStr, dec);
  const nonceId = BigInt(Date.now());
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);

  const domain = { name: "TipStream", version: "1", chainId: Number(network.chainId), verifyingContract: process.env.TIPVAULT_ADDRESS! };
  const types = {
    Tip: [
      { name: "from", type: "address" },
      { name: "to", type: "address" },
      { name: "token", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "nonceId", type: "uint256" },
      { name: "deadline", type: "uint256" },
    ],
  } as const;
  const message = { from: tipper.address, to, token, amount, nonceId, deadline } as const;
  const signature = await tipper.signTypedData(domain as any, types as any, message as any);

  const relayerUrl = process.env.RELAYER_HTTP_URL;
  if (relayerUrl) {
    try {
      const payloadTip = {
        from: message.from,
        to: message.to,
        token: message.token,
        amount: message.amount.toString(),
        nonceId: message.nonceId.toString(),
        deadline: message.deadline.toString(),
        signature,
      };
      await fetch(`${relayerUrl}/enqueue`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tip: payloadTip }),
      });
      await bot.sendMessage(msg.chat.id, `Signed and queued tip: ${amountStr} → ${to}`);
    } catch (e: any) {
      await bot.sendMessage(msg.chat.id, `Queue error, falling back local: ${e?.message || e}`);
      enqueue({ ...message, signature } as any);
    }
  } else {
    enqueue({ ...message, signature } as any);
    await bot.sendMessage(msg.chat.id, `Signed and queued tip: ${amountStr} → ${to}`);
  }

  if (process.env.BOT_RELAY_IMMEDIATELY === "true") {
    const relayerKey = normalizePrivateKey(process.env.RELAYER_PRIVATE_KEY || process.env.PRIVATE_KEY);
    const relayer = new ethers.Wallet(relayerKey, provider);
    const compiled = req("../artifacts/contracts/TipVault.sol/TipVault.json");
    const vault = new ethers.Contract(process.env.TIPVAULT_ADDRESS!, compiled.abi, relayer);
    const tx = await vault.executeBatch([{ ...message, signature }]);
    await bot.sendMessage(msg.chat.id, `Relayed executeBatch: ${tx.hash}`);
  }
}

bot.onText(/\/start/, async (msg) => {
  bot.sendMessage(
    msg.chat.id,
    "TipStream bot ready.\nCommands:\n/register 0xYourAddress\n/setkey 0xPrivateKey (recipient withdraw key)\n/whoami\n/balance\n/withdraw 0.01\n/tip 0xRecipient 0.01\n/tip @username 0.01\n/spam @username 5 0.01 (burst demo)\n/spam @username 0.01 (defaults to 5 tips)\nBot signs EIP-712 and relays."
  );
});
bot.onText(/\/register (0x[a-fA-F0-9]{40})/, async (msg, match) => {
  try {
    const addr = match?.[1] as `0x${string}`;
    const username = normalizeUsername(msg.from?.username);
    setUserAddress(msg.chat.id, addr, username);
    await bot.sendMessage(msg.chat.id, `Registered ${addr}`);
  } catch (e: any) {
    await bot.sendMessage(msg.chat.id, `Error: ${e?.message || e}`);
  }
});

bot.onText(/\/whoami/, async (msg) => {
  const addr = getAddressByChatId(msg.chat.id);
  await bot.sendMessage(msg.chat.id, addr ? `Your address: ${addr}` : "No address registered. Use /register 0x...");
});

bot.onText(/\/setkey (0x[0-9a-fA-F]{64})/, async (msg, match) => {
  try {
    const key = match?.[1] as `0x${string}`;
    setWithdrawKey(msg.chat.id, key);
    await bot.sendMessage(msg.chat.id, `Withdraw key set`);
  } catch (e: any) {
    await bot.sendMessage(msg.chat.id, `Error: ${e?.message || e}`);
  }
});

bot.onText(/\/balance/, async (msg) => {
  try {
    const addr = getAddressByChatId(msg.chat.id);
    if (!addr) { await bot.sendMessage(msg.chat.id, "No address registered. Use /register 0x..."); return; }
    const rpc = process.env.SEPOLIA_RPC_URL!;
    const provider = new ethers.JsonRpcProvider(rpc);
    const token = process.env.PYUSD_ADDRESS as `0x${string}`;
    const dec = await new ethers.Contract(token, ["function decimals() view returns(uint8)"], provider).decimals();
    const vault = new ethers.Contract(process.env.TIPVAULT_ADDRESS!, ["function balances(address,address) view returns(uint256)"], provider);
    const bal = await vault.balances(token, addr);
    await bot.sendMessage(msg.chat.id, `Vault balance: ${ethers.formatUnits(bal, dec)}`);
  } catch (e: any) {
    await bot.sendMessage(msg.chat.id, `Error: ${e?.message || e}`);
  }
});

bot.onText(/\/withdraw ([0-9.]+)/, async (msg, match) => {
  try {
    const addr = getAddressByChatId(msg.chat.id);
    if (!addr) { await bot.sendMessage(msg.chat.id, "No address registered. Use /register 0x..."); return; }
    const key = getWithdrawKey(msg.chat.id);
    if (!key) { await bot.sendMessage(msg.chat.id, "No withdraw key set. Use /setkey 0x..."); return; }
    const amountStr = match?.[1] || "0.01";
    const rpc = process.env.SEPOLIA_RPC_URL!;
    const provider = new ethers.JsonRpcProvider(rpc);
    const token = process.env.PYUSD_ADDRESS as `0x${string}`;
    const dec = await new ethers.Contract(token, ["function decimals() view returns(uint8)"], provider).decimals();
    const amount = ethers.parseUnits(amountStr, dec);
    const w = new ethers.Wallet(key, provider);
    const vault = new ethers.Contract(process.env.TIPVAULT_ADDRESS!, ["function withdraw(address token, uint256 amount)"], w);
    const tx = await vault.withdraw(token, amount);
    await bot.sendMessage(msg.chat.id, `Withdraw tx: ${tx.hash}`);
  } catch (e: any) {
    await bot.sendMessage(msg.chat.id, `Error: ${e?.message || e}`);
  }
});

// /tip @username amount
bot.onText(/\/tip\s+@([A-Za-z0-9_]+)\s+([0-9.]+)/, async (msg, match) => {
  const resolved = getAddressByUsername(match?.[1] || "");
  if (!resolved) {
    await bot.sendMessage(msg.chat.id, `No address registered for @${match?.[1]}`);
    return;
  }
  await sendTipFlow(resolved as `0x${string}`, match?.[2] as string, msg);
});

// /spam @username count amount — burst tips to demo async nonces
bot.onText(/\/spam\s+@([A-Za-z0-9_]+)\s+(\d+)\s+([0-9.]+)/, async (msg, match) => {
  const user = match?.[1];
  const count = Math.min(parseInt(match?.[2] || "3", 10), 10);
  const amt = match?.[3] || "0.01";
  const to = user ? getAddressByUsername(user) : undefined;
  if (!to) { await bot.sendMessage(msg.chat.id, `No address registered for @${user}`); return; }
  for (let i = 0; i < count; i++) {
    await sendTipFlow(to as `0x${string}`, amt, msg);
  }
});

// /spam @username amount — short form, defaults to 5 tips
bot.onText(/\/spam\s+@([A-Za-z0-9_]+)\s+([0-9.]+)/, async (msg, match) => {
  const user = match?.[1];
  const amt = match?.[2] || "0.01";
  const count = 5;
  const to = user ? getAddressByUsername(user) : undefined;
  if (!to) { await bot.sendMessage(msg.chat.id, `No address registered for @${user}`); return; }
  for (let i = 0; i < count; i++) {
    await sendTipFlow(to as `0x${string}`, amt, msg);
  }
});


bot.onText(/\/tip (0x[a-fA-F0-9]{40}) ([0-9.]+)/, async (msg, match) => {
  try {
    const to = match?.[1] as `0x${string}`;
    const amountStr = match?.[2] || "0.01";
    await sendTipFlow(to, amountStr, msg);
  } catch (e: any) {
    await bot.sendMessage(msg.chat.id, `Error: ${e?.message || e}`);
  }
});


