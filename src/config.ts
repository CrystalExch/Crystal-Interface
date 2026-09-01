import { AlchemyAccountsUIConfig, createConfig } from "@account-kit/react";
import { alchemy, arbitrum } from "@account-kit/infra";
import { QueryClient } from "@tanstack/react-query";
import { settings } from "./settings";

const uiConfig: AlchemyAccountsUIConfig = {
  illustrationStyle: "outline",
  auth: {
    sections: [[{"type":"email","emailMode":"otp"}],[{"type":"passkey"},{"type":"social","authProviderId":"google","mode":"popup"},{"type":"social","authProviderId":"auth0","mode":"popup","auth0Connection":"discord","displayName":"Discord","logoUrl":"data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMjAiIGhlaWdodD0iMTYiIHZpZXdCb3g9IjAgMCAyMCAxNiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4NCiAgICA8cGF0aA0KICAgICAgZD0iTTE2Ljk0MTkgMS42MDI4MUMxNS42Mjc5IDEuMDAxMjIgMTQuMjQwNyAwLjU3NDQyOCAxMi44MTU4IDAuMzMzMzQ0QzEyLjYyMDggMC42ODE5MTYgMTIuNDQ0MyAxLjA0MDU1IDEyLjI4NzIgMS40MDc3NUMxMC43Njk0IDEuMTc5MDMgOS4yMjU4NCAxLjE3OTAzIDcuNzA4MDEgMS40MDc3NUM3LjU1MDc5IDEuMDQwNTkgNy4zNzQzNyAwLjY4MTk1OSA3LjE3OTQ2IDAuMzMzMzQ0QzUuNzUzNjEgMC41NzY0NjQgNC4zNjU1IDEuMDA0MjcgMy4wNTAxNiAxLjYwNTk1QzAuNDM4ODcgNS40Njk0IC0wLjI2OTAwOSA5LjIzNjkgMC4wODQ5MzA1IDEyLjk1MDlDMS42MTQxNyAxNC4wODA4IDMuMzI1ODIgMTQuOTQwMSA1LjE0NTQ4IDE1LjQ5MTRDNS41NTUyMiAxNC45NDAzIDUuOTE3NzggMTQuMzU1NyA2LjIyOTMzIDEzLjc0MzdDNS42Mzc1OSAxMy41MjI3IDUuMDY2NDYgMTMuMjUwMSA0LjUyMjU1IDEyLjkyODlDNC42NjU3IDEyLjgyNTEgNC44MDU3IDEyLjcxODEgNC45NDA5OCAxMi42MTQzQzYuNTIzNjQgMTMuMzU4NiA4LjI1MTAzIDEzLjc0NDUgOS45OTk5NiAxMy43NDQ1QzExLjc0ODkgMTMuNzQ0NSAxMy40NzYzIDEzLjM1ODYgMTUuMDU4OSAxMi42MTQzQzE1LjE5NTggMTIuNzI2IDE1LjMzNTggMTIuODMyOSAxNS40Nzc0IDEyLjkyODlDMTQuOTMyNCAxMy4yNTA2IDE0LjM2MDIgMTMuNTIzOCAxMy43Njc1IDEzLjc0NTNDMTQuMDc4NiAxNC4zNTcgMTQuNDQxMiAxNC45NDExIDE0Ljg1MTMgMTUuNDkxNEMxNi42NzI1IDE0Ljk0MjMgMTguMzg1NSAxNC4wODM0IDE5LjkxNSAxMi45NTI1QzIwLjMzMDMgOC42NDU0MiAxOS4yMDU1IDQuOTEyNTQgMTYuOTQxOSAxLjYwMjgxWk02LjY3NzY1IDEwLjY2NjhDNS42OTEzNCAxMC42NjY4IDQuODc2NDkgOS43NzE3NCA0Ljg3NjQ5IDguNjcwNTlDNC44NzY0OSA3LjU2OTQ1IDUuNjYzMDIgNi42NjY1MSA2LjY3NDUgNi42NjY1MUM3LjY4NTk4IDYuNjY2NTEgOC40OTQ1NCA3LjU2OTQ1IDguNDc3MjQgOC42NzA1OUM4LjQ1OTkzIDkuNzcxNzQgNy42ODI4NCAxMC42NjY4IDYuNjc3NjUgMTAuNjY2OFpNMTMuMzIyMyAxMC42NjY4QzEyLjMzNDQgMTAuNjY2OCAxMS41MjI3IDkuNzcxNzQgMTEuNTIyNyA4LjY3MDU5QzExLjUyMjcgNy41Njk0NSAxMi4zMDkyIDYuNjY2NTEgMTMuMzIyMyA2LjY2NjUxQzE0LjMzNTMgNi42NjY1MSAxNS4xMzc2IDcuNTY5NDUgMTUuMTIwMyA4LjY3MDU5QzE1LjEwMyA5Ljc3MTc0IDE0LjMyNzUgMTAuNjY2OCAxMy4zMjIzIDEwLjY2NjhaIg0KICAgICAgZmlsbD0iIzU4NjVGMiINCiAgICAvPg0KICA8L3N2Zz4=","scope":"openid profile"},{"type":"social","authProviderId":"auth0","mode":"popup","auth0Connection":"twitter","displayName":"Twitter","logoUrl":"data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTUiIGhlaWdodD0iMTUiIHZpZXdCb3g9IjAgMCAxNSAxNSIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4NCjxwYXRoIGQ9Ik05LjA4MzE4IDYuMzMxOTNMMTQuMjQzNiAwLjMzMzMxM0gxMy4wMjA4TDguNTM5OTUgNS41NDE4M0w0Ljk2MTEyIDAuMzMzMzEzSDAuODMzMzc0TDYuMjQ1MjYgOC4yMDk1MUwwLjgzMzM3NCAxNC41SDIuMDU2MzFMNi43ODgxOCA4Ljk5OTYxTDEwLjU2NzcgMTQuNUgxNC42OTU0TDkuMDgyODggNi4zMzE5M0g5LjA4MzE4Wk03LjQwODIgOC4yNzg5TDYuODU5ODcgNy40OTQ2MUwyLjQ5Njk1IDEuMjUzOTJINC4zNzUzTDcuODk2MjMgNi4yOTAzNkw4LjQ0NDU2IDcuMDc0NjVMMTMuMDIxMyAxMy42MjEySDExLjE0M0w3LjQwODIgOC4yNzkyVjguMjc4OVoiIGZpbGw9IndoaXRlIi8+DQo8L3N2Zz4NCg==","logoUrlDark":"data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTUiIGhlaWdodD0iMTUiIHZpZXdCb3g9IjAgMCAxNSAxNSIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4NCjxwYXRoIGQ9Ik05LjA4MzE4IDYuMzMxOTNMMTQuMjQzNiAwLjMzMzMxM0gxMy4wMjA4TDguNTM5OTUgNS41NDE4M0w0Ljk2MTEyIDAuMzMzMzEzSDAuODMzMzc0TDYuMjQ1MjYgOC4yMDk1MUwwLjgzMzM3NCAxNC41SDIuMDU2MzFMNi43ODgxOCA4Ljk5OTYxTDEwLjU2NzcgMTQuNUgxNC42OTU0TDkuMDgyODggNi4zMzE5M0g5LjA4MzE4Wk03LjQwODIgOC4yNzg5TDYuODU5ODcgNy40OTQ2MUwyLjQ5Njk1IDEuMjUzOTJINC4zNzUzTDcuODk2MjMgNi4yOTAzNkw4LjQ0NDU2IDcuMDc0NjVMMTMuMDIxMyAxMy42MjEySDExLjE0M0w3LjQwODIgOC4yNzkyVjguMjc4OVoiIGZpbGw9IndoaXRlIi8+DQo8L3N2Zz4NCg==","scope":"openid profile"}],[{"type":"external_wallets","walletConnect":{"projectId":"0597989b7e463d2a373445b8fe44d4a3"}}]],
    addPasskeyOnSignup: false,
  },
  supportUrl: "https://discord.gg/CrystalExch"
};

export const alchemyconfig = createConfig({
  transport: alchemy({ apiKey: "SqJPlMJRSODWXbVjwNyzt6-uY9RMFGng" }),
  policyId: "3333f9e7-1a5d-4306-ae3a-8f358a07e8ab",
  chain: settings.chains[0],
  chains: [
    {
      chain: settings.chains[0],
    },
    {
      chain: arbitrum
    }
  ] as any,
  ssr: localStorage.getItem("noSSR") ? false : true,
  enablePopupOauth: true,
  sessionConfig: {
    expirationTimeMs: 1000 * 60 * 60 * 24 * 7 * 365
  }
}, uiConfig);

export const queryClient = new QueryClient();