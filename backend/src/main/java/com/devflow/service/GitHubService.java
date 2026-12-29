package com.devflow.service;

import com.devflow.dto.github.ConnectGitHubRepoRequest;
import com.devflow.dto.github.GitHubActivityResponse;
import com.devflow.dto.github.GitHubRepositoryResponse;
import com.devflow.entity.*;
import com.devflow.exception.BadRequestException;
import com.devflow.exception.ConflictException;
import com.devflow.exception.ResourceNotFoundException;
import com.devflow.exception.DevFlowException;
import com.devflow.exception.UnauthorizedException;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import com.devflow.repository.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.HexFormat;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class GitHubService {

    private static final Logger log = LoggerFactory.getLogger(GitHubService.class);

    private final GitHubRepositoryRepository gitHubRepositoryRepository;
    private final GitHubActivityRepository gitHubActivityRepository;
    private final ProjectRepository projectRepository;
    private final IssueRepository issueRepository;
    private final GitHubApiClient gitHubApiClient;
    private final GitHubIssueKeyExtractor issueKeyExtractor;
    private final WorkspaceSecurityService workspaceSecurityService;
    private final ObjectMapper objectMapper;
    private final String globalWebhookSecret;

    private static final Pattern OWNER_PATTERN =
            Pattern.compile("^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$");
    private static final Pattern REPO_NAME_PATTERN =
            Pattern.compile("^[A-Za-z0-9._-]{1,100}$");
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final Duration DELIVERY_TTL = Duration.ofHours(24);

    /** Seen webhook delivery ids (replay protection). In-memory: resets on restart,
     *  which is acceptable because GitHub redeliveries after a restart are also
     *  deduped downstream by activity external-id checks. */
    private final ConcurrentHashMap<String, Instant> seenDeliveries = new ConcurrentHashMap<>();

    public GitHubService(GitHubRepositoryRepository gitHubRepositoryRepository,
                         GitHubActivityRepository gitHubActivityRepository,
                         ProjectRepository projectRepository,
                         IssueRepository issueRepository,
                         GitHubApiClient gitHubApiClient,
                         GitHubIssueKeyExtractor issueKeyExtractor,
                         WorkspaceSecurityService workspaceSecurityService,
                         ObjectMapper objectMapper,
                         @Value("${devflow.github.webhook-secret:}") String globalWebhookSecret) {
        this.gitHubRepositoryRepository = gitHubRepositoryRepository;
        this.gitHubActivityRepository = gitHubActivityRepository;
        this.projectRepository = projectRepository;
        this.issueRepository = issueRepository;
        this.gitHubApiClient = gitHubApiClient;
        this.issueKeyExtractor = issueKeyExtractor;
        this.workspaceSecurityService = workspaceSecurityService;
        this.objectMapper = objectMapper;
        this.globalWebhookSecret = globalWebhookSecret;
    }

    @Transactional
    public GitHubRepositoryResponse connectRepository(UUID projectId, UUID userId, ConnectGitHubRepoRequest request) {
        Project project = projectRepository.findByIdWithWorkspace(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project", "id", projectId));

        workspaceSecurityService.requireRole(project.getWorkspace().getId(), userId, WorkspaceRole.ADMIN);

        if (gitHubRepositoryRepository.existsByProjectId(projectId)) {
            throw new BadRequestException("This project already has a connected GitHub repository");
        }

        String rawOwner = request.getOwner() == null ? "" : request.getOwner().trim();
        String rawName = request.getName() == null ? "" : request.getName().trim();
        if (!OWNER_PATTERN.matcher(rawOwner).matches()
                || !REPO_NAME_PATTERN.matcher(rawName).matches()
                || rawName.equals(".") || rawName.equals("..")) {
            throw new BadRequestException("Invalid GitHub repository owner or name");
        }
        // Normalized lowercase storage: the (repo_owner, repo_name) unique
        // constraint then also closes the Foo/Bar vs foo/bar case race.
        String owner = rawOwner.toLowerCase(Locale.ROOT);
        String name = rawName.toLowerCase(Locale.ROOT);

        // One GitHub repo maps to exactly one project, so webhook routing is unambiguous.
        if (gitHubRepositoryRepository.existsByRepoOwnerIgnoreCaseAndRepoNameIgnoreCase(owner, name)) {
            throw new ConflictException("This GitHub repository is already connected to a project");
        }

        // Existence must be proven against the GitHub API before anything is
        // saved (anti-squatting: previously any invented owner/name saved and
        // then blocked the real owner via the uniqueness rule). The check is
        // unauthenticated — the server token is never lent to an unverified
        // repo — so only public repos can connect. Ownership is still NOT
        // proven (that needs GitHub OAuth/App install); see README.
        GitHubApiClient.RepoLookup lookup = gitHubApiClient.verifyRepositoryExists(owner, name);
        if (lookup.status() == GitHubApiClient.RepoLookupStatus.NOT_FOUND) {
            throw new BadRequestException(
                    "GitHub repository not found. Only existing public repositories can be connected.");
        }
        if (lookup.status() != GitHubApiClient.RepoLookupStatus.EXISTS || lookup.meta() == null) {
            // Fail honestly and save nothing rather than squatting on a guess.
            throw new DevFlowException(
                    "Could not verify the GitHub repository right now. Nothing was saved; please try again.",
                    HttpStatus.BAD_GATEWAY, "GITHUB_UNAVAILABLE");
        }
        GitHubApiClient.RepoMeta meta = lookup.meta();
        String repoUrl = meta.htmlUrl() != null && !meta.htmlUrl().isBlank()
                ? meta.htmlUrl()
                : String.format("https://github.com/%s/%s", owner, name);

        // Server-generated secret (never client-supplied or derived from the project key),
        // stored on the repo and returned once, below, to the connecting admin/owner.
        byte[] secretBytes = new byte[32];
        SECURE_RANDOM.nextBytes(secretBytes);
        String webhookSecret = HexFormat.of().formatHex(secretBytes);

        GitHubRepository repo = new GitHubRepository(project, owner, name, repoUrl, webhookSecret);
        if (meta.defaultBranch() != null && !meta.defaultBranch().isBlank()) {
            repo.setDefaultBranch(meta.defaultBranch());
        }
        GitHubRepository saved = gitHubRepositoryRepository.save(repo);

        // No automatic commit sync on connect: ownership is unproven, so a
        // connect must not trigger server-token-backed reads. The explicit
        // sync endpoint remains available to workspace members.
        GitHubRepositoryResponse response = GitHubRepositoryResponse.fromEntity(
                saved, meta.stargazersCount(), meta.forksCount(), meta.openIssuesCount());
        response.setWebhookSecret(webhookSecret);
        return response;
    }

    @Transactional(readOnly = true)
    public GitHubRepositoryResponse getConnectedRepository(UUID projectId, UUID userId) {
        Project project = projectRepository.findByIdWithWorkspace(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project", "id", projectId));

        workspaceSecurityService.validateProjectAccess(project, userId);

        GitHubRepository repo = gitHubRepositoryRepository.findByProjectId(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("No GitHub repository connected to project"));

        Optional<GitHubApiClient.RepoMeta> metaOpt = gitHubApiClient.fetchRepository(repo.getRepoOwner(), repo.getRepoName());

        return GitHubRepositoryResponse.fromEntity(
                repo,
                metaOpt.map(GitHubApiClient.RepoMeta::stargazersCount).orElse(null),
                metaOpt.map(GitHubApiClient.RepoMeta::forksCount).orElse(null),
                metaOpt.map(GitHubApiClient.RepoMeta::openIssuesCount).orElse(null)
        );
    }

    @Transactional
    public void disconnectRepository(UUID projectId, UUID userId) {
        Project project = projectRepository.findByIdWithWorkspace(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project", "id", projectId));

        workspaceSecurityService.requireRole(project.getWorkspace().getId(), userId, WorkspaceRole.ADMIN);

        GitHubRepository repo = gitHubRepositoryRepository.findByProjectId(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("No connected repository found"));

        gitHubRepositoryRepository.delete(repo);
    }

    @Transactional(readOnly = true)
    public List<GitHubActivityResponse> getIssueActivities(UUID issueId, UUID userId) {
        Issue issue = issueRepository.findByIdWithDetails(issueId)
                .orElseThrow(() -> new ResourceNotFoundException("Issue", "id", issueId));

        workspaceSecurityService.validateProjectAccess(issue.getProject(), userId);

        return gitHubActivityRepository.findByIssueIdOrderByEventTimestampDesc(issueId)
                .stream()
                .map(GitHubActivityResponse::fromEntity)
                .collect(Collectors.toList());
    }

    @Transactional
    public int syncRecentCommits(UUID projectId, UUID userId) {
        Project project = projectRepository.findByIdWithWorkspace(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("Project", "id", projectId));

        workspaceSecurityService.validateProjectAccess(project, userId);

        GitHubRepository repo = gitHubRepositoryRepository.findByProjectId(projectId)
                .orElseThrow(() -> new ResourceNotFoundException("No connected repository found"));

        return syncCommitsInternal(repo, project);
    }

    private int syncCommitsInternal(GitHubRepository repo, Project project) {
        List<GitHubApiClient.CommitInfo> commits = gitHubApiClient.fetchRecentCommits(repo.getRepoOwner(), repo.getRepoName());
        int linkedCount = 0;

        for (GitHubApiClient.CommitInfo commit : commits) {
            Set<String> keys = issueKeyExtractor.extractIssueKeys(commit.message());
            for (String key : keys) {
                Optional<Issue> issueOpt = issueRepository.findByProjectIdAndIssueKey(project.getId(), key);
                if (issueOpt.isPresent()) {
                    Issue issue = issueOpt.get();
                    if (!gitHubActivityRepository.existsByIssueIdAndActivityTypeAndExternalId(
                            issue.getId(), GitHubActivityType.COMMIT, commit.sha())) {

                        Instant timestamp = Instant.now();
                        try {
                            if (commit.timestamp() != null) {
                                timestamp = Instant.parse(commit.timestamp());
                            }
                        } catch (Exception ignored) {}

                        GitHubActivity activity = new GitHubActivity(
                                issue,
                                GitHubActivityType.COMMIT,
                                commit.sha(),
                                commit.message(),
                                commit.url(),
                                commit.authorName(),
                                commit.authorAvatarUrl(),
                                timestamp
                        );
                        gitHubActivityRepository.save(activity);
                        linkedCount++;
                    }

                    if (issueKeyExtractor.extractClosingKeys(commit.message()).contains(key)) {
                        issue.setStatus(IssueStatus.DONE);
                        issueRepository.save(issue);
                    }
                }
            }
        }
        return linkedCount;
    }

    /** Hard cap on webhook bodies (GitHub push payloads are normally far
     *  smaller; oversized deliveries are rejected 413 before any parsing). */
    public static final int MAX_WEBHOOK_BODY_BYTES = 5_000_000;

    private static final Pattern REPO_FULL_NAME_PATTERN =
            Pattern.compile("\"full_name\"\\s*:\\s*\"([A-Za-z0-9-]{1,39}/[A-Za-z0-9._-]{1,100})\"");

    @Transactional
    public void processWebhook(String payload, String signature, String eventType) {
        processWebhook(payload == null ? null : payload.getBytes(StandardCharsets.UTF_8),
                signature, eventType, null);
    }

    @Transactional
    public void processWebhook(String payload, String signature, String eventType, String deliveryId) {
        processWebhook(payload == null ? null : payload.getBytes(StandardCharsets.UTF_8),
                signature, eventType, deliveryId);
    }

    /**
     * Signature verification is ALWAYS required and happens over the raw
     * bytes BEFORE the payload is parsed as JSON. The per-repo
     * server-generated secret is used when present, otherwise the global
     * GITHUB_WEBHOOK_SECRET fallback if configured; with neither, the
     * delivery is rejected — legacy repos connected without a secret must
     * reconnect to get one.
     *
     * Every failure that could distinguish tracked/untracked/malformed —
     * unknown repo, missing repository field, invalid JSON, missing/invalid
     * signature — is the same 401 with the same message (no oracle). Only
     * an oversized body is distinct (413, reveals nothing but the cap).
     *
     * The repo is identified for secret lookup by a bounded regex over the
     * raw bytes (not a JSON parse); after verification the parsed
     * repository.full_name must match it, so a decoy first full_name cannot
     * borrow another repo's secret.
     */
    @Transactional
    public void processWebhook(byte[] payloadBytes, String signature, String eventType, String deliveryId) {
        if (payloadBytes != null && payloadBytes.length > MAX_WEBHOOK_BODY_BYTES) {
            throw new DevFlowException("Webhook payload too large",
                    HttpStatus.PAYLOAD_TOO_LARGE, "PAYLOAD_TOO_LARGE");
        }
        UnauthorizedException rejected = new UnauthorizedException("Invalid webhook signature");
        if (payloadBytes == null || payloadBytes.length == 0) {
            throw rejected;
        }
        String raw = new String(payloadBytes, StandardCharsets.UTF_8);
        Matcher matcher = REPO_FULL_NAME_PATTERN.matcher(raw);
        if (!matcher.find()) {
            throw rejected;
        }
        String repoFullName = matcher.group(1);
        String[] parts = repoFullName.split("/", 2);
        Optional<GitHubRepository> repoOpt =
                gitHubRepositoryRepository.findByOwnerAndName(parts[0], parts[1]);
        if (repoOpt.isEmpty()) {
            // Untracked repo: same 401 as a bad signature, never acked.
            throw rejected;
        }

        GitHubRepository repo = repoOpt.get();
        String secret = repo.getWebhookSecret() != null && !repo.getWebhookSecret().isBlank()
                ? repo.getWebhookSecret()
                : globalWebhookSecret;
        if (secret == null || secret.isBlank()
                || !verifySignature(payloadBytes, signature, secret)) {
            log.warn("Rejected webhook with missing/invalid signature for repository: {}", repoFullName);
            throw rejected;
        }

        // Only now, with a verified signature, is the payload parsed.
        JsonNode root;
        try {
            root = objectMapper.readTree(payloadBytes);
        } catch (Exception ex) {
            throw rejected;
        }
        String parsedFullName = root.path("repository").path("full_name").asText("");
        if (!parsedFullName.equalsIgnoreCase(repoFullName)) {
            throw rejected;
        }

        // Replay protection, checked only after the signature is verified so an
        // attacker cannot poison a delivery id they do not own. The delivery
        // is marked seen only AFTER successful handling (and transaction
        // commit), so a failed delivery can be redelivered and retried.
        String dedupeKey = deliveryId != null && !deliveryId.isBlank()
                ? repo.getId() + ":" + deliveryId
                : repo.getId() + ":payload:" + sha256Hex(raw + "\n" + signature);
        Instant now = Instant.now();
        if (seenDeliveries.size() > 10_000) {
            seenDeliveries.entrySet().removeIf(e -> e.getValue().isBefore(now.minus(DELIVERY_TTL)));
        }
        if (seenDeliveries.containsKey(dedupeKey)) {
            log.info("Ignoring duplicate webhook delivery for repository: {}", repoFullName);
            return;
        }

        if ("push".equalsIgnoreCase(eventType)) {
            handlePushWebhook(root, repo);
        } else if ("pull_request".equalsIgnoreCase(eventType)) {
            handlePullRequestWebhook(root, repo);
        }

        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    seenDeliveries.putIfAbsent(dedupeKey, Instant.now());
                }
            });
        } else {
            seenDeliveries.putIfAbsent(dedupeKey, Instant.now());
        }
    }

    private String sha256Hex(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            return String.valueOf(value.hashCode());
        }
    }

    private void handlePushWebhook(JsonNode root, GitHubRepository repo) {
        JsonNode commitsNode = root.path("commits");
        if (commitsNode.isArray()) {
            for (JsonNode commitNode : commitsNode) {
                String sha = commitNode.path("id").asText();
                String message = commitNode.path("message").asText();
                String url = commitNode.path("url").asText();
                String authorName = commitNode.path("author").path("name").asText("Unknown");

                Set<String> keys = issueKeyExtractor.extractIssueKeys(message);
                Set<String> closingKeys = issueKeyExtractor.extractClosingKeys(message);

                for (String key : keys) {
                    Optional<Issue> issueOpt = issueRepository.findByProjectIdAndIssueKey(repo.getProject().getId(), key);
                    if (issueOpt.isPresent()) {
                        Issue issue = issueOpt.get();
                        if (!gitHubActivityRepository.existsByIssueIdAndActivityTypeAndExternalId(
                                issue.getId(), GitHubActivityType.COMMIT, sha)) {
                            GitHubActivity activity = new GitHubActivity(
                                    issue,
                                    GitHubActivityType.COMMIT,
                                    sha,
                                    message,
                                    url,
                                    authorName,
                                    null,
                                    Instant.now()
                            );
                            gitHubActivityRepository.save(activity);
                            log.info("Linked commit [{}] to issue [{}] via webhook", sha, key);
                        }

                        if (closingKeys.contains(key)) {
                            issue.setStatus(IssueStatus.DONE);
                            issueRepository.save(issue);
                            log.info("Automatically transitioned issue [{}] to DONE via closing commit [{}]", key, sha);
                        }
                    }
                }
            }
        }
    }

    private void handlePullRequestWebhook(JsonNode root, GitHubRepository repo) {
        JsonNode prNode = root.path("pull_request");
        if (prNode.isMissingNode()) return;

        String prNumber = String.valueOf(prNode.path("number").asInt());
        String title = prNode.path("title").asText();
        String body = prNode.path("body").asText("");
        String url = prNode.path("html_url").asText();
        String authorName = prNode.path("user").path("login").asText("Unknown");
        String avatarUrl = prNode.path("user").path("avatar_url").asText(null);

        Set<String> keys = new HashSet<>();
        keys.addAll(issueKeyExtractor.extractIssueKeys(title));
        keys.addAll(issueKeyExtractor.extractIssueKeys(body));

        boolean isMerged = prNode.path("merged").asBoolean(false) ||
                ("closed".equalsIgnoreCase(root.path("action").asText("")) && prNode.path("merged").asBoolean(false));

        for (String key : keys) {
            Optional<Issue> issueOpt = issueRepository.findByProjectIdAndIssueKey(repo.getProject().getId(), key);
            if (issueOpt.isPresent()) {
                Issue issue = issueOpt.get();
                if (!gitHubActivityRepository.existsByIssueIdAndActivityTypeAndExternalId(
                        issue.getId(), GitHubActivityType.PULL_REQUEST, prNumber)) {
                    GitHubActivity activity = new GitHubActivity(
                            issue,
                            GitHubActivityType.PULL_REQUEST,
                            prNumber,
                            title,
                            url,
                            authorName,
                            avatarUrl,
                            Instant.now()
                    );
                    gitHubActivityRepository.save(activity);
                    log.info("Linked PR #{} to issue [{}] via webhook", prNumber, key);
                }

                if (isMerged) {
                    issue.setStatus(IssueStatus.DONE);
                    issueRepository.save(issue);
                    log.info("Automatically transitioned issue [{}] to DONE via merged PR #{}", key, prNumber);
                }
            }
        }
    }

    private boolean verifySignature(byte[] payloadBytes, String signatureHeader, String secret) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] expectedMac = mac.doFinal(payloadBytes);
            if (signatureHeader == null || !signatureHeader.startsWith("sha256=")) {
                return false;
            }
            byte[] providedMac;
            try {
                providedMac = HexFormat.of().parseHex(signatureHeader.substring(7).trim());
            } catch (IllegalArgumentException ex) {
                return false;
            }
            return MessageDigest.isEqual(expectedMac, providedMac);
        } catch (Exception ex) {
            log.error("HMAC SHA256 calculation failed: {}", ex.getMessage());
            return false;
        }
    }
}
