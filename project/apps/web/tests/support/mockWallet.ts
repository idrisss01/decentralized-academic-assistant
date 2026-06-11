import type { Page } from "@playwright/test";

export type MockWalletOptions = {
  account: string;
  chainId?: string;
};

export async function installMockWallet(
  page: Page,
  { account, chainId = "0x7a69" }: MockWalletOptions,
) {
  await page.addInitScript(
    ({ account: injectedAccount, chainId: injectedChainId }) => {
      const listeners = new Map<string, Set<(value: unknown) => void>>();

      const emit = (event: string, value: unknown) => {
        for (const listener of listeners.get(event) ?? []) {
          listener(value);
        }
      };

      Object.defineProperty(window, "ethereum", {
        configurable: true,
        value: {
          isMetaMask: true,
          on(event: string, listener: (value: unknown) => void) {
            const eventListeners = listeners.get(event) ?? new Set();
            eventListeners.add(listener);
            listeners.set(event, eventListeners);
          },
          removeListener(event: string, listener: (value: unknown) => void) {
            listeners.get(event)?.delete(listener);
          },
          async request({
            method,
            params,
          }: {
            method: string;
            params?: unknown[];
          }) {
            switch (method) {
              case "eth_requestAccounts":
              case "eth_accounts":
                emit("accountsChanged", [injectedAccount]);
                return [injectedAccount];
              case "eth_chainId":
                return injectedChainId;
              case "wallet_switchEthereumChain":
                emit(
                  "chainChanged",
                  (params?.[0] as { chainId?: string })?.chainId,
                );
                return null;
              case "personal_sign":
              case "eth_signTypedData_v4":
                return `0x${"ab".repeat(65)}`;
              case "eth_sendTransaction":
                return `0x${"cd".repeat(32)}`;
              default:
                throw new Error(`Unsupported mock wallet method: ${method}`);
            }
          },
        },
      });
    },
    { account, chainId },
  );
}
