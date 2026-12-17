import nodemailer, { type Transporter } from 'nodemailer';
import { env, hasMailTransport, isProduction } from '../config/env.js';
import { logger } from './logger.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/** An unresponsive mail server must not hold a request open for minutes. */
const TIMEOUT_MS = 10_000;

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!hasMailTransport || env.BREVO_API_KEY) return null;

  transporter ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    // 465 is implicit TLS; anything else negotiates STARTTLS.
    secure: env.SMTP_PORT === 465,
    auth: { user: env.SMTP_USER!, pass: env.SMTP_PASSWORD! },
    connectionTimeout: TIMEOUT_MS,
    greetingTimeout: TIMEOUT_MS,
    socketTimeout: TIMEOUT_MS,
  });

  return transporter;
}

/** `Name <address>` or a bare address, as SMTP_FROM is written. */
function sender(): { name?: string; email: string } {
  const from = env.SMTP_FROM ?? env.SMTP_USER ?? '';
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(from);
  return match ? { name: match[1] || undefined, email: match[2]! } : { email: from.trim() };
}

/** Brevo transactional e-mail over HTTPS, for hosts that block SMTP ports. */
async function sendWithBrevo(message: MailMessage): Promise<void> {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'api-key': env.BREVO_API_KEY!,
    },
    body: JSON.stringify({
      sender: sender(),
      to: [{ email: message.to }],
      subject: message.subject,
      textContent: message.text,
    }),
  });
  if (!response.ok) throw new Error(`Brevo rejected the message (${response.status})`);
}

/**
 * Sends a message.
 *
 * When no transport is configured — which only happens outside production,
 * since the environment check refuses to start otherwise — the message is
 * written to the log instead. That keeps local development possible without an
 * e-mail account: the code appears in the server console.
 */
export async function sendMail(message: MailMessage): Promise<void> {
  const transport = getTransporter();

  if (!env.BREVO_API_KEY && !transport) {
    logger.warn(
      { to: message.to, subject: message.subject, body: message.text },
      'No mail transport configured — message written to the log instead of being sent',
    );
    return;
  }

  try {
    if (env.BREVO_API_KEY) {
      await sendWithBrevo(message);
    } else {
      await transport!.sendMail({
        from: env.SMTP_FROM ?? env.SMTP_USER,
        to: message.to,
        subject: message.subject,
        text: message.text,
      });
    }
  } catch (error) {
    // Delivery failure must not reveal whether the address exists, so the
    // caller always reports success. The operator sees the reason here.
    logger.error({ err: error, to: message.to }, 'Failed to send message');

    if (isProduction) {
      throw error;
    }
  }
}
