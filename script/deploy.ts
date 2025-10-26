import "dotenv/config";
import hre from "hardhat";
import { ethers } from "ethers";

async function main() {
  // Preflight: provider, chainId, wallet, balance
  const provider = new ethers.JsonRpcProvider(process.env.SEPOLIA_RPC_URL!);
  const network = await provider.getNetwork();
  if (Number(network.chainId) !== 11155111) {
    throw new Error(`Connected chainId ${network.chainId.toString()} != 11155111 (Sepolia)`);
  }
  const key = process.env.PRIVATE_KEY;
  if (!key) throw new Error("PRIVATE_KEY missing");
  const wallet = new ethers.Wallet(key, provider);
  const bal = await provider.getBalance(wallet.address);
  if (bal === 0n) {
    throw new Error(`Deployer ${wallet.address} has 0 ETH on Sepolia`);
  }

  const TipVault = await hre.ethers.getContractFactory("TipVault", wallet as any);
  const vault = await TipVault.deploy();
  await vault.waitForDeployment();
  console.log("TipVault:", await vault.getAddress());
}

main().catch((e) => { console.error(e); process.exit(1); });


