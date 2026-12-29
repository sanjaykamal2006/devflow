package com.devflow.controller;

import com.devflow.common.ApiResponse;
import com.devflow.dto.auth.ChangePasswordRequest;
import com.devflow.dto.auth.UpdateProfileRequest;
import com.devflow.dto.auth.UserResponse;
import com.devflow.security.SecurityUtils;
import com.devflow.service.AuthService;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/users")
public class UserController {

    private final AuthService authService;

    public UserController(AuthService authService) {
        this.authService = authService;
    }

    @GetMapping("/me")
    public ResponseEntity<ApiResponse<UserResponse>> getCurrentUser() {
        UUID currentUserId = SecurityUtils.getCurrentUserId();
        UserResponse response = authService.getCurrentUser(currentUserId);
        return ResponseEntity.ok(ApiResponse.ok(response));
    }

    @PatchMapping("/me")
    public ResponseEntity<ApiResponse<UserResponse>> updateProfile(@Valid @RequestBody UpdateProfileRequest request) {
        UUID currentUserId = SecurityUtils.getCurrentUserId();
        UserResponse response = authService.updateProfile(currentUserId, request);
        return ResponseEntity.ok(ApiResponse.ok("Profile updated successfully", response));
    }

    /**
     * Authenticated (deliberately under /api/users, not the permit-all
     * /api/auth/**). Body: {"currentPassword": "...", "newPassword": "..."}.
     * Wrong current password is 401; the frontend special-cases this
     * endpoint so that 401 shows in the form instead of ending the session.
     */
    @PostMapping("/me/change-password")
    public ResponseEntity<ApiResponse<Void>> changePassword(
            @Valid @RequestBody ChangePasswordRequest request) {
        UUID currentUserId = SecurityUtils.getCurrentUserId();
        authService.changePassword(currentUserId, request);
        return ResponseEntity.ok(ApiResponse.ok("Password changed successfully", null));
    }
}
