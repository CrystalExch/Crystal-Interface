import { contractSet } from './contractSet';
import iconmonad from './assets/iconmonad.png';
import iconwmonad from './assets/iconwmonad.png';
import iconusdc from './assets/iconusdc.png';
import iconusdt from './assets/iconusdt.png';
import iconausd from './assets/iconausd.png';
import iconwbtc from './assets/iconwbtc.png';
import iconweth from './assets/iconweth.png';
import iconsol from './assets/iconsol.png';
import icondak from './assets/icondak.png';
import iconchog from './assets/iconchog.png';
import iconyaki from './assets/iconyaki.png';
import iconsmon from './assets/iconsmon.png';
import iconshmon from './assets/iconshmon.png';
import iconaprmon from './assets/iconaprmon.png';
import iconxaut from './assets/iconxaut.png';
import iconcbbtc from './assets/iconcbbtc.png'
import MonadLogo from './assets/monad.svg';

export const DEFAULT_RPC_URL = 'https://rpc.monad.xyz';
export const DEFAULT_GRAPH_URL = 'https://api.goldsky.com/api/public/project_cmssodtytvdwv01onckcx2jvl/subgraphs/crystal/1.0.1/gn';

const getCachedSetting = (key: string) => {
  if (typeof window === 'undefined') return null;

  const value = window.localStorage.getItem(key);
  return value && value.trim() !== '' ? value : null;
};

// every core the app may call, oldest first, each with its own vault factory. this list
// is the only source of call targets: an address from the api can select an entry here,
// never stand in for one. the second entry exists once both of its addresses are set
const cores = [
  { address: contractSet.router, vaultFactory: contractSet.vaultFactory },
  ...(contractSet.routerV2 && contractSet.vaultFactoryV2
    ? [{ address: contractSet.routerV2, vaultFactory: contractSet.vaultFactoryV2 }]
    : []),
] as { address: `0x${string}`; vaultFactory: `0x${string}` }[];
const newestCore = cores[cores.length - 1];

