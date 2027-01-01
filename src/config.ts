import { AlchemyAccountsUIConfig, createConfig } from "@account-kit/react";
import { alchemy } from "@account-kit/infra";
import { QueryClient } from "@tanstack/react-query";
import { settings } from "./settings";

const uiConfig: AlchemyAccountsUIConfig = {
  illustrationStyle: "outline",
  auth: {
    sections: [[{"type":"external_wallets","walletConnect":{"projectId":"0597989b7e463d2a373445b8fe44d4a3"}}]],
    addPasskeyOnSignup: false,
  },
  supportUrl: "https://discord.gg/CrystalExch"
};

export const alchemyconfig = createConfig({
  transport: alchemy({ rpcUrl: settings.chainConfig[143].httpurl }),
  chain: settings.chains[0],
  chains: [
    {
      chain: settings.chains[0],
    },
  ] as any,
  ssr: localStorage.getItem("noSSR") ? false : true,
  enablePopupOauth: true,
  sessionConfig: {
    expirationTimeMs: 1000 * 60 * 60 * 24 * 7 * 365
  }
}, uiConfig);

export const queryClient = new QueryClient();