package com.devflow.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.client.RestTemplateBuilder;
import org.springframework.http.*;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpStatusCodeException;
import org.springframework.web.client.RestTemplate;

import java.time.Duration;
import java.util.*;

@Component
public class GitHubApiClient {

    private static final Logger log = LoggerFactory.getLogger(GitHubApiClient.class);

    private final RestTemplate restTemplate;
    private final String apiUrl;
    private final String githubToken;
    private final boolean useServerToken;
    private final ObjectMapper objectMapper;

    public GitHubApiClient(
            RestTemplateBuilder builder,
            @Value("${devflow.github.api-url:https://api.github.com}") String apiUrl,
            @Value("${devflow.github.token:}") String githubToken,
            @Value("${devflow.github.use-server-token:false}") boolean useServerToken,
            ObjectMapper objectMapper) {
        this.restTemplate = builder
                .setConnectTimeout(Duration.ofSeconds(5))
                .setReadTimeout(Duration.ofSeconds(10))
                .build();
        this.apiUrl = apiUrl;
        this.githubToken = githubToken;
        this.useServerToken = useServerToken;
        this.objectMapper = objectMapper;
    }

    /** True when an operator token is configured (regardless of whether it may be lent). */
    public boolean hasToken() {
        return githubToken != null && !githubToken.isBlank();
    }

    public record RepoMeta(
            String owner,
            String name,
            String htmlUrl,
            String defaultBranch,
            int stargazersCount,
            int forksCount,
            int openIssuesCount
    ) {}

    public record CommitInfo(
            String sha,
            String message,
            String url,
            String authorName,
            String authorAvatarUrl,
            String timestamp
    ) {}

    public enum RepoLookupStatus { EXISTS, NOT_FOUND, UNAVAILABLE }

    public record RepoLookup(RepoLookupStatus status, RepoMeta meta) {
        public static RepoLookup exists(RepoMeta meta) {
            return new RepoLookup(RepoLookupStatus.EXISTS, meta);
        }
        public static RepoLookup notFound() {
            return new RepoLookup(RepoLookupStatus.NOT_FOUND, null);
        }
        public static RepoLookup unavailable() {
            return new RepoLookup(RepoLookupStatus.UNAVAILABLE, null);
        }
    }

    /**
     * Existence check for connect: deliberately UNAUTHENTICATED, even when a
     * server token is configured/opted-in. The connecting user has not proven
     * ownership, so the server token must not be lent to probe (or read)
     * private repositories on their behalf. Consequence: only public repos
     * can be connected; a private repo looks identical to a nonexistent one
     * (GitHub returns 404 for both) and is rejected. Ownership proof would
     * need GitHub OAuth / a GitHub App installation, which DevFlow does not
     * have — existence is verified, ownership is not.
     */
    public RepoLookup verifyRepositoryExists(String owner, String name) {
        String url = String.format("%s/repos/%s/%s", apiUrl, owner, name);
        try {
            HttpEntity<Void> entity = new HttpEntity<>(createHeaders(false));
            ResponseEntity<String> response = restTemplate.exchange(url, HttpMethod.GET, entity, String.class);
            if (response.getStatusCode().is2xxSuccessful() && response.getBody() != null) {
                JsonNode root = objectMapper.readTree(response.getBody());
                return RepoLookup.exists(new RepoMeta(
                        root.path("owner").path("login").asText(owner),
                        root.path("name").asText(name),
                        root.path("html_url").asText(String.format("https://github.com/%s/%s", owner, name)),
                        root.path("default_branch").asText("main"),
                        root.path("stargazers_count").asInt(0),
                        root.path("forks_count").asInt(0),
                        root.path("open_issues_count").asInt(0)
                ));
            }
            return RepoLookup.unavailable();
        } catch (HttpStatusCodeException ex) {
            if (ex.getStatusCode().value() == 404) {
                return RepoLookup.notFound();
            }
            log.warn("GitHub API error verifying repo {}/{}: HTTP {}", owner, name, ex.getStatusCode());
            return RepoLookup.unavailable();
        } catch (Exception ex) {
            log.warn("Failed to verify repository {}/{}: {}", owner, name, ex.getMessage());
            return RepoLookup.unavailable();
        }
    }

