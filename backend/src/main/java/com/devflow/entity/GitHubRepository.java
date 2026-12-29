package com.devflow.entity;

import com.devflow.common.BaseEntity;
import jakarta.persistence.*;

import java.time.Instant;
import java.util.Locale;

@Entity
@Table(name = "github_repositories",
        uniqueConstraints = @UniqueConstraint(
                name = "uq_github_repo_owner_name", columnNames = {"repo_owner", "repo_name"}))
public class GitHubRepository extends BaseEntity {

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "project_id", nullable = false, unique = true)
    private Project project;

    @Column(name = "repo_owner", nullable = false, length = 100)
    private String repoOwner;

    @Column(name = "repo_name", nullable = false, length = 100)
    private String repoName;

    @Column(name = "repo_url", nullable = false, length = 500)
    private String repoUrl;

    @Column(name = "default_branch", length = 100)
    private String defaultBranch = "main";

    @Column(name = "webhook_secret", length = 255)
    private String webhookSecret;

    @Column(name = "connected_at", nullable = false)
    private Instant connectedAt = Instant.now();

    public GitHubRepository() {
    }

    public GitHubRepository(Project project, String repoOwner, String repoName, String repoUrl, String webhookSecret) {
        this.project = project;
        // Stored lowercase so the unique constraint is case-insensitive in
        // effect (Foo/Bar and foo/bar cannot both be inserted).
        this.repoOwner = normalize(repoOwner);
        this.repoName = normalize(repoName);
        this.repoUrl = repoUrl;
        this.webhookSecret = webhookSecret;
        this.connectedAt = Instant.now();
    }

    public Project getProject() {
        return project;
    }

    public void setProject(Project project) {
        this.project = project;
    }

    public String getRepoOwner() {
        return repoOwner;
    }

    public void setRepoOwner(String repoOwner) {
        this.repoOwner = normalize(repoOwner);
    }

    public String getRepoName() {
        return repoName;
    }

    public void setRepoName(String repoName) {
        this.repoName = normalize(repoName);
    }

    private static String normalize(String value) {
        return value == null ? null : value.trim().toLowerCase(Locale.ROOT);
    }

    @PrePersist
    @PreUpdate
    void normalizeOwnerAndName() {
        this.repoOwner = normalize(this.repoOwner);
        this.repoName = normalize(this.repoName);
    }

    public String getRepoUrl() {
        return repoUrl;
    }

    public void setRepoUrl(String repoUrl) {
        this.repoUrl = repoUrl;
    }

    public String getDefaultBranch() {
        return defaultBranch;
    }

    public void setDefaultBranch(String defaultBranch) {
        this.defaultBranch = defaultBranch;
    }

    public String getWebhookSecret() {
        return webhookSecret;
    }

    public void setWebhookSecret(String webhookSecret) {
        this.webhookSecret = webhookSecret;
    }

    public Instant getConnectedAt() {
        return connectedAt;
    }

    public void setConnectedAt(Instant connectedAt) {
        this.connectedAt = connectedAt;
    }
}
