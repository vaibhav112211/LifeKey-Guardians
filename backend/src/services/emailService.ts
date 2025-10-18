import nodemailer from "nodemailer";
import config from "../config/env";
import logger from "../utils/logger";

export interface EmailOptions {
  to: string | string[];
  subject: string;
  text?: string;
  html?: string;
  from?: string;
  cc?: string | string[];
  bcc?: string | string[];
  attachments?: {
    filename: string;
    path?: string;
    content?: Buffer | string;
    contentType?: string;
  }[];
}

export interface EmailTemplate {
  subject: string;
  html: string;
  text: string;
}

class EmailService {
  private transporter: nodemailer.Transporter;

  constructor() {
    this.transporter = nodemailer.createTransporter({
      service: config.EMAIL_SERVICE,
      host: config.EMAIL_HOST,
      port: config.EMAIL_PORT,
      secure: config.EMAIL_PORT === 465, // true for 465, false for other ports
      auth: {
        user: config.EMAIL_USER,
        pass: config.EMAIL_PASSWORD,
      },
      tls: {
        rejectUnauthorized: false,
      },
    });

    this.verifyConnection();
  }

  private async verifyConnection(): Promise<void> {
    try {
      await this.transporter.verify();
      logger.info("Email service connection verified successfully");
    } catch (error) {
      logger.error("Email service connection failed:", error);
    }
  }

  /**
   * Send a single email
   */
  async sendEmail(options: EmailOptions): Promise<boolean> {
    try {
      const mailOptions = {
        from: options.from || config.EMAIL_FROM,
        to: Array.isArray(options.to) ? options.to.join(", ") : options.to,
        cc: options.cc
          ? Array.isArray(options.cc)
            ? options.cc.join(", ")
            : options.cc
          : undefined,
        bcc: options.bcc
          ? Array.isArray(options.bcc)
            ? options.bcc.join(", ")
            : options.bcc
          : undefined,
        subject: options.subject,
        text: options.text,
        html: options.html,
        attachments: options.attachments,
      };

      const info = await this.transporter.sendMail(mailOptions);
      logger.info("Email sent successfully:", {
        messageId: info.messageId,
        to: options.to,
      });
      return true;
    } catch (error) {
      logger.error("Failed to send email:", error);
      return false;
    }
  }

  /**
   * Send welcome email to new users
   */
  async sendWelcomeEmail(
    to: string,
    userName: string,
    verificationLink?: string
  ): Promise<boolean> {
    const template = this.getWelcomeEmailTemplate(userName, verificationLink);
    return await this.sendEmail({
      to,
      subject: template.subject,
      html: template.html,
      text: template.text,
    });
  }

  /**
   * Send email verification
   */
  async sendVerificationEmail(
    to: string,
    userName: string,
    verificationLink: string
  ): Promise<boolean> {
    const template = this.getVerificationEmailTemplate(
      userName,
      verificationLink
    );
    return await this.sendEmail({
      to,
      subject: template.subject,
      html: template.html,
      text: template.text,
    });
  }

  /**
   * Send password reset email
   */
  async sendPasswordResetEmail(
    to: string,
    userName: string,
    resetLink: string
  ): Promise<boolean> {
    const template = this.getPasswordResetEmailTemplate(userName, resetLink);
    return await this.sendEmail({
      to,
      subject: template.subject,
      html: template.html,
      text: template.text,
    });
  }

  /**
   * Send nominee verification email
   */
  async sendNomineeVerificationEmail(
    to: string,
    nomineeName: string,
    ownerName: string,
    verificationLink: string
  ): Promise<boolean> {
    const template = this.getNomineeVerificationEmailTemplate(
      nomineeName,
      ownerName,
      verificationLink
    );
    return await this.sendEmail({
      to,
      subject: template.subject,
      html: template.html,
      text: template.text,
    });
  }

  /**
   * Send release notification to nominees
   */
  async sendReleaseNotificationEmail(
    to: string,
    nomineeName: string,
    ownerName: string,
    assets: Array<{ title: string; type: string }>,
    accessLink: string
  ): Promise<boolean> {
    const template = this.getReleaseNotificationEmailTemplate(
      nomineeName,
      ownerName,
      assets,
      accessLink
    );
    return await this.sendEmail({
      to,
      subject: template.subject,
      html: template.html,
      text: template.text,
    });
  }

  /**
   * Send emergency contact notification
   */
  async sendEmergencyContactNotification(
    to: string,
    contactName: string,
    ownerName: string,
    verificationLink: string
  ): Promise<boolean> {
    const template = this.getEmergencyContactNotificationTemplate(
      contactName,
      ownerName,
      verificationLink
    );
    return await this.sendEmail({
      to,
      subject: template.subject,
      html: template.html,
      text: template.text,
    });
  }

