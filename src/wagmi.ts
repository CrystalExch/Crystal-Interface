import { createConfig, fallback, http } from 'wagmi';
import { settings } from './settings.ts';

export const config = createConfig({
  chains: settings.chains,
  batch: { multicall: true },
  transports: {
    [143]: fallback([
      http(
        settings.chainConfig[143].httpurl,
        { batch: true },
      ),
    ]),
  },
});