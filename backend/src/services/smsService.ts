import twilio from "twilio";
import config from "../config/env";
import logger from "../utils/logger";

export interface SMSOptions {
  to: string;
  message: string;
  from?: string;
}

class SMSService {
  private client: twilio.Twilio;
  private fromNumber: string;

  constructor() {
    this.client = twilio(config.TWILIO_ACCOUNT_SID, config.TWILIO_AUTH_TOKEN);
    this.fromNumber = config.TWILIO_PHONE_NUMBER;
  }

  /**
   * Send a single SMS
   */
  async sendSMS(options: SMSOptions): Promise<boolean> {
    try {
      const message = await this.client.messages.create({
        body: options.message,
        from: options.from || this.fromNumber,
        to: options.to,
      });

      logger.info("SMS sent successfully:", {
        messageId: message.sid,
        to: options.to,
        status: message.status,
      });

      return true;
    } catch (error) {
      logger.error("Failed to send SMS:", error);
      return false;
    }
  }

  /**
   * Send verification code SMS
   */
  async sendVerificationCode(
    to: string,
    code: string,
    userName: string
  ): Promise<boolean> {
    const message = `Hello ${userName}, your LifeKey verification code is: ${code}. This code expires in 10 minutes.`;
    return await this.sendSMS({ to, message });
  }

  /**
   * Send nominee verification SMS
   */
  async sendNomineeVerificationSMS(
    to: string,
    nomineeName: string,
    ownerName: string,
    verificationLink: string
  ): Promise<boolean> {
    const message = `Hello ${nomineeName}, ${ownerName} has named you as a digital heir in LifeKey. Please confirm your role: ${verificationLink}`;
    return await this.sendSMS({ to, message });
  }

  /**
   * Send emergency contact notification SMS
   */
  async sendEmergencyContactSMS(
    to: string,
    contactName: string,
    ownerName: string,
    verificationLink: string
  ): Promise<boolean> {
    const message = `URGENT: ${contactName}, we need verification for ${ownerName}'s LifeKey account due to inactivity. Please respond: ${verificationLink}`;
    return await this.sendSMS({ to, message });
  }

  /**
   * Send release notification SMS
   */
  async sendReleaseNotificationSMS(
    to: string,
    nomineeName: string,
    ownerName: string,
    accessLink: string
  ): Promise<boolean> {
    const message = `${nomineeName}, you now have access to ${ownerName}'s digital assets via LifeKey. Access them here: ${accessLink}`;
    return await this.sendSMS({ to, message });
  }

  /**
   * Send account security alert SMS
   */
  async sendSecurityAlertSMS(
    to: string,
    userName: string,
    action: string
  ): Promise<boolean> {
    const message = `LifeKey Security Alert: ${userName}, ${action} was performed on your account. If this wasn't you, please secure your account immediately.`;
    return await this.sendSMS({ to, message });
  }

  /**
   * Send inactivity warning SMS
   */
  async sendInactivityWarningSMS(
    to: string,
    userName: string,
    loginLink: string
  ): Promise<boolean> {
    const message = `${userName}, your LifeKey account has been inactive. Please log in to keep it active: ${loginLink}`;
    return await this.sendSMS({ to, message });
  }

  /**
   * Validate phone number format
   */
  isValidPhoneNumber(phoneNumber: string): boolean {
    // Basic phone number validation (E.164 format)
    const phoneRegex = /^\+[1-9]\d{1,14}$/;
    return phoneRegex.test(phoneNumber);
  }

  /**
   * Format phone number to E.164 format
   */
  formatPhoneNumber(phoneNumber: string, countryCode: string = "+1"): string {
    // Remove all non-digit characters
    const cleaned = phoneNumber.replace(/\D/g, "");

    // Add country code if not present
    if (!phoneNumber.startsWith("+")) {
      return `${countryCode}${cleaned}`;
    }

    return phoneNumber;
  }

  /**
   * Send bulk SMS (for multiple recipients)
   */
  async sendBulkSMS(
    recipients: string[],
    message: string
  ): Promise<{ successful: number; failed: number; details: any[] }> {
    const results = {
      successful: 0,
      failed: 0,
      details: [] as any[],
    };

    for (const recipient of recipients) {
      try {
        const success = await this.sendSMS({ to: recipient, message });
        if (success) {
          results.successful++;
          results.details.push({ recipient, status: "success" });
        } else {
          results.failed++;
          results.details.push({
            recipient,
            status: "failed",
            error: "Unknown error",
          });
        }
      } catch (error) {
        results.failed++;
        results.details.push({ recipient, status: "failed", error: error });
      }
    }

    return results;
  }

  /**
   * Get message status
   */
  async getMessageStatus(messageSid: string): Promise<any> {
    try {
      const message = await this.client.messages(messageSid).fetch();
      return {
        sid: message.sid,
        status: message.status,
        dateCreated: message.dateCreated,
        dateSent: message.dateSent,
        errorCode: message.errorCode,
        errorMessage: message.errorMessage,
      };
    } catch (error) {
      logger.error("Failed to get message status:", error);
      return null;
    }
  }
}

export default new SMSService();
