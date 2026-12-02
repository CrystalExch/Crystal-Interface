export const USE_PROD_CONTRACTS = true;

const SETS = {
  prod: {
    backend: 'https://api.crystal.exchange',
    router: '0x508254c838B2e936B0631440c5C6E3AB3a4a98BD',
    vaultFactory: '0x49B637F200E52F56Fd9E081B6ee29c0F8D096ffc',
    // the second core and its vault factory. while either is empty the app runs on the
    // core above alone; filling in both is the whole switch
    routerV2: '0x0244CEe361d04984Af4453947123F0D634c6AA62' as string,
    vaultFactoryV2: '0x7b6Eb82F385Fb8d77aab95a9B19CAcf374C24747' as string,
    vaultFactoryLegacy: [] as string[],
    monUsdcMarket: '0x39fAE95717cfD4bdA22317F1c124660A166b6BEc',
    monUsdcMarketType: 1,
    monUsdcMinSize: BigInt(5000000),
  },
  test: {
    backend: 'https://crystal-api-dev.yellowfield-3f176fc9.japaneast.azurecontainerapps.io',
    router: '0x4De0D89d8DE993cD8a71a836BBD4fbB57436bfc3',
    vaultFactory: '0xc0f461758fEad3D77971e7d5386cE0dBde03d9c8',
    routerV2: '' as string,
    vaultFactoryV2: '' as string,
    vaultFactoryLegacy: [] as string[],
    monUsdcMarket: '0x0176CdcE62f9ce4c95DD2aC12D113C4E620a956E',
    monUsdcMarketType: 2,
    monUsdcMinSize: BigInt(1000000),
  },
} as const;

export const contractSet = USE_PROD_CONTRACTS ? SETS.prod : SETS.test;

const HIDDEN_VAULTS = USE_PROD_CONTRACTS
  ? ['0x5f696090855b3c15c5deb00136f99c5ed6cfd17f', '0xef61a83ce69b69b2e592dfc69a1589975d9ac1e5']
  : ([] as string[]);

export const isHiddenVault = (addr: any): boolean =>
  HIDDEN_VAULTS.includes(String(addr || '').toLowerCase());

