import { Request, Response, NextFunction } from "express";
import { Nominee } from "../models/Nominee";
import { Assignment } from "../models/Assignment";
import { encryptionService } from "../services/encryptionService";
import { emailService } from "../services/emailService";
import { smsService } from "../services/smsService";
import logger from "../utils/logger";
import { paginate, isValidEmail, isValidPhoneNumber } from "../utils/helpers";

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
  };
}

export class NomineeController {
  /**
   * Create a new nominee
   */
  public async create(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const {
        firstName,
        lastName,
        email,
        phoneNumber,
        relationship,
        dateOfBirth,
        address,
        identityVerification,
        notes,
      } = req.body;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      // Validate required fields
      if (!firstName || !lastName || !email || !relationship) {
        res.status(400).json({
          success: false,
          message:
            "First name, last name, email, and relationship are required",
        });
        return;
      }

      // Validate email format
      if (!isValidEmail(email)) {
        res.status(400).json({
          success: false,
          message: "Invalid email format",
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

      // Check if nominee already exists for this user
      const existingNominee = await Nominee.findByEmail(userId, email);
      if (existingNominee) {
        res.status(409).json({
          success: false,
          message: "Nominee with this email already exists",
        });
        return;
      }

      // Encrypt sensitive data
      const encryptedPhone = phoneNumber
        ? encryptionService.encrypt(phoneNumber)
        : null;
      const encryptedAddress = address
        ? encryptionService.encrypt(JSON.stringify(address))
        : null;
      const encryptedIdentityVerification = identityVerification
        ? encryptionService.encrypt(JSON.stringify(identityVerification))
        : null;

      const nomineeData = {
        userId,
        firstName,
        lastName,
        email,
        phoneNumber: encryptedPhone,
        relationship,
        dateOfBirth,
        address: encryptedAddress,
        identityVerification: encryptedIdentityVerification,
        notes,
        status: "pending" as const,
        isVerified: false,
      };

      const nominee = await Nominee.create(nomineeData);

      // Send invitation email to nominee
      try {
        await emailService.sendNomineeInvitation(
          email,
          firstName,
          `${req.user?.email}` // User who nominated them
        );
      } catch (emailError) {
        logger.warn("Failed to send nominee invitation email:", emailError);
      }

      logger.info(`Nominee created: ${nominee.id} by user: ${userId}`);

      res.status(201).json({
        success: true,
        message: "Nominee created successfully",
        data: {
          id: nominee.id,
          firstName: nominee.firstName,
          lastName: nominee.lastName,
          email: nominee.email,
          relationship: nominee.relationship,
          status: nominee.status,
          isVerified: nominee.isVerified,
          createdAt: nominee.createdAt,
        },
      });
    } catch (error) {
      logger.error("Nominee creation error:", error);
      next(error);
    }
  }

  /**
   * Get all nominees for the authenticated user
   */
  public async getUserNominees(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const {
        page = 1,
        limit = 10,
        status,
        relationship,
        sortBy = "createdAt",
        sortOrder = "desc",
      } = req.query;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      const filters: any = {};
      if (status) filters.status = status;
      if (relationship) filters.relationship = relationship;

      const { offset, paginationInfo } = paginate(Number(page), Number(limit));

      const nominees = await Nominee.findByUser(userId, filters, {
        offset,
        limit: Number(limit),
        sortBy: String(sortBy),
        sortOrder: String(sortOrder) as "asc" | "desc",
      });

      const total = await Nominee.countByUser(userId, filters);

      res.status(200).json({
        success: true,
        data: nominees.map((nominee) => ({
          id: nominee.id,
          firstName: nominee.firstName,
          lastName: nominee.lastName,
          email: nominee.email,
          relationship: nominee.relationship,
          status: nominee.status,
          isVerified: nominee.isVerified,
          createdAt: nominee.createdAt,
          updatedAt: nominee.updatedAt,
        })),
        pagination: {
          ...paginationInfo,
          total,
          totalPages: Math.ceil(total / Number(limit)),
        },
      });
    } catch (error) {
      logger.error("Get user nominees error:", error);
      next(error);
    }
  }

  /**
   * Get nominee by ID
   */
  public async getById(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const { id } = req.params;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      const nominee = await Nominee.findById(id);

      if (!nominee) {
        res.status(404).json({
          success: false,
          message: "Nominee not found",
        });
        return;
      }

      // Check ownership
      if (nominee.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
        });
        return;
      }

