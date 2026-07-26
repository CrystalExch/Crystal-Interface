import {
  createPublicClient,
  http,
  zeroHash,
  type Address,
  type Hex,
  type PublicClient,
  type WalletClient,
} from 'viem';
import { polygon } from 'viem/chains';

// Official Polymarket contracts on Polygon
// (https://docs.polymarket.com/resources/contracts).
export const PUSD_ADDRESS: Address = '0xC011a7E12a19f7B1f670d46F03B03f3342E82DFB';
export const CONDITIONAL_TOKENS_ADDRESS: Address =
  '0x4D97DCd97eC945f40cF65F87097ACe5EA0476045';
export const CTF_COLLATERAL_ADAPTER_ADDRESS: Address =
  '0xAdA100Db00Ca00073811820692005400218FcE1f';
export const NEG_RISK_CTF_COLLATERAL_ADAPTER_ADDRESS: Address =
  '0xadA2005600Dec949baf300f4C6120000bDB6eAab';
export const DEPOSIT_WALLET_FACTORY_ADDRESS: Address =
  '0x00000000000Fb5C9ADea0298D729A0CB3823Cc07';

// Split/merge always operate on the root collection with the binary
// Yes (0b01) / No (0b10) partition.
export const PARENT_COLLECTION_ID: Hex = zeroHash;
export const BINARY_PARTITION = [1n, 2n] as const;

let polygonPublicClient: PublicClient | null = null;

export const getPolygonPublicClient = (): PublicClient => {
  if (!polygonPublicClient) {
    polygonPublicClient = createPublicClient({ chain: polygon, transport: http() });
  }
  return polygonPublicClient;
};

// Polymarket's CLOB and contracts live on Polygon (137 / 0x89).
export const ensurePolygonChain = async (eth: any): Promise<void> => {
  try {
    await eth.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: '0x89' }],
    });
  } catch (switchErr: any) {
    if (switchErr?.code === 4902) {
      try {
        await eth.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: '0x89',
              chainName: 'Polygon',
              rpcUrls: ['https://polygon-rpc.com'],
              nativeCurrency: {
                name: 'MATIC',
                symbol: 'MATIC',
                decimals: 18,
              },
            },
          ],
        });
      } catch (addErr: any) {
        const reason = addErr?.shortMessage ?? addErr?.message ?? String(addErr);
        throw new Error(`Could not add Polygon to your wallet: ${reason}`);
      }
    } else {
      const reason =
        switchErr?.shortMessage ?? switchErr?.message ?? String(switchErr);
      throw new Error(`Could not switch wallet to Polygon: ${reason}`);
    }
  }
};

export type DepositWalletCall = {
  target: Address;
  value: bigint;
  data: Hex;
};

