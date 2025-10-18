import multer from "multer";
import { Request, Response, NextFunction } from "express";
import path from "path";
import config from "../config/env";
import logger from "../utils/logger";

/**
 * Custom file filter function
 */
const fileFilter = (req: Request, file: Express.Multer.File, cb: any) => {
  // Check file type
  const allowedTypes = config.ALLOWED_FILE_TYPES;
  const fileExtension = path
    .extname(file.originalname)
    .toLowerCase()
    .substring(1);

  if (allowedTypes.includes(fileExtension)) {
    cb(null, true);
  } else {
    cb(
      new Error(`Invalid file type. Allowed types: ${allowedTypes.join(", ")}`),
      false
    );
  }
};

/**
 * Memory storage configuration for direct upload to cloud storage
 */
const memoryStorage = multer.memoryStorage();

/**
 * General file upload middleware
 */
export const uploadSingle = multer({
  storage: memoryStorage,
  limits: {
    fileSize: config.MAX_FILE_SIZE, // 10MB default
    files: 1,
  },
  fileFilter: fileFilter,
}).single("file");

/**
 * Multiple files upload middleware
 */
export const uploadMultiple = (maxFiles: number = 5) => {
  return multer({
    storage: memoryStorage,
    limits: {
      fileSize: config.MAX_FILE_SIZE,
      files: maxFiles,
    },
    fileFilter: fileFilter,
  }).array("files", maxFiles);
};

/**
 * Profile picture upload middleware
 */
export const uploadProfilePicture = multer({
  storage: memoryStorage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB for profile pictures
    files: 1,
  },
  fileFilter: (req: Request, file: Express.Multer.File, cb: any) => {
    // Only allow image files for profile pictures
    const allowedTypes = ["jpg", "jpeg", "png", "gif"];
    const fileExtension = path
      .extname(file.originalname)
      .toLowerCase()
      .substring(1);

    if (allowedTypes.includes(fileExtension)) {
      cb(null, true);
    } else {
      cb(new Error("Only image files are allowed for profile pictures"), false);
    }
  },
}).single("profilePicture");

/**
 * Document upload middleware for legal documents
 */
export const uploadDocument = multer({
  storage: memoryStorage,
  limits: {
    fileSize: 20 * 1024 * 1024, // 20MB for documents
    files: 1,
  },
  fileFilter: (req: Request, file: Express.Multer.File, cb: any) => {
    // Allow document types
    const allowedTypes = ["pdf", "doc", "docx", "txt"];
    const fileExtension = path
      .extname(file.originalname)
      .toLowerCase()
      .substring(1);

    if (allowedTypes.includes(fileExtension)) {
      cb(null, true);
    } else {
      cb(new Error("Only document files are allowed"), false);
    }
  },
}).single("document");

/**
 * Asset file upload middleware
 */
export const uploadAssetFiles = multer({
  storage: memoryStorage,
  limits: {
    fileSize: config.MAX_FILE_SIZE,
    files: 10, // Allow up to 10 files per asset
  },
  fileFilter: fileFilter,
}).array("assetFiles", 10);

/**
 * Middleware to handle multer errors
 */
export const handleUploadErrors = (
  error: any,
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  if (error instanceof multer.MulterError) {
    let message = "File upload error";
    let statusCode = 400;

    switch (error.code) {
      case "LIMIT_FILE_SIZE":
        message = `File size too large. Maximum size: ${
          config.MAX_FILE_SIZE / (1024 * 1024)
        }MB`;
        statusCode = 413;
        break;
      case "LIMIT_FILE_COUNT":
        message = "Too many files uploaded";
        statusCode = 400;
        break;
      case "LIMIT_UNEXPECTED_FILE":
        message = "Unexpected file field";
        statusCode = 400;
        break;
      case "LIMIT_PART_COUNT":
        message = "Too many parts in multipart form";
        statusCode = 400;
        break;
      case "LIMIT_FIELD_KEY":
        message = "Field name too long";
        statusCode = 400;
        break;
      case "LIMIT_FIELD_VALUE":
        message = "Field value too long";
        statusCode = 400;
        break;
      case "LIMIT_FIELD_COUNT":
        message = "Too many fields";
        statusCode = 400;
        break;
      default:
        message = error.message || "File upload error";
    }

    logger.warn("File upload error:", { error: error.code, message });

    res.status(statusCode).json({
      success: false,
      message,
      code: error.code,
    });
    return;
  }

  // Handle custom file filter errors
  if (
    error.message.includes("Invalid file type") ||
    error.message.includes("Only image files") ||
    error.message.includes("Only document files")
  ) {
    res.status(400).json({
      success: false,
      message: error.message,
    });
    return;
  }

  // Pass other errors to the general error handler
  next(error);
};

