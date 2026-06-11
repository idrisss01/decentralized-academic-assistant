// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/// @title RoleManager
/// @notice Owns wallet roles and academic group membership for the assistant.
contract RoleManager is AccessControl {
    bytes32 public constant PROFESSOR_ROLE = keccak256("PROFESSOR_ROLE");
    bytes32 public constant STUDENT_ROLE = keccak256("STUDENT_ROLE");
    bytes32 public constant AUDITOR_ROLE = keccak256("AUDITOR_ROLE");
    bytes32 public constant GLOBAL_GROUP = bytes32(0);

    mapping(address account => bytes32 group) private groups;

    event ManagedRoleAssigned(address indexed account, bytes32 indexed role, address indexed operator);
    event ManagedRoleRevoked(address indexed account, bytes32 indexed role, address indexed operator);
    event GroupAssigned(address indexed account, bytes32 indexed group, address indexed operator);

    error ZeroAddress();
    error InvalidRole();
    error StudentGroupRequired();

    constructor(address admin) {
        if (admin == address(0)) {
            revert ZeroAddress();
        }

        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(AUDITOR_ROLE, admin);
    }

    /// @notice Assigns a supported role to an account. Admin only.
    function assignRole(address account, bytes32 role) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _validateAccount(account);
        _validateManagedRole(role);
        _grantRole(role, account);
        emit ManagedRoleAssigned(account, role, msg.sender);
    }

    /// @notice Revokes a supported role from an account. Admin only.
    function revokeManagedRole(address account, bytes32 role) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _validateAccount(account);
        _validateManagedRole(role);
        _revokeRole(role, account);
        emit ManagedRoleRevoked(account, role, msg.sender);
    }

    /// @notice Grants professor permissions to a wallet. Admin only.
    function assignProfessor(address account) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _validateAccount(account);
        _grantRole(PROFESSOR_ROLE, account);
        emit ManagedRoleAssigned(account, PROFESSOR_ROLE, msg.sender);
    }

    /// @notice Grants student permissions and assigns the wallet to an academic group.
    function assignStudent(address account, bytes32 group) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _validateAccount(account);
        if (group == GLOBAL_GROUP) {
            revert StudentGroupRequired();
        }

        _grantRole(STUDENT_ROLE, account);
        groups[account] = group;
        emit ManagedRoleAssigned(account, STUDENT_ROLE, msg.sender);
        emit GroupAssigned(account, group, msg.sender);
    }

    /// @notice Updates a student's group. Admin only.
    function assignGroup(address account, bytes32 group) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _validateAccount(account);
        if (group == GLOBAL_GROUP) {
            revert StudentGroupRequired();
        }

        groups[account] = group;
        emit GroupAssigned(account, group, msg.sender);
    }

    function getGroup(address account) external view returns (bytes32) {
        return groups[account];
    }

    function isProfessor(address account) external view returns (bool) {
        return hasRole(PROFESSOR_ROLE, account);
    }

    function isStudent(address account) external view returns (bool) {
        return hasRole(STUDENT_ROLE, account);
    }

    /// @notice Returns true when a student can access a target group.
    /// @dev GLOBAL_GROUP targets everyone; concrete groups must match the wallet group.
    function canAccessGroup(address account, bytes32 targetGroup) external view returns (bool) {
        if (!hasRole(STUDENT_ROLE, account)) {
            return false;
        }

        return targetGroup == GLOBAL_GROUP || groups[account] == targetGroup;
    }

    function _validateAccount(address account) private pure {
        if (account == address(0)) {
            revert ZeroAddress();
        }
    }

    function _validateManagedRole(bytes32 role) private pure {
        if (role != PROFESSOR_ROLE && role != STUDENT_ROLE && role != AUDITOR_ROLE && role != DEFAULT_ADMIN_ROLE) {
            revert InvalidRole();
        }
    }
}
