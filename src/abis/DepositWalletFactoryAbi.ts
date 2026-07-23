// Polymarket Deposit Wallet Factory. `proxy` executes signed EIP-712 batches
// with each deposit wallet as msg.sender; submission is permissionless (the
// factory validates the batch signature, not the tx sender), verified against
// on-chain bytecode at 0x00000000000Fb5C9ADea0298D729A0CB3823Cc07.
export const DepositWalletFactoryAbi = [
  {
    inputs: [
      {
        name: 'batches',
        type: 'tuple[]',
        components: [
          { internalType: 'address', name: 'wallet', type: 'address' },
          { internalType: 'uint256', name: 'nonce', type: 'uint256' },
          { internalType: 'uint256', name: 'deadline', type: 'uint256' },
          {
            name: 'calls',
            type: 'tuple[]',
            components: [
              { internalType: 'address', name: 'target', type: 'address' },
              { internalType: 'uint256', name: 'value', type: 'uint256' },
              { internalType: 'bytes', name: 'data', type: 'bytes' },
            ],
          },
        ],
      },
      { internalType: 'bytes[]', name: 'signatures', type: 'bytes[]' },
    ],
    name: 'proxy',
    outputs: [],
    stateMutability: 'payable',
    type: 'function',
  },
] as const;

export const DepositWalletAbi = [
  {
    inputs: [],
    name: 'nonce',
    outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
] as const;
