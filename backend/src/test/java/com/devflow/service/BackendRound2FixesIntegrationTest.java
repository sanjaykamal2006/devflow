package com.devflow.service;

import com.devflow.entity.WorkspaceRole;
import com.devflow.repository.WorkspaceMemberRepository;
import com.devflow.repository.WorkspaceRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * REPORT3 mediums 2-4: ownership transfer, change-password while logged in,
 * and request-body caps / password max length at the HTTP layer.
 */
@SpringBootTest
@AutoConfigureMockMvc
class BackendRound2FixesIntegrationTest {

    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;
    @Autowired private WorkspaceRepository workspaceRepository;
    @Autowired private WorkspaceMemberRepository workspaceMemberRepository;

    private String uniqueEmail(String tag) {
        return tag + "." + System.nanoTime() + "@devflow.local";
    }

    private void register(String email, String password) throws Exception {
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email, "password", password, "fullName", "Round Two"))))
                .andExpect(status().isCreated());
    }

    private String login(String email, String password) throws Exception {
        MvcResult result = mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email, "password", password))))
                .andExpect(status().isOk())
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString())
                .path("data").path("accessToken").asText();
    }

    private UUID myId(String token) throws Exception {
        MvcResult result = mockMvc.perform(get("/api/users/me")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andReturn();
        return UUID.fromString(objectMapper.readTree(result.getResponse().getContentAsString())
                .path("data").path("id").asText());
    }

    @Test
    @DisplayName("Ownership transfer: owner -> member, old owner becomes ADMIN; non-owner/self/non-member rejected")
    void ownershipTransfer() throws Exception {
        String ownerEmail = uniqueEmail("owner");
        String memberEmail = uniqueEmail("member");
        register(ownerEmail, "password123");
        register(memberEmail, "password123");
        String ownerToken = login(ownerEmail, "password123");
        String memberToken = login(memberEmail, "password123");
        UUID ownerId = myId(ownerToken);
        UUID memberId = myId(memberToken);

        MvcResult wsResult = mockMvc.perform(post("/api/workspaces")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "name", "Transfer WS " + System.nanoTime()))))
                .andExpect(status().isCreated())
                .andReturn();
        UUID workspaceId = UUID.fromString(objectMapper
                .readTree(wsResult.getResponse().getContentAsString())
                .path("data").path("id").asText());

        mockMvc.perform(post("/api/workspaces/" + workspaceId + "/members")
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", memberEmail, "role", "MEMBER"))))
                .andExpect(status().isCreated());

        String transferUrl = "/api/workspaces/" + workspaceId + "/transfer-ownership";

        // Non-owner member cannot transfer.
        mockMvc.perform(post(transferUrl)
                        .header("Authorization", "Bearer " + memberToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("userId", memberId))))
                .andExpect(status().isForbidden());

        // Owner cannot transfer to themselves or to a non-member.
        mockMvc.perform(post(transferUrl)
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("userId", ownerId))))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post(transferUrl)
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("userId", UUID.randomUUID()))))
                .andExpect(status().isNotFound());

        // The real transfer.
        mockMvc.perform(post(transferUrl)
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("userId", memberId))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.role").value("OWNER"))
                .andExpect(jsonPath("$.data.user.id").value(memberId.toString()));

        // DB state: workspace.owner_id moved, roles swapped owner->ADMIN.
        assertThat(workspaceRepository.findById(workspaceId).orElseThrow()
                .getOwner().getId()).isEqualTo(memberId);
        assertThat(workspaceMemberRepository
                .findByWorkspaceIdAndUserId(workspaceId, memberId).orElseThrow().getRole())
                .isEqualTo(WorkspaceRole.OWNER);
        assertThat(workspaceMemberRepository
                .findByWorkspaceIdAndUserId(workspaceId, ownerId).orElseThrow().getRole())
                .isEqualTo(WorkspaceRole.ADMIN);

        // Old owner (now ADMIN) can no longer transfer.
        mockMvc.perform(post(transferUrl)
                        .header("Authorization", "Bearer " + ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("userId", ownerId))))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Change password: current proof required, old password dies, new password works")
    void changePassword() throws Exception {
        String email = uniqueEmail("chpw");
        register(email, "old-password-1");
        String token = login(email, "old-password-1");

        // Unauthenticated: rejected before anything else.
        mockMvc.perform(post("/api/users/me/change-password")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentPassword", "old-password-1",
                                "newPassword", "new-password-2"))))
                .andExpect(status().isUnauthorized());

        // Wrong current password: 401 (frontend special-cases this endpoint).
        mockMvc.perform(post("/api/users/me/change-password")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentPassword", "not-the-password",
                                "newPassword", "new-password-2"))))
                .andExpect(status().isUnauthorized());

        // Too short / same as current: 400.
        mockMvc.perform(post("/api/users/me/change-password")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentPassword", "old-password-1",
                                "newPassword", "short"))))
                .andExpect(status().isBadRequest());
        mockMvc.perform(post("/api/users/me/change-password")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentPassword", "old-password-1",
                                "newPassword", "old-password-1"))))
                .andExpect(status().isBadRequest());

        // Correct change.
        mockMvc.perform(post("/api/users/me/change-password")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "currentPassword", "old-password-1",
                                "newPassword", "new-password-2"))))
                .andExpect(status().isOk());

        // Old password no longer logs in; new one does.
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email, "password", "old-password-1"))))
                .andExpect(status().isUnauthorized());
        assertThat(login(email, "new-password-2")).isNotBlank();
    }

    @Test
    @DisplayName("Body caps: oversized auth and API bodies are 413; login password over 72 chars is 400")
    void bodyCapsAndPasswordMax() throws Exception {
        String oversizedAuth = "{\"email\":\"cap@devflow.local\",\"password\":\""
                + "x".repeat(20_000) + "\"}";
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(oversizedAuth))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(jsonPath("$.error").value("PAYLOAD_TOO_LARGE"));

        // Password longer than BCrypt's 72: validation 400, never a match
        // on the first 72 bytes.
        mockMvc.perform(post("/api/auth/login")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", uniqueEmail("longpw"),
                                "password", "x".repeat(73)))))
                .andExpect(status().isBadRequest());

        // Global API cap applies before auth/controller handling of the body.
        String oversizedApi = "{\"name\":\"" + "x".repeat(300_000) + "\"}";
        mockMvc.perform(post("/api/workspaces")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(oversizedApi))
                .andExpect(status().isPayloadTooLarge());
    }
}
