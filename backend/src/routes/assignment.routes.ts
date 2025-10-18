import { Router } from "express";
import { assignmentController } from "../controllers/assignment.controller";
import { authenticateToken } from "../middleware/auth.middleware";
import { validate } from "../middleware/validation.middleware";
import { generalRateLimit } from "../middleware/rateLimit.middleware";
import Joi from "joi";

const router = Router();

// Validation schemas
const createAssignmentSchema = Joi.object({
  assetId: Joi.string().uuid().required(),
  nomineeId: Joi.string().uuid().required(),
  percentage: Joi.number().min(1).max(100).required(),
  conditions: Joi.object().optional(),
  instructions: Joi.string().max(1000).optional(),
  releaseDate: Joi.date().greater("now").optional(),
  priority: Joi.string().valid("low", "medium", "high").default("medium"),
});

const updateAssignmentSchema = Joi.object({
  percentage: Joi.number().min(1).max(100).optional(),
  conditions: Joi.object().allow(null).optional(),
  instructions: Joi.string().max(1000).allow(null).optional(),
  releaseDate: Joi.date().greater("now").allow(null).optional(),
  priority: Joi.string().valid("low", "medium", "high").optional(),
  status: Joi.string().valid("active", "inactive", "cancelled").optional(),
});

const querySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
  assetId: Joi.string().uuid().optional(),
  nomineeId: Joi.string().uuid().optional(),
  status: Joi.string().valid("active", "inactive", "cancelled").optional(),
  priority: Joi.string().valid("low", "medium", "high").optional(),
  sortBy: Joi.string()
    .valid("createdAt", "updatedAt", "percentage", "priority")
    .default("createdAt"),
  sortOrder: Joi.string().valid("asc", "desc").default("desc"),
});

// All assignment routes require authentication
router.use(authenticateToken);

/**
 * @route   POST /api/v1/assignments
 * @desc    Create a new assignment
 * @access  Private
 */
router.post(
  "/",
  generalRateLimit,
  validate(createAssignmentSchema),
  assignmentController.create
);

/**
 * @route   GET /api/v1/assignments
 * @desc    Get all assignments for authenticated user
 * @access  Private
 */
router.get(
  "/",
  validate(querySchema, "query"),
  assignmentController.getUserAssignments
);

/**
 * @route   GET /api/v1/assignments/statistics
 * @desc    Get assignment statistics for user
 * @access  Private
 */
router.get("/statistics", assignmentController.getStatistics);

/**
 * @route   GET /api/v1/assignments/asset/:assetId
 * @desc    Get assignments by asset ID
 * @access  Private
 */
router.get("/asset/:assetId", assignmentController.getByAsset);

/**
 * @route   GET /api/v1/assignments/nominee/:nomineeId
 * @desc    Get assignments by nominee ID
 * @access  Private
 */
router.get("/nominee/:nomineeId", assignmentController.getByNominee);

/**
 * @route   GET /api/v1/assignments/:id
 * @desc    Get assignment by ID
 * @access  Private
 */
router.get("/:id", assignmentController.getById);

/**
 * @route   PUT /api/v1/assignments/:id
 * @desc    Update assignment
 * @access  Private
 */
router.put(
  "/:id",
  generalRateLimit,
  validate(updateAssignmentSchema),
  assignmentController.update
);

/**
 * @route   DELETE /api/v1/assignments/:id
 * @desc    Delete assignment
 * @access  Private
 */
router.delete("/:id", generalRateLimit, assignmentController.delete);

export default router;
