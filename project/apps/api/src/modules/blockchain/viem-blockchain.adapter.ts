import {
  createPublicClient,
  getAddress,
  http,
  parseAbi,
  parseAbiItem,
  parseEventLogs,
  type Chain,
  type PublicClient,
} from "viem";
import type { Logger } from "pino";
import type { Env } from "../../config/env";
import { badRequest } from "../../shared/http/errors";
import {
  decodeBytes32ToText,
  encodeTextToBytes32,
  normalizeSha256Bytes32,
  ZERO_BYTES32,
} from "./bytes32";
import type {
  AcknowledgmentRecord,
  BlockchainGateway,
  BlockchainTransactionReference,
  BlockchainWriteSubject,
  ContractIntegrationStatus,
  DocumentVerificationRequest,
  DocumentVerificationResult,
  GroupMembershipInput,
  GroupRecord,
  ListAcknowledgmentsInput,
  ListAnnouncementsInput,
  ListDocumentsInput,
  RoleRecord,
  WalletAddress,
  AnnouncementRecord,
  DocumentRecord,
  RecordAcknowledgmentInput,
  VerifyAcknowledgmentInput,
  VerifyAnnouncementPublicationInput,
  VerifyDocumentRegistrationInput,
  VerifyGroupAssignmentInput,
  HexString,
} from "./blockchain.types";

export class ViemBlockchainGateway implements BlockchainGateway {
  private readonly client?: PublicClient;
  private readonly contractAddresses: ContractIntegrationStatus["contracts"];

  public constructor(
    private readonly env: Env,
    private readonly log: Logger,
    injectedClient?: PublicClient,
  ) {
    this.client =
      injectedClient ??
      (env.RPC_URL && env.CHAIN_ID
        ? createPublicClient({
            chain: createConfiguredChain(env),
            transport: http(env.RPC_URL),
          })
        : undefined);
    this.contractAddresses = {
      roleManager: addressStatus(env.ROLE_MANAGER_ADDRESS),
      announcementLog: addressStatus(env.ANNOUNCEMENT_LOG_ADDRESS),
      documentRegistry: addressStatus(env.DOCUMENT_REGISTRY_ADDRESS),
      acknowledgmentLog: addressStatus(env.ACKNOWLEDGMENT_LOG_ADDRESS),
    };
  }

  public getIntegrationStatus(): ContractIntegrationStatus {
    return {
      rpcConfigured: Boolean(this.client),
      chainId: this.env.CHAIN_ID,
      abiWired: Boolean(
        this.client &&
          this.env.ROLE_MANAGER_ADDRESS &&
          this.env.ANNOUNCEMENT_LOG_ADDRESS &&
          this.env.DOCUMENT_REGISTRY_ADDRESS &&
          this.env.ACKNOWLEDGMENT_LOG_ADDRESS,
      ),
      contracts: this.contractAddresses,
    };
  }

  public requiresTransactionProof(subject: BlockchainWriteSubject): boolean {
    if (!this.client) {
      return false;
    }

    if (subject === "announcement") {
      return Boolean(this.env.ANNOUNCEMENT_LOG_ADDRESS);
    }
    if (subject === "document") {
      return Boolean(this.env.DOCUMENT_REGISTRY_ADDRESS);
    }
    if (subject === "acknowledgment") {
      return Boolean(this.env.ACKNOWLEDGMENT_LOG_ADDRESS);
    }
    return Boolean(this.env.ROLE_MANAGER_ADDRESS);
  }

  public async getWalletGroups(
    walletAddress: WalletAddress,
  ): Promise<GroupRecord[]> {
    if (!this.client || !this.env.ROLE_MANAGER_ADDRESS) {
      return [];
    }

    const group = (await this.client.readContract({
      address: getAddress(this.env.ROLE_MANAGER_ADDRESS) as WalletAddress,
      abi: roleManagerAbi,
      functionName: "getGroup",
      args: [getAddress(walletAddress) as WalletAddress],
    })) as HexString;
    const groupId = decodeBytes32ToText(group);

    return groupId
      ? [
          {
            id: groupId,
            name: groupId,
            contractReference: `RoleManager:getGroup:${group}`,
          },
        ]
      : [];
  }

