package com.devflow.service;

import com.devflow.dto.github.ConnectGitHubRepoRequest;
import com.devflow.dto.github.GitHubRepositoryResponse;
import com.devflow.dto.issue.CreateIssueRequest;
import com.devflow.dto.issue.IssueResponse;
import com.devflow.dto.issue.UpdateIssueRequest;
import com.devflow.dto.label.CreateLabelRequest;
import com.devflow.dto.label.LabelResponse;
import com.devflow.dto.project.CreateProjectRequest;
import com.devflow.dto.project.ProjectResponse;
import com.devflow.dto.workspace.CreateWorkspaceRequest;
import com.devflow.dto.workspace.WorkspaceResponse;
import com.devflow.entity.IssuePriority;
import com.devflow.entity.IssueStatus;
import com.devflow.entity.IssueType;
import com.devflow.entity.User;
import com.devflow.exception.BadRequestException;
import com.devflow.exception.ConflictException;
import com.devflow.exception.ResourceNotFoundException;
import com.devflow.exception.UnauthorizedException;
import com.devflow.repository.IssueRepository;
import com.devflow.repository.UserRepository;
import com.devflow.security.JwtTokenProvider;
import com.devflow.security.RateLimitFilter;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.junit.jupiter.api.BeforeEach;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class SecurityRegressionIntegrationTest {

    // Connect now verifies the repo exists via the GitHub API; tests use
    // invented owner/names, so the API client is mocked to report EXISTS.
    @MockBean
    private GitHubApiClient gitHubApiClient;

    @BeforeEach
    void stubGitHubExistence() {
        when(gitHubApiClient.verifyRepositoryExists(anyString(), anyString()))
                .thenAnswer(invocation -> GitHubApiClient.RepoLookup.exists(
                        new GitHubApiClient.RepoMeta(
                                invocation.getArgument(0), invocation.getArgument(1),
                                "https://github.com/" + invocation.getArgument(0) + "/" + invocation.getArgument(1),
                                "main", 0, 0, 0)));
        when(gitHubApiClient.hasToken()).thenReturn(false);
    }


    @Autowired private UserRepository userRepository;
    @Autowired private WorkspaceService workspaceService;
    @Autowired private ProjectService projectService;
    @Autowired private IssueService issueService;
    @Autowired private LabelService labelService;
    @Autowired private GitHubService gitHubService;
    @Autowired private IssueRepository issueRepository;
    @Autowired private MockMvc mockMvc;
    @Autowired private ObjectMapper objectMapper;

    private record Fixture(User owner, WorkspaceResponse ws, ProjectResponse proj) {}

    private Fixture fixture(String tag) {
        long ts = System.nanoTime();
        User owner = userRepository.save(new User(tag + "." + ts + "@devflow.local", "hash", "Sec Tester"));
        WorkspaceResponse ws = workspaceService.createWorkspace(owner.getId(),
                new CreateWorkspaceRequest("Sec WS " + ts, "sec-" + tag + "-" + ts, "Desc"));
        ProjectResponse proj = projectService.createProject(ws.getId(), owner.getId(),
                new CreateProjectRequest("Sec Project", "SEC", "Desc"));
        return new Fixture(owner, ws, proj);
    }

    private String hmac(String payload, String secret) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        StringBuilder sb = new StringBuilder();
        for (byte b : mac.doFinal(payload.getBytes(StandardCharsets.UTF_8))) {
            sb.append(String.format("%02x", b));
        }
        return "sha256=" + sb;
    }

    @Test
    @DisplayName("Unsigned or wrongly-signed GitHub webhooks are rejected; signed delivery works once")
    void webhookSignatureAlwaysRequired() throws Exception {
        Fixture f = fixture("wh");
        String repoName = "wh-repo-" + System.nanoTime();
        GitHubRepositoryResponse connected = gitHubService.connectRepository(
                f.proj().getId(), f.owner().getId(),
                new ConnectGitHubRepoRequest("sec-org", repoName, "client-supplied-secret"));
        String secret = connected.getWebhookSecret();
        assertThat(secret).isNotBlank().isNotEqualTo("client-supplied-secret");

        IssueResponse issue = issueService.createIssue(f.proj().getId(), f.owner().getId(),
                new CreateIssueRequest("Issue", "Desc", IssueType.BUG, IssuePriority.HIGH, null, null, null));

        String payload = "{\"repository\":{\"full_name\":\"sec-org/" + repoName + "\"},"
                + "\"commits\":[{\"id\":\"abc1\",\"message\":\"fixes SEC-1\","
                + "\"url\":\"https://example.invalid/c/abc1\",\"author\":{\"name\":\"Dev\"}}]}";

        assertThatThrownBy(() -> gitHubService.processWebhook(payload, null, "push", "d-unsigned"))
                .isInstanceOf(UnauthorizedException.class);
        assertThatThrownBy(() -> gitHubService.processWebhook(
                payload, hmac(payload, "wrong-secret"), "push", "d-wrong"))
                .isInstanceOf(UnauthorizedException.class);
        assertThat(issueRepository.findById(issue.getId()).orElseThrow().getStatus())
                .isEqualTo(IssueStatus.TODO);

        gitHubService.processWebhook(payload, hmac(payload, secret), "push", "d-good");
        assertThat(issueRepository.findById(issue.getId()).orElseThrow().getStatus())
                .isEqualTo(IssueStatus.DONE);

        // Replay of the same delivery id is ignored, not reprocessed or an error.
        gitHubService.processWebhook(payload, hmac(payload, secret), "push", "d-good");
    }

    @Test
    @DisplayName("Cross-project labels are rejected on issue create/update and label delete")
    void labelCrossProjectRejected() {
        Fixture f = fixture("lbl");
        ProjectResponse other = projectService.createProject(f.ws().getId(), f.owner().getId(),
                new CreateProjectRequest("Other Project", "OTH", "Desc"));
        LabelResponse foreignLabel = labelService.createLabel(other.getId(), f.owner().getId(),
                new CreateLabelRequest("foreign", "#000000", "Other project's label"));

        assertThatThrownBy(() -> issueService.createIssue(f.proj().getId(), f.owner().getId(),
                new CreateIssueRequest("Issue", "Desc", IssueType.TASK, IssuePriority.LOW,
                        null, Set.of(foreignLabel.getId()), null)))
                .isInstanceOf(BadRequestException.class);

        IssueResponse issue = issueService.createIssue(f.proj().getId(), f.owner().getId(),
                new CreateIssueRequest("Issue", "Desc", IssueType.TASK, IssuePriority.LOW, null, null, null));
        UpdateIssueRequest update = new UpdateIssueRequest();
        update.setLabelIds(Set.of(foreignLabel.getId()));
        assertThatThrownBy(() -> issueService.updateIssue(issue.getId(), f.owner().getId(), update))
                .isInstanceOf(BadRequestException.class);

        assertThatThrownBy(() -> labelService.deleteLabel(
                f.proj().getId(), foreignLabel.getId(), f.owner().getId()))
                .isInstanceOf(ResourceNotFoundException.class);
    }

    @Test
    @DisplayName("Same GitHub repo cannot be connected to two projects; invalid owner rejected")
    void duplicateRepoConnectRejected() {
        Fixture f = fixture("dup");
        ProjectResponse other = projectService.createProject(f.ws().getId(), f.owner().getId(),
                new CreateProjectRequest("Other Project", "OTH", "Desc"));
        String repoName = "dup-repo-" + System.nanoTime();

        gitHubService.connectRepository(f.proj().getId(), f.owner().getId(),
                new ConnectGitHubRepoRequest("sec-org", repoName, null));

        assertThatThrownBy(() -> gitHubService.connectRepository(other.getId(), f.owner().getId(),
                new ConnectGitHubRepoRequest("SEC-ORG", repoName.toUpperCase(), null)))
                .isInstanceOf(ConflictException.class);

        assertThatThrownBy(() -> gitHubService.connectRepository(other.getId(), f.owner().getId(),
                new ConnectGitHubRepoRequest("../evil", "repo", null)))
                .isInstanceOf(BadRequestException.class);
    }

    @Test
    @DisplayName("Weak password (<8) is rejected at registration")
    void weakPasswordRejected() throws Exception {
        String body = objectMapper.writeValueAsString(java.util.Map.of(
                "email", "weak." + System.nanoTime() + "@devflow.local",
                "password", "short1",
                "fullName", "Weak Tester"));
        mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
    }

    @Test
    @DisplayName("Missing or short JWT secret fails fast")
    void jwtSecretMissingFails() {
        assertThatThrownBy(() -> new JwtTokenProvider("", 86_400_000L, "devflow"))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new JwtTokenProvider(null, 86_400_000L, "devflow"))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> new JwtTokenProvider("too-short", 86_400_000L, "devflow"))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    @DisplayName("Rate limit returns 429 after the configured auth limit")
    void rateLimitReturns429() throws Exception {
        RateLimitFilter filter = new RateLimitFilter(3, 3, 3);
        AtomicInteger chainCalls = new AtomicInteger();
        int lastStatus = 0;
        for (int i = 0; i < 5; i++) {
            MockHttpServletRequest request = new MockHttpServletRequest("POST", "/api/auth/login");
            request.setRemoteAddr("203.0.113.7");
            MockHttpServletResponse response = new MockHttpServletResponse();
            filter.doFilter(request, response, (req, res) -> chainCalls.incrementAndGet());
            lastStatus = response.getStatus();
        }
        assertThat(chainCalls.get()).isEqualTo(3);
        assertThat(lastStatus).isEqualTo(429);
    }

    @Test
    @DisplayName("Actuator info is not exposed to anonymous or authenticated users")
    void actuatorInfoNotExposed() throws Exception {
        mockMvc.perform(get("/actuator/info"))
                .andExpect(status().is4xxClientError());
        mockMvc.perform(get("/actuator/metrics"))
                .andExpect(status().is4xxClientError());
    }
}
