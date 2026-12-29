package com.devflow.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ReadListener;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletInputStream;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Locale;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Simple in-memory fixed-window rate limiter (no new dependencies).
 *
 * Buckets: login and register have separate per-IP buckets, plus a per-account
 * bucket (SHA-256 of the submitted email, read from a size-capped cached body)
 * so distributed credential stuffing against one account is throttled even
 * when source IPs rotate. Webhook and general API traffic have their own,
 * higher buckets.
 *
 * Client IP: the socket remote address by default. X-Forwarded-For is only
 * honoured when devflow.rate-limit.trust-proxy=true (env TRUST_PROXY), which
 * must only be set behind a trusted proxy that sanitizes/overwrites that
 * header (e.g. Render) — otherwise clients can spoof it to rotate buckets.
 * When trusted, the first hop is used.
 *
 * Registered exactly once: SecurityConfig disables servlet auto-registration
 * for this bean and adds it to the security chain explicitly.
 *
 * In-memory only: buckets reset on restart and are per-instance.
 */
@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private static final long WINDOW_MS = 60_000L;
    private static final int MAX_WINDOWS = 20_000;
    private static final int MAX_AUTH_BODY_BYTES = 16_384;
    private static final Pattern EMAIL_PATTERN =
            Pattern.compile("\"email\"\\s*:\\s*\"([^\"]{1,254})\"");
    private static final Pattern IP_TOKEN =
            Pattern.compile("^[0-9A-Fa-f:.]{3,45}$");

    private final int loginLimitPerMinute;
    private final int registerLimitPerMinute;
    private final int accountLimitPerMinute;
    private final int webhookLimitPerMinute;
    private final int generalLimitPerMinute;
    private final boolean trustProxy;
    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();

    private static final class Window {
        final long startMs;
        final AtomicInteger count = new AtomicInteger();

        Window(long startMs) {
            this.startMs = startMs;
        }
    }

    @Autowired
    public RateLimitFilter(
            @Value("${devflow.rate-limit.login-per-minute:30}") int loginLimitPerMinute,
            @Value("${devflow.rate-limit.register-per-minute:20}") int registerLimitPerMinute,
            @Value("${devflow.rate-limit.account-per-minute:10}") int accountLimitPerMinute,
            @Value("${devflow.rate-limit.webhook-per-minute:120}") int webhookLimitPerMinute,
            @Value("${devflow.rate-limit.general-per-minute:1200}") int generalLimitPerMinute,
            @Value("${devflow.rate-limit.trust-proxy:false}") boolean trustProxy) {
        this.loginLimitPerMinute = loginLimitPerMinute;
        this.registerLimitPerMinute = registerLimitPerMinute;
        this.accountLimitPerMinute = accountLimitPerMinute;
        this.webhookLimitPerMinute = webhookLimitPerMinute;
        this.generalLimitPerMinute = generalLimitPerMinute;
        this.trustProxy = trustProxy;
    }

    /** Convenience constructor for tests: same limit for every bucket, proxy not trusted. */
    public RateLimitFilter(int authLimitPerMinute, int webhookLimitPerMinute, int generalLimitPerMinute) {
        this(authLimitPerMinute, authLimitPerMinute, authLimitPerMinute,
                webhookLimitPerMinute, generalLimitPerMinute, false);
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain filterChain) throws ServletException, IOException {
        String path = request.getRequestURI();
        boolean isLogin = path.startsWith("/api/auth/login");
        boolean isRegister = path.startsWith("/api/auth/register");
        String clientIp = clientIp(request);

        if (isLogin || isRegister) {
            String kind = isLogin ? "login" : "register";
            int ipLimit = isLogin ? loginLimitPerMinute : registerLimitPerMinute;
            if (ipLimit > 0 && !tryAcquire(kind + ":ip:" + clientIp, ipLimit)) {
                reject(response);
                return;
            }
            // Per-account bucket: needs the email from the JSON body. Read a
            // capped copy and replay it downstream so the controller still
            // sees the exact original bytes.
            byte[] body = request.getInputStream().readNBytes(MAX_AUTH_BODY_BYTES + 1);
            if (body.length > MAX_AUTH_BODY_BYTES) {
                // Oversized auth body: let downstream validation reject it;
                // the per-IP bucket above already applied. The stream is
                // partially consumed, so replay what was read plus the rest.
                byte[] rest = request.getInputStream().readAllBytes();
                byte[] full = new byte[body.length + rest.length];
                System.arraycopy(body, 0, full, 0, body.length);
                System.arraycopy(rest, 0, full, body.length, rest.length);
                filterChain.doFilter(new CachedBodyRequest(request, full), response);
                return;
            }
            String email = extractEmail(body);
            if (email != null && accountLimitPerMinute > 0
                    && !tryAcquire(kind + ":acct:" + sha256Hex(email), accountLimitPerMinute)) {
                reject(response);
                return;
            }
            filterChain.doFilter(new CachedBodyRequest(request, body), response);
            return;
        }

        String category;
        int limit;
        if (path.startsWith("/api/webhooks/")) {
            category = "webhook";
            limit = webhookLimitPerMinute;
        } else if (path.startsWith("/api/")) {
            category = "api";
            limit = generalLimitPerMinute;
        } else {
            filterChain.doFilter(request, response);
            return;
        }

        if (limit > 0 && !tryAcquire(category + ":" + clientIp, limit)) {
            reject(response);
            return;
        }
        filterChain.doFilter(request, response);
    }

    private void reject(HttpServletResponse response) throws IOException {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader("Retry-After", "60");
        response.setContentType("application/json");
        response.getWriter().write(
                "{\"status\":429,\"error\":\"TOO_MANY_REQUESTS\","
                        + "\"message\":\"Too many requests. Please try again later.\"}");
    }

    private String clientIp(HttpServletRequest request) {
        if (trustProxy) {
            String forwarded = request.getHeader("X-Forwarded-For");
            if (forwarded != null && !forwarded.isBlank()) {
                String firstHop = forwarded.split(",", 2)[0].trim();
                if (IP_TOKEN.matcher(firstHop).matches()) {
                    return firstHop;
                }
            }
        }
        String remote = request.getRemoteAddr();
        return remote == null ? "unknown" : remote;
    }

    private String extractEmail(byte[] body) {
        if (body.length == 0) {
            return null;
        }
        Matcher matcher = EMAIL_PATTERN.matcher(new String(body, StandardCharsets.UTF_8));
        if (!matcher.find()) {
            return null;
        }
        String email = matcher.group(1).trim().toLowerCase(Locale.ROOT);
        return email.isEmpty() ? null : email;
    }

    private String sha256Hex(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            return String.valueOf(value.hashCode());
        }
    }

    private boolean tryAcquire(String key, int limit) {
        long now = System.currentTimeMillis();
        if (windows.size() > 10_000) {
            windows.entrySet().removeIf(e -> now - e.getValue().startMs >= WINDOW_MS);
        }
        // Bound memory under key-rotation attacks: once full of live windows,
        // new keys fail closed (429) instead of growing the map without limit.
        if (windows.size() >= MAX_WINDOWS && !windows.containsKey(key)) {
            return false;
        }
        Window window = windows.compute(key, (k, existing) ->
                (existing == null || now - existing.startMs >= WINDOW_MS)
                        ? new Window(now) : existing);
        return window.count.incrementAndGet() <= limit;
    }

    /** Replays a body already read by this filter, byte for byte. */
    private static final class CachedBodyRequest extends HttpServletRequestWrapper {
        private final byte[] body;

        CachedBodyRequest(HttpServletRequest request, byte[] body) {
            super(request);
            this.body = body;
        }

        @Override
        public ServletInputStream getInputStream() {
            ByteArrayInputStream input = new ByteArrayInputStream(body);
            return new ServletInputStream() {
                @Override
                public boolean isFinished() {
                    return input.available() == 0;
                }

                @Override
                public boolean isReady() {
                    return true;
                }

                @Override
                public void setReadListener(ReadListener readListener) {
                    throw new IllegalStateException("Async reads are not supported");
                }

                @Override
                public int read() {
                    return input.read();
                }

                @Override
                public int read(byte[] b, int off, int len) {
                    return input.read(b, off, len);
                }
            };
        }

        @Override
        public BufferedReader getReader() {
            return new BufferedReader(
                    new InputStreamReader(getInputStream(), StandardCharsets.UTF_8));
        }

        @Override
        public int getContentLength() {
            return body.length;
        }

        @Override
        public long getContentLengthLong() {
            return body.length;
        }
    }
}