      // Decrypt sensitive data for owner
      const phoneNumber = nominee.phoneNumber
        ? encryptionService.decrypt(nominee.phoneNumber)
        : null;
      const address = nominee.address
        ? JSON.parse(encryptionService.decrypt(nominee.address))
        : null;
      const identityVerification = nominee.identityVerification
        ? JSON.parse(encryptionService.decrypt(nominee.identityVerification))
        : null;

      res.status(200).json({
        success: true,
        data: {
          id: nominee.id,
          firstName: nominee.firstName,
          lastName: nominee.lastName,
          email: nominee.email,
          phoneNumber,
          relationship: nominee.relationship,
          dateOfBirth: nominee.dateOfBirth,
          address,
          identityVerification,
          notes: nominee.notes,
          status: nominee.status,
          isVerified: nominee.isVerified,
          verifiedAt: nominee.verifiedAt,
          createdAt: nominee.createdAt,
          updatedAt: nominee.updatedAt,
        },
      });
    } catch (error) {
      logger.error("Get nominee by ID error:", error);
      next(error);
    }
  }

  /**
   * Update nominee
   */
  public async update(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const { id } = req.params;
      const {
        firstName,
        lastName,
        phoneNumber,
        relationship,
        dateOfBirth,
        address,
        identityVerification,
        notes,
        status,
      } = req.body;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      const nominee = await Nominee.findById(id);

      if (!nominee) {
        res.status(404).json({
          success: false,
          message: "Nominee not found",
        });
        return;
      }

      // Check ownership
      if (nominee.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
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

      // Prepare update data
      const updateData: any = {};
      if (firstName !== undefined) updateData.firstName = firstName;
      if (lastName !== undefined) updateData.lastName = lastName;
      if (relationship !== undefined) updateData.relationship = relationship;
      if (dateOfBirth !== undefined) updateData.dateOfBirth = dateOfBirth;
      if (notes !== undefined) updateData.notes = notes;
      if (status !== undefined) updateData.status = status;

      // Encrypt sensitive data if provided
      if (phoneNumber !== undefined) {
        updateData.phoneNumber = phoneNumber
          ? encryptionService.encrypt(phoneNumber)
          : null;
      }
      if (address !== undefined) {
        updateData.address = address
          ? encryptionService.encrypt(JSON.stringify(address))
          : null;
      }
      if (identityVerification !== undefined) {
        updateData.identityVerification = identityVerification
          ? encryptionService.encrypt(JSON.stringify(identityVerification))
          : null;
      }

      await Nominee.update(id, updateData);

      logger.info(`Nominee updated: ${id} by user: ${userId}`);

      res.status(200).json({
        success: true,
        message: "Nominee updated successfully",
      });
    } catch (error) {
      logger.error("Nominee update error:", error);
      next(error);
    }
  }

  /**
   * Delete nominee
   */
  public async delete(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const { id } = req.params;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      const nominee = await Nominee.findById(id);

      if (!nominee) {
        res.status(404).json({
          success: false,
          message: "Nominee not found",
        });
        return;
      }

      // Check ownership
      if (nominee.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
        });
        return;
      }

      // Check if nominee has active assignments
      const assignments = await Assignment.findByNominee(id);
      if (assignments.length > 0) {
        res.status(400).json({
          success: false,
          message: "Cannot delete nominee with active assignments",
        });
        return;
      }

      await Nominee.delete(id);

      logger.info(`Nominee deleted: ${id} by user: ${userId}`);

      res.status(200).json({
        success: true,
        message: "Nominee deleted successfully",
      });
    } catch (error) {
      logger.error("Nominee deletion error:", error);
      next(error);
    }
  }

  /**
   * Verify nominee identity
   */
  public async verifyIdentity(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const { id } = req.params;
      const { verificationData } = req.body;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      const nominee = await Nominee.findById(id);

      if (!nominee) {
        res.status(404).json({
          success: false,
          message: "Nominee not found",
        });
        return;
      }

      // Check ownership
      if (nominee.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
        });
        return;
      }

      // Update nominee with verification data
      const encryptedVerificationData = verificationData
        ? encryptionService.encrypt(JSON.stringify(verificationData))
        : null;

      await Nominee.update(id, {
        identityVerification: encryptedVerificationData,
        isVerified: true,
        verifiedAt: new Date(),
        status: "active",
      });

      // Send verification confirmation email
      try {
        await emailService.sendNomineeVerificationConfirmation(
          nominee.email,
          nominee.firstName
        );
      } catch (emailError) {
        logger.warn(
          "Failed to send verification confirmation email:",
          emailError
        );
      }

      logger.info(`Nominee identity verified: ${id} by user: ${userId}`);

      res.status(200).json({
        success: true,
        message: "Nominee identity verified successfully",
      });
    } catch (error) {
      logger.error("Nominee identity verification error:", error);
      next(error);
    }
  }

  /**
   * Resend invitation to nominee
   */
  public async resendInvitation(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const { id } = req.params;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      const nominee = await Nominee.findById(id);

      if (!nominee) {
        res.status(404).json({
          success: false,
          message: "Nominee not found",
        });
        return;
      }

      // Check ownership
      if (nominee.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
        });
        return;
      }

      // Only resend if nominee is still pending
      if (nominee.status !== "pending") {
        res.status(400).json({
          success: false,
          message: "Can only resend invitation to pending nominees",
        });
        return;
      }

      // Send invitation email
      await emailService.sendNomineeInvitation(
        nominee.email,
        nominee.firstName,
        req.user?.email as string
      );

      logger.info(`Nominee invitation resent: ${id} by user: ${userId}`);

      res.status(200).json({
        success: true,
        message: "Invitation sent successfully",
      });
    } catch (error) {
      logger.error("Resend nominee invitation error:", error);
      next(error);
    }
  }

  /**
   * Get nominee statistics for user
   */
  public async getStatistics(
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

      const stats = await Nominee.getStatistics(userId);

      res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (error) {
      logger.error("Get nominee statistics error:", error);
      next(error);
    }
  }

  /**
   * Search nominees
   */
  public async search(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const { query, relationship, status, page = 1, limit = 10 } = req.query;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      if (!query) {
        res.status(400).json({
          success: false,
          message: "Search query is required",
        });
        return;
      }

      const { offset, paginationInfo } = paginate(Number(page), Number(limit));

      const searchOptions = {
        userId,
        query: String(query),
        relationship: relationship ? String(relationship) : undefined,
        status: status ? String(status) : undefined,
        offset,
        limit: Number(limit),
      };

      const nominees = await Nominee.search(searchOptions);
      const total = await Nominee.countSearch(searchOptions);

      res.status(200).json({
        success: true,
        data: nominees.map((nominee) => ({
          id: nominee.id,
          firstName: nominee.firstName,
          lastName: nominee.lastName,
          email: nominee.email,
          relationship: nominee.relationship,
          status: nominee.status,
          isVerified: nominee.isVerified,
          createdAt: nominee.createdAt,
        })),
        pagination: {
          ...paginationInfo,
          total,
          totalPages: Math.ceil(total / Number(limit)),
        },
      });
    } catch (error) {
      logger.error("Nominee search error:", error);
      next(error);
    }
  }
}

export const nomineeController = new NomineeController();
