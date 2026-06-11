// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AnnouncementLog} from "./AnnouncementLog.sol";
import {RoleManager} from "./RoleManager.sol";

/// @title AcknowledgmentLog
/// @notice Records non-repudiable proof that a student saw an announcement.
contract AcknowledgmentLog {
    struct Acknowledgment {
        bool acknowledged;
        uint64 acknowledgedAt;
    }

    RoleManager public immutable roleManager;
    AnnouncementLog public immutable announcementLog;

    mapping(uint256 announcementId => mapping(address student => Acknowledgment acknowledgment)) private acknowledgments;

    event Acknowledged(uint256 indexed announcementId, address indexed student, uint64 acknowledgedAt);

    error AnnouncementNotFound(uint256 announcementId);
    error UnauthorizedStudent();
    error WrongGroup(uint256 announcementId, address student);
    error AlreadyAcknowledged(uint256 announcementId, address student);

    constructor(RoleManager roleManager_, AnnouncementLog announcementLog_) {
        roleManager = roleManager_;
        announcementLog = announcementLog_;
    }

    function acknowledge(uint256 announcementId) external {
        if (!announcementLog.exists(announcementId)) {
            revert AnnouncementNotFound(announcementId);
        }

        if (!roleManager.hasRole(roleManager.STUDENT_ROLE(), msg.sender)) {
            revert UnauthorizedStudent();
        }

        bytes32 targetGroup = announcementLog.targetGroupOf(announcementId);
        if (!roleManager.canAccessGroup(msg.sender, targetGroup)) {
            revert WrongGroup(announcementId, msg.sender);
        }

        Acknowledgment storage acknowledgment = acknowledgments[announcementId][msg.sender];
        if (acknowledgment.acknowledged) {
            revert AlreadyAcknowledged(announcementId, msg.sender);
        }

        acknowledgment.acknowledged = true;
        acknowledgment.acknowledgedAt = uint64(block.timestamp);

        emit Acknowledged(announcementId, msg.sender, acknowledgment.acknowledgedAt);
    }

    function hasAcknowledged(uint256 announcementId, address student) external view returns (bool) {
        return acknowledgments[announcementId][student].acknowledged;
    }

    function acknowledgedAt(uint256 announcementId, address student) external view returns (uint64) {
        return acknowledgments[announcementId][student].acknowledgedAt;
    }
}
