import { Request, Response, NextFunction } from "express";
import { Asset } from "../models/Asset";
import { Assignment } from "../models/Assignment";
import { encryptionService } from "../services/encryptionService";
import { storageService } from "../services/storageService";
import logger from "../utils/logger";
import { paginate } from "../utils/helpers";

interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
  };
}

export class AssetController {
  /**
   * Create a new asset
   */
  public async create(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const {
        type,
        title,
        description,
        value,
        currency,
        location,
        credentials,
        instructions,
        metadata,
      } = req.body;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      // Validate required fields
      if (!type || !title) {
        res.status(400).json({
          success: false,
          message: "Asset type and title are required",
        });
        return;
      }

      // Encrypt sensitive data
      const encryptedCredentials = credentials
        ? encryptionService.encrypt(JSON.stringify(credentials))
        : null;
      const encryptedInstructions = instructions
        ? encryptionService.encrypt(instructions)
        : null;
      const encryptedMetadata = metadata
        ? encryptionService.encrypt(JSON.stringify(metadata))
        : null;

      const assetData = {
        userId,
        type,
        title,
        description,
        value: value || null,
        currency: currency || "USD",
        location,
        credentials: encryptedCredentials,
        instructions: encryptedInstructions,
        metadata: encryptedMetadata,
        status: "active" as const,
      };

      const asset = await Asset.create(assetData);

      logger.info(`Asset created: ${asset.id} by user: ${userId}`);

      res.status(201).json({
        success: true,
        message: "Asset created successfully",
        data: {
          id: asset.id,
          type: asset.type,
          title: asset.title,
          description: asset.description,
          value: asset.value,
          currency: asset.currency,
          location: asset.location,
          status: asset.status,
          createdAt: asset.createdAt,
        },
      });
    } catch (error) {
      logger.error("Asset creation error:", error);
      next(error);
    }
  }

  /**
   * Get all assets for the authenticated user
   */
  public async getUserAssets(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const {
        page = 1,
        limit = 10,
        type,
        status,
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

      const filters: any = { userId };
      if (type) filters.type = type;
      if (status) filters.status = status;

      const { offset, paginationInfo } = paginate(Number(page), Number(limit));

      const assets = await Asset.findByUser(userId, filters, {
        offset,
        limit: Number(limit),
        sortBy: String(sortBy),
        sortOrder: String(sortOrder) as "asc" | "desc",
      });

      const total = await Asset.countByUser(userId, filters);

      res.status(200).json({
        success: true,
        data: assets.map((asset) => ({
          id: asset.id,
          type: asset.type,
          title: asset.title,
          description: asset.description,
          value: asset.value,
          currency: asset.currency,
          location: asset.location,
          status: asset.status,
          createdAt: asset.createdAt,
          updatedAt: asset.updatedAt,
        })),
        pagination: {
          ...paginationInfo,
          total,
          totalPages: Math.ceil(total / Number(limit)),
        },
      });
    } catch (error) {
      logger.error("Get user assets error:", error);
      next(error);
    }
  }

  /**
   * Get asset by ID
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

      const asset = await Asset.findById(id);

      if (!asset) {
        res.status(404).json({
          success: false,
          message: "Asset not found",
        });
        return;
      }

      // Check ownership
      if (asset.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
        });
        return;
      }

      // Decrypt sensitive data for owner
      const credentials = asset.credentials
        ? JSON.parse(encryptionService.decrypt(asset.credentials))
        : null;
      const instructions = asset.instructions
        ? encryptionService.decrypt(asset.instructions)
        : null;
      const metadata = asset.metadata
        ? JSON.parse(encryptionService.decrypt(asset.metadata))
        : null;

      res.status(200).json({
        success: true,
        data: {
          id: asset.id,
          type: asset.type,
          title: asset.title,
          description: asset.description,
          value: asset.value,
          currency: asset.currency,
          location: asset.location,
          credentials,
          instructions,
          metadata,
          status: asset.status,
          createdAt: asset.createdAt,
          updatedAt: asset.updatedAt,
        },
      });
    } catch (error) {
      logger.error("Get asset by ID error:", error);
      next(error);
    }
  }

  /**
   * Update asset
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
        title,
        description,
        value,
        currency,
        location,
        credentials,
        instructions,
        metadata,
        status,
      } = req.body;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      const asset = await Asset.findById(id);

      if (!asset) {
        res.status(404).json({
          success: false,
          message: "Asset not found",
        });
        return;
      }

      // Check ownership
      if (asset.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
        });
        return;
      }

      // Prepare update data
      const updateData: any = {};
      if (title !== undefined) updateData.title = title;
      if (description !== undefined) updateData.description = description;
      if (value !== undefined) updateData.value = value;
      if (currency !== undefined) updateData.currency = currency;
      if (location !== undefined) updateData.location = location;
      if (status !== undefined) updateData.status = status;

      // Encrypt sensitive data if provided
      if (credentials !== undefined) {
        updateData.credentials = credentials
          ? encryptionService.encrypt(JSON.stringify(credentials))
          : null;
      }
      if (instructions !== undefined) {
        updateData.instructions = instructions
          ? encryptionService.encrypt(instructions)
          : null;
      }
      if (metadata !== undefined) {
        updateData.metadata = metadata
          ? encryptionService.encrypt(JSON.stringify(metadata))
          : null;
      }

      await Asset.update(id, updateData);

      logger.info(`Asset updated: ${id} by user: ${userId}`);

      res.status(200).json({
        success: true,
        message: "Asset updated successfully",
      });
    } catch (error) {
      logger.error("Asset update error:", error);
      next(error);
    }
  }

  /**
   * Delete asset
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

      const asset = await Asset.findById(id);

      if (!asset) {
        res.status(404).json({
          success: false,
          message: "Asset not found",
        });
        return;
      }

      // Check ownership
      if (asset.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
        });
        return;
      }

      // Check if asset has active assignments
      const assignments = await Assignment.findByAsset(id);
      if (assignments.length > 0) {
        res.status(400).json({
          success: false,
          message: "Cannot delete asset with active assignments",
        });
        return;
      }

      await Asset.delete(id);

      logger.info(`Asset deleted: ${id} by user: ${userId}`);

      res.status(200).json({
        success: true,
        message: "Asset deleted successfully",
      });
    } catch (error) {
      logger.error("Asset deletion error:", error);
      next(error);
    }
  }

  /**
   * Upload asset file
   */
  public async uploadFile(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const { id } = req.params;
      const file = req.file;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Unauthorized",
        });
        return;
      }

      if (!file) {
        res.status(400).json({
          success: false,
          message: "No file provided",
        });
        return;
      }

      const asset = await Asset.findById(id);

      if (!asset) {
        res.status(404).json({
          success: false,
          message: "Asset not found",
        });
        return;
      }

      // Check ownership
      if (asset.userId !== userId) {
        res.status(403).json({
          success: false,
          message: "Access denied",
        });
        return;
      }

      // Upload file to storage
      const uploadResult = await storageService.uploadFile(
        file.buffer,
        `assets/${userId}/${id}/${file.originalname}`,
        file.mimetype
      );

      // Update asset with file information
      const currentMetadata = asset.metadata
        ? JSON.parse(encryptionService.decrypt(asset.metadata))
        : {};

      const updatedMetadata = {
        ...currentMetadata,
        files: [
          ...(currentMetadata.files || []),
          {
            name: file.originalname,
            size: file.size,
            type: file.mimetype,
            url: uploadResult.url,
            key: uploadResult.key,
            uploadedAt: new Date().toISOString(),
          },
        ],
      };

      await Asset.update(id, {
        metadata: encryptionService.encrypt(JSON.stringify(updatedMetadata)),
      });

      logger.info(`File uploaded for asset: ${id} by user: ${userId}`);

      res.status(200).json({
        success: true,
        message: "File uploaded successfully",
        data: {
          fileName: file.originalname,
          fileSize: file.size,
          fileType: file.mimetype,
          url: uploadResult.url,
        },
      });
    } catch (error) {
      logger.error("Asset file upload error:", error);
      next(error);
    }
  }

  /**
   * Get asset statistics for user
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

      const stats = await Asset.getStatistics(userId);

      res.status(200).json({
        success: true,
        data: stats,
      });
    } catch (error) {
      logger.error("Get asset statistics error:", error);
      next(error);
    }
  }

  /**
   * Search assets
   */
  public async search(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const userId = req.user?.id;
      const { query, type, page = 1, limit = 10 } = req.query;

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
        type: type ? String(type) : undefined,
        offset,
        limit: Number(limit),
      };

      const assets = await Asset.search(searchOptions);
      const total = await Asset.countSearch(searchOptions);

      res.status(200).json({
        success: true,
        data: assets.map((asset) => ({
          id: asset.id,
          type: asset.type,
          title: asset.title,
          description: asset.description,
          value: asset.value,
          currency: asset.currency,
          status: asset.status,
          createdAt: asset.createdAt,
        })),
        pagination: {
          ...paginationInfo,
          total,
          totalPages: Math.ceil(total / Number(limit)),
        },
      });
    } catch (error) {
      logger.error("Asset search error:", error);
      next(error);
    }
  }
}

export const assetController = new AssetController();
