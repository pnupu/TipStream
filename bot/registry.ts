// Persistent registry: chatId/username -> address
// Stores a JSON file next to this module
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

type UserRecord = { chatId: number; username?: string; address: `0x${string}`; withdrawKey?: `0x${string}` };

const usernameToAddress: Map<string, `0x${string}`> = new Map();
const chatIdToAddress: Map<number, `0x${string}`> = new Map();
const chatIdToWithdrawKey: Map<number, `0x${string}`> = new Map();

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DB_FILE = path.join(moduleDir, "registry.json");
const DB_FILE = process.env.BOT_DB_PATH && process.env.BOT_DB_PATH.trim() !== "" ? process.env.BOT_DB_PATH : DEFAULT_DB_FILE;

function saveToDisk(): void {
  const users: UserRecord[] = [];
  for (const [chatId, address] of chatIdToAddress.entries()) {
    // Find username if any
    let username: string | undefined;
    let withdrawKey: `0x${string}` | undefined = chatIdToWithdrawKey.get(chatId);
    for (const [u, addr] of usernameToAddress.entries()) {
      if (addr === address) { username = u; break; }
    }
    // withdrawKey is stored per chatId via a hidden map on disk; read from shadow file if needed in future.
    users.push({ chatId, username, address, withdrawKey });
  }
  const data = JSON.stringify({ users }, null, 2);
  fs.writeFileSync(DB_FILE, data);
}

function loadFromDisk(): void {
  try {
    const data = fs.readFileSync(DB_FILE, "utf8");
    const parsed = JSON.parse(data) as { users?: UserRecord[] };
    (parsed.users || []).forEach((u) => {
      chatIdToAddress.set(u.chatId, u.address);
      if (u.username) usernameToAddress.set(u.username.toLowerCase(), u.address);
      if (u.withdrawKey) chatIdToWithdrawKey.set(u.chatId, u.withdrawKey);
    });
  } catch {
    // ignore if not found or invalid; will create on first save
  }
}

loadFromDisk();

export function setUserAddress(chatId: number, address: `0x${string}`, username?: string): void {
  chatIdToAddress.set(chatId, address);
  if (username) usernameToAddress.set(username.toLowerCase(), address);
  saveToDisk();
}

export function getAddressByChatId(chatId: number): `0x${string}` | undefined {
  return chatIdToAddress.get(chatId);
}

export function getAddressByUsername(username: string): `0x${string}` | undefined {
  return usernameToAddress.get(username.toLowerCase());
}

export function normalizeUsername(u?: string | null): string | undefined {
  if (!u) return undefined;
  if (u.startsWith("@")) return u.slice(1);
  return u;
}

export function setWithdrawKey(chatId: number, key: `0x${string}`): void {
  // naive validation
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error("Invalid private key format");
  chatIdToWithdrawKey.set(chatId, key);
  saveToDisk();
}

export function getWithdrawKey(chatId: number): `0x${string}` | undefined {
  return chatIdToWithdrawKey.get(chatId);
}


