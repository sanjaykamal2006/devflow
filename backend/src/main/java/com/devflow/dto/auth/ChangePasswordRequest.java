package com.devflow.dto.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Change-password while logged in. Max 72, not 128: BCrypt only uses the
 * first 72 bytes and current Spring Security refuses to encode longer
 * passwords, so a longer cap would accept input that can never be stored
 * faithfully. Same limits as registration.
 */
public class ChangePasswordRequest {

    @NotBlank(message = "Current password is required")
    @Size(max = 72, message = "Password must not exceed 72 characters")
    private String currentPassword;

    @NotBlank(message = "New password is required")
    @Size(min = 8, max = 72, message = "Password must be between 8 and 72 characters")
    private String newPassword;

    public ChangePasswordRequest() {
    }

    public ChangePasswordRequest(String currentPassword, String newPassword) {
        this.currentPassword = currentPassword;
        this.newPassword = newPassword;
    }

    public String getCurrentPassword() {
        return currentPassword;
    }

    public void setCurrentPassword(String currentPassword) {
        this.currentPassword = currentPassword;
    }

    public String getNewPassword() {
        return newPassword;
    }

    public void setNewPassword(String newPassword) {
        this.newPassword = newPassword;
    }
}
