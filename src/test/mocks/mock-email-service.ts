import type {
  EmailSendResult,
  IEmailService,
} from "@/server/services/emailService";

interface SentEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
  sentAt: Date;
}

export class MockEmailService implements IEmailService {
  public sentEmails: SentEmail[] = [];

  async send(
    to: string,
    subject: string,
    text: string,
    html?: string,
  ): Promise<EmailSendResult> {
    this.sentEmails.push({
      to,
      subject,
      text,
      html,
      sentAt: new Date(),
    });
    return { messageId: `mock-${Date.now()}` };
  }
}
