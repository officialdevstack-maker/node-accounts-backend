// cli/commands/MailVerifyCommand.ts
import { Command } from '../Command.js';
import { CliError } from '../Input.js';

export class MailVerifyCommand extends Command {
  readonly signature = 'mail:verify {--mailer= : smtp, resend, or log (default: MAIL_MAILER)}';
  readonly description = 'Check mail transport configuration';

  async handle(): Promise<number> {
    const { MailManager, mailConfig } = await import('../../mail/index.js');

    const mailer = this.option('mailer') ?? mailConfig.default;
    if (mailer !== 'smtp' && mailer !== 'log' && mailer !== 'resend') {
      throw new CliError('--mailer must be "smtp", "resend", or "log".');
    }

    if (mailer === 'smtp') {
      const { host, port, secure, auth } = mailConfig.mailers.smtp;
      this.comment(`Connecting to ${host}:${port} (${secure ? 'ssl' : 'starttls'}) as ${auth?.user ?? 'anonymous'} ...`);
    } else if (mailer === 'resend') {
      this.comment('Checking Resend API key configuration ...');
    }

    try {
      await MailManager.verify(mailer);
      this.success(
        mailer === 'resend'
          ? 'Resend API key is configured; use mail:test to verify delivery.'
          : `Mailer [${mailer}] is ready.`,
      );
      return 0;
    } catch (error) {
      this.error(`Mailer [${mailer}] failed: ${error instanceof Error ? error.message : String(error)}`);
      return 1;
    }
  }
}
