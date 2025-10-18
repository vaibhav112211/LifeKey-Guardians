import jwt from "jsonwebtoken";
import config from "../config/env";

/**
 * Generate JWT token
 */
export const generateToken = (
  payload: object,
  expiresIn: string = config.JWT_EXPIRES_IN
): string => {
  return jwt.sign(payload, config.JWT_SECRET, { expiresIn });
};

/**
 * Generate refresh token
 */
export const generateRefreshToken = (payload: object): string => {
  return jwt.sign({ ...payload, type: "refresh" }, config.JWT_REFRESH_SECRET, {
    expiresIn: config.JWT_REFRESH_EXPIRES_IN,
  });
};

/**
 * Verify JWT token
 */
export const verifyToken = (token: string): any => {
  return jwt.verify(token, config.JWT_SECRET);
};

/**
 * Verify refresh token
 */
export const verifyRefreshToken = (token: string): any => {
  return jwt.verify(token, config.JWT_REFRESH_SECRET);
};

/**
 * Decode token without verification
 */
export const decodeToken = (token: string): any => {
  return jwt.decode(token);
};

/**
 * Extract token from Authorization header
 */
export const extractTokenFromHeader = (
  authHeader: string | undefined
): string | null => {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }
  return authHeader.substring(7);
};
