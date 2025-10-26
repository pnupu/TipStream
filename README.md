# TipStream

Async micro-tipping demo using EVVM-style async nonces, a relayer/executor, and PYUSD (Sepolia) as the token.

## Setup
1. `pnpm i` (root) — installs hardhat deps.
2. `pnpm hardhat compile`
3. Set env vars in `.env` based on `.env.example`.
4. Deploy: `pnpm deploy` → copy `TIPVAULT_ADDRESS` into `.env`.

## Relayer
- Start queue executor: `pnpm relayer` (auto-batches every 2s).

## Telegram Bot (demo)
- `pnpm --filter bot add node-telegram-bot-api`
- `pnpm bot` then `/tip 0x... 0.01` in chat → enqueues a fake-signed tip.

## Web (stub)
- `pnpm --filter web i`
- `pnpm dev:web` → http://localhost:3000

## Next steps
- Implement EIP-712 signing in the web app (WalletConnect/MetaMask) to produce real `Tip` signatures compatible with `TipVault`.
- Replace demo bot payloads with links prompting users to sign tips.
- Add Blockscout SDK widgets to the feed for executed txs.
- Add deposit/withdraw UI for PYUSD.

## Security
This is hackathon code. No reentrancy guards or pausability included; add as needed.