  /**
   * Send inactivity warning email
   */
  async sendInactivityWarningEmail(
    to: string,
    userName: string,
    loginLink: string
  ): Promise<boolean> {
    const template = this.getInactivityWarningEmailTemplate(
      userName,
      loginLink
    );
    return await this.sendEmail({
      to,
      subject: template.subject,
      html: template.html,
      text: template.text,
    });
  }

  // Email Templates
  private getWelcomeEmailTemplate(
    userName: string,
    verificationLink?: string
  ): EmailTemplate {
    const subject = "Welcome to LifeKey - Your Digital Legacy is Safe";

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2c3e50;">Welcome to LifeKey, ${userName}!</h2>
        <p>Thank you for trusting LifeKey with your digital legacy. Your journey to secure your digital assets begins now.</p>
        
        ${
          verificationLink
            ? `
        <div style="background-color: #f8f9fa; padding: 20px; border-radius: 5px; margin: 20px 0;">
          <p><strong>Please verify your email address to get started:</strong></p>
          <a href="${verificationLink}" style="background-color: #007bff; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">Verify Email</a>
        </div>
        `
            : ""
        }
        
        <h3>Next Steps:</h3>
        <ul>
          <li>Add your digital assets and accounts</li>
          <li>Set up trusted nominees</li>
          <li>Configure your release preferences</li>
          <li>Enable two-factor authentication for extra security</li>
        </ul>
        
        <p>If you have any questions, please don't hesitate to contact our support team.</p>
        <p>Best regards,<br>The LifeKey Team</p>
      </div>
    `;

    const text = `Welcome to LifeKey, ${userName}! Thank you for trusting us with your digital legacy. ${
      verificationLink ? `Please verify your email: ${verificationLink}` : ""
    }`;

    return { subject, html, text };
  }

  private getVerificationEmailTemplate(
    userName: string,
    verificationLink: string
  ): EmailTemplate {
    const subject = "Verify Your LifeKey Account";

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2c3e50;">Email Verification Required</h2>
        <p>Hello ${userName},</p>
        <p>Please verify your email address to complete your LifeKey account setup.</p>
        
        <div style="text-align: center; margin: 30px 0;">
          <a href="${verificationLink}" style="background-color: #28a745; color: white; padding: 15px 30px; text-decoration: none; border-radius: 5px; font-weight: bold;">Verify Email Address</a>
        </div>
        
        <p><strong>This link will expire in 24 hours.</strong></p>
        <p>If you didn't create a LifeKey account, please ignore this email.</p>
      </div>
    `;

    const text = `Hello ${userName}, Please verify your email address: ${verificationLink}`;

    return { subject, html, text };
  }

