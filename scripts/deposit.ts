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

  const privateKey = normalizePrivateKey(process.env.PRIVATE_KEY);
  const wallet = new ethers.Wallet(privateKey, provider);

  // CLI: token amount
  const [, , tokenArg, amountArg] = process.argv;
  const tokenAddress = assertAddress(tokenArg || process.env.PYUSD_ADDRESS, "TOKEN (arg) or PYUSD_ADDRESS (.env)");
  const amountHuman = amountArg || "10";

  const erc20 = new ethers.Contract(
    tokenAddress,
    [
      "function decimals() view returns(uint8)",
      "function approve(address spender, uint256 value) returns (bool)",
    ],
    wallet
  );
  const decimals: number = await erc20.decimals();
  const amountWei = ethers.parseUnits(amountHuman, decimals);

  const vaultAddress = assertAddress(process.env.TIPVAULT_ADDRESS, "TIPVAULT_ADDRESS (.env)");
  const approveTx = await erc20.approve(vaultAddress, amountWei);
  console.log("approve tx:", approveTx.hash);
  await approveTx.wait();

  const vault = new ethers.Contract(
    vaultAddress,
    ["function deposit(address token, uint256 amount)"],
    wallet
  );
  const depositTx = await vault.deposit(tokenAddress, amountWei);
  console.log("deposit tx:", depositTx.hash);
  await depositTx.wait();
  console.log("Deposited", amountHuman);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});