export const settings: any = {
  useAdv: true,
  graphKey: '95767afd668f34593027c5487b67523e',
  perpsEndpoint: 'https://api.hyperliquid.xyz/info',
  backend: contractSet.backend,
  chains: [
    {
      id: 143,
      name: 'Monad',
      nativeCurrency: { name: 'Monad', symbol: 'MON', decimals: 18 },
      rpcUrls: {
        default: {
          http: [
            DEFAULT_RPC_URL,
          ],
        },
        alchemy: {
          http: [
            'https://monad-mainnet.g.alchemy.com/v2',
          ],
        },
      },
      blockExplorers: {
        default: {
          name: 'Monadscan',
          url: 'https://monadscan.com',
        },
      },
      contracts: {
        multicall3: {
          address: '0xcA11bde05977b3631167028862bE2a173976CA11',
          blockCreated: 0,
        },
      },
    },
  ],
  chainConfig: {
    143: {
      name: 'Monad',
      httpurl: DEFAULT_RPC_URL,
      wssurl: `wss://monad-mainnet.g.alchemy.com/v2/SqJPlMJRSODWXbVjwNyzt6-uY9RMFGng`,
      graphurl: DEFAULT_GRAPH_URL,
      eth: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
      weth: '0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A',
      usdc: '0x754704Bc059F8C67012fEd69BC8A327a5aafb603',
      balancegetter: '0xc577E6E5B50d6ce831Dde29EF600B10BA00110D7' as `0x${string}`,
      cores,
      router: newestCore.address,
      referralManager: '0xc577E6E5B50d6ce831Dde29EF600B10BA00110D7' as `0x${string}`,
      launchpadRouter: newestCore.address,
      crystalVaults: newestCore.vaultFactory,
      crystalVaultsLegacyList: [...contractSet.vaultFactoryLegacy] as `0x${string}`[],
      multicall3: '0xcA11bde05977b3631167028862bE2a173976CA11' as `0x${string}`,
      firstblock: 0,
      ethticker: 'MON',
      wethticker: 'WMON',
      explorer: 'https://monadscan.com',
      image: MonadLogo,
      blocktime: 0.4,
      gasamount: BigInt(13000000000000000000),
      RPC_URLS: [...new Set([
        'https://rpc.monad.xyz/',
        'https://rpc1.monad.xyz/',
        'https://rpc2.monad.xyz/',
        'https://rpc3.monad.xyz/',
        'https://rpc-mainnet.monadinfra.com/',
        'https://monad-mainnet.g.alchemy.com/v2/SqJPlMJRSODWXbVjwNyzt6-uY9RMFGng',
        'https://quick-damp-scion.monad-mainnet.quiknode.pro/7fa5b2fae4c0c8c78b6c8abb7d70c76962389eba',
      ])],
      markets: {
        MONUSDC: {
          quoteAsset: 'USDC',
          baseAsset: 'MON',
          path: [
            '0x754704Bc059F8C67012fEd69BC8A327a5aafb603',
            '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
          ],
          quoteAddress: '0x754704Bc059F8C67012fEd69BC8A327a5aafb603',
          baseAddress: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
          quoteDecimals: BigInt(6),
          baseDecimals: BigInt(18),
          address: contractSet.monUsdcMarket.toLowerCase(),
          core: contractSet.router,
          marketType: contractSet.monUsdcMarketType,
          precision: 5,
          scaleFactor: BigInt(10 ** 21),
          priceFactor: BigInt(1000000000),
          tickSize: BigInt(1),
          minSize: contractSet.monUsdcMinSize,
          maxPrice: BigInt(1000000000000000),
          fee: BigInt(99995),
          makerRebate: BigInt(99995),
          image: iconmonad,
          website: 'https://www.monad.xyz/',
        },
        WMONUSDC: {
          quoteAsset: 'USDC',
          baseAsset: 'WMON',
          path: [
            '0x754704Bc059F8C67012fEd69BC8A327a5aafb603',
            '0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A',
          ],
          quoteAddress: '0x754704Bc059F8C67012fEd69BC8A327a5aafb603',
          baseAddress: '0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A',
          quoteDecimals: BigInt(6),
          baseDecimals: BigInt(18),
          address: contractSet.monUsdcMarket.toLowerCase(),
          core: contractSet.router,
          marketType: contractSet.monUsdcMarketType,
          precision: 5,
          scaleFactor: BigInt(10 ** 21),
          priceFactor: BigInt(1000000000),
          tickSize: BigInt(1),
          minSize: contractSet.monUsdcMinSize,
          maxPrice: BigInt(1000000000000000),
          fee: BigInt(99995),
          makerRebate: BigInt(99995),
          image: iconwmonad,
          website: 'https://www.monad.xyz/',
        },
        // AUSDUSDC: {
        //   quoteAsset: 'USDC',
        //   baseAsset: 'AUSD',
        //   path: [
        //     '0x754704Bc059F8C67012fEd69BC8A327a5aafb603',
        //     '0x00000000eFE302BEAA2b3e6e1b18d08D69a9012a',
        //   ],
        //   quoteAddress: '0x754704Bc059F8C67012fEd69BC8A327a5aafb603',
        //   baseAddress: '0x00000000eFE302BEAA2b3e6e1b18d08D69a9012a',
        //   quoteDecimals: BigInt(6),
        //   baseDecimals: BigInt(6),
        //   address: '0x6C46B8B533C957658A0A0b88Dd4e62cf0e3E731f'.toLowerCase(),
        //   marketType: 0,
        //   scaleFactor: BigInt(10 ** 4),
        //   priceFactor: BigInt(10000),
        //   tickSize: BigInt(1),
        //   minSize: BigInt(1000000),
        //   maxPrice: BigInt(100000),
        //   fee: BigInt(99990),
        //   makerRebate: BigInt(100000),
        //   image: iconausd,
        //   website: 'https://www.agora.finance/',
        // },
        // XAUt0USDC: {
        //   quoteAsset: 'USDC',
        //   baseAsset: 'XAUt0',
        //   path: [
        //     '0x754704Bc059F8C67012fEd69BC8A327a5aafb603',
        //     '0x01bFF41798a0BcF287b996046Ca68b395DbC1071',
        //   ],
        //   quoteAddress: '0x754704Bc059F8C67012fEd69BC8A327a5aafb603',
        //   baseAddress: '0x01bFF41798a0BcF287b996046Ca68b395DbC1071',
        //   quoteDecimals: BigInt(6),
        //   baseDecimals: BigInt(6),
        //   address: '0x97614f94D2d6cc4aC9596F63720c290F7831C8A3'.toLowerCase(),
        //   marketType: 2,
        //   precision: 5,
        //   scaleFactor: BigInt(10 ** 9),
        //   priceFactor: BigInt(1000000000),
        //   tickSize: BigInt(1),
        //   minSize: BigInt(1000000),
        //   maxPrice: BigInt(1000000000000000),
        //   fee: BigInt(99970),
        //   makerRebate: BigInt(99995),
        //   image: iconxaut,
        //   website: 'https://usdt0.to/gold',
        // },
        // cbBTCUSDC: {
        //   quoteAsset: 'USDC',
        //   baseAsset: 'cbBTC',
        //   path: [
        //     '0x754704Bc059F8C67012fEd69BC8A327a5aafb603',
        //     '0xd18B7EC58Cdf4876f6AFebd3Ed1730e4Ce10414b',
        //   ],
        //   quoteAddress: '0x754704Bc059F8C67012fEd69BC8A327a5aafb603',
        //   baseAddress: '0xd18B7EC58Cdf4876f6AFebd3Ed1730e4Ce10414b',
        //   quoteDecimals: BigInt(6),
        //   baseDecimals: BigInt(8),
        //   address: '0xe44D234F9147cf15c0d214A499b2145eB849A6f6'.toLowerCase(),
        //   marketType: 0,
        //   scaleFactor: BigInt(10 ** 3),
        //   priceFactor: BigInt(10),
        //   tickSize: BigInt(1),
        //   minSize: BigInt(1000000),
        //   maxPrice: BigInt(10000000),
        //   fee: BigInt(99970),
        //   makerRebate: BigInt(99995),
        //   image: iconcbbtc,
        //   website: 'https://www.coinbase.com/cbbtc',
        // },
      },
      addresstomarket: Object.fromEntries([
        [contractSet.monUsdcMarket, 'MONUSDC'],
        // ['0x6C46B8B533C957658A0A0b88Dd4e62cf0e3E731f', 'AUSDUSDC'],
        // ['0x97614f94D2d6cc4aC9596F63720c290F7831C8A3', 'XAUt0USDC'],
        // ['0xe44D234F9147cf15c0d214A499b2145eB849A6f6', 'cbBTCUSDC']
      ].map(([key, value]) => [key.toLowerCase(), value])),
      tokendict: {
        '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE': {
          ticker: 'MON',
          name: 'Monad',
          address: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
          decimals: BigInt(18),
          image: iconmonad,
          website: 'https://www.monad.xyz/',
          descriptionKey: 'monadDesc',
          twitter: 'https://twitter.com/monad',
          discord: 'https://discord.com/invite/monad',
        },
        '0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A': {
          ticker: 'WMON',
          name: 'Wrapped Monad',
          address: '0x3bd359C1119dA7Da1D913D1C4D2B7c461115433A',
          decimals: BigInt(18),
          image: iconwmonad,
          website: 'https://www.monad.xyz/',
          descriptionKey: 'wMonDesc',
          twitter: 'https://twitter.com/monad',
          discord: 'https://discord.com/invite/monad',
        },
        '0x754704Bc059F8C67012fEd69BC8A327a5aafb603': {
          ticker: 'USDC',
          name: 'USD Coin',
          address: '0x754704Bc059F8C67012fEd69BC8A327a5aafb603',
          decimals: BigInt(6),
          image: iconusdc,
        },
        // '0x00000000eFE302BEAA2b3e6e1b18d08D69a9012a': {
        //   ticker: 'AUSD',
        //   name: 'Agora Dollar',
        //   address: '0x00000000eFE302BEAA2b3e6e1b18d08D69a9012a',
        //   decimals: BigInt(6),
        //   image: iconausd,
        // },
        // '0x01bFF41798a0BcF287b996046Ca68b395DbC1071': {
        //   ticker: 'XAUt0',
        //   name: 'Tether Gold',
        //   address: '0x01bFF41798a0BcF287b996046Ca68b395DbC1071',
        //   decimals: BigInt(6),
        //   image: iconxaut,
        // },
        // '0xd18B7EC58Cdf4876f6AFebd3Ed1730e4Ce10414b': {
        //   ticker: 'cbBTC',
        //   name: 'Coinbase Wrapped BTC',
        //   address: '0xd18B7EC58Cdf4876f6AFebd3Ed1730e4Ce10414b',
        //   decimals: BigInt(8),
        //   image: iconcbbtc,
        // },
      },
      nadFunBondingCurve: '0xA7283d07812a02AFB7C09B60f8896bCEA3F90aCE' as `0x${string}`,
      nadFunRouter: '0x6F6B8F1a20703309951a5127c45B49b1CD981A22' as `0x${string}`,
      nadFunDexRouter: '0x0B79d71AE99528D1dB24A4148b5f4F865cc2b137' as `0x${string}`,
      nadFunFactory: '0x6B5F564339DbAD6b780249827f2198a841FEB7F3' as `0x${string}`,
      nadFunLens: '0x7e78A8DE94f21804F7a17F4E8BF9EC2c872187ea' as `0x${string}`,
      nadFunV2Router: '0x8986C8fD44eb85294A725a7e61AF35E76bA26F91' as `0x${string}`,
      nadFunV2BondingCurve: '0x9f3832732923252A21044F21eE6bd87F09514ae4' as `0x${string}`,
      nadFunV2Factory: '0xA25b13127e63ddae6d0b35570FF3D39dBD621001' as `0x${string}`,
      nadFunV2FeeCollector: '0xE1C8b73343f5A83EBe165BE90470d84B00e33022' as `0x${string}`,
      lvmon: '0x91b81bfbe3A747230F0529Aa28d8b2Bc898E6D56' as `0x${string}`,
      madHouseRouter: '0x6017684Bea9Cb6e9874fC6DBA4438271eBF9F5DA' as `0x${string}`,
      zeroXSettler: '0xC2D3689cF6cE2859a3ffBc8fE09ab4C8623766b8' as `0x${string}`,
      zeroXAllowanceHolder: '0x0000000000001fF3684f28c67538d4D072C22734' as `0x${string}`,
      feeAddress: '0x1ccB48C3359Fbf131F3cb00Cb8f1c4ffeeC796B0' as `0x${string}`,
      stork: '0xacC0a0cF13571d30B4b8637996F5D6D774d4fd62' as `0x${string}`,
    },
  },
};

const cachedRpcUrl = getCachedSetting('crystal_rpc_url');
const cachedGraphUrl = getCachedSetting('crystal_graph_url');

if (cachedRpcUrl) {
  settings.chainConfig[143].httpurl = cachedRpcUrl;
  settings.chains[0].rpcUrls.default.http = [cachedRpcUrl];
}

if (cachedGraphUrl) {
  settings.chainConfig[143].graphurl = cachedGraphUrl;
}