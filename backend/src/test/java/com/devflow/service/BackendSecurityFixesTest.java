package com.devflow.service;

import com.devflow.dto.github.ConnectGitHubRepoRequest;
import com.devflow.dto.workspace.AddMemberRequest;
import com.devflow.entity.GitHubRepository;
import com.devflow.entity.Issue;
import com.devflow.entity.IssuePriority;
import com.devflow.entity.IssueType;
import com.devflow.entity.Project;
import com.devflow.entity.User;
import com.devflow.entity.Workspace;
import com.devflow.entity.WorkspaceMember;
import com.devflow.entity.WorkspaceRole;
import com.devflow.exception.BadRequestException;
import com.devflow.exception.DevFlowException;
import com.devflow.exception.ResourceNotFoundException;
import com.devflow.exception.UnauthorizedException;
import com.devflow.repository.GitHubActivityRepository;
import com.devflow.repository.GitHubRepositoryRepository;
import com.devflow.repository.IssueCommentRepository;
import com.devflow.repository.IssueRepository;
import com.devflow.repository.IssueSpecifications;
import com.devflow.repository.LabelRepository;
import com.devflow.repository.ProjectRepository;
import com.devflow.repository.UserRepository;
import com.devflow.repository.WorkspaceMemberRepository;
import com.devflow.repository.WorkspaceRepository;
import com.devflow.security.JwtTokenProvider;
import com.devflow.security.RateLimitFilter;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.quality.Strictness;
import org.mockito.junit.jupiter.MockitoSettings;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

/**
 * Regression tests for the REPORT2 backend fix round: rate limiting behind a
 * proxy, GitHub repo existence/anti-squatting, enumeration, webhook
 * verify-before-parse, JWT issuer/expiry/placeholder, existence oracle,
 * issue-key ambiguity, avatar scheme, LIKE escaping, page-size cap.
 */
@ExtendWith(MockitoExtension.class)
@MockitoSettings(strictness = Strictness.LENIENT)
class BackendSecurityFixesTest {

    @Mock private GitHubRepositoryRepository gitHubRepositoryRepository;
    @Mock private GitHubActivityRepository gitHubActivityRepository;
    @Mock private ProjectRepository projectRepository;
    @Mock private IssueRepository issueRepository;
    @Mock private GitHubApiClient gitHubApiClient;
    @Mock private WorkspaceSecurityService workspaceSecurityService;
    @Mock private WorkspaceRepository workspaceRepository;
    @Mock private WorkspaceMemberRepository workspaceMemberRepository;
    @Mock private UserRepository userRepository;
    @Mock private ProjectService projectService;
    @Mock private LabelRepository labelRepository;
    @Mock private IssueCommentRepository commentRepository;
    @Mock private IssueKeyGenerator issueKeyGenerator;

    private GitHubService gitHubService() {
        return new GitHubService(gitHubRepositoryRepository, gitHubActivityRepository,
                projectRepository, issueRepository, gitHubApiClient,
                new GitHubIssueKeyExtractor(), workspaceSecurityService,
                new ObjectMapper(), "");
    }

    private User user(String email) {
        User user = new User(email, "hash", "Tester");
        user.setId(UUID.randomUUID());
        return user;
    }

    private Project project(User owner, String key) {
        Workspace workspace = new Workspace("WS", "ws-" + UUID.randomUUID(), null, owner);
        workspace.setId(UUID.randomUUID());
        Project project = new Project(workspace, "Project " + key, key, null, owner);
        project.setId(UUID.randomUUID());
        return project;
    }

    // ---------- 1. Rate limiting ----------

    private int callFilter(RateLimitFilter filter, String path, String remoteAddr,
                           String forwardedFor, String body, AtomicReference<String> seenBody)
            throws Exception {
        return callFilter(filter, path, remoteAddr, forwardedFor, null, body, seenBody);
    }

