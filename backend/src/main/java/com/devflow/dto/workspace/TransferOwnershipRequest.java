package com.devflow.dto.workspace;

import com.fasterxml.jackson.annotation.JsonAlias;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public class TransferOwnershipRequest {

    /** Existing member who becomes the new owner. */
    @NotNull(message = "New owner user id is required")
    @JsonAlias("newOwnerId")
    private UUID userId;

    public TransferOwnershipRequest() {
    }

    public TransferOwnershipRequest(UUID userId) {
        this.userId = userId;
    }

    public UUID getUserId() {
        return userId;
    }

    public void setUserId(UUID userId) {
        this.userId = userId;
    }
}
