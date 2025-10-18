import Joi from "joi";
import { Request, Response, NextFunction } from "express";
import logger from "../utils/logger";

/**
 * Validation schema for user registration
 */
export const userRegistrationSchema = Joi.object({
  email: Joi.string().email().required().messages({
    "string.email": "Please provide a valid email address",
    "any.required": "Email is required",
  }),
  password: Joi.string()
    .min(8)
    .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
    .required()
    .messages({
      "string.min": "Password must be at least 8 characters long",
      "string.pattern.base":
        "Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character",
      "any.required": "Password is required",
    }),
  first_name: Joi.string().min(1).max(50).required().messages({
    "string.min": "First name must not be empty",
    "string.max": "First name must not exceed 50 characters",
    "any.required": "First name is required",
  }),
  last_name: Joi.string().min(1).max(50).required().messages({
    "string.min": "Last name must not be empty",
    "string.max": "Last name must not exceed 50 characters",
    "any.required": "Last name is required",
  }),
  phone_number: Joi.string()
    .pattern(/^\+[1-9]\d{1,14}$/)
    .optional()
    .messages({
      "string.pattern.base":
        "Phone number must be in E.164 format (e.g., +1234567890)",
    }),
  date_of_birth: Joi.date().max("now").required().messages({
    "date.max": "Date of birth cannot be in the future",
    "any.required": "Date of birth is required",
  }),
  emergency_contact_email: Joi.string().email().optional().messages({
    "string.email": "Please provide a valid emergency contact email address",
  }),
  emergency_contact_phone: Joi.string()
    .pattern(/^\+[1-9]\d{1,14}$/)
    .optional()
    .messages({
      "string.pattern.base":
        "Emergency contact phone number must be in E.164 format",
    }),
});

/**
 * Validation schema for user login
 */
export const userLoginSchema = Joi.object({
  email: Joi.string().email().required().messages({
    "string.email": "Please provide a valid email address",
    "any.required": "Email is required",
  }),
  password: Joi.string().required().messages({
    "any.required": "Password is required",
  }),
});

/**
 * Validation schema for password reset request
 */
export const passwordResetRequestSchema = Joi.object({
  email: Joi.string().email().required().messages({
    "string.email": "Please provide a valid email address",
    "any.required": "Email is required",
  }),
});

/**
 * Validation schema for password reset
 */
export const passwordResetSchema = Joi.object({
  token: Joi.string().required().messages({
    "any.required": "Reset token is required",
  }),
  password: Joi.string()
    .min(8)
    .pattern(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]/)
    .required()
    .messages({
      "string.min": "Password must be at least 8 characters long",
      "string.pattern.base":
        "Password must contain at least one uppercase letter, one lowercase letter, one number, and one special character",
      "any.required": "Password is required",
    }),
});

/**
 * Validation schema for asset creation
 */
export const assetCreationSchema = Joi.object({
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
  account_email: Joi.string().email().optional(),
  account_username: Joi.string().max(100).optional(),
  password: Joi.string().max(500).optional(),
  recovery_codes: Joi.string().max(1000).optional(),
  website_url: Joi.string().uri().optional(),
  additional_info: Joi.string().max(1000).optional(),
  estimated_value: Joi.number().min(0).optional(),
  currency: Joi.string().length(3).uppercase().optional(),
  category: Joi.string()
    .valid("financial", "digital", "personal", "business", "legal")
    .required(),
  priority: Joi.string().valid("high", "medium", "low").required(),
  requires_2fa: Joi.boolean().required(),
  backup_codes: Joi.string().max(1000).optional(),
});

/**
 * Validation schema for nominee creation
 */
export const nomineeCreationSchema = Joi.object({
  first_name: Joi.string().min(1).max(50).required(),
  last_name: Joi.string().min(1).max(50).required(),
  email: Joi.string().email().required(),
  phone_number: Joi.string()
    .pattern(/^\+[1-9]\d{1,14}$/)
    .optional(),
  relationship: Joi.string().min(1).max(50).required(),
  address: Joi.string().max(200).optional(),
  date_of_birth: Joi.date().max("now").optional(),
  identification_number: Joi.string().max(50).optional(),
  contact_preference: Joi.string().valid("email", "phone", "both").required(),
});

/**
 * Validation schema for assignment creation
 */
export const assignmentCreationSchema = Joi.object({
  asset_id: Joi.string().uuid().required(),
  nominee_id: Joi.string().uuid().required(),
  percentage: Joi.number().min(1).max(100).required(),
  conditions: Joi.string().max(500).optional(),
  message: Joi.string().max(1000).optional(),
  access_instructions: Joi.string().max(1000).optional(),
  requires_confirmation: Joi.boolean().required(),
  delay_hours: Joi.number().min(0).max(8760).required(), // Max 1 year
});

