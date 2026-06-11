import { describe, expect, it } from "vitest";
import {
  encodeAbiParameters,
  encodeEventTopics,
  getAddress,
  parseAbiItem,
  parseAbiParameters,
} from "viem";
import pino from "pino";
import { ViemBlockchainGateway } from "../src/modules/blockchain/viem-blockchain.adapter";
import {
  encodeTextToBytes32,
  sha256Bytes32,
  ZERO_BYTES32,
} from "../src/modules/blockchain/bytes32";

const logger = pino({ enabled: false });
const roleManager = "0x0000000000000000000000000000000000001000";
const announcementLog = "0x0000000000000000000000000000000000002000";
const documentRegistry = "0x0000000000000000000000000000000000003000";
const acknowledgmentLog = "0x0000000000000000000000000000000000004000";
const wallet = "0x0000000000000000000000000000000000000001";
const txHash = `0x${"a".repeat(64)}` as const;
const mf1 = encodeTextToBytes32("MF1");
const category = encodeTextToBytes32("exam");
const contentHash = sha256Bytes32("Exam\nFriday at 10");

const announcementPublishedEvent = parseAbiItem(
  "event AnnouncementPublished(uint256 indexed announcementId, address indexed publisher, bytes32 indexed targetGroup, bytes32 contentHash, bytes32 category, string metadataURI, uint64 publishedAt)",
);

const createGateway = (client: Record<string, unknown>) =>
  new ViemBlockchainGateway(
    {
      RPC_URL: "http://127.0.0.1:8545",
      CHAIN_ID: 31337,
      ROLE_MANAGER_ADDRESS: roleManager,
      ANNOUNCEMENT_LOG_ADDRESS: announcementLog,
      DOCUMENT_REGISTRY_ADDRESS: documentRegistry,
      ACKNOWLEDGMENT_LOG_ADDRESS: acknowledgmentLog,
    } as never,
    logger,
    client as never,
  );

describe("ViemBlockchainGateway", () => {
  it("resolves roles and group membership from contract reads", async () => {
    const gateway = createGateway({
      readContract: async ({ functionName }: { functionName: string }) => {
        if (functionName === "getGroup") return mf1;
        if (functionName === "isProfessor") return true;
        if (functionName === "isStudent") return false;
        if (functionName === "AUDITOR_ROLE") {
          return `0x${"b".repeat(64)}`;
        }
        if (functionName === "hasRole") return false;
        return ZERO_BYTES32;
      },
    });

    await expect(gateway.getWalletGroups(wallet)).resolves.toEqual([
      expect.objectContaining({ id: "MF1" }),
    ]);
    await expect(gateway.getWalletRoles(wallet)).resolves.toEqual([
      { id: "professor", name: "Professor" },
      { id: "announcements:write", name: "Publish announcements" },
      { id: "documents:write", name: "Register documents" },
    ]);
  });

  it("verifies announcement publication receipts and rejects mismatches", async () => {
    const log = {
      address: getAddress(announcementLog),
      blockHash: null,
      blockNumber: 1n,
      data: encodeAbiParameters(
        parseAbiParameters("bytes32, bytes32, string, uint64"),
        [contentHash, category, "", 100n],
      ),
      logIndex: 0,
      removed: false,
      transactionHash: txHash,
      transactionIndex: 0,
      topics: encodeEventTopics({
        abi: [announcementPublishedEvent],
        eventName: "AnnouncementPublished",
        args: {
          announcementId: 7n,
          publisher: wallet,
          targetGroup: mf1,
        },
      }),
    };
    const gateway = createGateway({
      getTransactionReceipt: async () => ({
        status: "success",
        transactionHash: txHash,
        logs: [log],
      }),
    });

    const proof = await gateway.verifyAnnouncementPublication({
      transactionHash: txHash,
      publisherAddress: wallet,
      contentHash,
      category,
      targetGroup: mf1,
    });

    expect(proof.announcementId).toBe("7");
    expect(proof.groupIds).toEqual(["MF1"]);

    await expect(
      gateway.verifyAnnouncementPublication({
        transactionHash: txHash,
        publisherAddress: wallet,
        contentHash: sha256Bytes32("tampered"),
        category,
        targetGroup: mf1,
      }),
    ).rejects.toThrow(/content hash/i);
  });

  it("verifies document checksums with DocumentRegistry", async () => {
    const gateway = createGateway({
      readContract: async ({ functionName }: { functionName: string }) => {
        if (functionName === "verifyDocument") return true;
        return ZERO_BYTES32;
      },
    });

    await expect(
      gateway.verifyDocument({
        documentId: "7",
        checksum: `sha256:${contentHash.slice(2)}`,
      }),
    ).resolves.toMatchObject({ status: "valid", isValid: true });
  });
});
