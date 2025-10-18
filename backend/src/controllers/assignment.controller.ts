import { Request, Response, NextFunction } from "express";
import { Assignment } from "../models/Assignment";
import { Asset } from "../models/Asset";
import { Nominee } from "../models/Nominee";
import { encryptionService } from "../services/encryptionService";
import { emailService } from "../services/emailService";
import logger from "../utils/logger";
import { paginate } from "../utils/helpers";

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
  };
}

export class AssignmentController {
  /**
   * Create a new assignment
   */
  public async create(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const {
        assetId,
        nomineeId,
        percentage,
        conditions,
        instructions,
        releaseDate,
        priority,
      } = req.body;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      // Validate required fields
      if (!assetId || !nomineeId || !percentage) {
        res.status(400).json({
          success: false,
          message: "Asset ID, nominee ID, and percentage are required",
        });
        return;
      }

      // Validate percentage
      if (percentage <= 0 || percentage > 100) {
        res.status(400).json({
          success: false,
          message: "Percentage must be between 1 and 100",
        });
        return;
      }

      // Verify asset ownership
      const asset = await Asset.findById(assetId);
      if (!asset || asset.userId !== userId) {
        res.status(404).json({
          success: false,
          message: "Asset not found or access denied",
        });
        return;
      }

      // Verify nominee ownership
      const nominee = await Nominee.findById(nomineeId);
      if (!nominee || nominee.userId !== userId) {
        res.status(404).json({
          success: false,
          message: "Nominee not found or access denied",
        });
        return;
      }

      // Check if assignment already exists for this asset-nominee pair
      const existingAssignment = await Assignment.findByAssetAndNominee(
        assetId,
        nomineeId
      );
      if (existingAssignment) {
        res.status(409).json({
          success: false,
          message: "Assignment already exists for this asset-nominee pair",
        });
        return;
      }

      // Check if total assignments for this asset don't exceed 100%
      const existingAssignments = await Assignment.findByAsset(assetId);
      const totalPercentage = existingAssignments.reduce(
        (sum, assignment) => sum + assignment.percentage,
        0
      );

      if (totalPercentage + percentage > 100) {
        res.status(400).json({
          success: false,
          message: `Total assignment percentage cannot exceed 100%. Current: ${totalPercentage}%, Attempting to add: ${percentage}%`,
        });
        return;
      }

      // Encrypt sensitive data
      const encryptedConditions = conditions
        ? encryptionService.encrypt(JSON.stringify(conditions))
        : null;
      const encryptedInstructions = instructions
        ? encryptionService.encrypt(instructions)
        : null;

      const assignmentData = {
        userId,
        assetId,
        nomineeId,
        percentage,
        conditions: encryptedConditions,
        instructions: encryptedInstructions,
        releaseDate,
        priority: priority || "medium",
        status: "active" as const,
      };

      const assignment = await Assignment.create(assignmentData);

      // Send notification to nominee about new assignment
      try {
        await emailService.sendAssignmentNotification(
          nominee.email,
          nominee.firstName,
          asset.title,
          percentage
        );
      } catch (emailError) {
        logger.warn(
          "Failed to send assignment notification email:",
          emailError
        );
      }

      logger.info(`Assignment created: ${assignment.id} by user: ${userId}`);

      res.status(201).json({
        success: true,
        message: "Assignment created successfully",
        data: {
          id: assignment.id,
          assetId: assignment.assetId,
          nomineeId: assignment.nomineeId,
          percentage: assignment.percentage,
          releaseDate: assignment.releaseDate,
          priority: assignment.priority,
          status: assignment.status,
          createdAt: assignment.createdAt,
        },
      });
    } catch (error) {
      logger.error("Assignment creation error:", error);
      next(error);
    }
  }

  /**
   * Get all assignments for the authenticated user
   */
  public async getUserAssignments(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const {
        page = 1,
        limit = 10,
        assetId,
        nomineeId,
        status,
        priority,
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
      if (assetId) filters.assetId = assetId;
      if (nomineeId) filters.nomineeId = nomineeId;
      if (status) filters.status = status;
      if (priority) filters.priority = priority;

      const { offset, paginationInfo } = paginate(Number(page), Number(limit));

      const assignments = await Assignment.findByUser(userId, filters, {
        offset,
        limit: Number(limit),
        sortBy: String(sortBy),
        sortOrder: String(sortOrder) as "asc" | "desc",
      });

      const total = await Assignment.countByUser(userId, filters);

      // Fetch related asset and nominee data
      const enrichedAssignments = await Promise.all(
        assignments.map(async (assignment) => {
          const asset = await Asset.findById(assignment.assetId);
          const nominee = await Nominee.findById(assignment.nomineeId);

          return {
            id: assignment.id,
            percentage: assignment.percentage,
            releaseDate: assignment.releaseDate,
            priority: assignment.priority,
            status: assignment.status,
            createdAt: assignment.createdAt,
            updatedAt: assignment.updatedAt,
            asset: asset
              ? {
                  id: asset.id,
                  title: asset.title,
                  type: asset.type,
                  value: asset.value,
                  currency: asset.currency,
                }
              : null,
            nominee: nominee
              ? {
                  id: nominee.id,
                  firstName: nominee.firstName,
                  lastName: nominee.lastName,
                  email: nominee.email,
                  relationship: nominee.relationship,
                }
              : null,
          };
        })
      );

      res.status(200).json({
        success: true,
        data: enrichedAssignments,
        pagination: {
          ...paginationInfo,
          total,
          totalPages: Math.ceil(total / Number(limit)),
        },
      });
    } catch (error) {
      logger.error("Get user assignments error:", error);
      next(error);
    }
  }

  /**
   * Get assignment by ID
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

      const assignment = await Assignment.findById(id);

      if (!assignment) {
        res.status(404).json({
          success: false,
          message: "Assignment not found",
        });
        return;
      }

      // Check ownership
      if (assignment.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
        });
        return;
      }

      // Fetch related data
      const asset = await Asset.findById(assignment.assetId);
      const nominee = await Nominee.findById(assignment.nomineeId);

      // Decrypt sensitive data for owner
      const conditions = assignment.conditions
        ? JSON.parse(encryptionService.decrypt(assignment.conditions))
        : null;
      const instructions = assignment.instructions
        ? encryptionService.decrypt(assignment.instructions)
        : null;

      res.status(200).json({
        success: true,
        data: {
          id: assignment.id,
          percentage: assignment.percentage,
          conditions,
          instructions,
          releaseDate: assignment.releaseDate,
          priority: assignment.priority,
          status: assignment.status,
          createdAt: assignment.createdAt,
          updatedAt: assignment.updatedAt,
          asset: asset
            ? {
                id: asset.id,
                title: asset.title,
                type: asset.type,
                value: asset.value,
                currency: asset.currency,
                description: asset.description,
              }
            : null,
          nominee: nominee
            ? {
                id: nominee.id,
                firstName: nominee.firstName,
                lastName: nominee.lastName,
                email: nominee.email,
                relationship: nominee.relationship,
                status: nominee.status,
                isVerified: nominee.isVerified,
              }
            : null,
        },
      });
    } catch (error) {
      logger.error("Get assignment by ID error:", error);
      next(error);
    }
  }

  /**
   * Update assignment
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
        percentage,
        conditions,
        instructions,
        releaseDate,
        priority,
        status,
      } = req.body;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      const assignment = await Assignment.findById(id);

      if (!assignment) {
        res.status(404).json({
          success: false,
          message: "Assignment not found",
        });
        return;
      }

      // Check ownership
      if (assignment.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
        });
        return;
      }

      // Validate percentage if provided
      if (percentage !== undefined) {
        if (percentage <= 0 || percentage > 100) {
          res.status(400).json({
            success: false,
            message: "Percentage must be between 1 and 100",
          });
          return;
        }

        // Check if total assignments for this asset don't exceed 100%
        const existingAssignments = await Assignment.findByAsset(
          assignment.assetId
        );
        const totalPercentage = existingAssignments
          .filter((a) => a.id !== id)
          .reduce((sum, a) => sum + a.percentage, 0);

        if (totalPercentage + percentage > 100) {
          res.status(400).json({
            success: false,
            message: `Total assignment percentage cannot exceed 100%. Current (excluding this): ${totalPercentage}%, Attempting to set: ${percentage}%`,
          });
          return;
        }
      }

      // Prepare update data
      const updateData: any = {};
      if (percentage !== undefined) updateData.percentage = percentage;
      if (releaseDate !== undefined) updateData.releaseDate = releaseDate;
      if (priority !== undefined) updateData.priority = priority;
      if (status !== undefined) updateData.status = status;

      // Encrypt sensitive data if provided
      if (conditions !== undefined) {
        updateData.conditions = conditions
          ? encryptionService.encrypt(JSON.stringify(conditions))
          : null;
      }
      if (instructions !== undefined) {
        updateData.instructions = instructions
          ? encryptionService.encrypt(instructions)
          : null;
      }

      await Assignment.update(id, updateData);

      logger.info(`Assignment updated: ${id} by user: ${userId}`);

      res.status(200).json({
        success: true,
        message: "Assignment updated successfully",
      });
    } catch (error) {
      logger.error("Assignment update error:", error);
      next(error);
    }
  }

  /**
   * Delete assignment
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

      const assignment = await Assignment.findById(id);

      if (!assignment) {
        res.status(404).json({
          success: false,
          message: "Assignment not found",
        });
        return;
      }

      // Check ownership
      if (assignment.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
        });
        return;
      }

      await Assignment.delete(id);

      logger.info(`Assignment deleted: ${id} by user: ${userId}`);

      res.status(200).json({
        success: true,
        message: "Assignment deleted successfully",
      });
    } catch (error) {
      logger.error("Assignment deletion error:", error);
      next(error);
    }
  }

  /**
   * Get assignments by asset
   */
  public async getByAsset(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const { assetId } = req.params;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      // Verify asset ownership
      const asset = await Asset.findById(assetId);
      if (!asset || asset.userId !== userId) {
        res.status(404).json({
          success: false,
          message: "Asset not found or access denied",
        });
        return;
      }

      const assignments = await Assignment.findByAsset(assetId);

      // Fetch nominee data for each assignment
      const enrichedAssignments = await Promise.all(
        assignments.map(async (assignment) => {
          const nominee = await Nominee.findById(assignment.nomineeId);

          return {
            id: assignment.id,
            percentage: assignment.percentage,
            releaseDate: assignment.releaseDate,
            priority: assignment.priority,
            status: assignment.status,
            createdAt: assignment.createdAt,
            nominee: nominee
              ? {
                  id: nominee.id,
                  firstName: nominee.firstName,
                  lastName: nominee.lastName,
                  email: nominee.email,
                  relationship: nominee.relationship,
                  status: nominee.status,
                  isVerified: nominee.isVerified,
                }
              : null,
          };
        })
      );

      // Calculate total percentage assigned
      const totalPercentage = assignments.reduce(
        (sum, assignment) => sum + assignment.percentage,
        0
      );

      res.status(200).json({
        success: true,
        data: {
          assignments: enrichedAssignments,
          totalPercentage,
          remainingPercentage: 100 - totalPercentage,
        },
      });
    } catch (error) {
      logger.error("Get assignments by asset error:", error);
      next(error);
    }
  }

  /**
   * Get assignments by nominee
   */
  public async getByNominee(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const { nomineeId } = req.params;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      // Verify nominee ownership
      const nominee = await Nominee.findById(nomineeId);
      if (!nominee || nominee.userId !== userId) {
        res.status(404).json({
          success: false,
          message: "Nominee not found or access denied",
        });
        return;
      }

      const assignments = await Assignment.findByNominee(nomineeId);

      // Fetch asset data for each assignment
      const enrichedAssignments = await Promise.all(
        assignments.map(async (assignment) => {
          const asset = await Asset.findById(assignment.assetId);

          return {
            id: assignment.id,
            percentage: assignment.percentage,
            releaseDate: assignment.releaseDate,
            priority: assignment.priority,
            status: assignment.status,
            createdAt: assignment.createdAt,
            asset: asset
              ? {
                  id: asset.id,
                  title: asset.title,
                  type: asset.type,
                  value: asset.value,
                  currency: asset.currency,
                  description: asset.description,
                }
              : null,
          };
        })
      );

      res.status(200).json({
        success: true,
        data: enrichedAssignments,
      });
    } catch (error) {
      logger.error("Get assignments by nominee error:", error);
      next(error);
    }
  }

  /**
   * Get assignment statistics for user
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

      const stats = await Assignment.getStatistics(userId);

      res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (error) {
      logger.error("Get assignment statistics error:", error);
      next(error);
    }
  }
}

export const assignmentController = new AssignmentController();
