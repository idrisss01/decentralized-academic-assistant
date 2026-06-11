// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {RoleManager} from "./RoleManager.sol";

/// @title AnnouncementLog
/// @notice Immutable log of critical academic announcements.
contract AnnouncementLog {
    struct Announcement {
        bytes32 contentHash;
        bytes32 category;
        bytes32 targetGroup;
        address publisher;
        uint64 publishedAt;
        string metadataURI;
    }

    RoleManager public immutable roleManager;
    uint256 public announcementCount;

    mapping(uint256 id => Announcement announcement) private announcements;

    event AnnouncementPublished(
        uint256 indexed announcementId,
        address indexed publisher,
        bytes32 indexed targetGroup,
        bytes32 contentHash,
        bytes32 category,
        string metadataURI,
        uint64 publishedAt
    );

    error UnauthorizedProfessor();
    error EmptyContentHash();
    error AnnouncementNotFound(uint256 announcementId);

    constructor(RoleManager roleManager_) {
        roleManager = roleManager_;
    }

    /// @notice Publishes an announcement hash. Full text stays off-chain.
    function publish(
        bytes32 contentHash,
        bytes32 category,
        bytes32 targetGroup,
        string calldata metadataURI
    ) external returns (uint256 announcementId) {
        if (!roleManager.hasRole(roleManager.PROFESSOR_ROLE(), msg.sender)) {
            revert UnauthorizedProfessor();
        }

        if (contentHash == bytes32(0)) {
            revert EmptyContentHash();
        }

        announcementId = ++announcementCount;
        uint64 publishedAt = uint64(block.timestamp);

        announcements[announcementId] = Announcement({
            contentHash: contentHash,
            category: category,
            targetGroup: targetGroup,
            publisher: msg.sender,
            publishedAt: publishedAt,
            metadataURI: metadataURI
        });

        emit AnnouncementPublished(
            announcementId,
            msg.sender,
            targetGroup,
            contentHash,
            category,
            metadataURI,
            publishedAt
        );
    }

    function verify(uint256 announcementId, bytes32 contentHash) external view returns (bool) {
        Announcement storage announcement = _announcementOrRevert(announcementId);
        return announcement.contentHash == contentHash;
    }

    function exists(uint256 announcementId) external view returns (bool) {
        return announcementId > 0 && announcementId <= announcementCount;
    }

    function targetGroupOf(uint256 announcementId) external view returns (bytes32) {
        return _announcementOrRevert(announcementId).targetGroup;
    }

    function getAnnouncement(uint256 announcementId) external view returns (Announcement memory) {
        return _announcementOrRevert(announcementId);
    }

    function _announcementOrRevert(uint256 announcementId) private view returns (Announcement storage) {
        if (announcementId == 0 || announcementId > announcementCount) {
            revert AnnouncementNotFound(announcementId);
        }

        return announcements[announcementId];
    }
}
