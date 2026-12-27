export interface OtpMessage {
  email: string;
  code: string;
  purpose: 'login_otp' | 'password_reset';
  subject: string;
  body: string;
  sentAt: string;
}

export interface OtpProvider {
  sendOtp(email: string, code: string): Promise<void>;
  sendPasswordReset?(email: string, code: string, expiresMinutes: number): Promise<void>;
}

/**
 * In-memory email OTP & password reset delivery provider for development and tests.
 * Keeps issued verification codes internal without exposing them in API responses.
 */
export class FakeOtpProvider implements OtpProvider {
  private readonly sent: OtpMessage[] = [];

  private normalizeEmail(email: string): string {
    return email.trim().toLowerCase();
  }

  async sendOtp(email: string, code: string): Promise<void> {
    const normalizedEmail = this.normalizeEmail(email);
    this.sent.push({
      email: normalizedEmail,
      code,
      purpose: 'login_otp',
      subject: 'MY STYLE CLOSET — Your Sign-In Verification Code',
      body: `Use one-time verification code ${code} to sign in to MY STYLE CLOSET.`,
      sentAt: new Date().toISOString(),
    });
  }

  async sendPasswordReset(email: string, code: string, expiresMinutes: number): Promise<void> {
    const normalizedEmail = this.normalizeEmail(email);
    this.sent.push({
      email: normalizedEmail,
      code,
      purpose: 'password_reset',
      subject: 'MY STYLE CLOSET — Password Reset Instructions',
      body: `We received a request to reset your MY STYLE CLOSET password. Enter verification code ${code} within ${expiresMinutes} minutes to set a new password.`,
      sentAt: new Date().toISOString(),
    });
  }

  getLatestOtp(email: string): string | null {
    const normalizedEmail = this.normalizeEmail(email);
    for (let i = this.sent.length - 1; i >= 0; i -= 1) {
      if (this.sent[i].email === normalizedEmail && this.sent[i].purpose === 'login_otp') {
        return this.sent[i].code;
      }
    }
    return null;
  }

  getLatestResetCode(email: string): string | null {
    const normalizedEmail = this.normalizeEmail(email);
    for (let i = this.sent.length - 1; i >= 0; i -= 1) {
      if (this.sent[i].email === normalizedEmail && this.sent[i].purpose === 'password_reset') {
        return this.sent[i].code;
      }
    }
    return null;
  }

  getAllMessages(): OtpMessage[] {
    return this.sent.map((entry) => ({ ...entry }));
  }
}
