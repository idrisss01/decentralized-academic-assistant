import { randomUUID } from "node:crypto";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { verifyMessage } from "viem";
import type { Env } from "../../config/env";
import { badRequest, unauthorized } from "../../shared/http/errors";
import type { BlockchainService } from "../blockchain/blockchain.service";
import type { WalletAddress } from "../blockchain/blockchain.types";
import type {
  AuthPrincipal,
  NonceChallenge,
  StoredNonceChallenge,
  VerifiedSession,
} from "./auth.types";
import type { NonceRepository } from "./nonce.repository";
import { normalizeWalletAddress } from "./wallet-address";

interface AccessTokenClaims extends JwtPayload {
  typ?: "access";
}

export class AuthService {
  public constructor(
    private readonly nonceRepository: NonceRepository,
    private readonly blockchainService: BlockchainService,
    private readonly env: Env,
  ) {}

  public async createNonce(
    walletAddressInput: string,
  ): Promise<NonceChallenge> {
    const walletAddress = normalizeWalletAddress(walletAddressInput);
    const issuedAt = new Date();
    const expiresAt = new Date(
      issuedAt.getTime() + this.env.AUTH_NONCE_TTL_SECONDS * 1000,
    );
    const nonce = randomUUID();
    const challenge: StoredNonceChallenge = {
      walletAddress,
      nonce,
      issuedAt: issuedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      message: this.buildSignInMessage(walletAddress, nonce, issuedAt),
    };

    await this.nonceRepository.save(challenge);

    return {
      walletAddress: challenge.walletAddress,
      nonce: challenge.nonce,
      message: challenge.message,
      expiresAt: challenge.expiresAt,
    };
  }

  public async verifySignature(input: {
    walletAddress: string;
    nonce: string;
    signature: string;
  }): Promise<VerifiedSession> {
    const walletAddress = normalizeWalletAddress(input.walletAddress);
    const challenge = await this.nonceRepository.consume(
      walletAddress,
      input.nonce,
    );

    if (!challenge) {
      throw unauthorized("Nonce is invalid, expired, or already used.");
    }

    const validSignature = await verifyMessage({
      address: walletAddress,
      message: challenge.message,
      signature: input.signature as `0x${string}`,
    });

    if (!validSignature) {
      throw unauthorized("Wallet signature could not be verified.");
    }

    const principal = await this.resolvePrincipal(walletAddress);
    const tokenId = randomUUID();
    const accessToken = jwt.sign({ typ: "access" }, this.env.JWT_SECRET, {
      subject: walletAddress,
      jwtid: tokenId,
      expiresIn: this.env.AUTH_TOKEN_TTL_SECONDS,
    });

    return {
      accessToken,
      tokenType: "Bearer",
      expiresIn: this.env.AUTH_TOKEN_TTL_SECONDS,
      principal: { ...principal, tokenId },
    };
  }

  public async createDevSession(
    walletAddressInput: string,
  ): Promise<VerifiedSession> {
    if (this.env.NODE_ENV === "production") {
      throw unauthorized("Developer sessions are disabled in production.");
    }

    const walletAddress = normalizeWalletAddress(walletAddressInput);
    const principal = await this.resolvePrincipal(walletAddress);
    const tokenId = randomUUID();
    const accessToken = jwt.sign({ typ: "access" }, this.env.JWT_SECRET, {
      subject: walletAddress,
      jwtid: tokenId,
      expiresIn: this.env.AUTH_TOKEN_TTL_SECONDS,
    });

    return {
      accessToken,
      tokenType: "Bearer",
      expiresIn: this.env.AUTH_TOKEN_TTL_SECONDS,
      principal: { ...principal, tokenId },
    };
  }

  public async authenticateBearerToken(token: string): Promise<AuthPrincipal> {
    let claims: AccessTokenClaims;

    try {
      claims = jwt.verify(token, this.env.JWT_SECRET) as AccessTokenClaims;
    } catch {
      throw unauthorized("Bearer token is invalid or expired.");
    }

    if (claims.typ !== "access" || typeof claims.sub !== "string") {
      throw unauthorized("Bearer token has invalid claims.");
    }

    const walletAddress = normalizeWalletAddress(claims.sub);
    const principal = await this.resolvePrincipal(walletAddress);
    return {
      ...principal,
      tokenId: claims.jti,
    };
  }

  private async resolvePrincipal(
    walletAddress: WalletAddress,
  ): Promise<AuthPrincipal> {
    const entitlements =
      await this.blockchainService.getWalletEntitlements(walletAddress);

    return {
      walletAddress,
      groups: entitlements.groups,
      roles: entitlements.roles,
      resolvedAt: entitlements.resolvedAt,
    };
  }

  private buildSignInMessage(
    walletAddress: WalletAddress,
    nonce: string,
    issuedAt: Date,
  ): string {
    if (!nonce) {
      throw badRequest("Nonce is required.");
    }

    return [
      `${this.env.AUTH_MESSAGE_DOMAIN} requests wallet authentication.`,
      "",
      "Only sign this message if you trust this application.",
      "",
      `Wallet: ${walletAddress}`,
      `Nonce: ${nonce}`,
      `Issued At: ${issuedAt.toISOString()}`,
    ].join("\n");
  }
}
