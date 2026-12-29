package com.devflow.service;

import com.devflow.entity.Project;
import com.devflow.entity.WorkspaceMember;
import com.devflow.entity.WorkspaceRole;
import com.devflow.exception.ForbiddenException;
import com.devflow.exception.ResourceNotFoundException;
import com.devflow.repository.WorkspaceMemberRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Optional;
import java.util.UUID;

@Service
public class WorkspaceSecurityService {

    private final WorkspaceMemberRepository workspaceMemberRepository;

    public WorkspaceSecurityService(WorkspaceMemberRepository workspaceMemberRepository) {
        this.workspaceMemberRepository = workspaceMemberRepository;
    }

    /**
     * Non-members get the same 404 as a nonexistent workspace/project/issue,
     * so probing IDs cannot distinguish "exists but not yours" (403) from
     * "does not exist" (404). Members with an insufficient role still get
     * 403 from requireRole — they already know the workspace exists.
     */
    @Transactional(readOnly = true)
    public WorkspaceMember requireMembership(UUID workspaceId, UUID userId) {
        return workspaceMemberRepository.findByWorkspaceIdAndUserId(workspaceId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Resource not found"));
    }

    @Transactional(readOnly = true)
    public WorkspaceMember requireRole(UUID workspaceId, UUID userId, WorkspaceRole requiredRole) {
        WorkspaceMember member = requireMembership(workspaceId, userId);

        if (!hasSufficientRole(member.getRole(), requiredRole)) {
            throw new ForbiddenException(String.format(
                    "Action requires %s permission, but current role is %s",
                    requiredRole, member.getRole()));
        }

        return member;
    }

    public boolean hasSufficientRole(WorkspaceRole userRole, WorkspaceRole requiredRole) {
        if (userRole == WorkspaceRole.OWNER) {
            return true;
        }
        if (userRole == WorkspaceRole.ADMIN) {
            return requiredRole == WorkspaceRole.ADMIN || requiredRole == WorkspaceRole.MEMBER;
        }
        return userRole == WorkspaceRole.MEMBER && requiredRole == WorkspaceRole.MEMBER;
    }

    @Transactional(readOnly = true)
    public Optional<WorkspaceRole> getUserRoleInWorkspace(UUID workspaceId, UUID userId) {
        return workspaceMemberRepository.findByWorkspaceIdAndUserId(workspaceId, userId)
                .map(WorkspaceMember::getRole);
    }

    @Transactional(readOnly = true)
    public void validateProjectAccess(Project project, UUID userId) {
        requireMembership(project.getWorkspace().getId(), userId);
    }
}
