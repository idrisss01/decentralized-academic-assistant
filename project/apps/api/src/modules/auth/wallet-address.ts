import { getAddress, isAddress } from "viem";
import { badRequest } from "../../shared/http/errors";
import type { WalletAddress } from "../blockchain/blockchain.types";

export const normalizeWalletAddress = (value: string): WalletAddress => {
  if (!isAddress(value)) {
    throw badRequest("Invalid wallet address.", { walletAddress: value });
  }

  return getAddress(value) as WalletAddress;
};
