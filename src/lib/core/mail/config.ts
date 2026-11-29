// Thin shim: config/mail.ts is the single source of truth (validated by env helpers).
import { mailConfig } from '../config/index.js';

export type { MailerName } from '../config/index.js';
export default mailConfig;
