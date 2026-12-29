package com.devflow.security;

import io.jsonwebtoken.*;
import io.jsonwebtoken.io.Decoders;
import io.jsonwebtoken.security.Keys;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.stereotype.Component;

import javax.crypto.SecretKey;
import java.nio.charset.StandardCharsets;
import java.util.Date;
import java.util.UUID;

@Component
public class JwtTokenProvider {

    private static final Logger log = LoggerFactory.getLogger(JwtTokenProvider.class);

    private final SecretKey key;
    private final long jwtExpirationInMs;
    private final String issuer;

    /** Hard cap on token lifetime: a misconfigured env var must not mint
     *  effectively-permanent tokens (there is no revocation). */
    static final long MAX_EXPIRATION_MS = 7L * 24 * 60 * 60 * 1000;

    private static final java.util.List<String> PLACEHOLDER_MARKERS = java.util.List.of(
            "replace-with", "replace_with", "change-me", "changeme", "placeholder",
            "your-secret", "your_secret", "example-secret", "devflow-secret",
            "secret-secret", "insert-", "todo");

    public JwtTokenProvider(
            @Value("${devflow.jwt.secret:}") String jwtSecret,
            @Value("${devflow.jwt.expiration-ms:86400000}") long jwtExpirationInMs,
            @Value("${devflow.jwt.issuer:devflow}") String issuer) {
        String secret = jwtSecret == null ? "" : jwtSecret.trim();
        String lower = secret.toLowerCase(java.util.Locale.ROOT);
        long distinctChars = secret.chars().distinct().count();
        if (secret.length() < 32
                || PLACEHOLDER_MARKERS.stream().anyMatch(lower::contains)
                || distinctChars < 8) {
            // No public default: a missing/weak/placeholder secret (including a
            // verbatim-copied .env.example value) must fail startup, never fall back.
            throw new IllegalStateException(
                    "JWT_SECRET (devflow.jwt.secret) must be a real random secret of at least "
                            + "32 characters (generate one: openssl rand -base64 48)");
        }
        if (jwtExpirationInMs <= 0 || jwtExpirationInMs > MAX_EXPIRATION_MS) {
            throw new IllegalStateException(
                    "JWT_EXPIRATION_MS must be between 1 and " + MAX_EXPIRATION_MS + " (7 days)");
        }
        if (issuer == null || issuer.isBlank()) {
            throw new IllegalStateException("devflow.jwt.issuer must not be blank");
        }
        this.key = getSigningKey(secret);
        this.jwtExpirationInMs = jwtExpirationInMs;
        this.issuer = issuer.trim();
    }

    private SecretKey getSigningKey(String secret) {
        byte[] keyBytes;
        try {
            keyBytes = Decoders.BASE64.decode(secret);
            if (keyBytes.length < 32) {
                keyBytes = secret.getBytes(StandardCharsets.UTF_8);
            }
        } catch (Exception e) {
            keyBytes = secret.getBytes(StandardCharsets.UTF_8);
        }
        return Keys.hmacShaKeyFor(keyBytes);
    }

    public String generateToken(Authentication authentication) {
        UserPrincipal userPrincipal = (UserPrincipal) authentication.getPrincipal();
        return generateToken(userPrincipal.getId(), userPrincipal.getUsername());
    }

    public String generateToken(UUID userId, String email) {
        Date now = new Date();
        Date expiryDate = new Date(now.getTime() + jwtExpirationInMs);

        return Jwts.builder()
                .subject(userId.toString())
                .claim("email", email)
                .issuer(issuer)
                .issuedAt(now)
                .expiration(expiryDate)
                .signWith(key)
                .compact();
    }

    private Claims parseClaims(String token) {
        // Issuer is required, not just written: tokens minted for another
        // issuer (even with the same key) are rejected.
        return Jwts.parser()
                .verifyWith(key)
                .requireIssuer(issuer)
                .build()
                .parseSignedClaims(token)
                .getPayload();
    }

    public UUID getUserIdFromJWT(String token) {
        return UUID.fromString(parseClaims(token).getSubject());
    }

    public String getEmailFromJWT(String token) {
        return parseClaims(token).get("email", String.class);
    }

    public boolean validateToken(String authToken) {
        try {
            parseClaims(authToken);
            return true;
        } catch (SecurityException | MalformedJwtException | IncorrectClaimException e) {
            log.error("Invalid JWT signature: {}", e.getMessage());
        } catch (ExpiredJwtException e) {
            log.error("Expired JWT token: {}", e.getMessage());
        } catch (UnsupportedJwtException e) {
            log.error("Unsupported JWT token: {}", e.getMessage());
        } catch (IllegalArgumentException e) {
            log.error("JWT claims string is empty: {}", e.getMessage());
        }
        return false;
    }
}
