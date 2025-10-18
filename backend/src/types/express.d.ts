import { Request } from "express";

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        first_name: string;
        last_name: string;
        is_verified: boolean;
        two_factor_enabled: boolean;
      };
      fileValidationError?: string;
    }
  }
}

export {};