    public Optional<RepoMeta> fetchRepository(String owner, String name) {
        String url = String.format("%s/repos/%s/%s", apiUrl, owner, name);
        try {
            HttpHeaders headers = createHeaders(true);
            HttpEntity<Void> entity = new HttpEntity<>(headers);
            ResponseEntity<String> response = restTemplate.exchange(url, HttpMethod.GET, entity, String.class);

            if (response.getStatusCode().is2xxSuccessful() && response.getBody() != null) {
                JsonNode root = objectMapper.readTree(response.getBody());
                return Optional.of(new RepoMeta(
                        root.path("owner").path("login").asText(owner),
                        root.path("name").asText(name),
                        root.path("html_url").asText(String.format("https://github.com/%s/%s", owner, name)),
                        root.path("default_branch").asText("main"),
                        root.path("stargazers_count").asInt(0),
                        root.path("forks_count").asInt(0),
                        root.path("open_issues_count").asInt(0)
                ));
            }
        } catch (HttpStatusCodeException ex) {
            log.warn("GitHub API error fetching repo {}/{}: HTTP {} - {}", owner, name, ex.getStatusCode(), ex.getResponseBodyAsString());
        } catch (Exception ex) {
            log.warn("Failed to fetch repository metadata for {}/{}: {}", owner, name, ex.getMessage());
        }
        return Optional.empty();
    }

    public List<CommitInfo> fetchRecentCommits(String owner, String name) {
        String url = String.format("%s/repos/%s/%s/commits?per_page=30", apiUrl, owner, name);
        List<CommitInfo> commits = new ArrayList<>();
        try {
            HttpHeaders headers = createHeaders(true);
            HttpEntity<Void> entity = new HttpEntity<>(headers);
            ResponseEntity<String> response = restTemplate.exchange(url, HttpMethod.GET, entity, String.class);

            if (response.getStatusCode().is2xxSuccessful() && response.getBody() != null) {
                JsonNode array = objectMapper.readTree(response.getBody());
                if (array.isArray()) {
                    for (JsonNode node : array) {
                        String sha = node.path("sha").asText("");
                        JsonNode commitNode = node.path("commit");
                        String message = commitNode.path("message").asText("");
                        String commitUrl = node.path("html_url").asText("");
                        String authorName = commitNode.path("author").path("name").asText("Unknown");
                        String avatarUrl = node.path("author").path("avatar_url").asText(null);
                        String timestamp = commitNode.path("author").path("date").asText(null);

                        commits.add(new CommitInfo(sha, message, commitUrl, authorName, avatarUrl, timestamp));
                    }
                }
            }
        } catch (Exception ex) {
            log.warn("Failed to fetch commits for {}/{}: {}", owner, name, ex.getMessage());
        }
        return commits;
    }

    private HttpHeaders createHeaders(boolean allowServerToken) {
        HttpHeaders headers = new HttpHeaders();
        headers.set(HttpHeaders.ACCEPT, "application/vnd.github.v3+json");
        headers.set(HttpHeaders.USER_AGENT, "DevFlow-Workspace");
        // The server token is not lent to user-triggered calls by default: any user could
        // otherwise spend its rate limit / reach repos it can access. Operators may opt in
        // with GITHUB_USE_SERVER_TOKEN=true, and should then use a read-only token only.
        // Existence verification passes allowServerToken=false unconditionally.
        if (allowServerToken && useServerToken && hasToken()) {
            headers.set(HttpHeaders.AUTHORIZATION, "Bearer " + githubToken.trim());
        }
        return headers;
    }
}
