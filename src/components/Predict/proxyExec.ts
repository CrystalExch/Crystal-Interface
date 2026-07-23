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
import {
  DepositWalletFactoryAbi,
  DepositWalletAbi,
} from '../../abis/DepositWalletFactoryAbi';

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

export const waitForTxSuccess = async (
  publicClient: PublicClient,
  hash: Hex,
): Promise<void> => {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') {
    throw new Error('Transaction reverted on-chain');
  }
};

export type DepositWalletCall = {
  target: Address;
  value: bigint;
  data: Hex;
};

// EIP-712 types recovered from the DepositWallet implementation bytecode:
// Batch(address wallet,uint256 nonce,uint256 deadline,Call[] calls)
// Call(address target,uint256 value,bytes data)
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

const BATCH_DEADLINE_SECONDS = 600n;

// Polymarket proxy wallets are DepositWallet beacon proxies — smart
// contracts, so they can never be the raw tx sender through an injected EOA
// wallet. Instead the owner EOA signs an EIP-712 Batch (domain: the wallet
// itself) and submits it to the factory's `proxy`, which executes the calls
// with the deposit wallet as msg.sender. Submission is permissionless, so
// the EOA can send the tx itself — no relayer required.
export const execViaDepositWallet = async ({
  walletClient,
  publicClient,
  owner,
  wallet,
  calls,
}: {
  walletClient: WalletClient;
  publicClient: PublicClient;
  owner: Address;
  wallet: Address;
  calls: DepositWalletCall[];
}): Promise<void> => {
  const nonce = await publicClient.readContract({
    address: wallet,
    abi: DepositWalletAbi,
    functionName: 'nonce',
  });
  const deadline =
    BigInt(Math.floor(Date.now() / 1000)) + BATCH_DEADLINE_SECONDS;
  const batch = { wallet, nonce, deadline, calls };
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
    message: batch,
  });
  const hash = await walletClient.writeContract({
    address: DEPOSIT_WALLET_FACTORY_ADDRESS,
    abi: DepositWalletFactoryAbi,
    functionName: 'proxy',
    args: [[batch], [signature]],
    account: owner,
    chain: polygon,
  });
  await waitForTxSuccess(publicClient, hash);
};
