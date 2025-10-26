import "dotenv/config";
import { JsonRpcProvider, Wallet, Contract } from "ethers";
import { createServer } from "http";
import { takeUpTo, enqueue as enqueueLocal } from "./queue.ts";
import { pushDead } from "./deadletter.ts";
import type { SignedTip } from "./types.ts";
import { createRequire } from "module";

const RPC = process.env.SEPOLIA_RPC_URL!;
const KEY = process.env.PRIVATE_KEY!;
const VAULT = process.env.TIPVAULT_ADDRESS!;

const provider = new JsonRpcProvider(RPC);
const wallet = new Wallet(KEY, provider);
const req = createRequire(import.meta.url);
// Load compiled ABI via CJS require to avoid ESM JSON assertion issues
const compiled = req("../artifacts/contracts/TipVault.sol/TipVault.json");
const vault = new Contract(VAULT, compiled.abi, wallet);

async function verifyLocally(t: SignedTip): Promise<boolean> {
  // light client: ask contract if nonce used? (optional) – kept simple for speed
  return true;
}

const EVVM_ADDRESS = process.env.EVVM_ADDRESS as `0x${string}` | undefined;
const ADAPTER_ADDRESS = process.env.EVVM_ADAPTER_ADDRESS as `0x${string}` | undefined;
const RELAYER_BATCH_MS = Number(process.env.RELAYER_BATCH_MS || 1500);
const RELAYER_HTTP_PORT = Number(process.env.RELAYER_HTTP_PORT || 0);

async function loop() {
  const batch: SignedTip[] = takeUpTo(50);
  if (batch.length) {
    try {
      console.log(
        `[relayer] processing batch size=${batch.length} route=${EVVM_ADDRESS && ADAPTER_ADDRESS ? "evvm" : "direct"}`
      );
      for (let i = 0; i < Math.min(batch.length, 3); i++) {
        const t = batch[i];
        console.log(
          `[relayer] tip #${i + 1} from=${t.from} to=${t.to} amount=${t.amount.toString()} nonceId=${t.nonceId.toString()}`
        );
      }
      if (EVVM_ADDRESS && ADAPTER_ADDRESS) {
        // EVVM core execute(adapter, data) — using a generic minimal ABI
        const adapter = new Contract(ADAPTER_ADDRESS, [
          "function executeTips(address vault, (address from,address to,address token,uint256 amount,uint256 nonceId,uint256 deadline,bytes signature)[] tips)"
        ], wallet);
        const data = adapter.interface.encodeFunctionData("executeTips", [VAULT, batch]);
        console.log(`[relayer] EVVM.execute target=${ADAPTER_ADDRESS} vault=${VAULT} calldataBytes=${data.length/2 - 1}`);
        const evvm = new Contract(EVVM_ADDRESS, [
          "function execute(address target, bytes calldata data) external returns (bytes memory)"
        ], wallet);
        const tx = await (evvm as any).execute(ADAPTER_ADDRESS, data);
        console.log("EVVM.execute sent:", tx.hash);
        const r = await tx.wait();
        const gasUsed = (r as any)?.gasUsed?.toString?.() || "?";
        console.log("mined in block", r.blockNumber, "gasUsed", gasUsed);
      } else {
        const tx = await (vault as any).executeBatch(batch);
        console.log("executeBatch sent:", tx.hash);
        const r = await tx.wait();
        const gasUsed = (r as any)?.gasUsed?.toString?.() || "?";
        console.log("mined in block", r.blockNumber, "gasUsed", gasUsed);
      }
    } catch (e: any) {
      console.error("Relayer error:", e?.reason || e?.message || e);
      pushDead(e?.reason || e?.message || String(e), batch.length);
    }
  }
  setTimeout(loop, RELAYER_BATCH_MS);
}

loop();

// Optional HTTP queue for cross-process enqueue
if (RELAYER_HTTP_PORT > 0) {
  const server = createServer((req, res) => {
    if (req.method === "POST" && req.url === "/enqueue") {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        try {
          const parsed = JSON.parse(body);
          const tip = parsed?.tip as any;
          if (!tip || !tip.from || !tip.to || !tip.token || !tip.amount || !tip.nonceId || !tip.deadline || !tip.signature) {
            res.statusCode = 400; res.end("invalid tip"); return;
          }
          // normalize numeric fields to BigInt
          try {
            tip.amount = BigInt(tip.amount);
            tip.nonceId = BigInt(tip.nonceId);
            tip.deadline = BigInt(tip.deadline);
          } catch {
            // keep as-is; ethers can accept decimal strings too
          }
          // push into in-process queue used by relayer
          enqueueLocal(tip);
          console.log(
            `[relayer] http enqueue from=${tip.from} to=${tip.to} amount=${tip.amount} nonceId=${tip.nonceId}`
          );
          res.statusCode = 200; res.end("ok");
        } catch (e) {
          console.error("[relayer] http enqueue error:", e);
          res.statusCode = 400; res.end("bad json");
        }
      });
    } else {
      res.statusCode = 404; res.end("not found");
    }
  });
  server.listen(RELAYER_HTTP_PORT, () => {
    console.log(`Relayer HTTP listening on :${RELAYER_HTTP_PORT} route=${EVVM_ADDRESS && ADAPTER_ADDRESS ? "evvm" : "direct"} batchMs=${RELAYER_BATCH_MS}`);
  });
}


