import type { StoredNonceChallenge } from "./auth.types";
import type { WalletAddress } from "../blockchain/blockchain.types";
import type IORedis from "ioredis";

export interface NonceRepository {
  save(challenge: StoredNonceChallenge): Promise<void>;
  consume(
    walletAddress: WalletAddress,
    nonce: string,
  ): Promise<StoredNonceChallenge | null>;
}

export class InMemoryNonceRepository implements NonceRepository {
  private readonly challenges = new Map<string, StoredNonceChallenge>();

  public async save(challenge: StoredNonceChallenge): Promise<void> {
    this.cleanupExpired();
    this.challenges.set(
      challengeKey(challenge.walletAddress, challenge.nonce),
      challenge,
    );
  }

  public async consume(
    walletAddress: WalletAddress,
    nonce: string,
  ): Promise<StoredNonceChallenge | null> {
    this.cleanupExpired();
    const key = challengeKey(walletAddress, nonce);
    const challenge = this.challenges.get(key);
    this.challenges.delete(key);
    return challenge ?? null;
  }

  private cleanupExpired(): void {
    const now = Date.now();

    for (const [key, challenge] of this.challenges.entries()) {
      if (new Date(challenge.expiresAt).getTime() <= now) {
        this.challenges.delete(key);
      }
    }
  }
}

const challengeKey = (walletAddress: WalletAddress, nonce: string) =>
  `auth:nonce:${walletAddress.toLowerCase()}:${nonce}`;

export class RedisNonceRepository implements NonceRepository {
  public constructor(
    private readonly redis: IORedis,
    private readonly ttlSeconds: number,
  ) {}

  public async save(challenge: StoredNonceChallenge): Promise<void> {
    await this.redis.set(
      challengeKey(challenge.walletAddress, challenge.nonce),
      JSON.stringify(challenge),
      "EX",
      this.ttlSeconds,
    );
  }

  public async consume(
    walletAddress: WalletAddress,
    nonce: string,
  ): Promise<StoredNonceChallenge | null> {
    const value = await this.redis.call(
      "GETDEL",
      challengeKey(walletAddress, nonce),
    );

    if (typeof value !== "string") {
      return null;
    }

    const challenge = JSON.parse(value) as StoredNonceChallenge;
    if (new Date(challenge.expiresAt).getTime() <= Date.now()) {
      return null;
    }

    return challenge;
  }
}
