export type AllowedCompanyLogoMimeType = "image/png" | "image/jpeg" | "image/webp";

export interface SniffedCompanyLogo {
  mimeType: AllowedCompanyLogoMimeType;
  extension: "png" | "jpg" | "webp";
}

/**
 * Verifies image file format strictly from binary magic bytes (never trusts
 * client MIME headers or filename extensions). Intentionally rejects SVG/XML/HTML
 * to prevent stored XSS when served from a public bucket.
 */
export function sniffCompanyLogoImage(buffer: Buffer): SniffedCompanyLogo | null {
  if (buffer.length < 12) {
    return null;
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: "image/png", extension: "png" };
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }

  // WebP: "RIFF" (0..3) + "WEBP" (8..11)
  if (
    buffer[0] === 0x52 &&
    buffer[1] === 0x49 &&
    buffer[2] === 0x46 &&
    buffer[3] === 0x46 &&
    buffer[8] === 0x57 &&
    buffer[9] === 0x45 &&
    buffer[10] === 0x42 &&
    buffer[11] === 0x50
  ) {
    return { mimeType: "image/webp", extension: "webp" };
  }

  return null;
}
