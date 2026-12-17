import { randomUUID } from "node:crypto";
import { Resend } from "resend";
import { getServerEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendEmailResult {
  id: string;
  mode: "resend" | "dev-log";
}

let cachedResend: { apiKey: string; client: Resend } | null = null;

function getResendClient(apiKey: string): Resend {
  if (cachedResend && cachedResend.apiKey === apiKey) {
    return cachedResend.client;
  }
  const client = new Resend(apiKey);
  cachedResend = { apiKey, client };
  return client;
}

/**
 * Sends a transactional email via Resend when RESEND_API_KEY is configured,
 * or logs via Pino in local/CI environments. Always await on Vercel Serverless.
 */
export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  const env = getServerEnv();

  if (!env.RESEND_API_KEY) {
    const id = `dev-${randomUUID()}`;
    logger.info(
      {
        emailId: id,
        to: input.to,
        subject: input.subject,
        textPreview: input.text.slice(0, 200),
      },
      "Transactional email logged in dev-log mode"
    );
    return { id, mode: "dev-log" };
  }

  const resend = getResendClient(env.RESEND_API_KEY);
  const { data, error } = await resend.emails.send({
    from: env.MAIL_FROM,
    to: input.to,
    subject: input.subject,
    html: input.html,
    text: input.text,
  });

  if (error || !data?.id) {
    logger.error(
      { err: error, to: input.to, subject: input.subject },
      "Failed to send email via Resend"
    );
    throw new Error(error?.message ?? "Resend email delivery failed");
  }

  return { id: data.id, mode: "resend" };
}