    private int callFilter(RateLimitFilter filter, String path, String remoteAddr,
                           String forwardedFor, String cfConnectingIp, String body,
                           AtomicReference<String> seenBody)
            throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("POST", path);
        request.setRemoteAddr(remoteAddr);
        if (forwardedFor != null) {
            request.addHeader("X-Forwarded-For", forwardedFor);
        }
        if (cfConnectingIp != null) {
            request.addHeader("CF-Connecting-IP", cfConnectingIp);
        }
        if (body != null) {
            request.setContent(body.getBytes(StandardCharsets.UTF_8));
            request.setContentType("application/json");
        }
        MockHttpServletResponse response = new MockHttpServletResponse();
        AtomicInteger chainCalls = new AtomicInteger();
        filter.doFilter(request, response, (req, res) -> {
            chainCalls.incrementAndGet();
            if (seenBody != null) {
                seenBody.set(new String(req.getInputStream().readAllBytes(), StandardCharsets.UTF_8));
            }
        });
        return chainCalls.get() == 0 ? response.getStatus() : 200;
    }

    @Test
    @DisplayName("Proxy headers ignored unless trusted; trusted keys on CF-Connecting-IP / rightmost XFF hop")
    void forwardedForOnlyWhenTrusted() throws Exception {
        // login limit 2: same socket IP, rotating spoofed XFF/CF must still trip.
        RateLimitFilter untrusted = new RateLimitFilter(2, 2, 100, 100, 100, false);
        assertThat(callFilter(untrusted, "/api/auth/login", "10.0.0.1", "1.1.1.1", "9.9.9.1", "{}", null)).isEqualTo(200);
        assertThat(callFilter(untrusted, "/api/auth/login", "10.0.0.1", "2.2.2.2", "9.9.9.2", "{}", null)).isEqualTo(200);
        assertThat(callFilter(untrusted, "/api/auth/login", "10.0.0.1", "3.3.3.3", "9.9.9.3", "{}", null)).isEqualTo(429);

        // Trusted, no CF header: the RIGHTMOST XFF hop keys the bucket
        // (proxies append; the leftmost value is client-written). Rotating
        // the spoofed leftmost value must NOT rotate the bucket.
        RateLimitFilter trusted = new RateLimitFilter(2, 2, 100, 100, 100, true);
        assertThat(callFilter(trusted, "/api/auth/login", "10.0.0.1", "1.1.1.1, 203.0.113.9", "{}", null)).isEqualTo(200);
        assertThat(callFilter(trusted, "/api/auth/login", "10.0.0.1", "2.2.2.2, 203.0.113.9", "{}", null)).isEqualTo(200);
        assertThat(callFilter(trusted, "/api/auth/login", "10.0.0.1", "3.3.3.3, 203.0.113.9", "{}", null)).isEqualTo(429);
        // A genuinely different rightmost hop is a different client.
        assertThat(callFilter(trusted, "/api/auth/login", "10.0.0.1", "1.1.1.1, 203.0.113.10", "{}", null)).isEqualTo(200);

        // Trusted with CF-Connecting-IP: it wins over XFF entirely
        // (Cloudflare overwrites it), so XFF rotation changes nothing.
        RateLimitFilter cf = new RateLimitFilter(2, 2, 100, 100, 100, true);
        assertThat(callFilter(cf, "/api/auth/login", "10.0.0.1", "1.1.1.1, 203.0.113.9", "198.51.100.7", "{}", null)).isEqualTo(200);
        assertThat(callFilter(cf, "/api/auth/login", "10.0.0.1", "2.2.2.2, 203.0.113.10", "198.51.100.7", "{}", null)).isEqualTo(200);
        assertThat(callFilter(cf, "/api/auth/login", "10.0.0.1", "3.3.3.3, 203.0.113.11", "198.51.100.7", "{}", null)).isEqualTo(429);
        assertThat(callFilter(cf, "/api/auth/login", "10.0.0.1", "1.1.1.1, 203.0.113.9", "198.51.100.8", "{}", null)).isEqualTo(200);

        // Garbage rightmost hop: fall back to socket address, never scan
        // leftwards into spoofable values.
        RateLimitFilter garbage = new RateLimitFilter(2, 2, 100, 100, 100, true);
        assertThat(callFilter(garbage, "/api/auth/login", "10.0.0.5", "1.1.1.1, not-an-ip", "{}", null)).isEqualTo(200);
        assertThat(callFilter(garbage, "/api/auth/login", "10.0.0.5", "2.2.2.2, also-bad!", "{}", null)).isEqualTo(200);
        assertThat(callFilter(garbage, "/api/auth/login", "10.0.0.5", "3.3.3.3, still-bad", "{}", null)).isEqualTo(429);
    }

    @Test
    @DisplayName("Oversized auth body is 413 and never reaches the chain; global API cap; webhook exempt")
    void bodyCapsEnforced() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(100, 100, 100, 100, 100, false);

        String oversizedAuth = "{\"email\":\"a@b.co\",\"password\":\""
                + "x".repeat(RateLimitFilter.MAX_AUTH_BODY_BYTES) + "\"}";
        assertThat(callFilter(filter, "/api/auth/login", "10.0.0.1", null, oversizedAuth, null))
                .isEqualTo(413);
        assertThat(callFilter(filter, "/api/auth/register", "10.0.0.1", null, oversizedAuth, null))
                .isEqualTo(413);

        // Exactly at the cap still passes through (and is replayed intact).
        String atCap = "x".repeat(RateLimitFilter.MAX_AUTH_BODY_BYTES);
        AtomicReference<String> seen = new AtomicReference<>();
        assertThat(callFilter(filter, "/api/auth/login", "10.0.0.1", null, atCap, seen)).isEqualTo(200);
        assertThat(seen.get()).isEqualTo(atCap);

        // Global cap on general API writes, body replayed byte for byte.
        String oversizedApi = "x".repeat(RateLimitFilter.MAX_API_BODY_BYTES + 1);
        assertThat(callFilter(filter, "/api/workspaces", "10.0.0.1", null, oversizedApi, null))
                .isEqualTo(413);
        String normalApi = "{\"name\":\"WS\"}";
        assertThat(callFilter(filter, "/api/workspaces", "10.0.0.1", null, normalApi, seen)).isEqualTo(200);
        assertThat(seen.get()).isEqualTo(normalApi);

        // Webhook keeps its own larger (5 MB) cap in its controller: a body
        // over the global cap but under the webhook cap passes this filter.
        assertThat(callFilter(filter, "/api/webhooks/github", "10.0.0.1", null, oversizedApi, null))
                .isEqualTo(200);
    }

    @Test
    @DisplayName("Login and register have separate buckets; account bucket spans IPs; body is replayed")
    void separateAndAccountBuckets() throws Exception {
        // IP limits generous, account limit 2.
        RateLimitFilter filter = new RateLimitFilter(100, 100, 2, 100, 100, false);
        String body = "{\"email\":\"Victim@Example.com\",\"password\":\"whatever123\"}";
        AtomicReference<String> seen = new AtomicReference<>();
        assertThat(callFilter(filter, "/api/auth/login", "10.0.0.1", null, body, seen)).isEqualTo(200);
        // Controller downstream sees the exact original body.
        assertThat(seen.get()).isEqualTo(body);
        // Different IP, same account (case-insensitive): still counted.
        assertThat(callFilter(filter, "/api/auth/login", "10.0.0.2", null, body, null)).isEqualTo(200);
        assertThat(callFilter(filter, "/api/auth/login", "10.0.0.3", null, body, null)).isEqualTo(429);
        // Register bucket for the same account is separate from login.
        assertThat(callFilter(filter, "/api/auth/register", "10.0.0.3", null, body, null)).isEqualTo(200);
    }

    // ---------- 2. GitHub connect existence / anti-squatting ----------

    @Test
    @DisplayName("Nonexistent GitHub repo is rejected and nothing is saved")
    void connectNonexistentRepoRejected() {
        User owner = user("o@devflow.local");
        Project project = project(owner, "DEV");
        when(projectRepository.findByIdWithWorkspace(project.getId())).thenReturn(Optional.of(project));
        when(gitHubApiClient.verifyRepositoryExists("ghost", "nope"))
                .thenReturn(GitHubApiClient.RepoLookup.notFound());

        assertThatThrownBy(() -> gitHubService().connectRepository(project.getId(), owner.getId(),
                new ConnectGitHubRepoRequest("Ghost", "Nope", null)))
                .isInstanceOf(BadRequestException.class);
        verify(gitHubRepositoryRepository, never()).save(any());
    }

    @Test
    @DisplayName("GitHub API unreachable: connect fails honestly (502), nothing saved")
    void connectUnavailableFailsHonestly() {
        User owner = user("o@devflow.local");
        Project project = project(owner, "DEV");
        when(projectRepository.findByIdWithWorkspace(project.getId())).thenReturn(Optional.of(project));
        when(gitHubApiClient.verifyRepositoryExists(anyString(), anyString()))
                .thenReturn(GitHubApiClient.RepoLookup.unavailable());

        assertThatThrownBy(() -> gitHubService().connectRepository(project.getId(), owner.getId(),
                new ConnectGitHubRepoRequest("some", "repo", null)))
                .isInstanceOf(DevFlowException.class)
                .satisfies(ex -> assertThat(((DevFlowException) ex).getStatus())
                        .isEqualTo(HttpStatus.BAD_GATEWAY));
        verify(gitHubRepositoryRepository, never()).save(any());
    }

    @Test
    @DisplayName("Existing repo connects with lowercase owner/name storage")
    void connectExistingRepoLowercase() {
        User owner = user("o@devflow.local");
        Project project = project(owner, "DEV");
        when(projectRepository.findByIdWithWorkspace(project.getId())).thenReturn(Optional.of(project));
        when(gitHubApiClient.verifyRepositoryExists("foo", "bar"))
                .thenReturn(GitHubApiClient.RepoLookup.exists(new GitHubApiClient.RepoMeta(
                        "Foo", "Bar", "https://github.com/Foo/Bar", "main", 1, 2, 3)));
        when(gitHubRepositoryRepository.save(any(GitHubRepository.class)))
                .thenAnswer(invocation -> invocation.getArgument(0));

        var response = gitHubService().connectRepository(project.getId(), owner.getId(),
                new ConnectGitHubRepoRequest("Foo", "Bar", null));

        assertThat(response.getRepoOwner()).isEqualTo("foo");
        assertThat(response.getRepoName()).isEqualTo("bar");
        assertThat(response.getWebhookSecret()).isNotBlank();
    }

    // ---------- 3. Enumeration: add-member ----------

    @Test
    @DisplayName("Add-member: unknown email and already-member are silent no-ops")
    void addMemberGeneric() {
        User owner = user("o@devflow.local");
        Workspace workspace = new Workspace("WS", "ws", null, owner);
        workspace.setId(UUID.randomUUID());
        WorkspaceMember requester = new WorkspaceMember(workspace, owner, WorkspaceRole.OWNER);
        when(workspaceSecurityService.requireRole(workspace.getId(), owner.getId(), WorkspaceRole.ADMIN))
                .thenReturn(requester);
        when(workspaceRepository.findById(workspace.getId())).thenReturn(Optional.of(workspace));

        WorkspaceService service = new WorkspaceService(workspaceRepository, workspaceMemberRepository,
                userRepository, projectRepository, projectService, workspaceSecurityService);

        when(userRepository.findByEmail("ghost@devflow.local")).thenReturn(Optional.empty());
        service.addMember(workspace.getId(), owner.getId(),
                new AddMemberRequest("ghost@devflow.local", WorkspaceRole.MEMBER));
        verify(workspaceMemberRepository, never()).save(any());

        User existing = user("member@devflow.local");
        when(userRepository.findByEmail("member@devflow.local")).thenReturn(Optional.of(existing));
        when(workspaceMemberRepository.existsByWorkspaceIdAndUserId(workspace.getId(), existing.getId()))
                .thenReturn(true);
        service.addMember(workspace.getId(), owner.getId(),
                new AddMemberRequest("member@devflow.local", WorkspaceRole.MEMBER));
        verify(workspaceMemberRepository, never()).save(any());
    }

    // ---------- 4. Webhook ----------

    private String hmac(byte[] payload, String secret) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        StringBuilder sb = new StringBuilder();
        for (byte b : mac.doFinal(payload)) {
            sb.append(String.format("%02x", b));
        }
        return "sha256=" + sb;
    }

    private GitHubRepository trackedRepo(User owner, String secret) {
        Project project = project(owner, "DEV");
        GitHubRepository repo = new GitHubRepository(
                project, "foo", "bar", "https://github.com/foo/bar", secret);
        repo.setId(UUID.randomUUID());
        return repo;
    }

    @Test
    @DisplayName("Webhook: untracked repo, malformed JSON and bad signature are the same 401")
    void webhookUniform401() throws Exception {
        GitHubService service = gitHubService();
        when(gitHubRepositoryRepository.findByOwnerAndName("ghost", "nope"))
                .thenReturn(Optional.empty());

        String untracked = "{\"repository\":{\"full_name\":\"ghost/nope\"},\"commits\":[]}";
        assertThatThrownBy(() -> service.processWebhook(
                untracked, hmac(untracked.getBytes(StandardCharsets.UTF_8), "whatever"), "push", "d1"))
                .isInstanceOf(UnauthorizedException.class)
                .hasMessage("Invalid webhook signature");

        assertThatThrownBy(() -> service.processWebhook(
                "not json at all", "sha256=00", "push", "d2"))
                .isInstanceOf(UnauthorizedException.class)
                .hasMessage("Invalid webhook signature");
    }

    @Test
    @DisplayName("Webhook: oversized body is 413 before parsing")
    void webhookOversized() {
        byte[] huge = new byte[GitHubService.MAX_WEBHOOK_BODY_BYTES + 1];
        assertThatThrownBy(() -> gitHubService().processWebhook(huge, "sha256=00", "push", "d3"))
                .isInstanceOf(DevFlowException.class)
                .satisfies(ex -> assertThat(((DevFlowException) ex).getStatus())
                        .isEqualTo(HttpStatus.PAYLOAD_TOO_LARGE));
    }

    @Test
    @DisplayName("Webhook: failed handling is not deduped; redelivery succeeds, then replay is ignored")
    void webhookDedupeAfterSuccessOnly() throws Exception {
        User owner = user("o@devflow.local");
        GitHubRepository repo = trackedRepo(owner, "repo-secret");
        when(gitHubRepositoryRepository.findByOwnerAndName("foo", "bar"))
                .thenReturn(Optional.of(repo));

        String payload = "{\"repository\":{\"full_name\":\"foo/bar\"},\"commits\":[{"
                + "\"id\":\"abc\",\"message\":\"fixes DEV-1\","
                + "\"url\":\"https://example.invalid/c/abc\",\"author\":{\"name\":\"Dev\"}}]}";
        String signature = hmac(payload.getBytes(StandardCharsets.UTF_8), "repo-secret");
        GitHubService service = gitHubService();

        // First delivery fails inside handling (DB error): must NOT be marked seen.
        when(issueRepository.findByProjectIdAndIssueKey(any(), eq("DEV-1")))
                .thenThrow(new RuntimeException("db down"));
        assertThatThrownBy(() -> service.processWebhook(payload, signature, "push", "delivery-1"))
                .isInstanceOf(RuntimeException.class);

        // Redelivery with the same id is processed, not swallowed as a duplicate.
        Issue issue = new Issue(repo.getProject(), "DEV-1", 1L, "T", null,
                IssueType.BUG, IssuePriority.HIGH, owner, null, null);
        issue.setId(UUID.randomUUID());
        when(issueRepository.findByProjectIdAndIssueKey(any(), eq("DEV-1")))
                .thenReturn(Optional.of(issue));
        service.processWebhook(payload, signature, "push", "delivery-1");
        assertThat(issue.getStatus().name()).isEqualTo("DONE");

        // Third delivery (true replay) is ignored without touching the DB again.
        when(issueRepository.findByProjectIdAndIssueKey(any(), eq("DEV-1")))
                .thenThrow(new AssertionError("replay must not be reprocessed"));
        service.processWebhook(payload, signature, "push", "delivery-1");
    }

    // ---------- 5. JWT ----------

    private static final String STRONG_SECRET =
            "kX9$mQ2!vR7#zL4&pW8@nB5^cF3*dH6%jT1";

    @Test
    @DisplayName("JWT: placeholder secret and unbounded expiry fail startup")
    void jwtPlaceholderAndExpiryRejected() {
        assertThatThrownBy(() -> new JwtTokenProvider(
                "replace-with-a-long-random-secret-value-123456", 86_400_000L, "devflow"))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new JwtTokenProvider(
                "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", 86_400_000L, "devflow"))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new JwtTokenProvider(
                STRONG_SECRET, 365L * 24 * 60 * 60 * 1000, "devflow"))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new JwtTokenProvider(STRONG_SECRET, 0L, "devflow"))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new JwtTokenProvider(STRONG_SECRET, 86_400_000L, " "))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("JWT: issuer is required on validation, not just written")
    void jwtIssuerRequired() {
        JwtTokenProvider issuerA = new JwtTokenProvider(STRONG_SECRET, 86_400_000L, "devflow");
        JwtTokenProvider issuerB = new JwtTokenProvider(STRONG_SECRET, 86_400_000L, "other-app");
        UUID userId = UUID.randomUUID();
        String token = issuerA.generateToken(userId, "a@devflow.local");
        assertThat(issuerA.validateToken(token)).isTrue();
        assertThat(issuerA.getUserIdFromJWT(token)).isEqualTo(userId);
        assertThat(issuerB.validateToken(token)).isFalse();
    }

    // ---------- 6/7. Issue key, avatar, LIKE, page cap ----------

    @Test
    @DisplayName("Issue key duplicated across accessible projects: 400 unscoped, works scoped, 404 for outsider")
    void issueKeyAmbiguity() {
        User owner = user("o@devflow.local");
        Project p1 = project(owner, "DEV");
        Project p2 = project(owner, "DEV");
        Issue i1 = new Issue(p1, "DEV-1", 1L, "One", null, IssueType.TASK, IssuePriority.LOW, owner, null, null);
        i1.setId(UUID.randomUUID());
        Issue i2 = new Issue(p2, "DEV-1", 1L, "Two", null, IssueType.TASK, IssuePriority.LOW, owner, null, null);
        i2.setId(UUID.randomUUID());
        when(issueRepository.findAllByIssueKeyWithDetails("DEV-1")).thenReturn(List.of(i1, i2));
        when(commentRepository.findByIssueIdOrderByCreatedAtAsc(any())).thenReturn(List.of());
        when(gitHubActivityRepository.findByIssueIdOrderByEventTimestampDesc(any())).thenReturn(List.of());

        IssueService service = new IssueService(issueRepository, projectRepository, userRepository,
                labelRepository, commentRepository, gitHubActivityRepository,
                issueKeyGenerator, workspaceSecurityService);

        assertThatThrownBy(() -> service.getIssueByKey("dev-1", owner.getId()))
                .isInstanceOf(BadRequestException.class)
                .hasMessageContaining("projectId");
        assertThat(service.getIssueByKey("DEV-1", owner.getId(), p2.getId()).getTitle())
                .isEqualTo("Two");

        // Outsider: membership check 404s for both candidates -> plain 404.
        org.mockito.Mockito.doThrow(new ResourceNotFoundException("Resource not found"))
                .when(workspaceSecurityService).validateProjectAccess(any(), any());
        assertThatThrownBy(() -> service.getIssueByKey("DEV-1", UUID.randomUUID()))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    @DisplayName("Avatar URL must be https with a host; blank clears")
    void avatarSchemeValidated() {
        assertThat(AuthService.validateAvatarUrl("https://cdn.example.com/a.png"))
                .isEqualTo("https://cdn.example.com/a.png");
        assertThat(AuthService.validateAvatarUrl("  ")).isNull();
        for (String bad : List.of("http://cdn.example.com/a.png",
                "javascript:alert(1)", "data:image/png;base64,AAAA",
                "https://user:pass@cdn.example.com/a.png", "//cdn.example.com/a.png")) {
            assertThatThrownBy(() -> AuthService.validateAvatarUrl(bad))
                    .isInstanceOf(BadRequestException.class);
        }
    }

    @Test
    @DisplayName("Search LIKE wildcards are escaped literally")
    void likeWildcardsEscaped() {
        assertThat(IssueSpecifications.escapeLike("100%_done\\x"))
                .isEqualTo("100\\%\\_done\\\\x");
        assertThat(IssueSpecifications.escapeLike("plain")).isEqualTo("plain");
    }

    @Test
    @DisplayName("Page size is capped at 200")
    void pageSizeCapped() {
        assertThat(IssueService.capPageSize(PageRequest.of(0, 2000)).getPageSize()).isEqualTo(200);
        assertThat(IssueService.capPageSize(PageRequest.of(3, 50)).getPageSize()).isEqualTo(50);
        assertThat(IssueService.capPageSize(PageRequest.of(3, 50)).getPageNumber()).isEqualTo(3);
    }
}
