// mail/MailManager.ts
// Creates + caches nodemailer transports per mailer (like Laravel's MailManager).
import nodemailer, { type SendMailOptions, type Transporter } from 'nodemailer';
import mailConfig, { type MailerName } from './config.js';

type TransportMailerName = Exclude<MailerName, 'resend'>;

function formatAddress(value: unknown): string {
  if (typeof value === 'string') return value;
  if (
    value !== null &&
    typeof value === 'object' &&
    'address' in value &&
    typeof value.address === 'string'
  ) {
    const name = 'name' in value && typeof value.name === 'string' ? value.name : '';
    return name ? `${name} <${value.address}>` : value.address;
  }
  throw new Error('Resend requires email addresses as strings or address objects.');
}

function formatAddresses(value: unknown): string[] {
  if (value === undefined || value === null) return [];
  if (Array.isArray(value)) return value.flatMap(formatAddresses);
  return [formatAddress(value)];
}

function errorMessage(body: unknown): string | undefined {
  if (body === null || typeof body !== 'object' || !('message' in body)) return undefined;
  return typeof body.message === 'string' ? body.message : undefined;
}

export class MailManager {
  private static transports = new Map<TransportMailerName, Transporter>();

  static transporter(name: TransportMailerName): Transporter {
    const cached = this.transports.get(name);
    if (cached) return cached;

    let transporter: Transporter;

    switch (name) {
      case 'smtp':
        transporter = nodemailer.createTransport({
          ...mailConfig.mailers.smtp,
          pool: true,
          connectionTimeout: 15_000,
          greetingTimeout: 15_000,
          socketTimeout: 30_000,
        });
        break;
      case 'log':
        // Builds the message but never sends it
        transporter = nodemailer.createTransport({ jsonTransport: true });
        break;
    }

    this.transports.set(name, transporter);
    return transporter;
  }

  static async deliver(options: SendMailOptions, name: MailerName = mailConfig.default) {
    if (name === 'resend') return this.deliverWithResend(options);

    const info = await this.transporter(name).sendMail(options);

    if (name === 'log') {
      console.log('[mail:log]', info.message);
    }

    return info;
  }

  /** Check SMTP credentials/connection, handy on app boot. */
  static async verify(name: MailerName = mailConfig.default): Promise<boolean> {
    if (name === 'log') return true;
    if (name === 'resend') {
      if (!mailConfig.mailers.resend.apiKey) {
        throw new Error('RESEND_API_KEY is required when MAIL_MAILER=resend.');
      }
      return true;
    }
    await this.transporter(name).verify();
    return true;
  }

  private static async deliverWithResend(options: SendMailOptions) {
    const apiKey = mailConfig.mailers.resend.apiKey;
    if (!apiKey) throw new Error('RESEND_API_KEY is required when MAIL_MAILER=resend.');
    if (options.attachments?.length) {
      throw new Error('The Resend mailer does not support attachments yet.');
    }

    const from = formatAddress(options.from ?? mailConfig.from);
    const to = formatAddresses(options.to);
    if (to.length === 0) throw new Error('Resend requires at least one recipient.');
    if (typeof options.subject !== 'string' || options.subject.length === 0) {
      throw new Error('Resend requires a subject.');
    }

    const payload: Record<string, unknown> = {
      from,
      to,
      subject: options.subject,
    };
    const cc = formatAddresses(options.cc);
    const bcc = formatAddresses(options.bcc);
    const replyTo = formatAddresses(options.replyTo);
    if (cc.length > 0) payload.cc = cc;
    if (bcc.length > 0) payload.bcc = bcc;
    if (replyTo.length > 0) payload.reply_to = replyTo;
    if (typeof options.html === 'string') payload.html = options.html;
    if (typeof options.text === 'string') payload.text = options.text;

    const headers: Record<string, string> = {};
    if (options.headers && typeof options.headers === 'object' && !Array.isArray(options.headers)) {
      for (const [key, value] of Object.entries(options.headers)) {
        if (typeof value !== 'string') {
          throw new Error(`Resend requires the "${key}" mail header to be a string.`);
        }
        headers[key] = value;
      }
    }
    if (options.priority === 'high') {
      headers['X-Priority'] = '1';
      headers.Importance = 'high';
    } else if (options.priority === 'low') {
      headers['X-Priority'] = '5';
      headers.Importance = 'low';
    }
    if (Object.keys(headers).length > 0) payload.headers = headers;

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15_000),
    });

    const responseText = await response.text();
    let responseBody: unknown;
    try {
      responseBody = JSON.parse(responseText);
    } catch {
      responseBody = undefined;
    }

    if (!response.ok) {
      const detail = errorMessage(responseBody);
      throw new Error(`Resend API returned ${response.status}${detail ? `: ${detail}` : '.'}`);
    }
    if (
      responseBody === null ||
      typeof responseBody !== 'object' ||
      !('id' in responseBody) ||
      typeof responseBody.id !== 'string'
    ) {
      throw new Error('Resend API returned a successful response without an email ID.');
    }

    return { messageId: responseBody.id };
  }
}