  public async getWalletRoles(
    walletAddress: WalletAddress,
  ): Promise<RoleRecord[]> {
    if (!this.client || !this.env.ROLE_MANAGER_ADDRESS) {
      return [];
    }

    const roleManager = getAddress(this.env.ROLE_MANAGER_ADDRESS) as WalletAddress;
    const account = getAddress(walletAddress) as WalletAddress;
    const [isProfessor, isStudent, auditorRole, isAdmin] = await Promise.all([
      this.client.readContract({
        address: roleManager,
        abi: roleManagerAbi,
        functionName: "isProfessor",
        args: [account],
      }) as Promise<boolean>,
      this.client.readContract({
        address: roleManager,
        abi: roleManagerAbi,
        functionName: "isStudent",
        args: [account],
      }) as Promise<boolean>,
      this.client.readContract({
        address: roleManager,
        abi: roleManagerAbi,
        functionName: "AUDITOR_ROLE",
      }) as Promise<HexString>,
      this.client.readContract({
        address: roleManager,
        abi: roleManagerAbi,
        functionName: "hasRole",
        args: [ZERO_BYTES32, account],
      }) as Promise<boolean>,
    ]);
    const isAuditor = (await this.client.readContract({
      address: roleManager,
      abi: roleManagerAbi,
      functionName: "hasRole",
      args: [auditorRole, account],
    })) as boolean;

    const roles: RoleRecord[] = [];
    if (isStudent) roles.push({ id: "student", name: "Student" });
    if (isProfessor) {
      roles.push(
        { id: "professor", name: "Professor" },
        { id: "announcements:write", name: "Publish announcements" },
        { id: "documents:write", name: "Register documents" },
      );
    }
    if (isAdmin) roles.push({ id: "admin", name: "Admin" });
    if (isAuditor) roles.push({ id: "auditor", name: "Auditor" });
    return roles;
  }

  public async listGroups(): Promise<GroupRecord[]> {
    if (!this.client || !this.env.ROLE_MANAGER_ADDRESS) {
      return [];
    }

    const logs = await this.client.getLogs({
      address: getAddress(this.env.ROLE_MANAGER_ADDRESS) as WalletAddress,
      event: groupAssignedEvent,
      fromBlock: 0n,
      toBlock: "latest",
    });
    const groups = new Map<string, GroupRecord>();
    for (const log of logs) {
      const groupId = decodeBytes32ToText(log.args.group);
      if (groupId) {
        groups.set(groupId, {
          id: groupId,
          name: groupId,
          contractReference: eventReference(
            "RoleManager",
            log.transactionHash,
            log.logIndex,
          ),
        });
      }
    }
    return [...groups.values()];
  }

  public async listRoles(): Promise<RoleRecord[]> {
    return [
      { id: "student", name: "Student" },
      { id: "professor", name: "Professor" },
      { id: "admin", name: "Admin" },
      { id: "auditor", name: "Auditor" },
      { id: "announcements:write", name: "Publish announcements" },
      { id: "documents:write", name: "Register documents" },
    ];
  }