  private getPasswordResetEmailTemplate(
    userName: string,
    resetLink: string
  ): EmailTemplate {
    const subject = "Reset Your LifeKey Password";

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2c3e50;">Password Reset Request</h2>
        <p>Hello ${userName},</p>
        <p>We received a request to reset your LifeKey password.</p>
        
        <div style="text-align: center; margin: 30px 0;">
          <a href="${resetLink}" style="background-color: #dc3545; color: white; padding: 15px 30px; text-decoration: none; border-radius: 5px; font-weight: bold;">Reset Password</a>
        </div>
        
        <p><strong>This link will expire in 1 hour.</strong></p>
        <p>If you didn't request this password reset, please ignore this email and ensure your account is secure.</p>
      </div>
    `;

    const text = `Hello ${userName}, Reset your password: ${resetLink}`;

    return { subject, html, text };
  }

  private getNomineeVerificationEmailTemplate(
    nomineeName: string,
    ownerName: string,
    verificationLink: string
  ): EmailTemplate {
    const subject = `You've been named as a digital heir by ${ownerName}`;

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2c3e50;">You're a Trusted Nominee</h2>
        <p>Hello ${nomineeName},</p>
        <p><strong>${ownerName}</strong> has designated you as a trusted nominee in their LifeKey digital will.</p>
        
        <p>This means you may receive access to certain digital assets and accounts if specific conditions are met.</p>
        
        <div style="text-align: center; margin: 30px 0;">
          <a href="${verificationLink}" style="background-color: #007bff; color: white; padding: 15px 30px; text-decoration: none; border-radius: 5px; font-weight: bold;">Confirm Your Role</a>
        </div>
        
        <p><strong>What does this mean?</strong></p>
        <ul>
          <li>You are trusted to handle digital assets responsibly</li>
          <li>You will only receive access under predetermined conditions</li>
          <li>Your contact information will be used for verification purposes</li>
        </ul>
        
        <p>By confirming, you acknowledge your role as a nominee.</p>
      </div>
    `;

    const text = `Hello ${nomineeName}, ${ownerName} has named you as a digital heir. Confirm your role: ${verificationLink}`;

    return { subject, html, text };
  }

  private getReleaseNotificationEmailTemplate(
    nomineeName: string,
    ownerName: string,
    assets: Array<{ title: string; type: string }>,
    accessLink: string
  ): EmailTemplate {
    const subject = `Access Granted to ${ownerName}'s Digital Assets`;

    const assetList = assets
      .map((asset) => `<li>${asset.title} (${asset.type})</li>`)
      .join("");

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #2c3e50;">Digital Assets Access Granted</h2>
        <p>Hello ${nomineeName},</p>
        <p>You now have access to the following digital assets from <strong>${ownerName}</strong>:</p>
        
        <ul style="background-color: #f8f9fa; padding: 20px; border-radius: 5px;">
          ${assetList}
        </ul>
        
        <div style="text-align: center; margin: 30px 0;">
          <a href="${accessLink}" style="background-color: #28a745; color: white; padding: 15px 30px; text-decoration: none; border-radius: 5px; font-weight: bold;">Access Your Inheritance</a>
        </div>
        
        <div style="background-color: #fff3cd; padding: 15px; border-radius: 5px; border-left: 4px solid #ffc107;">
          <p><strong>Important:</strong></p>
          <ul>
            <li>Please handle these assets with care and respect</li>
            <li>Follow any specific instructions provided</li>
            <li>Contact support if you need assistance</li>
          </ul>
        </div>
      </div>
    `;

    const text = `Hello ${nomineeName}, You now have access to digital assets from ${ownerName}. Access them here: ${accessLink}`;

    return { subject, html, text };
  }

  private getEmergencyContactNotificationTemplate(
    contactName: string,
    ownerName: string,
    verificationLink: string
  ): EmailTemplate {
    const subject = `Urgent: Verification Required for ${ownerName}'s Account`;

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #dc3545;">Emergency Contact Verification</h2>
        <p>Hello ${contactName},</p>
        <p>We're reaching out because <strong>${ownerName}</strong> has listed you as their emergency contact for their LifeKey account.</p>
        
        <div style="background-color: #f8d7da; padding: 20px; border-radius: 5px; border-left: 4px solid #dc3545;">
          <p><strong>Action Required:</strong> We need to verify ${ownerName}'s current status due to account inactivity.</p>
        </div>
        
        <div style="text-align: center; margin: 30px 0;">
          <a href="${verificationLink}" style="background-color: #dc3545; color: white; padding: 15px 30px; text-decoration: none; border-radius: 5px; font-weight: bold;">Respond to Verification</a>
        </div>
        
        <p><strong>Please respond within 7 days.</strong> Your response will help us determine the appropriate next steps.</p>
        
        <p>If you're unsure about this request, please contact our support team immediately.</p>
      </div>
    `;

    const text = `Hello ${contactName}, Emergency verification required for ${ownerName}'s LifeKey account. Please respond: ${verificationLink}`;

    return { subject, html, text };
  }

  private getInactivityWarningEmailTemplate(
    userName: string,
    loginLink: string
  ): EmailTemplate {
    const subject = "LifeKey Account Inactivity Notice";

    const html = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
        <h2 style="color: #ffc107;">Account Inactivity Notice</h2>
        <p>Hello ${userName},</p>
        <p>We've noticed that you haven't logged into your LifeKey account recently.</p>
        
        <div style="background-color: #fff3cd; padding: 20px; border-radius: 5px; border-left: 4px solid #ffc107;">
          <p><strong>To keep your account active, please log in within the next 7 days.</strong></p>
        </div>
        
        <div style="text-align: center; margin: 30px 0;">
          <a href="${loginLink}" style="background-color: #007bff; color: white; padding: 15px 30px; text-decoration: none; border-radius: 5px; font-weight: bold;">Log In Now</a>
        </div>
        
        <p>Regular activity helps us ensure your digital assets remain secure and accessible when needed.</p>
        
        <p>If you have any concerns or questions, please contact our support team.</p>
      </div>
    `;

    const text = `Hello ${userName}, Please log in to keep your LifeKey account active: ${loginLink}`;

    return { subject, html, text };
  }
}

export default new EmailService();
