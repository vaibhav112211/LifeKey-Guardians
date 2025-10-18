import { Request, Response, NextFunction } from "express";
import { ReleaseEvent } from "../models/ReleaseEvent";
import { Assignment } from "../models/Assignment";
import { Asset } from "../models/Asset";
import { Nominee } from "../models/Nominee";
import { User } from "../models/User";
import { releaseService } from "../services/releaseService";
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

export class ReleaseController {
  /**
   * Trigger asset release manually (for testing or immediate release)
   */
  public async triggerRelease(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const { assetId, reason } = req.body;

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

      // Check if asset is already released
      const existingRelease = await ReleaseEvent.findByAsset(assetId);
      if (existingRelease.some((event) => event.status === "completed")) {
        res.status(400).json({
          success: false,
          message: "Asset has already been released",
        });
        return;
      }

      // Get assignments for this asset
      const assignments = await Assignment.findByAsset(assetId);
      if (assignments.length === 0) {
        res.status(400).json({
          success: false,
          message: "No assignments found for this asset",
        });
        return;
      }

      // Trigger release process
      const releaseResult = await releaseService.processAssetRelease(userId, {
        triggerType: "manual",
        reason: reason || "Manual release triggered by user",
        metadata: {
          triggeredBy: userId,
          triggeredAt: new Date().toISOString(),
        },
      });

      logger.info(
        `Manual asset release triggered: ${assetId} by user: ${userId}`
      );

      res.status(200).json({
        success: true,
        message: "Asset release process initiated",
        data: {
          releaseId: releaseResult.releaseId,
          assetsProcessed: releaseResult.assetsProcessed,
          nomineesNotified: releaseResult.nomineesNotified,
        },
      });
    } catch (error) {
      logger.error("Manual release trigger error:", error);
      next(error);
    }
  }

  /**
   * Get release events for the authenticated user
   */
  public async getUserReleases(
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
        triggerType,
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
      if (triggerType) filters.triggerType = triggerType;

      const { offset, paginationInfo } = paginate(Number(page), Number(limit));

      const releases = await ReleaseEvent.findByUser(userId, filters, {
        offset,
        limit: Number(limit),
        sortBy: String(sortBy),
        sortOrder: String(sortOrder) as "asc" | "desc",
      });

      const total = await ReleaseEvent.countByUser(userId, filters);

      // Enrich with asset and assignment data
      const enrichedReleases = await Promise.all(
        releases.map(async (release) => {
          const asset = await Asset.findById(release.assetId);
          const assignment = await Assignment.findById(release.assignmentId);
          const nominee = assignment
            ? await Nominee.findById(assignment.nomineeId)
            : null;

          return {
            id: release.id,
            triggerType: release.triggerType,
            status: release.status,
            createdAt: release.createdAt,
            completedAt: release.completedAt,
            asset: asset
              ? {
                  id: asset.id,
                  title: asset.title,
                  type: asset.type,
                  value: asset.value,
                  currency: asset.currency,
                }
              : null,
            assignment: assignment
              ? {
                  id: assignment.id,
                  percentage: assignment.percentage,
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
        data: enrichedReleases,
        pagination: {
          ...paginationInfo,
          total,
          totalPages: Math.ceil(total / Number(limit)),
        },
      });
    } catch (error) {
      logger.error("Get user releases error:", error);
      next(error);
    }
  }

  /**
   * Get release event by ID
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

      const release = await ReleaseEvent.findById(id);

      if (!release) {
        res.status(404).json({
          success: false,
          message: "Release event not found",
        });
        return;
      }

      // Check ownership through asset
      const asset = await Asset.findById(release.assetId);
      if (!asset || asset.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
        });
        return;
      }

      // Get related data
      const assignment = await Assignment.findById(release.assignmentId);
      const nominee = assignment
        ? await Nominee.findById(assignment.nomineeId)
        : null;

      // Decrypt sensitive data if available
      const metadata = release.metadata
        ? JSON.parse(encryptionService.decrypt(release.metadata))
        : null;

      res.status(200).json({
        success: true,
        data: {
          id: release.id,
          triggerType: release.triggerType,
          status: release.status,
          metadata,
          error: release.error,
          createdAt: release.createdAt,
          completedAt: release.completedAt,
          asset: asset
            ? {
                id: asset.id,
                title: asset.title,
                type: asset.type,
                description: asset.description,
                value: asset.value,
                currency: asset.currency,
              }
            : null,
          assignment: assignment
            ? {
                id: assignment.id,
                percentage: assignment.percentage,
                instructions: assignment.instructions
                  ? encryptionService.decrypt(assignment.instructions)
                  : null,
              }
            : null,
          nominee: nominee
            ? {
                id: nominee.id,
                firstName: nominee.firstName,
                lastName: nominee.lastName,
                email: nominee.email,
                relationship: nominee.relationship,
                phoneNumber: nominee.phoneNumber
                  ? encryptionService.decrypt(nominee.phoneNumber)
                  : null,
              }
            : null,
        },
      });
    } catch (error) {
      logger.error("Get release by ID error:", error);
      next(error);
    }
  }

  /**
   * Cancel a pending release
   */
  public async cancelRelease(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const { id } = req.params;
      const { reason } = req.body;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      const release = await ReleaseEvent.findById(id);

      if (!release) {
        res.status(404).json({
          success: false,
          message: "Release event not found",
        });
        return;
      }

      // Check ownership through asset
      const asset = await Asset.findById(release.assetId);
      if (!asset || asset.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
        });
        return;
      }

      // Check if release can be cancelled
      if (release.status !== "pending") {
        res.status(400).json({
          success: false,
          message: "Only pending releases can be cancelled",
        });
        return;
      }

      // Update release status
      await ReleaseEvent.update(id, {
        status: "cancelled",
        error: reason || "Cancelled by user",
        completedAt: new Date(),
      });

      logger.info(`Release cancelled: ${id} by user: ${userId}`);

      res.status(200).json({
        success: true,
        message: "Release cancelled successfully",
      });
    } catch (error) {
      logger.error("Cancel release error:", error);
      next(error);
    }
  }

  /**
   * Get release statistics for user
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

      const stats = await ReleaseEvent.getStatistics(userId);

      res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (error) {
      logger.error("Get release statistics error:", error);
      next(error);
    }
  }

  /**
   * Verify nominee for asset access (for nominees to claim their inheritance)
   */
  public async verifyNomineeAccess(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const { token, nomineeEmail } = req.body;

      if (!token || !nomineeEmail) {
        res.status(400).json({
          success: false,
          message: "Access token and nominee email are required",
        });
        return;
      }

      // Find nominee by email
      const nominees = await Nominee.findByEmailGlobal(nomineeEmail);
      if (nominees.length === 0) {
        res.status(404).json({
          success: false,
          message: "Nominee not found",
        });
        return;
      }

      // Verify access token for each nominee
      let validNominee = null;
      for (const nominee of nominees) {
        try {
          const isValid = await releaseService.verifyNomineeAccess(
            nominee.id,
            token
          );
          if (isValid) {
            validNominee = nominee;
            break;
          }
        } catch (error) {
          // Continue checking other nominees
          continue;
        }
      }

      if (!validNominee) {
        res.status(401).json({
          success: false,
          message: "Invalid access token",
        });
        return;
      }

      // Get assignments for this nominee
      const assignments = await Assignment.findByNominee(validNominee.id);
      const validAssignments = assignments.filter((a) => a.status === "active");

      if (validAssignments.length === 0) {
        res.status(404).json({
          success: false,
          message: "No active assignments found",
        });
        return;
      }

      // Get asset details for each assignment
      const assetDetails = await Promise.all(
        validAssignments.map(async (assignment) => {
          const asset = await Asset.findById(assignment.assetId);
          const user = asset ? await User.findById(asset.userId) : null;

          // Check if this assignment has been released
          const releaseEvents = await ReleaseEvent.findByAssignment(
            assignment.id
          );
          const isReleased = releaseEvents.some(
            (event) => event.status === "completed"
          );

          return {
            assignmentId: assignment.id,
            percentage: assignment.percentage,
            instructions: assignment.instructions
              ? encryptionService.decrypt(assignment.instructions)
              : null,
            isReleased,
            asset: asset
              ? {
                  id: asset.id,
                  title: asset.title,
                  type: asset.type,
                  description: asset.description,
                  value: asset.value,
                  currency: asset.currency,
                  // Only include credentials if released
                  credentials:
                    isReleased && asset.credentials
                      ? JSON.parse(encryptionService.decrypt(asset.credentials))
                      : null,
                  metadata:
                    isReleased && asset.metadata
                      ? JSON.parse(encryptionService.decrypt(asset.metadata))
                      : null,
                }
              : null,
            owner: user
              ? {
                  firstName: user.firstName,
                  lastName: user.lastName,
                  email: user.email,
                }
              : null,
          };
        })
      );

      res.status(200).json({
        success: true,
        data: {
          nominee: {
            id: validNominee.id,
            firstName: validNominee.firstName,
            lastName: validNominee.lastName,
            email: validNominee.email,
            relationship: validNominee.relationship,
          },
          assignments: assetDetails,
        },
      });
    } catch (error) {
      logger.error("Verify nominee access error:", error);
      next(error);
    }
  }

  /**
   * Get pending releases (admin function)
   */
  public async getPendingReleases(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userRole = req.user?.role;

      if (userRole !== "admin") {
        res.status(403).json({
          success: false,
          message: "Admin access required",
        });
        return;
      }

      const { page = 1, limit = 20 } = req.query;
      const { offset, paginationInfo } = paginate(Number(page), Number(limit));

      const pendingReleases = await ReleaseEvent.findPending({
        offset,
        limit: Number(limit),
      });

      const total = await ReleaseEvent.countPending();

      // Enrich with related data
      const enrichedReleases = await Promise.all(
        pendingReleases.map(async (release) => {
          const asset = await Asset.findById(release.assetId);
          const assignment = await Assignment.findById(release.assignmentId);
          const nominee = assignment
            ? await Nominee.findById(assignment.nomineeId)
            : null;
          const user = asset ? await User.findById(asset.userId) : null;

          return {
            id: release.id,
            triggerType: release.triggerType,
            status: release.status,
            createdAt: release.createdAt,
            asset: asset
              ? {
                  id: asset.id,
                  title: asset.title,
                  type: asset.type,
                }
              : null,
            nominee: nominee
              ? {
                  id: nominee.id,
                  firstName: nominee.firstName,
                  lastName: nominee.lastName,
                  email: nominee.email,
                }
              : null,
            user: user
              ? {
                  id: user.id,
                  firstName: user.firstName,
                  lastName: user.lastName,
                  email: user.email,
                }
              : null,
          };
        })
      );

      res.status(200).json({
        success: true,
        data: enrichedReleases,
        pagination: {
          ...paginationInfo,
          total,
          totalPages: Math.ceil(total / Number(limit)),
        },
      });
    } catch (error) {
      logger.error("Get pending releases error:", error);
      next(error);
    }
  }
}

export const releaseController = new ReleaseController();
