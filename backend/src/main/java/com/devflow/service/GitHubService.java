package com.devflow.service;

import com.devflow.dto.github.ConnectGitHubRepoRequest;
import com.devflow.dto.github.GitHubActivityResponse;
import com.devflow.dto.github.GitHubRepositoryResponse;
import com.devflow.entity.*;
import com.devflow.exception.BadRequestException;
import com.devflow.exception.ConflictException;
import com.devflow.exception.ResourceNotFoundException;
import com.devflow.exception.UnauthorizedException;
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

        String owner = request.getOwner() == null ? "" : request.getOwner().trim();
        String name = request.getName() == null ? "" : request.getName().trim();
        if (!OWNER_PATTERN.matcher(owner).matches()
                || !REPO_NAME_PATTERN.matcher(name).matches()
                || name.equals(".") || name.equals("..")) {
            throw new BadRequestException("Invalid GitHub repository owner or name");
        }

        // One GitHub repo maps to exactly one project, so webhook routing is unambiguous.
        if (gitHubRepositoryRepository.existsByRepoOwnerIgnoreCaseAndRepoNameIgnoreCase(owner, name)) {
            throw new ConflictException("This GitHub repository is already connected to a project");
        }

        String repoUrl = String.format("https://github.com/%s/%s", owner, name);

        // Server-generated secret (never client-supplied or derived from the project key),
        // stored on the repo and returned once, below, to the connecting admin/owner.
        byte[] secretBytes = new byte[32];
        SECURE_RANDOM.nextBytes(secretBytes);
        String webhookSecret = HexFormat.of().formatHex(secretBytes);

        // Without a configured server token we make no GitHub API call on connect:
        // the repo is stored as-is (webhooks still work once configured in GitHub
        // with the returned secret). With a token, metadata is fetched but the
        // token itself is only sent if the operator opted in (see GitHubApiClient).
        Optional<GitHubApiClient.RepoMeta> metaOpt = gitHubApiClient.hasToken()
                ? gitHubApiClient.fetchRepository(owner, name)
                : Optional.empty();

        GitHubRepository repo = new GitHubRepository(
                project,
                owner,
                name,
                metaOpt.map(GitHubApiClient.RepoMeta::htmlUrl).orElse(repoUrl),
                webhookSecret
        );

        metaOpt.ifPresent(m -> repo.setDefaultBranch(m.defaultBranch()));
        GitHubRepository saved = gitHubRepositoryRepository.save(repo);

        if (gitHubApiClient.hasToken()) {
            // Sync recent commits right away to find existing linked issues
            syncCommitsInternal(saved, project);
        }

        Integer stars = metaOpt.map(GitHubApiClient.RepoMeta::stargazersCount).orElse(null);
        Integer forks = metaOpt.map(GitHubApiClient.RepoMeta::forksCount).orElse(null);
        Integer openIssues = metaOpt.map(GitHubApiClient.RepoMeta::openIssuesCount).orElse(null);

        GitHubRepositoryResponse response =
                GitHubRepositoryResponse.fromEntity(saved, stars, forks, openIssues);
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

    @Transactional
    public void processWebhook(String payload, String signature, String eventType) {
        processWebhook(payload, signature, eventType, null);
    }

    /**
     * Signature verification is ALWAYS required. The per-repo server-generated
     * secret is used when present, otherwise the global GITHUB_WEBHOOK_SECRET
     * fallback if configured; with neither, the delivery is rejected (401) —
     * legacy repos connected without a secret must reconnect to get one.
     * Missing/invalid signatures are rejected with 401, never processed.
     */
    @Transactional
    public void processWebhook(String payload, String signature, String eventType, String deliveryId) {
        JsonNode root;
        try {
            root = objectMapper.readTree(payload);
        } catch (Exception ex) {
            throw new BadRequestException("Invalid webhook payload");
        }
        String repoFullName = root.path("repository").path("full_name").asText("");
        if (repoFullName.isBlank() || !repoFullName.contains("/")) {
            throw new BadRequestException("Invalid webhook payload");
        }

        String[] parts = repoFullName.split("/", 2);
        Optional<GitHubRepository> repoOpt =
                gitHubRepositoryRepository.findByOwnerAndName(parts[0], parts[1]);
        if (repoOpt.isEmpty()) {
            // Untracked repo: nothing to process. If a global secret is configured,
            // still verify so forged deliveries are rejected rather than acked.
            if (globalWebhookSecret != null && !globalWebhookSecret.isBlank()
                    && !verifySignature(payload, signature, globalWebhookSecret)) {
                throw new UnauthorizedException("Invalid webhook signature");
            }
            log.info("Received webhook for untracked repository: {}", repoFullName);
            return;
        }

        GitHubRepository repo = repoOpt.get();
        String secret = repo.getWebhookSecret() != null && !repo.getWebhookSecret().isBlank()
                ? repo.getWebhookSecret()
                : globalWebhookSecret;
        if (secret == null || secret.isBlank() || !verifySignature(payload, signature, secret)) {
            log.warn("Rejected webhook with missing/invalid signature for repository: {}", repoFullName);
            throw new UnauthorizedException("Invalid webhook signature");
        }

        // Replay protection, checked only after the signature is verified so an
        // attacker cannot poison a delivery id they do not own.
        String dedupeKey = deliveryId != null && !deliveryId.isBlank()
                ? repo.getId() + ":" + deliveryId
                : repo.getId() + ":payload:" + sha256Hex(payload + "\n" + signature);
        Instant now = Instant.now();
        if (seenDeliveries.size() > 10_000) {
            seenDeliveries.entrySet().removeIf(e -> e.getValue().isBefore(now.minus(DELIVERY_TTL)));
        }
        if (seenDeliveries.putIfAbsent(dedupeKey, now) != null) {
            log.info("Ignoring duplicate webhook delivery for repository: {}", repoFullName);
            return;
        }

        if ("push".equalsIgnoreCase(eventType)) {
            handlePushWebhook(root, repo);
        } else if ("pull_request".equalsIgnoreCase(eventType)) {
            handlePullRequestWebhook(root, repo);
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

    private boolean verifySignature(String payload, String signatureHeader, String secret) {
        if (signatureHeader == null || !signatureHeader.startsWith("sha256=")) {
            return false;
        }
        String expectedHash = signatureHeader.substring(7);
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            SecretKeySpec secretKey = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
            mac.init(secretKey);
            byte[] hmacBytes = mac.doFinal(payload.getBytes(StandardCharsets.UTF_8));
            StringBuilder sb = new StringBuilder();
            for (byte b : hmacBytes) {
                sb.append(String.format("%02x", b));
            }
            return MessageDigest.isEqual(sb.toString().getBytes(StandardCharsets.UTF_8),
                    expectedHash.getBytes(StandardCharsets.UTF_8));
        } catch (Exception ex) {
            log.error("HMAC SHA256 calculation failed: {}", ex.getMessage());
            return false;
        }
    }
}
