import { CrystalRouterAbi } from '../abis/CrystalRouterAbi';
import { encodeFunctionData } from 'viem';

const replaceLimitOrder = (
  address: `0x${string}`,
  value: bigint,
  tokenIn: `0x${string}`,
  tokenOut: `0x${string}`,
  postOnly: boolean,
  isDecrease: boolean,
  price: bigint,
  id: bigint,
  newPrice: bigint,
  newSize: bigint,
  deadline: bigint,
  ref: `0x${string}`,
) => {
  return {
    target: address,
    data: encodeFunctionData({
      abi: CrystalRouterAbi,
      functionName: 'replaceLimitOrder',
      args: [
        postOnly,
        isDecrease,
        tokenIn,
        tokenOut,
        price,
        id,
        newPrice,
        newSize,
        deadline,
        ref,
      ],
    }),
    value: value,
  }
};

export default replaceLimitOrder;