/**
 * Middleware to validate uploaded file
 */
export const validateUploadedFile = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  try {
    if (!req.file && !req.files) {
      res.status(400).json({
        success: false,
        message: "No file uploaded",
      });
      return;
    }

    // Validate single file
    if (req.file) {
      if (!validateFileContent(req.file)) {
        res.status(400).json({
          success: false,
          message: "Invalid file content detected",
        });
        return;
      }
    }

    // Validate multiple files
    if (req.files && Array.isArray(req.files)) {
      for (const file of req.files) {
        if (!validateFileContent(file)) {
          res.status(400).json({
            success: false,
            message: "Invalid file content detected in one or more files",
          });
          return;
        }
      }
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

/**
 * Validate file content (basic security checks)
 */
const validateFileContent = (file: Express.Multer.File): boolean => {
  try {
    // Check if file buffer exists
    if (!file.buffer || file.buffer.length === 0) {
      return false;
    }

    // Basic file signature validation
    const buffer = file.buffer;
    const firstBytes = buffer.slice(0, 16);

    // Check for common file signatures
    const signatures = {
      pdf: [0x25, 0x50, 0x44, 0x46], // %PDF
      jpeg: [0xff, 0xd8, 0xff],
      png: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
      gif: [0x47, 0x49, 0x46],
      zip: [0x50, 0x4b, 0x03, 0x04], // ZIP (used by docx)
      doc: [0xd0, 0xcf, 0x11, 0xe0], // MS Office older format
    };

    const fileExtension = path
      .extname(file.originalname)
      .toLowerCase()
      .substring(1);

    // For text files, just check if it's not empty
    if (fileExtension === "txt") {
      return buffer.length > 0;
    }

    // Check file signature for binary files
    let signatureMatch = false;

    for (const [type, signature] of Object.entries(signatures)) {
      if (matchesSignature(firstBytes, signature)) {
        signatureMatch = true;
        break;
      }
    }

    // For now, we'll be lenient with signature checking
    // In production, you might want to be more strict
    return signatureMatch || fileExtension === "txt";
  } catch (error) {
    logger.error("File content validation error:", error);
    return false;
  }
};

/**
 * Check if file bytes match a signature
 */
const matchesSignature = (fileBytes: Buffer, signature: number[]): boolean => {
  if (fileBytes.length < signature.length) {
    return false;
  }

  for (let i = 0; i < signature.length; i++) {
    if (fileBytes[i] !== signature[i]) {
      return false;
    }
  }

  return true;
};

/**
 * Middleware to sanitize file names
 */
export const sanitizeFileName = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  try {
    if (req.file) {
      req.file.originalname = sanitizeString(req.file.originalname);
    }

    if (req.files && Array.isArray(req.files)) {
      req.files.forEach((file) => {
        file.originalname = sanitizeString(file.originalname);
      });
    }

    next();
  } catch (error) {
    logger.error("File name sanitization error:", error);
    next(error);
  }
};

/**
 * Sanitize string to prevent path traversal and other attacks
 */
const sanitizeString = (filename: string): string => {
  // Remove path separators and other dangerous characters
  return filename
    .replace(/[\/\\:*?"<>|]/g, "_")
    .replace(/\.\./g, "_")
    .replace(/^\.+/, "")
    .substring(0, 255); // Limit filename length
};

/**
 * Middleware to add file metadata
 */
export const addFileMetadata = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  try {
    const addMetadata = (file: Express.Multer.File) => {
      (file as any).uploadedAt = new Date();
      (file as any).userId = (req as any).user?.id;
      (file as any).sanitizedName = sanitizeString(file.originalname);
    };

    if (req.file) {
      addMetadata(req.file);
    }

    if (req.files && Array.isArray(req.files)) {
      req.files.forEach(addMetadata);
    }

    next();
  } catch (error) {
    logger.error("File metadata error:", error);
    next(error);
  }
};
