import "dotenv/config";
import hre from "hardhat";
import { ethers } from "ethers";

async function main() {
  const provider = new ethers.JsonRpcProvider(process.env.SEPOLIA_RPC_URL!);
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== 11155111) throw new Error("RPC must be Sepolia");
  const key = process.env.PRIVATE_KEY!;
  const wallet = new ethers.Wallet(key, provider);

  const Adapter = await hre.ethers.getContractFactory("EvvmTipAdapter", wallet as any);
  const adapter = await Adapter.deploy();
  await adapter.waitForDeployment();
  console.log("EvvmTipAdapter:", await adapter.getAddress());
}

main().catch((e) => { console.error(e); process.exit(1); });


