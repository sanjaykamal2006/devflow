/**
 * Client-side checks for the change-password form. These mirror the
 * register form's minimum length; the server still validates and its
 * error is shown as-is if it disagrees. Returns an error message, or
 * null when the input is worth sending.
 */
export function validatePasswordChange(
  currentPassword: string,
  newPassword: string,
  confirmPassword: string
): string | null {
  if (!currentPassword) return 'Enter your current password.';
  if (newPassword.length < 8) return 'New password must be at least 8 characters.';
  if (newPassword === currentPassword) {
    return 'New password must be different from your current password.';
  }
  if (confirmPassword !== newPassword) return 'New password and confirmation do not match.';
  return null;
}