  public async listAnnouncements(
    input: ListAnnouncementsInput,
  ): Promise<AnnouncementRecord[]> {
    if (!this.client || !this.env.ANNOUNCEMENT_LOG_ADDRESS) {
      this.log.debug("Announcement event indexer is not configured");
      return [];
    }

    const logs = await this.client.getLogs({
      address: getAddress(this.env.ANNOUNCEMENT_LOG_ADDRESS) as WalletAddress,
      event: announcementPublishedEvent,
      fromBlock: 0n,
      toBlock: "latest",
    });

    return logs
      .map((log) => announcementLogToRecord(log))
      .filter((record) => canReadTarget(record.groupIds, input.groupIds))
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, input.limit);
  }

  public async getAnnouncement(
    id: string,
  ): Promise<AnnouncementRecord | null> {
    if (!this.client || !this.env.ANNOUNCEMENT_LOG_ADDRESS || !isNumericId(id)) {
      return null;
    }

    const record = (await this.client.readContract({
      address: getAddress(this.env.ANNOUNCEMENT_LOG_ADDRESS) as WalletAddress,
      abi: announcementLogAbi,
      functionName: "getAnnouncement",
      args: [BigInt(id)],
    })) as {
      contentHash: HexString;
      category: HexString;
      targetGroup: HexString;
      publisher: WalletAddress;
      publishedAt: bigint;
      metadataURI: string;
    };
    const groupId = decodeBytes32ToText(record.targetGroup);

    return {
      id,
      title: `Announcement ${id}`,
      body: record.metadataURI || `On-chain content hash ${record.contentHash}`,
      groupIds: groupId ? [groupId] : [],
      authorAddress: getAddress(record.publisher) as WalletAddress,
      createdAt: timestampToIso(record.publishedAt),
      contractReference: `AnnouncementLog:${id}`,
      metadata: {
        contentHash: record.contentHash,
        category: decodeBytes32ToText(record.category) ?? record.category,
        metadataURI: record.metadataURI,
      },
    };
  }

  public async listDocuments(
    input: ListDocumentsInput,
  ): Promise<DocumentRecord[]> {
    if (!this.client || !this.env.DOCUMENT_REGISTRY_ADDRESS) {
      this.log.debug("Document event indexer is not configured");
      return [];
    }

    const logs = await this.client.getLogs({
      address: getAddress(this.env.DOCUMENT_REGISTRY_ADDRESS) as WalletAddress,
      event: documentRegisteredEvent,
      fromBlock: 0n,
      toBlock: "latest",
    });

    return logs
      .map((log) => documentLogToRecord(log))
      .filter((record) => canReadTarget(record.groupIds, input.groupIds))
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, input.limit);
  }

  public async getDocument(id: string): Promise<DocumentRecord | null> {
    if (!this.client || !this.env.DOCUMENT_REGISTRY_ADDRESS || !isNumericId(id)) {
      return null;
    }

    const record = (await this.client.readContract({
      address: getAddress(this.env.DOCUMENT_REGISTRY_ADDRESS) as WalletAddress,
      abi: documentRegistryAbi,
      functionName: "getDocument",
      args: [BigInt(id)],
    })) as {
      fileHash: HexString;
      targetGroup: HexString;
      publisher: WalletAddress;
      registeredAt: bigint;
      fileName: string;
      metadataURI: string;
    };
    const groupId = decodeBytes32ToText(record.targetGroup);

    return {
      id,
      title: record.fileName || `Document ${id}`,
      description: record.metadataURI || undefined,
      groupIds: groupId ? [groupId] : [],
      contentUri: record.metadataURI || undefined,
      checksum: `sha256:${stripHexPrefix(record.fileHash)}`,
      mimeType: "application/octet-stream",
      publisherAddress: getAddress(record.publisher) as WalletAddress,
      createdAt: timestampToIso(record.registeredAt),
      contractReference: `DocumentRegistry:${id}`,
      metadata: {
        fileHash: record.fileHash,
        metadataURI: record.metadataURI,
      },
    };
  }

  public async listAcknowledgments(
    input: ListAcknowledgmentsInput,
  ): Promise<AcknowledgmentRecord[]> {
    if (!this.client || !this.env.ACKNOWLEDGMENT_LOG_ADDRESS) {
      return [];
    }

    const logs = await this.client.getLogs({
      address: getAddress(this.env.ACKNOWLEDGMENT_LOG_ADDRESS) as WalletAddress,
      event: acknowledgedEvent,
      fromBlock: 0n,
      toBlock: "latest",
    });
    const wallet = input.walletAddress.toLowerCase();

    return logs
      .filter((log) => {
        const subjectId = String(log.args.announcementId);
        return (
          log.args.student?.toLowerCase() === wallet &&
          (input.subjectId === undefined || input.subjectId === subjectId)
        );
      })
      .map((log) => ({
        id: `${log.transactionHash}:${String(log.logIndex)}`,
        walletAddress: getAddress(log.args.student ?? zeroAddress) as WalletAddress,
        subjectType: "announcement",
        subjectId: String(log.args.announcementId),
        acknowledgedAt: timestampToIso(log.args.acknowledgedAt),
        transactionHash: log.transactionHash,
        contractReference: eventReference(
          "AcknowledgmentLog",
          log.transactionHash,
          log.logIndex,
        ),
      }));
  }

  public async recordAcknowledgment(
    input: RecordAcknowledgmentInput,
  ): Promise<AcknowledgmentRecord> {
    if (!input.chainTxHash) {
      throw badRequest("A contract acknowledgment transaction hash is required.");
    }

    return this.verifyAcknowledgment({
      transactionHash: input.chainTxHash,
      walletAddress: input.walletAddress,
      announcementId: input.subjectId,
    });
  }

  public async verifyDocument(
    input: DocumentVerificationRequest,
  ): Promise<DocumentVerificationResult> {
    if (
      !this.client ||
      !this.env.DOCUMENT_REGISTRY_ADDRESS ||
      !input.documentId ||
      !input.checksum ||
      !isNumericId(input.documentId)
    ) {
      return {
        documentId: input.documentId,
        checksum: input.checksum,
        isValid: false,
        status: "unknown",
        reason: "Document verification requires a configured contract and id.",
      };
    }

    const fileHash = normalizeSha256Bytes32(input.checksum);
    const isValid = (await this.client.readContract({
      address: getAddress(this.env.DOCUMENT_REGISTRY_ADDRESS) as WalletAddress,
      abi: documentRegistryAbi,
      functionName: "verifyDocument",
      args: [BigInt(input.documentId), fileHash],
    })) as boolean;

    return {
      documentId: input.documentId,
      checksum: input.checksum,
      isValid,
      status: isValid ? "valid" : "invalid",
      contractReference: `DocumentRegistry:${input.documentId}`,
    };
  }

  public async verifyAnnouncementPublication(
    input: VerifyAnnouncementPublicationInput,
  ) {
    this.assertContractReady("announcement", this.env.ANNOUNCEMENT_LOG_ADDRESS);
    const receipt = await this.receipt(input.transactionHash);
    const [event] = parseEventLogs({
      abi: [announcementPublishedEvent],
      eventName: "AnnouncementPublished",
      logs: receipt.logs.filter((log) =>
        sameAddress(log.address, this.env.ANNOUNCEMENT_LOG_ADDRESS),
      ),
    });

    if (!event) {
      throw badRequest("Transaction does not publish an announcement.");
    }
    if (!sameAddress(event.args.publisher, input.publisherAddress)) {
      throw badRequest("Announcement publisher does not match the session wallet.");
    }
    if (event.args.contentHash !== input.contentHash) {
      throw badRequest("Announcement content hash does not match submitted text.");
    }
    if (event.args.category !== input.category) {
      throw badRequest("Announcement category does not match submitted metadata.");
    }
    if (event.args.targetGroup !== input.targetGroup) {
      throw badRequest("Announcement target group does not match submitted metadata.");
    }

    const groupId = decodeBytes32ToText(event.args.targetGroup);
    return {
      announcementId: String(event.args.announcementId),
      publisherAddress: getAddress(event.args.publisher) as WalletAddress,
      groupIds: groupId ? [groupId] : [],
      contentHash: event.args.contentHash,
      category: event.args.category,
      publishedAt: timestampToIso(event.args.publishedAt),
      transactionHash: input.transactionHash,
      contractReference: eventReference(
        "AnnouncementLog",
        receipt.transactionHash,
        event.logIndex,
      ),
    };
  }

  public async verifyDocumentRegistration(
    input: VerifyDocumentRegistrationInput,
  ) {
    this.assertContractReady("document", this.env.DOCUMENT_REGISTRY_ADDRESS);
    const receipt = await this.receipt(input.transactionHash);
    const [event] = parseEventLogs({
      abi: [documentRegisteredEvent],
      eventName: "DocumentRegistered",
      logs: receipt.logs.filter((log) =>
        sameAddress(log.address, this.env.DOCUMENT_REGISTRY_ADDRESS),
      ),
    });

    if (!event) {
      throw badRequest("Transaction does not register a document.");
    }
    if (!sameAddress(event.args.publisher, input.publisherAddress)) {
      throw badRequest("Document publisher does not match the session wallet.");
    }
    if (event.args.fileHash !== input.fileHash) {
      throw badRequest("Document hash does not match submitted checksum.");
    }
    if (event.args.fileName !== input.fileName) {
      throw badRequest("Document filename does not match submitted metadata.");
    }
    if (event.args.targetGroup !== input.targetGroup) {
      throw badRequest("Document target group does not match submitted metadata.");
    }

    const groupId = decodeBytes32ToText(event.args.targetGroup);
    return {
      documentId: String(event.args.documentId),
      publisherAddress: getAddress(event.args.publisher) as WalletAddress,
      groupIds: groupId ? [groupId] : [],
      fileHash: event.args.fileHash,
      fileName: event.args.fileName,
      metadataURI: event.args.metadataURI || undefined,
      registeredAt: timestampToIso(event.args.registeredAt),
      transactionHash: input.transactionHash,
      contractReference: eventReference(
        "DocumentRegistry",
        receipt.transactionHash,
        event.logIndex,
      ),
    };
  }

  public async verifyAcknowledgment(
    input: VerifyAcknowledgmentInput,
  ): Promise<AcknowledgmentRecord> {
    this.assertContractReady("acknowledgment", this.env.ACKNOWLEDGMENT_LOG_ADDRESS);
    const receipt = await this.receipt(input.transactionHash);
    const [event] = parseEventLogs({
      abi: [acknowledgedEvent],
      eventName: "Acknowledged",
      logs: receipt.logs.filter((log) =>
        sameAddress(log.address, this.env.ACKNOWLEDGMENT_LOG_ADDRESS),
      ),
    });

    if (!event) {
      throw badRequest("Transaction does not acknowledge an announcement.");
    }
    if (!sameAddress(event.args.student, input.walletAddress)) {
      throw badRequest("Acknowledging wallet does not match the session wallet.");
    }
    if (String(event.args.announcementId) !== input.announcementId) {
      throw badRequest("Acknowledgment announcement id does not match.");
    }

    return {
      id: `${receipt.transactionHash}:${String(event.logIndex)}`,
      walletAddress: getAddress(event.args.student) as WalletAddress,
      subjectType: "announcement",
      subjectId: String(event.args.announcementId),
      acknowledgedAt: timestampToIso(event.args.acknowledgedAt),
      transactionHash: input.transactionHash,
      contractReference: eventReference(
        "AcknowledgmentLog",
        receipt.transactionHash,
        event.logIndex,
      ),
    };
  }

  public async verifyGroupAssignment(
    input: VerifyGroupAssignmentInput,
  ): Promise<BlockchainTransactionReference> {
    this.assertContractReady("group", this.env.ROLE_MANAGER_ADDRESS);
    const receipt = await this.receipt(input.transactionHash);
    const [event] = parseEventLogs({
      abi: [groupAssignedEvent],
      eventName: "GroupAssigned",
      logs: receipt.logs.filter((log) =>
        sameAddress(log.address, this.env.ROLE_MANAGER_ADDRESS),
      ),
    });

    if (!event) {
      throw badRequest("Transaction does not assign a group.");
    }
    if (!sameAddress(event.args.account, input.walletAddress)) {
      throw badRequest("Group assignment wallet does not match.");
    }
    if (event.args.group !== encodeTextToBytes32(input.groupId)) {
      throw badRequest("Group assignment id does not match.");
    }

    return {
      transactionHash: input.transactionHash,
      status: "submitted",
      contractReference: eventReference(
        "RoleManager",
        receipt.transactionHash,
        event.logIndex,
      ),
    };
  }

  public async addGroupMember(
    input: GroupMembershipInput,
  ): Promise<BlockchainTransactionReference> {
    if (!input.chainTxHash) {
      throw badRequest("A group assignment transaction hash is required.");
    }
    return this.verifyGroupAssignment({
      transactionHash: input.chainTxHash,
      walletAddress: input.walletAddress,
      groupId: input.groupId,
    });
  }

  public async removeGroupMember(
    _input: GroupMembershipInput,
  ): Promise<BlockchainTransactionReference> {
    throw badRequest("Group removal must be submitted by the browser wallet first.");
  }

  private assertContractReady(
    subject: BlockchainWriteSubject,
    address?: string,
  ): asserts address is string {
    if (!this.client || !address) {
      throw badRequest(
        `A configured ${subject} contract is required for transaction proof verification.`,
      );
    }
  }

  private async receipt(transactionHash: HexString) {
    if (!this.client) {
      throw badRequest("RPC client is not configured.");
    }

    const receipt = await this.client.getTransactionReceipt({
      hash: transactionHash,
    });
    if (receipt.status !== "success") {
      throw badRequest("Contract transaction did not succeed.");
    }
    return receipt;
  }
}

