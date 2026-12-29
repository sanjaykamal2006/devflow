/**
 * Only http(s) (and optionally mailto) URLs may be rendered as links/images.
 * Anything else (javascript:, data:, vbscript:, protocol-relative, garbage)
 * returns null so callers render plain text instead of a clickable href.
 */
export function safeExternalUrl(
  url: string | null | undefined,
  options: { allowMailto?: boolean } = {}
): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    if (options.allowMailto && parsed.protocol === 'mailto:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function safeAvatarUrl(url: string | null | undefined): string | null {
  return safeExternalUrl(url);
}
