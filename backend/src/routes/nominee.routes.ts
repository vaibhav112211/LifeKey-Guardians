import { Router } from "express";
import { nomineeController } from "../controllers/nominee.controller";
import { authenticateToken } from "../middleware/auth.middleware";
import { validate } from "../middleware/validation.middleware";
import {
  generalRateLimit,
  emailVerificationRateLimit,
} from "../middleware/rateLimit.middleware";
import Joi from "joi";

const router = Router();

// Validation schemas
const createNomineeSchema = Joi.object({
  firstName: Joi.string().min(1).max(50).required(),
  lastName: Joi.string().min(1).max(50).required(),
  email: Joi.string().email().required(),
  phoneNumber: Joi.string()
    .pattern(/^\+?[1-9]\d{1,14}$/)
    .optional(),
  relationship: Joi.string().min(1).max(50).required(),
  dateOfBirth: Joi.date().max("now").optional(),
  address: Joi.object({
    street: Joi.string().max(100).optional(),
    city: Joi.string().max(50).optional(),
    state: Joi.string().max(50).optional(),
    zipCode: Joi.string().max(20).optional(),
    country: Joi.string().max(50).optional(),
  }).optional(),
  identityVerification: Joi.object({
    documentType: Joi.string()
      .valid("passport", "drivers_license", "national_id")
      .optional(),
    documentNumber: Joi.string().max(50).optional(),
    expirationDate: Joi.date().optional(),
  }).optional(),
  notes: Joi.string().max(500).optional(),
});

const updateNomineeSchema = Joi.object({
  firstName: Joi.string().min(1).max(50).optional(),
  lastName: Joi.string().min(1).max(50).optional(),
  phoneNumber: Joi.string()
    .pattern(/^\+?[1-9]\d{1,14}$/)
    .allow(null)
    .optional(),
  relationship: Joi.string().min(1).max(50).optional(),
  dateOfBirth: Joi.date().max("now").optional(),
  address: Joi.object({
    street: Joi.string().max(100).optional(),
    city: Joi.string().max(50).optional(),
    state: Joi.string().max(50).optional(),
    zipCode: Joi.string().max(20).optional(),
    country: Joi.string().max(50).optional(),
  })
    .allow(null)
    .optional(),
  identityVerification: Joi.object({
    documentType: Joi.string()
      .valid("passport", "drivers_license", "national_id")
      .optional(),
    documentNumber: Joi.string().max(50).optional(),
    expirationDate: Joi.date().optional(),
  })
    .allow(null)
    .optional(),
  notes: Joi.string().max(500).optional(),
  status: Joi.string()
    .valid("pending", "active", "inactive", "declined")
    .optional(),
});

const verifyIdentitySchema = Joi.object({
  verificationData: Joi.object({
    documentType: Joi.string()
      .valid("passport", "drivers_license", "national_id")
      .required(),
    documentNumber: Joi.string().max(50).required(),
    expirationDate: Joi.date().required(),
    verificationMethod: Joi.string()
      .valid("manual", "automated")
      .default("manual"),
    verificationDate: Joi.date().default(() => new Date()),
  }).required(),
});

const querySchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
  status: Joi.string()
    .valid("pending", "active", "inactive", "declined")
    .optional(),
  relationship: Joi.string().optional(),
  sortBy: Joi.string()
    .valid("createdAt", "updatedAt", "firstName", "lastName")
    .default("createdAt"),
  sortOrder: Joi.string().valid("asc", "desc").default("desc"),
});

const searchSchema = Joi.object({
  query: Joi.string().min(1).max(100).required(),
  relationship: Joi.string().optional(),
  status: Joi.string()
    .valid("pending", "active", "inactive", "declined")
    .optional(),
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(10),
});

// All nominee routes require authentication
router.use(authenticateToken);

/**
 * @route   POST /api/v1/nominees
 * @desc    Create a new nominee
 * @access  Private
 */
router.post(
  "/",
  generalRateLimit,
  validate(createNomineeSchema),
  nomineeController.create
);

/**
 * @route   GET /api/v1/nominees
 * @desc    Get all nominees for authenticated user
 * @access  Private
 */
router.get(
  "/",
  validate(querySchema, "query"),
  nomineeController.getUserNominees
);

/**
 * @route   GET /api/v1/nominees/search
 * @desc    Search nominees
 * @access  Private
 */
router.get(
  "/search",
  validate(searchSchema, "query"),
  nomineeController.search
);

/**
 * @route   GET /api/v1/nominees/statistics
 * @desc    Get nominee statistics for user
 * @access  Private
 */
router.get("/statistics", nomineeController.getStatistics);

/**
 * @route   GET /api/v1/nominees/:id
 * @desc    Get nominee by ID
 * @access  Private
 */
router.get("/:id", nomineeController.getById);

/**
 * @route   PUT /api/v1/nominees/:id
 * @desc    Update nominee
 * @access  Private
 */
router.put(
  "/:id",
  generalRateLimit,
  validate(updateNomineeSchema),
  nomineeController.update
);

/**
 * @route   DELETE /api/v1/nominees/:id
 * @desc    Delete nominee
 * @access  Private
 */
router.delete("/:id", generalRateLimit, nomineeController.delete);

/**
 * @route   POST /api/v1/nominees/:id/verify
 * @desc    Verify nominee identity
 * @access  Private
 */
router.post(
  "/:id/verify",
  generalRateLimit,
  validate(verifyIdentitySchema),
  nomineeController.verifyIdentity
);

/**
 * @route   POST /api/v1/nominees/:id/resend-invitation
 * @desc    Resend invitation to nominee
 * @access  Private
 */
router.post(
  "/:id/resend-invitation",
  emailVerificationRateLimit,
  nomineeController.resendInvitation
);

export default router;
