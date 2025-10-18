import rateLimit from "express-rate-limit";
import { Request, Response } from "express";
import redisClient from "../config/redis";
import config from "../config/env";
import logger from "../utils/logger";

/**
 * Custom rate limit store using Redis
 */
class RedisStore {
  private prefix: string;

  constructor(prefix: string = "rl:") {
    this.prefix = prefix;
  }

  async increment(
    key: string
  ): Promise<{ totalHits: number; timeToExpire?: number }> {
    const redisKey = this.prefix + key;

    try {
      const current = await redisClient.get(redisKey);

      if (current === null) {
        // First request
        await redisClient.set(
          redisKey,
          "1",
          config.RATE_LIMIT_WINDOW_MS / 1000
        );
        return { totalHits: 1, timeToExpire: config.RATE_LIMIT_WINDOW_MS };
      } else {
        // Increment existing count
        const count = await redisClient.incr(redisKey);
        const ttl = await redisClient.getClient().ttl(redisKey);
        return { totalHits: count, timeToExpire: ttl * 1000 };
      }
    } catch (error) {
      logger.error("Redis rate limit store error:", error);
      // Fallback to allowing the request
      return { totalHits: 1 };
    }
  }

  async decrement(key: string): Promise<void> {
    const redisKey = this.prefix + key;

    try {
      const current = await redisClient.get(redisKey);
      if (current && parseInt(current) > 1) {
        await redisClient.getClient().decr(redisKey);
      } else {
        await redisClient.del(redisKey);
      }
    } catch (error) {
      logger.error("Redis rate limit decrement error:", error);
    }
  }

  async resetKey(key: string): Promise<void> {
    const redisKey = this.prefix + key;

    try {
      await redisClient.del(redisKey);
    } catch (error) {
      logger.error("Redis rate limit reset error:", error);
    }
  }
}

/**
 * Generate key for rate limiting based on IP and user
 */
const generateKey = (req: Request): string => {
  const userId = (req as any).user?.id;
  const ip = req.ip || req.connection.remoteAddress || "unknown";

  if (userId) {
    return `user:${userId}`;
  }

  return `ip:${ip}`;
};

/**
 * Custom message function for rate limit exceeded
 */
const rateLimitMessage = (req: Request, res: Response): any => {
  return {
    success: false,
    message: "Too many requests from this IP/user, please try again later.",
    retryAfter: Math.ceil(
      ((res.getHeader("X-RateLimit-Reset") as number) - Date.now()) / 1000
    ),
  };
};

/**
 * General API rate limiter
 */
export const generalRateLimit = rateLimit({
  windowMs: config.RATE_LIMIT_WINDOW_MS, // 15 minutes
  max: config.RATE_LIMIT_MAX_REQUESTS, // Limit each IP to 100 requests per windowMs
  message: rateLimitMessage,
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false, // Disable the `X-RateLimit-*` headers
  keyGenerator: generateKey,
  store: new RedisStore("general:") as any,
  skip: (req: Request) => {
    // Skip rate limiting for health checks
    return req.path === "/health" || req.path === "/status";
  },
});

/**
 * Strict rate limiter for authentication endpoints
 */
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5, // Limit each IP to 5 auth attempts per windowMs
  message: {
    success: false,
    message:
      "Too many authentication attempts, please try again in 15 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: generateKey,
  store: new RedisStore("auth:") as any,
  skipSuccessfulRequests: true, // Don't count successful requests
});

/**
 * Password reset rate limiter
 */
export const passwordResetRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // Limit password reset attempts
  message: {
    success: false,
    message: "Too many password reset attempts, please try again in 1 hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    // Use email for password reset limiting
    const email = req.body.email;
    return email ? `email:${email}` : generateKey(req);
  },
  store: new RedisStore("password-reset:") as any,
});

/**
 * Email verification rate limiter
 */
export const emailVerificationRateLimit = rateLimit({
  windowMs: 10 * 60 * 1000, // 10 minutes
  max: 3, // Limit verification email requests
  message: {
    success: false,
    message:
      "Too many verification email requests, please try again in 10 minutes.",
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: generateKey,
  store: new RedisStore("email-verify:") as any,
});

/**
 * File upload rate limiter
 */
export const fileUploadRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // Limit file uploads
  message: {
    success: false,
    message: "Too many file uploads, please try again later.",
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: generateKey,
  store: new RedisStore("upload:") as any,
});

/**
 * SMS rate limiter
 */
export const smsRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5, // Limit SMS sends
  message: {
    success: false,
    message: "Too many SMS requests, please try again in 1 hour.",
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: generateKey,
  store: new RedisStore("sms:") as any,
});

/**
 * API key rate limiter (for external integrations)
 */
export const apiKeyRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 1000, // Higher limit for API keys
  message: {
    success: false,
    message: "API rate limit exceeded.",
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req: Request) => {
    const apiKey = req.headers["x-api-key"] as string;
    return apiKey ? `api:${apiKey}` : generateKey(req);
  },
  store: new RedisStore("api:") as any,
});

/**
 * Critical operations rate limiter (like release events)
 */
export const criticalOperationsRateLimit = rateLimit({
  windowMs: 24 * 60 * 60 * 1000, // 24 hours
  max: 3, // Very limited for critical operations
  message: {
    success: false,
    message: "Critical operation limit reached, please contact support.",
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: generateKey,
  store: new RedisStore("critical:") as any,
});

/**
 * Progressive rate limiter that increases restrictions based on user behavior
 */
export const progressiveRateLimit = (
  req: Request,
  res: Response,
  next: any
) => {
  const key = generateKey(req);

  // This is a simplified progressive rate limiting
  // In a real implementation, you'd track user behavior patterns
  generalRateLimit(req, res, next);
};

/**
 * Whitelist rate limiter bypass for trusted IPs
 */
export const whitelistRateLimit = (trustedIPs: string[] = []) => {
  return (req: Request, res: Response, next: any) => {
    const clientIP = req.ip || req.connection.remoteAddress;

    if (trustedIPs.includes(clientIP || "")) {
      next();
    } else {
      generalRateLimit(req, res, next);
    }
  };
};

/**
 * Dynamic rate limiter based on user tier/subscription
 */
export const dynamicRateLimit = (req: Request, res: Response, next: any) => {
  const user = (req as any).user;
  let maxRequests = config.RATE_LIMIT_MAX_REQUESTS;

  // Adjust limits based on user tier (if implemented)
  if (user?.tier === "premium") {
    maxRequests *= 2;
  } else if (user?.tier === "enterprise") {
    maxRequests *= 5;
  }

  const customRateLimit = rateLimit({
    windowMs: config.RATE_LIMIT_WINDOW_MS,
    max: maxRequests,
    message: rateLimitMessage,
    keyGenerator: generateKey,
    store: new RedisStore("dynamic:") as any,
  });

  customRateLimit(req, res, next);
};
