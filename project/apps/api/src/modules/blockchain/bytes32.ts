import { createHash } from "node:crypto";
import { isHex } from "viem";
import { badRequest } from "../../shared/http/errors";
import type { HexString } from "./blockchain.types";

export const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;

export const encodeTextToBytes32 = (value: string | undefined): HexString => {
  const clean = value?.trim() ?? "";
  if (!clean) {
    return ZERO_BYTES32;
  }

  if (/^0x[a-fA-F0-9]{64}$/.test(clean)) {
    return clean as HexString;
  }

  const bytes = Buffer.from(clean, "utf8");
  if (bytes.length > 32) {
    throw badRequest(`Value "${clean}" is too long for bytes32 encoding.`);
  }

  return `0x${bytes.toString("hex").padEnd(64, "0")}` as HexString;
};

export const decodeBytes32ToText = (
  value: unknown,
): string | undefined => {
  if (typeof value !== "string" || !isHex(value) || value === ZERO_BYTES32) {
    return undefined;
  }

  const hex = value.slice(2);
  const bytes: number[] = [];
  for (let index = 0; index < hex.length; index += 2) {
    const byte = Number.parseInt(hex.slice(index, index + 2), 16);
    if (byte === 0) {
      break;
    }
    bytes.push(byte);
  }

  if (bytes.length === 0) {
    return value;
  }

  const decoded = Buffer.from(bytes).toString("utf8");
  return /^[\x20-\x7e]+$/.test(decoded) ? decoded : value;
};

export const normalizeSha256Bytes32 = (value: string): HexString => {
  const clean = value.startsWith("sha256:")
    ? value.slice("sha256:".length)
    : value.replace(/^0x/, "");

  if (!/^[a-fA-F0-9]{64}$/.test(clean)) {
    throw badRequest("Expected a SHA-256 checksum or bytes32 hash.");
  }

  return `0x${clean}` as HexString;
};

export const sha256Bytes32 = (value: string): HexString =>
  `0x${createHash("sha256").update(value).digest("hex")}` as HexString;
