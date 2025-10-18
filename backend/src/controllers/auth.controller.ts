import { Request, Response, NextFunction } from "express";
import bcrypt from "bcryptjs";
import { User } from "../models/User";
import { generateToken, verifyToken } from "../utils/jwt";
import { encryptionService } from "../services/encryptionService";
import { emailService } from "../services/emailService";
import { smsService } from "../services/smsService";
import redisClient from "../config/redis";
import logger from "../utils/logger";
import { isValidEmail, isValidPhoneNumber } from "../utils/helpers";

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
  };
}

export class AuthController {
  /**
   * Register a new user
   */
  public async register(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const {
        email,
        password,
        firstName,
        lastName,
        phoneNumber,
        dateOfBirth,
        securityQuestions,
      } = req.body;

      // Validate input
      if (!isValidEmail(email)) {
        res.status(400).json({
          success: false,
          message: "Invalid email format",
        });
        return;
      }

      if (!password || password.length < 8) {
        res.status(400).json({
          success: false,
          message: "Password must be at least 8 characters long",
        });
        return;
      }

      if (phoneNumber && !isValidPhoneNumber(phoneNumber)) {
        res.status(400).json({
          success: false,
          message: "Invalid phone number format",
        });
        return;
      }

      // Check if user already exists
      const existingUser = await User.findByEmail(email);
      if (existingUser) {
        res.status(409).json({
          success: false,
          message: "User with this email already exists",
        });
        return;
      }

      // Hash password
      const hashedPassword = await bcrypt.hash(password, 12);

      // Encrypt sensitive data
      const encryptedPhone = phoneNumber
        ? encryptionService.encrypt(phoneNumber)
        : null;
      const encryptedSecurityQuestions = securityQuestions
        ? encryptionService.encrypt(JSON.stringify(securityQuestions))
        : null;

      // Create user
      const userData = {
        email,
        password: hashedPassword,
        firstName,
        lastName,
        phoneNumber: encryptedPhone,
        dateOfBirth,
        securityQuestions: encryptedSecurityQuestions,
        isEmailVerified: false,
        isPhoneVerified: false,
        twoFactorEnabled: false,
        role: "user" as const,
      };

      const user = await User.create(userData);

      // Generate email verification token
      const verificationToken = generateToken(
        {
          userId: user.id,
          type: "email_verification",
        },
        "24h"
      );

      // Store verification token in Redis (24 hours expiry)
      await redisClient.setex(
        `email_verification:${user.id}`,
        24 * 60 * 60,
        verificationToken
      );

      // Send verification email
      await emailService.sendVerificationEmail(
        email,
        verificationToken,
        firstName
      );

      logger.info(`New user registered: ${email}`);

      res.status(201).json({
        success: true,
        message:
          "User registered successfully. Please check your email for verification.",
        data: {
          userId: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
        },
      });
    } catch (error) {
      logger.error("Registration error:", error);
      next(error);
    }
  }

  /**
   * Login user
   */
  public async login(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { email, password, twoFactorCode } = req.body;

      // Validate input
      if (!email || !password) {
        res.status(400).json({
          success: false,
          message: "Email and password are required",
        });
        return;
      }

      // Find user
      const user = await User.findByEmail(email);
      if (!user) {
        res.status(401).json({
          success: false,
          message: "Invalid credentials",
        });
        return;
      }

      // Check password
      const isValidPassword = await bcrypt.compare(password, user.password);
      if (!isValidPassword) {
        res.status(401).json({
          success: false,
          message: "Invalid credentials",
        });
        return;
      }

      // Check if account is active
      if (user.status !== "active") {
        res.status(403).json({
          success: false,
          message: "Account is not active",
        });
        return;
      }

      // Check email verification
      if (!user.isEmailVerified) {
        res.status(403).json({
          success: false,
          message: "Please verify your email before logging in",
        });
        return;
      }

      // Handle two-factor authentication
      if (user.twoFactorEnabled) {
        if (!twoFactorCode) {
          // Generate and send 2FA code
          const code = Math.floor(100000 + Math.random() * 900000).toString();
          await redisClient.setex(`2fa:${user.id}`, 300, code); // 5 minutes expiry

          // Send 2FA code via SMS or email
          const phone = user.phoneNumber
            ? encryptionService.decrypt(user.phoneNumber)
            : null;
          if (phone) {
            await smsService.send2FACode(phone, code);
          } else {
            await emailService.send2FACode(user.email, code);
          }

          res.status(200).json({
            success: true,
            message: "2FA code sent",
            requiresTwoFactor: true,
            userId: user.id,
          });
          return;
        } else {
          // Verify 2FA code
          const storedCode = await redisClient.get(`2fa:${user.id}`);
          if (!storedCode || storedCode !== twoFactorCode) {
            res.status(401).json({
              success: false,
              message: "Invalid 2FA code",
            });
            return;
          }

          // Remove used 2FA code
          await redisClient.del(`2fa:${user.id}`);
        }
      }

      // Generate JWT tokens
      const accessToken = generateToken(
        {
          userId: user.id,
          email: user.email,
          role: user.role,
        },
        "15m"
      );

      const refreshToken = generateToken(
        {
          userId: user.id,
          type: "refresh",
        },
        "7d"
      );

      // Store refresh token in Redis
      await redisClient.setex(
        `refresh_token:${user.id}`,
        7 * 24 * 60 * 60,
        refreshToken
      );

      // Update last login
      await User.update(user.id, { lastLoginAt: new Date() });

      logger.info(`User logged in: ${email}`);

      res.status(200).json({
        success: true,
        message: "Login successful",
        data: {
          user: {
            id: user.id,
            email: user.email,
            firstName: user.firstName,
            lastName: user.lastName,
            role: user.role,
          },
          accessToken,
          refreshToken,
        },
      });
    } catch (error) {
      logger.error("Login error:", error);
      next(error);
    }
  }

  /**
   * Refresh access token
   */
  public async refreshToken(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { refreshToken } = req.body;

      if (!refreshToken) {
        res.status(401).json({
          success: false,
          message: "Refresh token is required",
        });
        return;
      }

      // Verify refresh token
      const decoded = verifyToken(refreshToken);
      if (!decoded || decoded.type !== "refresh") {
        res.status(401).json({
          success: false,
          message: "Invalid refresh token",
        });
        return;
      }

      // Check if refresh token exists in Redis
      const storedToken = await redisClient.get(
        `refresh_token:${decoded.userId}`
      );
      if (!storedToken || storedToken !== refreshToken) {
        res.status(401).json({
          success: false,
          message: "Refresh token not found or expired",
        });
        return;
      }

      // Get user
      const user = await User.findById(decoded.userId);
      if (!user || user.status !== "active") {
        res.status(401).json({
          success: false,
          message: "User not found or inactive",
        });
        return;
      }

      // Generate new access token
      const newAccessToken = generateToken(
        {
          userId: user.id,
          email: user.email,
          role: user.role,
        },
        "15m"
      );

      res.status(200).json({
        success: true,
        message: "Token refreshed successfully",
        data: {
          accessToken: newAccessToken,
        },
      });
    } catch (error) {
      logger.error("Token refresh error:", error);
      next(error);
    }
  }

  /**
   * Logout user
   */
  public async logout(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;

      if (userId) {
        // Remove refresh token from Redis
        await redisClient.del(`refresh_token:${userId}`);

        // Add access token to blacklist
        const token = req.headers.authorization?.replace("Bearer ", "");
        if (token) {
          const decoded = verifyToken(token);
          if (decoded && decoded.exp) {
            const ttl = decoded.exp - Math.floor(Date.now() / 1000);
            if (ttl > 0) {
              await redisClient.setex(`blacklist:${token}`, ttl, "blacklisted");
            }
          }
        }

        logger.info(`User logged out: ${req.user?.email}`);
      }

      res.status(200).json({
        success: true,
        message: "Logout successful",
      });
    } catch (error) {
      logger.error("Logout error:", error);
      next(error);
    }
  }

  /**
   * Verify email
   */
  public async verifyEmail(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { token } = req.params;

      // Verify token
      const decoded = verifyToken(token);
      if (!decoded || decoded.type !== "email_verification") {
        res.status(400).json({
          success: false,
          message: "Invalid or expired verification token",
        });
        return;
      }

      // Check if token exists in Redis
      const storedToken = await redisClient.get(
        `email_verification:${decoded.userId}`
      );
      if (!storedToken || storedToken !== token) {
        res.status(400).json({
          success: false,
          message: "Verification token not found or expired",
        });
        return;
      }

      // Update user
      await User.update(decoded.userId, {
        isEmailVerified: true,
        emailVerifiedAt: new Date(),
      });

      // Remove verification token
      await redisClient.del(`email_verification:${decoded.userId}`);

      logger.info(`Email verified for user: ${decoded.userId}`);

      res.status(200).json({
        success: true,
        message: "Email verified successfully",
      });
    } catch (error) {
      logger.error("Email verification error:", error);
      next(error);
    }
  }

  /**
   * Request password reset
   */
  public async requestPasswordReset(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { email } = req.body;

      if (!isValidEmail(email)) {
        res.status(400).json({
          success: false,
          message: "Invalid email format",
        });
        return;
      }

      const user = await User.findByEmail(email);
      if (user) {
        // Generate reset token
        const resetToken = generateToken(
          {
            userId: user.id,
            type: "password_reset",
          },
          "1h"
        );

        // Store reset token in Redis (1 hour expiry)
        await redisClient.setex(
          `password_reset:${user.id}`,
          60 * 60,
          resetToken
        );

        // Send reset email
        await emailService.sendPasswordResetEmail(
          user.email,
          resetToken,
          user.firstName
        );

        logger.info(`Password reset requested for: ${email}`);
      }

      // Always return success to prevent email enumeration
      res.status(200).json({
        success: true,
        message: "If the email exists, a password reset link has been sent",
      });
    } catch (error) {
      logger.error("Password reset request error:", error);
      next(error);
    }
  }

  /**
   * Reset password
   */
  public async resetPassword(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { token, newPassword } = req.body;

      if (!newPassword || newPassword.length < 8) {
        res.status(400).json({
          success: false,
          message: "Password must be at least 8 characters long",
        });
        return;
      }

      // Verify token
      const decoded = verifyToken(token);
      if (!decoded || decoded.type !== "password_reset") {
        res.status(400).json({
          success: false,
          message: "Invalid or expired reset token",
        });
        return;
      }

      // Check if token exists in Redis
      const storedToken = await redisClient.get(
        `password_reset:${decoded.userId}`
      );
      if (!storedToken || storedToken !== token) {
        res.status(400).json({
          success: false,
          message: "Reset token not found or expired",
        });
        return;
      }

      // Hash new password
      const hashedPassword = await bcrypt.hash(newPassword, 12);

      // Update user password
      await User.update(decoded.userId, {
        password: hashedPassword,
        passwordChangedAt: new Date(),
      });

      // Remove reset token
      await redisClient.del(`password_reset:${decoded.userId}`);

      // Invalidate all refresh tokens for this user
      await redisClient.del(`refresh_token:${decoded.userId}`);

      logger.info(`Password reset completed for user: ${decoded.userId}`);

      res.status(200).json({
        success: true,
        message: "Password reset successfully",
      });
    } catch (error) {
      logger.error("Password reset error:", error);
      next(error);
    }
  }

  /**
   * Get current user profile
   */
  public async getProfile(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      const user = await User.findById(userId);
      if (!user) {
        res.status(404).json({
          success: false,
          message: "User not found",
        });
        return;
      }

      // Decrypt sensitive data for display
      const phoneNumber = user.phoneNumber
        ? encryptionService.decrypt(user.phoneNumber)
        : null;

      res.status(200).json({
        success: true,
        data: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          phoneNumber,
          dateOfBirth: user.dateOfBirth,
          isEmailVerified: user.isEmailVerified,
          isPhoneVerified: user.isPhoneVerified,
          twoFactorEnabled: user.twoFactorEnabled,
          role: user.role,
          status: user.status,
          createdAt: user.createdAt,
          lastLoginAt: user.lastLoginAt,
        },
      });
    } catch (error) {
      logger.error("Get profile error:", error);
      next(error);
    }
  }

  /**
   * Update user profile
   */
  public async updateProfile(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const { firstName, lastName, phoneNumber } = req.body;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      // Validate phone number if provided
      if (phoneNumber && !isValidPhoneNumber(phoneNumber)) {
        res.status(400).json({
          success: false,
          message: "Invalid phone number format",
        });
        return;
      }

      // Encrypt phone number if provided
      const encryptedPhone = phoneNumber
        ? encryptionService.encrypt(phoneNumber)
        : undefined;

      const updateData: any = {};
      if (firstName !== undefined) updateData.firstName = firstName;
      if (lastName !== undefined) updateData.lastName = lastName;
      if (phoneNumber !== undefined) {
        updateData.phoneNumber = encryptedPhone;
        updateData.isPhoneVerified = false; // Reset verification if phone changes
      }

      await User.update(userId, updateData);

      logger.info(`Profile updated for user: ${userId}`);

      res.status(200).json({
        success: true,
        message: "Profile updated successfully",
      });
    } catch (error) {
      logger.error("Update profile error:", error);
      next(error);
    }
  }
}

export const authController = new AuthController();
