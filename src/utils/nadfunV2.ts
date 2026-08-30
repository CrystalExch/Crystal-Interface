import { encodeFunctionData } from 'viem';
import { zeroXActionsAbi } from '../abis/zeroXActionsAbi';
import { CrystalDataHelperAbi } from '../abis/CrystalDataHelperAbi';

const NADFUN_WMON = '0x3bd359c1119da7da1d913d1c4d2b7c461115433a';

const quoteCache = new Map<string, `0x${string}`>();

const erc20ApproveAbi = [
  {
    inputs: [
      { internalType: 'address', name: 'spender', type: 'address' },
      { internalType: 'uint256', name: 'value', type: 'uint256' },
    ],
    name: 'approve',
    outputs: [{ internalType: 'bool', name: '', type: 'bool' }],
    stateMutability: 'nonpayable',
    type: 'function',
  },
] as const;

const nadFunV2SellAbi = [
  {
    inputs: [
      {
        components: [
          { internalType: 'uint256', name: 'amountIn', type: 'uint256' },
          { internalType: 'uint256', name: 'amountOutMin', type: 'uint256' },
          { internalType: 'address', name: 'token', type: 'address' },
          { internalType: 'address', name: 'to', type: 'address' },
          { internalType: 'uint256', name: 'deadline', type: 'uint256' },
        ],
        internalType: 'struct SellParams',
        name: 'params',
        type: 'tuple',
      },
    ],
    name: 'sell',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
] as const;

export const fetchNadFunV2Quote = async (rpcUrl: string, curve: string, token: string): Promise<`0x${string}` | null> => {
  const key = token.toLowerCase();
  const hit = quoteCache.get(key);
  if (hit) return hit;
  try {
    const res = await fetch(rpcUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_call',
        params: [{ to: curve, data: '0x61f029fb' + key.replace('0x', '').padStart(64, '0') }, 'latest'],
      }),
    });
    const json = await res.json();
    const r = json?.result;
    if (typeof r === 'string' && r.startsWith('0x') && r.length >= 2 + 64 * 3) {
      const quote = ('0x' + r.slice(2 + 64 * 2 + 24, 2 + 64 * 3)) as `0x${string}`;
      quoteCache.set(key, quote);
      return quote;
    }
  } catch { void 0; }
  return null;
};

export const nadFunV2NeedsQuoteOut = (quote: string | null): boolean =>
  !!quote && quote.toLowerCase() !== NADFUN_WMON;

export const buildNadFunV2SellActions = async (
  cfg: any,
  seller: `0x${string}`,
  settler: `0x${string}`,
  tokensIn: bigint,
  minOut: bigint,
  sellToken: `0x${string}`,
  deadline: bigint,
): Promise<`0x${string}`[]> => {
  const quote = await fetchNadFunV2Quote(cfg.httpurl, cfg.nadFunV2BondingCurve, sellToken);
  if (nadFunV2NeedsQuoteOut(quote)) {
    return buildNadFunV2QuoteOutActions(cfg, seller, seller, settler, tokensIn, minOut, sellToken, deadline);
  }
  return [
    encodeFunctionData({
      abi: zeroXActionsAbi,
      functionName: 'BASIC',
      args: ['0x0000000000000000000000000000000000000000', 0n, cfg.balancegetter, 0n, encodeFunctionData({
        abi: zeroXActionsAbi,
        functionName: 'nadFunExactInSell',
        args: [true, cfg.zeroXAllowanceHolder, seller, cfg.nadFunV2Router, tokensIn, minOut, sellToken, settler, deadline],
      })],
    }),
  ];
};

export const buildNadFunV2QuoteOutActions = (
  cfg: any,
  seller: `0x${string}`,
  recipient: `0x${string}`,
  settler: `0x${string}`,
  amountIn: bigint,
  minOut: bigint,
  sellToken: `0x${string}`,
  deadline: bigint,
): `0x${string}`[] => ([
  encodeFunctionData({
    abi: zeroXActionsAbi,
    functionName: 'BASIC',
    args: ['0x0000000000000000000000000000000000000000', 0n, cfg.balancegetter, 0n, encodeFunctionData({
      abi: CrystalDataHelperAbi,
      functionName: 'transferFrom',
      args: [cfg.zeroXAllowanceHolder, sellToken, seller, settler, amountIn],
    })],
  }),
  encodeFunctionData({
    abi: zeroXActionsAbi,
    functionName: 'BASIC',
    args: ['0x0000000000000000000000000000000000000000', 0n, sellToken, 0n, encodeFunctionData({
      abi: erc20ApproveAbi,
      functionName: 'approve',
      args: [cfg.nadFunV2Router, 115792089237316195423570985008687907853269984665640564039457584007913129639935n],
    })],
  }),
  encodeFunctionData({
    abi: zeroXActionsAbi,
    functionName: 'BASIC',
    args: ['0x0000000000000000000000000000000000000000', 0n, cfg.nadFunV2Router, 0n, encodeFunctionData({
      abi: nadFunV2SellAbi,
      functionName: 'sell',
      args: [{ amountIn, amountOutMin: minOut, token: sellToken, to: recipient, deadline }],
    })],
  }),
]);
