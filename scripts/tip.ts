import "dotenv/config";
import { ethers } from "ethers";
import { createRequire } from "module";

function normalizePrivateKey(privateKey: string | undefined): string {
  if (!privateKey) throw new Error("PRIVATE_KEY is required in .env");
  const prefixed = privateKey.startsWith("0x") ? privateKey : `0x${privateKey}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(prefixed)) {
    throw new Error("PRIVATE_KEY must be a 32-byte hex string with 0x prefix");
  }
  return prefixed;
}

function assertAddress(address: string | undefined, label: string): string {
  if (!address) throw new Error(`${label} is required`);
  if (!ethers.isAddress(address)) throw new Error(`${label} is not a valid address: ${address}`);
  return address;
}

async function main(): Promise<void> {
  const rpcUrl = process.env.SEPOLIA_RPC_URL;
  if (!rpcUrl) throw new Error("SEPOLIA_RPC_URL is required in .env");
  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== 11155111) {
    throw new Error(`Connected chainId ${network.chainId.toString()} != 11155111 (Sepolia)`);
  }

  const privateKey = normalizePrivateKey(process.env.PRIVATE_KEY);
  const wallet = new ethers.Wallet(privateKey, provider);

  const [, , toArg, amountArg] = process.argv;
  const to = assertAddress(toArg, "TO address (arg)");
  const token = assertAddress(process.env.PYUSD_ADDRESS, "PYUSD_ADDRESS (.env)");
  const vaultAddress = assertAddress(process.env.TIPVAULT_ADDRESS, "TIPVAULT_ADDRESS (.env)");

  const dec = await new ethers.Contract(token, ["function decimals() view returns(uint8)"], provider).decimals();
  const amountHuman = amountArg || "0.5";
  const amount = ethers.parseUnits(amountHuman, dec);
  const nonceId = BigInt(Date.now());
  const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);

  const domain = { name: "TipStream", version: "1", chainId: 11155111, verifyingContract: vaultAddress };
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
  const message = { from: wallet.address, to, token, amount, nonceId, deadline } as const;
  const signature = await wallet.signTypedData(domain as any, types as any, message as any);
  // Load ABI via createRequire to work under ESM ts-node
  const req = createRequire(import.meta.url);
  const compiled = req("../artifacts/contracts/TipVault.sol/TipVault.json");
  const vault = new ethers.Contract(vaultAddress, compiled.abi, wallet);
  const tx = await vault.executeBatch([{ ...message, signature }]);
  console.log("executeBatch:", tx.hash);
  await tx.wait();
  console.log("Executed tip", amountHuman, "to", to);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});


