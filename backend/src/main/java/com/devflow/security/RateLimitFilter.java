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
 * Client IP: the socket remote address by default. Proxy headers are only
 * honoured when devflow.rate-limit.trust-proxy=true (env TRUST_PROXY), which
 * must only be set behind a trusted proxy (e.g. Render/Cloudflare) —
 * otherwise clients can spoof them to rotate buckets. When trusted,
 * CF-Connecting-IP wins (Cloudflare overwrites it with the real client);
 * otherwise the RIGHTMOST X-Forwarded-For hop is used: proxies append, they
 * do not sanitize, so the leftmost value is client-written and spoofable,
 * while the rightmost is the one the trusted proxy itself appended.
 *
 * Body caps (413, chain not called, never buffered unbounded): auth
 * login/register bodies are capped at 16 KB, other /api/ write bodies at
 * 256 KB (largest legitimate DTO field is 10k chars). The GitHub webhook
 * keeps its own 5 MB cap in its controller and is exempt here. Capped
 * bodies are replayed downstream byte for byte.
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
    public static final int MAX_AUTH_BODY_BYTES = 16_384;
    public static final int MAX_API_BODY_BYTES = 256 * 1024;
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
            // sees the exact original bytes. Oversized auth bodies are
            // rejected 413 here — never buffered in full (unauthenticated
            // multi-hundred-MB POSTs must not land on the heap).
            if (request.getContentLengthLong() > MAX_AUTH_BODY_BYTES) {
                rejectTooLarge(response);
                return;
            }
            byte[] body = request.getInputStream().readNBytes(MAX_AUTH_BODY_BYTES + 1);
            if (body.length > MAX_AUTH_BODY_BYTES) {
                rejectTooLarge(response);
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

        // Change-password does a BCrypt verify per attempt: dedicated tight
        // bucket (per IP + per token) so a stolen token / free account
        // cannot turn it into a CPU or guessing lever.
        if (path.startsWith("/api/users/me/change-password")) {
            if (!tryAcquire("chpw:ip:" + clientIp, 10)) { reject(response); return; }
            String auth = request.getHeader("Authorization");
            if (auth != null && !tryAcquire("chpw:tok:" + sha256Hex(auth), 10)) { reject(response); return; }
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

        // Global write-body cap for the JSON API. The webhook path is exempt:
        // it has its own larger cap and HMAC over the raw bytes. Bodies are
        // read capped (cap+1 bytes max ever buffered, chunked encoding
        // included) and replayed downstream byte for byte.
        if (!"webhook".equals(category) && hasBodyMethod(request.getMethod())) {
            if (request.getContentLengthLong() > MAX_API_BODY_BYTES) {
                rejectTooLarge(response);
                return;
            }
            byte[] body = request.getInputStream().readNBytes(MAX_API_BODY_BYTES + 1);
            if (body.length > MAX_API_BODY_BYTES) {
                rejectTooLarge(response);
                return;
            }
            filterChain.doFilter(new CachedBodyRequest(request, body), response);
            return;
        }
        filterChain.doFilter(request, response);
    }

    private boolean hasBodyMethod(String method) {
        return "POST".equals(method) || "PUT".equals(method) || "PATCH".equals(method);
    }

    private void reject(HttpServletResponse response) throws IOException {
        response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
        response.setHeader("Retry-After", "60");
        response.setContentType("application/json");
        response.getWriter().write(
                "{\"status\":429,\"error\":\"TOO_MANY_REQUESTS\","
                        + "\"message\":\"Too many requests. Please try again later.\"}");
    }

    private void rejectTooLarge(HttpServletResponse response) throws IOException {
        response.setStatus(HttpStatus.PAYLOAD_TOO_LARGE.value());
        response.setContentType("application/json");
        response.getWriter().write(
                "{\"status\":413,\"error\":\"PAYLOAD_TOO_LARGE\","
                        + "\"message\":\"Request body too large.\"}");
    }

    private String clientIp(HttpServletRequest request) {
        if (trustProxy) {
            // Cloudflare overwrites CF-Connecting-IP with the real client IP;
            // a client-supplied value never survives the edge. Prefer it.
            String cfConnectingIp = request.getHeader("CF-Connecting-IP");
            if (cfConnectingIp != null) {
                String candidate = cfConnectingIp.trim();
                if (IP_TOKEN.matcher(candidate).matches()) {
                    return candidate;
                }
            }
            String forwarded = request.getHeader("X-Forwarded-For");
            if (forwarded != null && !forwarded.isBlank()) {
                // Proxies APPEND to X-Forwarded-For; they do not sanitize it.
                // Everything left of the last hop can be client-written, so
                // only the rightmost hop — appended by the trusted proxy
                // itself — is safe to key on. If it is not a valid IP token,
                // fall back to the socket address rather than scanning
                // leftwards into spoofable values.
                String[] hops = forwarded.split(",", -1);
                String lastHop = hops[hops.length - 1].trim();
                if (IP_TOKEN.matcher(lastHop).matches()) {
                    return lastHop;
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
