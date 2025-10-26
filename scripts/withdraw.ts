import "dotenv/config";
import { ethers } from "ethers";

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

  const selectedKey = process.env.WITHDRAW_PRIVATE_KEY || process.env.PRIVATE_KEY;
  const privateKey = normalizePrivateKey(selectedKey);
  const wallet = new ethers.Wallet(privateKey, provider);

  const args = process.argv.slice(2);
  const tokenArg = args.length >= 2 ? args[0] : undefined;
  const amountArg = args.length === 1 ? args[0] : args[1];
  const tokenAddress = assertAddress(tokenArg || process.env.PYUSD_ADDRESS, "TOKEN (arg) or PYUSD_ADDRESS (.env)");
  const dec = await new ethers.Contract(tokenAddress, ["function decimals() view returns(uint8)"], provider).decimals();
  const amountHuman = amountArg || "0.5";
  const amountWei = ethers.parseUnits(amountHuman, dec);

  const vaultAddress = assertAddress(process.env.TIPVAULT_ADDRESS, "TIPVAULT_ADDRESS (.env)");
  const vault = new ethers.Contract(vaultAddress, ["function withdraw(address token, uint256 amount)"], wallet);
  const tx = await vault.withdraw(tokenAddress, amountWei);
  console.log("withdraw tx:", tx.hash);
  await tx.wait();
  console.log("Withdrawn", amountHuman);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});


