import { Router } from "express";
import { releaseController } from "../controllers/release.controller";
import { authenticateToken } from "../middleware/auth.middleware";
import { validate } from "../middleware/validation.middleware";
import {
  generalRateLimit,
  criticalOperationsRateLimit,
} from "../middleware/rateLimit.middleware";
import Joi from "joi";

const router = Router();

// Validation schemas
const triggerReleaseSchema = Joi.object({
  assetId: Joi.string().uuid().required(),
  reason: Joi.string().max(500).optional(),
});

const cancelReleaseSchema = Joi.object({
  reason: Joi.string().max(500).optional(),
});

const verifyNomineeAccessSchema = Joi.object({
  token: Joi.string().required(),
  nomineeEmail: Joi.string().email().required(),
});

const querySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
  status: Joi.string()
    .valid("pending", "processing", "completed", "failed", "cancelled")
    .optional(),
  triggerType: Joi.string()
    .valid("manual", "scheduled", "inactivity", "death_verification")
    .optional(),
  sortBy: Joi.string()
    .valid("createdAt", "completedAt", "status")
    .default("createdAt"),
  sortOrder: Joi.string().valid("asc", "desc").default("desc"),
});

const adminQuerySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
});

/**
 * @route   POST /api/v1/releases/trigger
 * @desc    Trigger manual asset release
 * @access  Private
 */
router.post(
  "/trigger",
  authenticateToken,
  criticalOperationsRateLimit,
  validate(triggerReleaseSchema),
  releaseController.triggerRelease
);

/**
 * @route   GET /api/v1/releases
 * @desc    Get release events for authenticated user
 * @access  Private
 */
router.get(
  "/",
  authenticateToken,
  validate(querySchema, "query"),
  releaseController.getUserReleases
);

/**
 * @route   GET /api/v1/releases/statistics
 * @desc    Get release statistics for user
 * @access  Private
 */
router.get("/statistics", authenticateToken, releaseController.getStatistics);

/**
 * @route   GET /api/v1/releases/:id
 * @desc    Get release event by ID
 * @access  Private
 */
router.get("/:id", authenticateToken, releaseController.getById);

/**
 * @route   POST /api/v1/releases/:id/cancel
 * @desc    Cancel a pending release
 * @access  Private
 */
router.post(
  "/:id/cancel",
  authenticateToken,
  generalRateLimit,
  validate(cancelReleaseSchema),
  releaseController.cancelRelease
);

/**
 * @route   POST /api/v1/releases/verify-access
 * @desc    Verify nominee access to claimed inheritance
 * @access  Public
 */
router.post(
  "/verify-access",
  generalRateLimit,
  validate(verifyNomineeAccessSchema),
  releaseController.verifyNomineeAccess
);

/**
 * @route   GET /api/v1/releases/admin/pending
 * @desc    Get pending releases (admin only)
 * @access  Private (Admin)
 */
router.get(
  "/admin/pending",
  authenticateToken,
  validate(adminQuerySchema, "query"),
  releaseController.getPendingReleases
);

export default router;
