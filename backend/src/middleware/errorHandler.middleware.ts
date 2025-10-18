import { Request, Response, NextFunction } from "express";
import logger from "../utils/logger";

/**
 * Custom error class for application errors
 */
export class AppError extends Error {
  public statusCode: number;
  public isOperational: boolean;

  constructor(
    message: string,
    statusCode: number = 500,
    isOperational: boolean = true
  ) {
    super(message);
    this.statusCode = statusCode;
    this.isOperational = isOperational;

    Error.captureStackTrace(this, this.constructor);
  }
}

/**
 * Centralized error handling middleware
 */
export const errorHandler = (
  error: Error | AppError,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  let statusCode = 500;
  let message = "Internal Server Error";
  let isOperational = false;

  // Handle different types of errors
  if (error instanceof AppError) {
    statusCode = error.statusCode;
    message = error.message;
    isOperational = error.isOperational;
  } else if (error.name === "ValidationError") {
    statusCode = 400;
    message = "Validation Error";
    isOperational = true;
  } else if (error.name === "CastError") {
    statusCode = 400;
    message = "Invalid ID format";
    isOperational = true;
  } else if (error.name === "JsonWebTokenError") {
    statusCode = 401;
    message = "Invalid token";
    isOperational = true;
  } else if (error.name === "TokenExpiredError") {
    statusCode = 401;
    message = "Token expired";
    isOperational = true;
  } else if (error.message.includes("duplicate key")) {
    statusCode = 409;
    message = "Resource already exists";
    isOperational = true;
  } else if (error.message.includes("foreign key constraint")) {
    statusCode = 400;
    message = "Invalid reference to related resource";
    isOperational = true;
  }

  // Log error details
  const errorDetails = {
    message: error.message,
    stack: error.stack,
    statusCode,
    method: req.method,
    url: req.url,
    ip: req.ip,
    userAgent: req.get("User-Agent"),
    timestamp: new Date().toISOString(),
  };

  if (statusCode >= 500) {
    logger.error("Server Error:", errorDetails);
  } else {
    logger.warn("Client Error:", errorDetails);
  }

  // Prepare response
  const response: any = {
    success: false,
    message,
    timestamp: new Date().toISOString(),
  };

  // Include stack trace in development
  if (process.env.NODE_ENV === "development") {
    response.stack = error.stack;
    response.details = errorDetails;
  }

  // Include error ID for tracking
  if (statusCode >= 500) {
    response.errorId = `ERR_${Date.now()}_${Math.random()
      .toString(36)
      .substr(2, 9)}`;
  }

  res.status(statusCode).json(response);
};

/**
 * Handle 404 errors for undefined routes
 */
export const notFoundHandler = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const error = new AppError(
    `Route ${req.originalUrl} with method ${req.method} not found`,
    404
  );
  next(error);
};

/**
 * Async wrapper to catch errors in async route handlers
 */
export const asyncHandler = (fn: Function) => {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

/**
 * Validation error handler
 */
export const handleValidationError = (errors: any[]): AppError => {
  const message = errors.map((err) => err.message).join(", ");
  return new AppError(`Validation Error: ${message}`, 400);
};

/**
 * Database error handler
 */
export const handleDatabaseError = (error: any): AppError => {
  if (error.code === "23505") {
    // PostgreSQL unique violation
    return new AppError("Resource already exists", 409);
  }

  if (error.code === "23503") {
    // PostgreSQL foreign key violation
    return new AppError("Invalid reference to related resource", 400);
  }

  if (error.code === "23502") {
    // PostgreSQL not null violation
    return new AppError("Required field is missing", 400);
  }

  return new AppError("Database operation failed", 500);
};

/**
 * Authentication error handler
 */
export const handleAuthError = (type: string): AppError => {
  switch (type) {
    case "NO_TOKEN":
      return new AppError("Access token is required", 401);
    case "INVALID_TOKEN":
      return new AppError("Invalid or malformed token", 401);
    case "EXPIRED_TOKEN":
      return new AppError("Token has expired", 401);
    case "BLACKLISTED_TOKEN":
      return new AppError("Token has been revoked", 401);
    case "INSUFFICIENT_PERMISSIONS":
      return new AppError("Insufficient permissions", 403);
    case "ACCOUNT_NOT_VERIFIED":
      return new AppError("Account verification required", 403);
    case "TWO_FACTOR_REQUIRED":
      return new AppError("Two-factor authentication required", 403);
    default:
      return new AppError("Authentication failed", 401);
  }
};

/**
 * Resource access error handler
 */
export const handleResourceError = (
  type: string,
  resource: string = "Resource"
): AppError => {
  switch (type) {
    case "NOT_FOUND":
      return new AppError(`${resource} not found`, 404);
    case "ACCESS_DENIED":
      return new AppError(`Access denied to ${resource.toLowerCase()}`, 403);
    case "ALREADY_EXISTS":
      return new AppError(`${resource} already exists`, 409);
    case "INVALID_OPERATION":
      return new AppError(
        `Invalid operation on ${resource.toLowerCase()}`,
        400
      );
    case "DEPENDENCY_EXISTS":
      return new AppError(
        `Cannot delete ${resource.toLowerCase()} - dependencies exist`,
        400
      );
    default:
      return new AppError(`${resource} operation failed`, 500);
  }
};

/**
 * Business logic error handler
 */
export const handleBusinessError = (type: string): AppError => {
  switch (type) {
    case "PERCENTAGE_EXCEEDED":
      return new AppError(
        "Total assignment percentage cannot exceed 100%",
        400
      );
    case "NOMINEE_NOT_VERIFIED":
      return new AppError("Nominee must be verified before assignment", 400);
    case "RELEASE_ALREADY_ACTIVE":
      return new AppError("There is already an active release process", 409);
    case "INACTIVE_USER":
      return new AppError("User account is inactive", 403);
    case "INSUFFICIENT_BALANCE":
      return new AppError("Insufficient account balance", 400);
    case "QUOTA_EXCEEDED":
      return new AppError("Usage quota exceeded", 429);
    default:
      return new AppError("Business rule violation", 400);
  }
};

/**
 * File operation error handler
 */
export const handleFileError = (type: string): AppError => {
  switch (type) {
    case "FILE_TOO_LARGE":
      return new AppError("File size exceeds maximum limit", 413);
    case "INVALID_FILE_TYPE":
      return new AppError("Invalid file type", 400);
    case "FILE_NOT_FOUND":
      return new AppError("File not found", 404);
    case "UPLOAD_FAILED":
      return new AppError("File upload failed", 500);
    case "STORAGE_FULL":
      return new AppError("Storage quota exceeded", 413);
    default:
      return new AppError("File operation failed", 500);
  }
};

/**
 * Rate limiting error handler
 */
export const handleRateLimitError = (): AppError => {
  return new AppError("Too many requests. Please try again later.", 429);
};

/**
 * Graceful shutdown error handler
 */
export const handleShutdownError = (error: Error): void => {
  logger.error("Unhandled error during shutdown:", error);
  process.exit(1);
};

/**
 * Unhandled rejection handler
 */
export const handleUnhandledRejection = (
  reason: any,
  promise: Promise<any>
): void => {
  logger.error("Unhandled Promise Rejection:", { reason, promise });
  throw new AppError("Unhandled promise rejection", 500, false);
};

/**
 * Uncaught exception handler
 */
export const handleUncaughtException = (error: Error): void => {
  logger.error("Uncaught Exception:", error);
  process.exit(1);
};