const addressStatus = (address?: string) => ({
  address: address ? (getAddress(address) as WalletAddress) : undefined,
  configured: Boolean(address),
});

const createConfiguredChain = (env: Env): Chain => ({
  id: env.CHAIN_ID ?? 1,
  name: `configured-${env.CHAIN_ID ?? 1}`,
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: [env.RPC_URL ?? "http://localhost:8545"] },
  },
});

const roleManagerAbi = parseAbi([
  "function getGroup(address account) view returns (bytes32)",
  "function isProfessor(address account) view returns (bool)",
  "function isStudent(address account) view returns (bool)",
  "function hasRole(bytes32 role, address account) view returns (bool)",
  "function AUDITOR_ROLE() view returns (bytes32)",
]);

const announcementLogAbi = parseAbi([
  "function getAnnouncement(uint256 announcementId) view returns ((bytes32 contentHash, bytes32 category, bytes32 targetGroup, address publisher, uint64 publishedAt, string metadataURI))",
]);

const documentRegistryAbi = parseAbi([
  "function getDocument(uint256 documentId) view returns ((bytes32 fileHash, bytes32 targetGroup, address publisher, uint64 registeredAt, string fileName, string metadataURI))",
  "function verifyDocument(uint256 documentId, bytes32 fileHash) view returns (bool)",
]);