/**
 * Validation schema for user profile update
 */
export const userUpdateSchema = Joi.object({
  first_name: Joi.string().min(1).max(50).optional(),
  last_name: Joi.string().min(1).max(50).optional(),
  phone_number: Joi.string()
    .pattern(/^\+[1-9]\d{1,14}$/)
    .optional()
    .allow(null),
  emergency_contact_email: Joi.string().email().optional().allow(null),
  emergency_contact_phone: Joi.string()
    .pattern(/^\+[1-9]\d{1,14}$/)
    .optional()
    .allow(null),
  inactivity_threshold_days: Joi.number().min(7).max(365).optional(),
  release_delay_hours: Joi.number().min(0).max(8760).optional(),
});

/**
 * Validation schema for pagination
 */
export const paginationSchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(100).default(20),
  sort_by: Joi.string().optional(),
  sort_order: Joi.string().valid("asc", "desc").default("desc"),
});

/**
 * Validation schema for search
 */
export const searchSchema = Joi.object({
  q: Joi.string().min(1).max(100).required(),
  type: Joi.string().optional(),
  category: Joi.string().optional(),
});

/**
 * Generic validation middleware
 */
export const validate = (
  schema: Joi.ObjectSchema,
  property: "body" | "query" | "params" = "body"
) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const { error, value } = schema.validate(req[property], {
      abortEarly: false,
      stripUnknown: true,
    });

    if (error) {
      const errors = error.details.map((detail) => ({
        field: detail.path.join("."),
        message: detail.message,
      }));

      res.status(400).json({
        success: false,
        message: "Validation failed",
        errors,
      });
      return;
    }

    // Replace the request property with the validated value
    req[property] = value;
    next();
  };
};

/**
 * Validation for UUID parameters
 */
export const validateUuidParam = (paramName: string = "id") => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const schema = Joi.object({
      [paramName]: Joi.string().uuid().required(),
    });

    const { error } = schema.validate(req.params);

    if (error) {
      res.status(400).json({
        success: false,
        message: `Invalid ${paramName} format`,
      });
      return;
    }

    next();
  };
};

/**
 * Validation for email format
 */
export const validateEmail = (email: string): boolean => {
  const emailSchema = Joi.string().email();
  const { error } = emailSchema.validate(email);
  return !error;
};

/**
 * Validation for phone number format
 */
export const validatePhoneNumber = (phoneNumber: string): boolean => {
  const phoneSchema = Joi.string().pattern(/^\+[1-9]\d{1,14}$/);
  const { error } = phoneSchema.validate(phoneNumber);
  return !error;
};

/**
 * Password strength validation
 */
export const validatePasswordStrength = (
  password: string
): { isValid: boolean; errors: string[] } => {
  const errors: string[] = [];

  if (password.length < 8) {
    errors.push("Password must be at least 8 characters long");
  }

  if (!/(?=.*[a-z])/.test(password)) {
    errors.push("Password must contain at least one lowercase letter");
  }

  if (!/(?=.*[A-Z])/.test(password)) {
    errors.push("Password must contain at least one uppercase letter");
  }

  if (!/(?=.*\d)/.test(password)) {
    errors.push("Password must contain at least one number");
  }

  if (!/(?=.*[@$!%*?&])/.test(password)) {
    errors.push(
      "Password must contain at least one special character (@$!%*?&)"
    );
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
};

/**
 * Custom validation for file uploads
 */
export const validateFileUpload = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  try {
    // Check if file exists
    if (!req.file) {
      res.status(400).json({
        success: false,
        message: "No file uploaded",
      });
      return;
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/gif",
      "application/pdf",
      "text/plain",
    ];
    const maxSize = 10 * 1024 * 1024; // 10MB

    // Check file type
    if (!allowedTypes.includes(req.file.mimetype)) {
      res.status(400).json({
        success: false,
        message: "Invalid file type. Allowed types: JPEG, PNG, GIF, PDF, TXT",
      });
      return;
    }

    // Check file size
    if (req.file.size > maxSize) {
      res.status(400).json({
        success: false,
        message: "File size too large. Maximum size: 10MB",
      });
      return;
    }

    next();
  } catch (error) {
    logger.error("File validation error:", error);
    res.status(500).json({
      success: false,
      message: "File validation failed",
    });
  }
};
