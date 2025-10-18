import { Router } from "express";
import { assetController } from "../controllers/asset.controller";
import { authenticateToken } from "../middleware/auth.middleware";
import { validate } from "../middleware/validation.middleware";
import { upload } from "../middleware/upload.middleware";
import {
  generalRateLimit,
  fileUploadRateLimit,
} from "../middleware/rateLimit.middleware";
import Joi from "joi";

const router = Router();

// Validation schemas
const createAssetSchema = Joi.object({
  type: Joi.string()
    .valid(
      "email",
      "social_media",
      "bank_account",
      "crypto_wallet",
      "cloud_storage",
      "subscription",
      "domain",
      "nft",
      "investment",
      "insurance",
      "utility",
      "other"
    )
    .required(),
  title: Joi.string().min(1).max(100).required(),
  description: Joi.string().max(500).optional(),
  value: Joi.number().min(0).optional(),
  currency: Joi.string().length(3).uppercase().default("USD"),
  location: Joi.string().max(200).optional(),
  credentials: Joi.object().optional(),
  instructions: Joi.string().max(1000).optional(),
  metadata: Joi.object().optional(),
});

const updateAssetSchema = Joi.object({
  title: Joi.string().min(1).max(100).optional(),
  description: Joi.string().max(500).optional(),
  value: Joi.number().min(0).optional(),
  currency: Joi.string().length(3).uppercase().optional(),
  location: Joi.string().max(200).optional(),
  credentials: Joi.object().optional(),
  instructions: Joi.string().max(1000).optional(),
  metadata: Joi.object().optional(),
  status: Joi.string().valid("active", "inactive", "archived").optional(),
});

const querySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
  type: Joi.string().optional(),
  status: Joi.string().valid("active", "inactive", "archived").optional(),
  sortBy: Joi.string()
    .valid("createdAt", "updatedAt", "title", "value")
    .default("createdAt"),
  sortOrder: Joi.string().valid("asc", "desc").default("desc"),
});

const searchSchema = Joi.object({
  query: Joi.string().min(1).max(100).required(),
  type: Joi.string().optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

// All asset routes require authentication
router.use(authenticateToken);

/**
 * @route   POST /api/v1/assets
 * @desc    Create a new asset
 * @access  Private
 */
router.post(
  "/",
  generalRateLimit,
  validate(createAssetSchema),
  assetController.create
);

/**
 * @route   GET /api/v1/assets
 * @desc    Get all assets for authenticated user
 * @access  Private
 */
router.get("/", validate(querySchema, "query"), assetController.getUserAssets);

/**
 * @route   GET /api/v1/assets/search
 * @desc    Search assets
 * @access  Private
 */
router.get("/search", validate(searchSchema, "query"), assetController.search);

/**
 * @route   GET /api/v1/assets/statistics
 * @desc    Get asset statistics for user
 * @access  Private
 */
router.get("/statistics", assetController.getStatistics);

/**
 * @route   GET /api/v1/assets/:id
 * @desc    Get asset by ID
 * @access  Private
 */
router.get("/:id", assetController.getById);

/**
 * @route   PUT /api/v1/assets/:id
 * @desc    Update asset
 * @access  Private
 */
router.put(
  "/:id",
  generalRateLimit,
  validate(updateAssetSchema),
  assetController.update
);

/**
 * @route   DELETE /api/v1/assets/:id
 * @desc    Delete asset
 * @access  Private
 */
router.delete("/:id", generalRateLimit, assetController.delete);

/**
 * @route   POST /api/v1/assets/:id/upload
 * @desc    Upload file for asset
 * @access  Private
 */
router.post(
  "/:id/upload",
  fileUploadRateLimit,
  upload.single("file"),
  assetController.uploadFile
);

export default router;
