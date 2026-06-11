// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {RoleManager} from "./RoleManager.sol";

/// @title DocumentRegistry
/// @notice Stores immutable SHA-256 proofs for course documents.
contract DocumentRegistry {
    struct DocumentRecord {
        bytes32 fileHash;
        bytes32 targetGroup;
        address publisher;
        uint64 registeredAt;
        string fileName;
        string metadataURI;
    }

    RoleManager public immutable roleManager;
    uint256 public documentCount;

    mapping(uint256 id => DocumentRecord documentRecord) private documents;

    event DocumentRegistered(
        uint256 indexed documentId,
        address indexed publisher,
        bytes32 indexed targetGroup,
        bytes32 fileHash,
        string fileName,
        string metadataURI,
        uint64 registeredAt
    );

    error UnauthorizedProfessor();
    error EmptyFileHash();
    error EmptyFileName();
    error DocumentNotFound(uint256 documentId);

    constructor(RoleManager roleManager_) {
        roleManager = roleManager_;
    }

    function register(
        bytes32 fileHash,
        string calldata fileName,
        bytes32 targetGroup,
        string calldata metadataURI
    ) external returns (uint256 documentId) {
        if (!roleManager.hasRole(roleManager.PROFESSOR_ROLE(), msg.sender)) {
            revert UnauthorizedProfessor();
        }

        if (fileHash == bytes32(0)) {
            revert EmptyFileHash();
        }

        if (bytes(fileName).length == 0) {
            revert EmptyFileName();
        }

        documentId = ++documentCount;
        uint64 registeredAt = uint64(block.timestamp);

        documents[documentId] = DocumentRecord({
            fileHash: fileHash,
            targetGroup: targetGroup,
            publisher: msg.sender,
            registeredAt: registeredAt,
            fileName: fileName,
            metadataURI: metadataURI
        });

        emit DocumentRegistered(
            documentId,
            msg.sender,
            targetGroup,
            fileHash,
            fileName,
            metadataURI,
            registeredAt
        );
    }

    function verifyDocument(uint256 documentId, bytes32 fileHash) external view returns (bool) {
        DocumentRecord storage documentRecord = _documentOrRevert(documentId);
        return documentRecord.fileHash == fileHash;
    }

    function getDocument(uint256 documentId) external view returns (DocumentRecord memory) {
        return _documentOrRevert(documentId);
    }

    function _documentOrRevert(uint256 documentId) private view returns (DocumentRecord storage) {
        if (documentId == 0 || documentId > documentCount) {
            revert DocumentNotFound(documentId);
        }

        return documents[documentId];
    }
}