const announcementPublishedEvent = parseAbiItem(
  "event AnnouncementPublished(uint256 indexed announcementId, address indexed publisher, bytes32 indexed targetGroup, bytes32 contentHash, bytes32 category, string metadataURI, uint64 publishedAt)",
);

const documentRegisteredEvent = parseAbiItem(
  "event DocumentRegistered(uint256 indexed documentId, address indexed publisher, bytes32 indexed targetGroup, bytes32 fileHash, string fileName, string metadataURI, uint64 registeredAt)",
);

const acknowledgedEvent = parseAbiItem(
  "event Acknowledged(uint256 indexed announcementId, address indexed student, uint64 acknowledgedAt)",
);

const groupAssignedEvent = parseAbiItem(
  "event GroupAssigned(address indexed account, bytes32 indexed group, address indexed operator)",
);

const zeroAddress = "0x0000000000000000000000000000000000000000";

const announcementLogToRecord = (log: {
  args: {
    announcementId?: bigint;
    publisher?: WalletAddress;
    targetGroup?: HexString;
    contentHash?: HexString;
    category?: HexString;
    metadataURI?: string;
    publishedAt?: bigint;
  };
  transactionHash: HexString;
  logIndex: number;
  blockNumber?: bigint | null;
}): AnnouncementRecord => {
  const groupId = decodeBytes32ToText(log.args.targetGroup);
  return {
    id: String(log.args.announcementId),
    title: `Announcement ${log.args.announcementId}`,
    body:
      log.args.metadataURI ||
      `On-chain announcement hash ${log.args.contentHash}`,
    groupIds: groupId ? [groupId] : [],
    authorAddress: getAddress(log.args.publisher ?? zeroAddress) as WalletAddress,
    createdAt: timestampToIso(log.args.publishedAt),
    contractReference: eventReference(
      "AnnouncementLog",
      log.transactionHash,
      log.logIndex,
    ),
    metadata: {
      contentHash: log.args.contentHash,
      category:
        decodeBytes32ToText(log.args.category) ?? log.args.category,
      metadataURI: log.args.metadataURI,
      blockNumber: log.blockNumber?.toString(),
    },
  };
};

