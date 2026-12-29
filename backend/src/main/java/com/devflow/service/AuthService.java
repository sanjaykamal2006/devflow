package com.devflow.service;

import com.devflow.dto.auth.AuthResponse;
import com.devflow.dto.auth.ChangePasswordRequest;
import com.devflow.dto.auth.LoginRequest;
import com.devflow.dto.auth.RegisterRequest;
import com.devflow.dto.auth.UpdateProfileRequest;
import com.devflow.dto.auth.UserResponse;
import com.devflow.entity.User;
import com.devflow.exception.BadRequestException;
import com.devflow.exception.ResourceNotFoundException;
import com.devflow.exception.UnauthorizedException;
import com.devflow.repository.UserRepository;
import com.devflow.security.JwtTokenProvider;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
public class AuthService {

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final AuthenticationManager authenticationManager;
    private final JwtTokenProvider tokenProvider;

    public AuthService(UserRepository userRepository,
                       PasswordEncoder passwordEncoder,
                       AuthenticationManager authenticationManager,
                       JwtTokenProvider tokenProvider) {
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.authenticationManager = authenticationManager;
        this.tokenProvider = tokenProvider;
    }

    /**
     * Anti-enumeration: the response is identical whether the email is new or
     * already registered — no token, no user object, same status (201) and
     * generic message from the controller either way. The client then signs
     * in via /login (which is itself generic on failure). A duplicate still
     * pays the BCrypt cost so timing does not reveal existence either.
     * Residual: a concurrent duplicate registration can still hit the unique
     * constraint and surface as a generic 409 from the exception handler.
     */
    @Transactional
    public void register(RegisterRequest request) {
        String normalizedEmail = request.getEmail().trim().toLowerCase();

        validateNewPassword(request.getPassword());
        String passwordHash = passwordEncoder.encode(request.getPassword());
        if (userRepository.existsByEmail(normalizedEmail)) {
            return;
        }

        User user = new User();
        user.setEmail(normalizedEmail);
        user.setPasswordHash(passwordHash);
        user.setFullName(request.getFullName().trim());
        userRepository.save(user);
    }

    @Transactional(readOnly = true)
    public AuthResponse login(LoginRequest request) {
        String normalizedEmail = request.getEmail().trim().toLowerCase();

        Authentication authentication = authenticationManager.authenticate(
                new UsernamePasswordAuthenticationToken(normalizedEmail, request.getPassword())
        );

        SecurityContextHolder.getContext().setAuthentication(authentication);

        User user = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(() -> new ResourceNotFoundException("User", "email", normalizedEmail));

        String token = tokenProvider.generateToken(authentication);
        return new AuthResponse(token, UserResponse.fromEntity(user));
    }

    /**
     * Change password while logged in (no email/reset infra needed): the
     * current password must be proven first. Wrong current password is a
     * 401 (the frontend special-cases this endpoint so it does not end the
     * session). Already-issued JWTs stay valid until expiry (no
     * revocation; known limitation).
     */
    @Transactional
    public void changePassword(UUID userId, ChangePasswordRequest request) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));

        if (request.getCurrentPassword() == null
                || !passwordEncoder.matches(request.getCurrentPassword(), user.getPasswordHash())) {
            throw new UnauthorizedException("Current password is incorrect");
        }
        validateNewPassword(request.getNewPassword());
        if (request.getNewPassword().equals(request.getCurrentPassword())) {
            throw new BadRequestException("New password must be different from the current password");
        }
        user.setPasswordHash(passwordEncoder.encode(request.getNewPassword()));
        userRepository.save(user);
    }

    /**
     * 8-72 characters AND at most 72 UTF-8 bytes: BCrypt's limit is bytes,
     * so 72 characters with a multibyte character would otherwise blow up
     * inside the encoder instead of failing validation cleanly.
     */
    static void validateNewPassword(String password) {
        if (password == null || password.length() < 8 || password.length() > 72
                || password.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 72) {
            throw new BadRequestException(
                    "Password must be between 8 and 72 characters");
        }
    }

    @Transactional(readOnly = true)
    public UserResponse getCurrentUser(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));
        return UserResponse.fromEntity(user);
    }

    @Transactional
    public UserResponse updateProfile(UUID userId, UpdateProfileRequest request) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User", "id", userId));

        if (request.getFullName() != null && !request.getFullName().isBlank()) {
            user.setFullName(request.getFullName().trim());
        }
        if (request.getAvatarUrl() != null) {
            user.setAvatarUrl(validateAvatarUrl(request.getAvatarUrl()));
        }

        User updatedUser = userRepository.save(user);
        return UserResponse.fromEntity(updatedUser);
    }

    /** Avatar URLs are rendered as <img src> by clients: https only, no
     *  javascript:/data:/http: or credential-bearing URLs. Blank clears it. */
    static String validateAvatarUrl(String raw) {
        String url = raw.trim();
        if (url.isEmpty()) {
            return null;
        }
        java.net.URI uri;
        try {
            uri = java.net.URI.create(url);
        } catch (IllegalArgumentException ex) {
            throw new BadRequestException("Avatar URL must be a valid https URL");
        }
        if (!"https".equalsIgnoreCase(uri.getScheme())
                || uri.getHost() == null || uri.getHost().isBlank()
                || uri.getUserInfo() != null) {
            throw new BadRequestException("Avatar URL must be a valid https URL");
        }
        return url;
    }
}
