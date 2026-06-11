import type {
  GroupRecord,
  RoleRecord,
  WalletAddress,
} from "../blockchain/blockchain.types";

export interface AuthPrincipal {
  walletAddress: WalletAddress;
  groups: GroupRecord[];
  roles: RoleRecord[];
  tokenId?: string;
  resolvedAt: string;
}

export interface NonceChallenge {
  walletAddress: WalletAddress;
  nonce: string;
  message: string;
  expiresAt: string;
}

export interface StoredNonceChallenge extends NonceChallenge {
  issuedAt: string;
}

export interface VerifiedSession {
  accessToken: string;
  tokenType: "Bearer";
  expiresIn: number;
  principal: AuthPrincipal;
}
