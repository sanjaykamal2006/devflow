package com.devflow.security;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Simple in-memory fixed-window rate limiter (no new dependencies).
 *
 * Buckets are keyed by client address + route category. Note: behind a reverse
 * proxy the remote address may be the proxy's, so all clients can share a
 * bucket; limits are therefore generous for general traffic and tighter for
 * credential/webhook endpoints. X-Forwarded-For is deliberately not trusted
 * (it is client-spoofable without a known trusted-proxy setup).
 */
@Component
public class RateLimitFilter extends OncePerRequestFilter {

    private static final long WINDOW_MS = 60_000L;

    private final int authLimitPerMinute;
    private final int webhookLimitPerMinute;
    private final int generalLimitPerMinute;
    private final ConcurrentHashMap<String, Window> windows = new ConcurrentHashMap<>();

    private static final class Window {
        final long startMs;
        final AtomicInteger count = new AtomicInteger();

        Window(long startMs) {
            this.startMs = startMs;
        }
    }

    public RateLimitFilter(
            @Value("${devflow.rate-limit.auth-per-minute:20}") int authLimitPerMinute,
            @Value("${devflow.rate-limit.webhook-per-minute:120}") int webhookLimitPerMinute,
            @Value("${devflow.rate-limit.general-per-minute:1200}") int generalLimitPerMinute) {
        this.authLimitPerMinute = authLimitPerMinute;
        this.webhookLimitPerMinute = webhookLimitPerMinute;
        this.generalLimitPerMinute = generalLimitPerMinute;
    }

    @Override
    protected void doFilterInternal(@NonNull HttpServletRequest request,
                                    @NonNull HttpServletResponse response,
                                    @NonNull FilterChain filterChain) throws ServletException, IOException {
        String path = request.getRequestURI();
        String category;
        int limit;
        if (path.startsWith("/api/auth/login") || path.startsWith("/api/auth/register")) {
            category = "auth";
            limit = authLimitPerMinute;
        } else if (path.startsWith("/api/webhooks/")) {
            category = "webhook";
            limit = webhookLimitPerMinute;
        } else if (path.startsWith("/api/")) {
            category = "api";
            limit = generalLimitPerMinute;
        } else {
            filterChain.doFilter(request, response);
            return;
        }

        if (limit > 0 && !tryAcquire(category + ":" + request.getRemoteAddr(), limit)) {
            response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
            response.setHeader("Retry-After", "60");
            response.setContentType("application/json");
            response.getWriter().write(
                    "{\"status\":429,\"error\":\"TOO_MANY_REQUESTS\","
                            + "\"message\":\"Too many requests. Please try again later.\"}");
            return;
        }
        filterChain.doFilter(request, response);
    }

    private boolean tryAcquire(String key, int limit) {
        long now = System.currentTimeMillis();
        if (windows.size() > 10_000) {
            windows.entrySet().removeIf(e -> now - e.getValue().startMs >= WINDOW_MS);
        }
        Window window = windows.compute(key, (k, existing) ->
                (existing == null || now - existing.startMs >= WINDOW_MS)
                        ? new Window(now) : existing);
        return window.count.incrementAndGet() <= limit;
    }
}
