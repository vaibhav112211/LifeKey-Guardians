import jwt from "jsonwebtoken";
import { Request, Response, NextFunction } from "express";
import config from "../config/env";
import { UserModel } from "../models/User";
import redisClient from "../config/redis";
import logger from "../utils/logger";

export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    email: string;
    role: string;
    firstName: string;
    lastName: string;
    isVerified: boolean;
    twoFactorEnabled: boolean;
  };
}

/**
 * Middleware to authenticate JWT tokens
 */
export const authenticateToken = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(" ")[1]; // Bearer TOKEN

    if (!token) {
      res.status(401).json({
        success: false,
        message: "Access token is required",
      });
      return;
    }

    // Check if token is blacklisted
    const isBlacklisted = await redisClient.exists(`blacklist:${token}`);
    if (isBlacklisted) {
      res.status(401).json({
        success: false,
        message: "Token has been revoked",
      });
      return;
    }

    // Verify token
    const decoded = jwt.verify(token, config.JWT_SECRET) as any;

    // Get user from database
    const user = await UserModel.findById(decoded.userId);
    if (!user) {
      res.status(401).json({
        success: false,
        message: "User not found",
      });
      return;
    }

    // Update last activity
    await UserModel.updateLastActivity(user.id);

    // Attach user to request
    req.user = {
      id: user.id,
      email: user.email,
      role: user.role || "user",
      firstName: user.first_name,
      lastName: user.last_name,
      isVerified: user.is_verified,
      twoFactorEnabled: user.two_factor_enabled,
    };

    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({
        success: false,
        message: "Invalid token",
      });
    } else if (error instanceof jwt.TokenExpiredError) {
      res.status(401).json({
        success: false,
        message: "Token has expired",
      });
    } else {
      logger.error("Authentication error:", error);
      res.status(500).json({
        success: false,
        message: "Authentication failed",
      });
    }
  }
};

/**
 * Middleware to check if user is verified
 */
export const requireVerification = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  if (!req.user?.is_verified) {
    res.status(403).json({
      success: false,
      message: "Email verification is required to access this resource",
    });
    return;
  }
  next();
};

/**
 * Middleware to check if user has two-factor authentication enabled
 */
export const requireTwoFactor = (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void => {
  if (!req.user?.two_factor_enabled) {
    res.status(403).json({
      success: false,
      message: "Two-factor authentication is required for this action",
    });
    return;
  }
  next();
};

/**
 * Middleware for optional authentication (doesn't fail if no token)
 */
export const optionalAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    const token = authHeader && authHeader.split(" ")[1];

    if (!token) {
      next();
      return;
    }

    // Check if token is blacklisted
    const isBlacklisted = await redisClient.exists(`blacklist:${token}`);
    if (isBlacklisted) {
      next();
      return;
    }

    // Verify token
    const decoded = jwt.verify(token, config.JWT_SECRET) as any;

    // Get user from database
    const user = await UserModel.findById(decoded.userId);
    if (user) {
      await UserModel.updateLastActivity(user.id);

      req.user = {
        id: user.id,
        email: user.email,
        first_name: user.first_name,
        last_name: user.last_name,
        is_verified: user.is_verified,
        two_factor_enabled: user.two_factor_enabled,
      };
    }

    next();
  } catch (error) {
    // For optional auth, we don't fail on token errors
    next();
  }
};

/**
 * Middleware to check resource ownership
 */
export const checkResourceOwnership = (resourceIdParam: string = "id") => {
  return async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const resourceId = req.params[resourceIdParam];
      const userId = req.user?.id;

      if (!userId) {
        res.status(401).json({
          success: false,
          message: "Authentication required",
        });
        return;
      }

      // This is a generic check - specific resource checks should be implemented
      // in individual route handlers or custom middleware
      next();
    } catch (error) {
      logger.error("Resource ownership check error:", error);
      res.status(500).json({
        success: false,
        message: "Failed to verify resource ownership",
      });
    }
  };
};

/**
 * Generate JWT token
 */
export const generateToken = (
  userId: string,
  expiresIn: string = config.JWT_EXPIRES_IN
): string => {
  return jwt.sign({ userId }, config.JWT_SECRET, { expiresIn });
};

/**
 * Generate refresh token
 */
export const generateRefreshToken = (userId: string): string => {
  return jwt.sign({ userId, type: "refresh" }, config.JWT_REFRESH_SECRET, {
    expiresIn: config.JWT_REFRESH_EXPIRES_IN,
  });
};

/**
 * Verify refresh token
 */
export const verifyRefreshToken = (token: string): any => {
  return jwt.verify(token, config.JWT_REFRESH_SECRET);
};

/**
 * Blacklist a token
 */
export const blacklistToken = async (token: string): Promise<void> => {
  try {
    const decoded = jwt.decode(token) as any;
    if (decoded && decoded.exp) {
      const expiresIn = decoded.exp - Math.floor(Date.now() / 1000);
      if (expiresIn > 0) {
        await redisClient.set(`blacklist:${token}`, "1", expiresIn);
      }
    }
  } catch (error) {
    logger.error("Failed to blacklist token:", error);
  }
};

/**
 * Extract user ID from token without verification
 */
export const extractUserIdFromToken = (token: string): string | null => {
  try {
    const decoded = jwt.decode(token) as any;
    return decoded?.userId || null;
  } catch (error) {
    return null;
  }
};

/**
 * Middleware to handle API key authentication for external services
 */
export const authenticateApiKey = (
  req: Request,
  res: Response,
  next: NextFunction
): void => {
  const apiKey = req.headers["x-api-key"] as string;

  if (!apiKey) {
    res.status(401).json({
      success: false,
      message: "API key is required",
    });
    return;
  }

  // Validate API key (implement your API key validation logic)
  // For now, this is a placeholder
  if (apiKey !== "your-api-key") {
    res.status(401).json({
      success: false,
      message: "Invalid API key",
    });
    return;
  }

  next();
};
