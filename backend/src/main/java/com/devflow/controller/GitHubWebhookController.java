package com.devflow.controller;

import com.devflow.common.ApiResponse;
import com.devflow.exception.DevFlowException;
import com.devflow.service.GitHubService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;

@RestController
@RequestMapping("/api/webhooks/github")
public class GitHubWebhookController {

    private final GitHubService gitHubService;

    public GitHubWebhookController(GitHubService gitHubService) {
        this.gitHubService = gitHubService;
    }

    /**
     * Reads the raw body bytes (HMAC is verified over exactly these bytes,
     * before any JSON parsing) with a hard size cap: at most cap+1 bytes are
     * ever buffered, oversized deliveries get 413.
     */
    @PostMapping
    public ResponseEntity<ApiResponse<String>> handleWebhook(
            HttpServletRequest request,
            @RequestHeader(value = "X-Hub-Signature-256", required = false) String signature,
            @RequestHeader(value = "X-GitHub-Event", defaultValue = "push") String eventType,
            @RequestHeader(value = "X-GitHub-Delivery", required = false) String deliveryId) throws IOException {

        byte[] payload = request.getInputStream()
                .readNBytes(GitHubService.MAX_WEBHOOK_BODY_BYTES + 1);
        if (payload.length > GitHubService.MAX_WEBHOOK_BODY_BYTES) {
            throw new DevFlowException("Webhook payload too large",
                    HttpStatus.PAYLOAD_TOO_LARGE, "PAYLOAD_TOO_LARGE");
        }
        gitHubService.processWebhook(payload, signature, eventType, deliveryId);
        return ResponseEntity.ok(ApiResponse.ok("Webhook processed", "Event: " + eventType));
    }
}