// EIP-712 batch signed by the owner EOA; matches @polymarket/client exactly
// (domain DepositWallet/1, chainId 137, verifyingContract = the wallet).
const BATCH_TYPES = {
  Batch: [
    { name: 'wallet', type: 'address' },
    { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' },
    { name: 'calls', type: 'Call[]' },
  ],
  Call: [
    { name: 'target', type: 'address' },
    { name: 'value', type: 'uint256' },
    { name: 'data', type: 'bytes' },
  ],
} as const;

// Same constants @polymarket/client uses.
const RELAYER_BASE = 'https://relayer-v2.polymarket.com';
const BATCH_DEADLINE_SECONDS = 600;
const RELAYER_POLL_INTERVAL_MS = 2_000;
const RELAYER_MAX_POLLS = 100;

// The relayer rejects unauthenticated /submit calls (HTTP 401). Keys are
// self-service: polymarket.com → Settings → API Keys → Relayer API Keys
// yields an "API Key" plus its "Signer Address".
const getRelayerAuthHeaders = (): Record<string, string> => {
  const key = import.meta.env.VITE_POLYMARKET_RELAYER_API_KEY;
  const address = import.meta.env.VITE_POLYMARKET_RELAYER_API_KEY_ADDRESS;
  if (!key || !address) {
    throw new Error(
      'Polymarket relayer credentials are not configured. Create a Relayer API key at polymarket.com → Settings → API Keys → Relayer API Keys and set VITE_POLYMARKET_RELAYER_API_KEY / VITE_POLYMARKET_RELAYER_API_KEY_ADDRESS.',
    );
  }
  return { RELAYER_API_KEY: key, RELAYER_API_KEY_ADDRESS: address };
};

// Polymarket deposit wallets (POLY_1271) are beacon proxies with no direct
// execution entry point — contract calls run gaslessly through Polymarket's
// relayer: fetch the WALLET nonce, have the owner EOA sign an EIP-712 Batch,
// POST it to /submit, then poll until the relayer confirms it on-chain.
// (https://docs.polymarket.com/trading/gasless)
export const execViaDepositWallet = async ({
  walletClient,
  owner,
  wallet,
  calls,
  metadata,
}: {
  walletClient: WalletClient;
  owner: Address;
  wallet: Address;
  calls: DepositWalletCall[];
  metadata?: string;
}): Promise<void> => {
  // Resolve auth first so a missing key fails before any signature prompt.
  const authHeaders = getRelayerAuthHeaders();

  const paramsRes = await fetch(
    `${RELAYER_BASE}/v1/account/transactions/params?address=${owner}&type=WALLET`,
    { headers: authHeaders },
  );
  if (!paramsRes.ok) {
    throw new Error(`Could not fetch relayer nonce (HTTP ${paramsRes.status})`);
  }
  const params = await paramsRes.json();
  const nonce = String(params?.nonce ?? '');
  if (!/^\d+$/.test(nonce)) {
    throw new Error('Relayer returned an invalid nonce');
  }

  const deadline = `${Math.floor(Date.now() / 1000) + BATCH_DEADLINE_SECONDS}`;
  const signature = await walletClient.signTypedData({
    account: owner,
    domain: {
      name: 'DepositWallet',
      version: '1',
      chainId: polygon.id,
      verifyingContract: wallet,
    },
    types: BATCH_TYPES,
    primaryType: 'Batch',
    message: {
      wallet,
      nonce: BigInt(nonce),
      deadline: BigInt(deadline),
      calls,
    },
  });

  const submitRes = await fetch(`${RELAYER_BASE}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify({
      type: 'WALLET',
      from: owner,
      to: DEPOSIT_WALLET_FACTORY_ADDRESS,
      nonce,
      signature,
      ...(metadata ? { metadata } : {}),
      depositWalletParams: {
        depositWallet: wallet,
        deadline,
        calls: calls.map((call) => ({
          target: call.target,
          value: `${call.value}`,
          data: call.data,
        })),
      },
    }),
  });
  if (!submitRes.ok) {
    const text = await submitRes.text().catch(() => '');
    throw new Error(
      `Relayer rejected the transaction (HTTP ${submitRes.status})${text ? `: ${text}` : ''}`,
    );
  }
  const submitted = await submitRes.json();
  const transactionId = submitted?.transactionID ?? submitted?.transactionId;
  if (!transactionId) {
    throw new Error('Relayer did not return a transaction id');
  }

  for (let poll = 0; poll < RELAYER_MAX_POLLS; poll += 1) {
    const statusRes = await fetch(
      `${RELAYER_BASE}/v1/account/transactions/${transactionId}`,
      { headers: authHeaders },
    );
    if (statusRes.ok) {
      const tx = await statusRes.json();
      if (tx?.state === 'STATE_CONFIRMED') return;
      if (tx?.state === 'STATE_FAILED' || tx?.state === 'STATE_INVALID') {
        throw new Error(tx?.error_msg || `Relayer transaction ${tx.state}`);
      }
    }
    await new Promise((resolve) => setTimeout(resolve, RELAYER_POLL_INTERVAL_MS));
  }
  throw new Error('Timed out waiting for the relayer to confirm the transaction');
};