const documentLogToRecord = (log: {
  args: {
    documentId?: bigint;
    publisher?: WalletAddress;
    targetGroup?: HexString;
    fileHash?: HexString;
    fileName?: string;
    metadataURI?: string;
    registeredAt?: bigint;
  };
  transactionHash: HexString;
  logIndex: number;
  blockNumber?: bigint | null;
}): DocumentRecord => {
  const groupId = decodeBytes32ToText(log.args.targetGroup);
  return {
    id: String(log.args.documentId),
    title: log.args.fileName ?? `Document ${log.args.documentId}`,
    description: log.args.metadataURI || undefined,
    groupIds: groupId ? [groupId] : [],
    contentUri: log.args.metadataURI || undefined,
    checksum: `sha256:${stripHexPrefix(log.args.fileHash ?? ZERO_BYTES32)}`,
    mimeType: "application/octet-stream",
    publisherAddress: getAddress(log.args.publisher ?? zeroAddress) as WalletAddress,
    createdAt: timestampToIso(log.args.registeredAt),
    contractReference: eventReference(
      "DocumentRegistry",
      log.transactionHash,
      log.logIndex,
    ),
    metadata: {
      fileHash: log.args.fileHash,
      metadataURI: log.args.metadataURI,
      blockNumber: log.blockNumber?.toString(),
    },
  };
};

const timestampToIso = (value: bigint | number | undefined): string =>
  new Date(Number(value ?? 0) * 1000).toISOString();

const eventReference = (
  contractName: string,
  transactionHash: string | null,
  logIndex: number,
): string =>
  `${contractName}:${transactionHash ?? "pending"}:${String(logIndex)}`;

const stripHexPrefix = (value: string): string => value.replace(/^0x/, "");

const canReadTarget = (targetGroupIds: string[], readerGroupIds: string[]) => {
  if (targetGroupIds.length === 0) {
    return true;
  }

  const readerGroups = new Set(readerGroupIds);
  return targetGroupIds.some((groupId) => readerGroups.has(groupId));
};

const isNumericId = (value: string): boolean => /^[1-9]\d*$/.test(value);

const sameAddress = (
  left: string | undefined,
  right: string | undefined,
): boolean =>
  Boolean(left && right && getAddress(left) === getAddress(right));
