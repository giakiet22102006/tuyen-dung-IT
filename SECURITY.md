# Security Policy

## Supported Versions

Only the latest commit on the `main` branch and the live production deployment (`https://vnitjobs.me`) receive active security patches.

| Version / Branch | Supported |
| :--- | :---: |
| `main` (latest) | :white_check_mark: |
| Older snapshots | :x: |

## Built-In Defense-in-Depth Controls

VN.ITJobs enforces layered security controls across authentication, input handling, file uploads, and runtime infrastructure:

- **Session & Role Isolation:** Separate `HttpOnly`, `SameSite=Lax`, `Secure` JWT cookies for users (`itj_token`) and administrators (`itj_admin_token`), backed by per-user `tokenVersion` instant session revocation and Admin 2FA/OTP.
- **Request Hardening:** Double-Submit CSRF (`csrf-csrf`), Helmet CSP + SRI, HTTP Parameter Pollution protection (`hpp`), NoSQL operator sanitization, and multi-tier IPv6 `/64` + Upstash Redis rate limiting.
- **Upload & File Stream Safety:** Binary magic-byte inspection (`file-type` + PDF header/EOF & embedded JS/hex-escaped JS blocking), 4MB serverless payload cap, Sharp WebP image re-encoding, and private CV streaming with `Cache-Control: private, no-store`.
- **Production Fail-Fast Config:** Zod environment validation (`src/config/env.js`) blocks startup in production if default/weak secrets are detected, and Pino redacts sensitive tokens/cookies from logs.

## Reporting a Vulnerability

If you discover a security vulnerability in **VN.ITJobs**, please **do not** disclose it in a public GitHub issue.

1. Use GitHub's **Private Vulnerability Reporting** (Security tab → *Report a vulnerability*) or contact the maintainer directly via GitHub profile [@giakiet22102006](https://github.com/giakiet22102006).
2. Include clear reproduction steps, affected endpoint/file, and potential impact.
3. You can expect an initial acknowledgment within **48 hours** and a remediation timeline once reproduced.
