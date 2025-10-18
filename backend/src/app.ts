import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import cookieParser from "cookie-parser";
import session from "express-session";
import connectRedis from "connect-redis";

import config from "./config/env";
import database from "./config/database";
import redisClient from "./config/redis";
import logger from "./utils/logger";

// Import middleware
import {
  errorHandler,
  notFoundHandler,
} from "./middleware/errorHandler.middleware";
import { generalRateLimit } from "./middleware/rateLimit.middleware";

// Import routes
import authRoutes from "./routes/auth.routes";
import assetRoutes from "./routes/asset.routes";
import nomineeRoutes from "./routes/nominee.routes";
import assignmentRoutes from "./routes/assignment.routes";
import releaseRoutes from "./routes/release.routes";

class App {
  public app: express.Application;

  constructor() {
    this.app = express();
    this.initializeMiddleware();
    this.initializeRoutes();
    this.initializeErrorHandling();
  }

  private initializeMiddleware(): void {
    // Security middleware
    this.app.use(
      helmet({
        contentSecurityPolicy: {
          directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'"],
            scriptSrc: ["'self'"],
            imgSrc: ["'self'", "data:", "https:"],
          },
        },
        hsts: {
          maxAge: 31536000,
          includeSubDomains: true,
          preload: true,
        },
      })
    );

    // CORS configuration
    this.app.use(
      cors({
        origin:
          config.NODE_ENV === "production"
            ? ["https://yourdomain.com", "https://app.yourdomain.com"]
            : ["http://localhost:3000", "http://localhost:3001"],
        credentials: true,
        methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
        allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
      })
    );

    // Compression middleware
    this.app.use(compression());

    // Body parsing middleware
    this.app.use(express.json({ limit: "10mb" }));
    this.app.use(express.urlencoded({ extended: true, limit: "10mb" }));

    // Cookie parser
    this.app.use(cookieParser());

    // Session configuration with Redis store
    const RedisStore = connectRedis(session);
    this.app.use(
      session({
        store: new RedisStore({ client: redisClient.getClient() as any }),
        secret: config.SESSION_SECRET,
        name: config.SESSION_NAME,
        resave: false,
        saveUninitialized: false,
        cookie: {
          secure: config.NODE_ENV === "production",
          httpOnly: true,
          maxAge: 24 * 60 * 60 * 1000, // 24 hours
          sameSite: "strict",
        },
      })
    );

    // Rate limiting
    this.app.use(generalRateLimit);

    // Request logging
    this.app.use((req, res, next) => {
      logger.info(`${req.method} ${req.path}`, {
        ip: req.ip,
        userAgent: req.get("User-Agent"),
        userId: (req as any).user?.id,
      });
      next();
    });

    // Health check endpoint
    this.app.get("/health", (req, res) => {
      res.status(200).json({
        status: "OK",
        timestamp: new Date().toISOString(),
        uptime: process.uptime(),
        environment: config.NODE_ENV,
      });
    });

    // API status endpoint
    this.app.get("/api/status", async (req, res) => {
      try {
        const dbStatus = await database.testConnection();
        const redisStatus = await redisClient.testConnection();

        res.status(200).json({
          status: "OK",
          services: {
            database: dbStatus ? "connected" : "disconnected",
            redis: redisStatus ? "connected" : "disconnected",
          },
          timestamp: new Date().toISOString(),
        });
      } catch (error) {
        res.status(503).json({
          status: "Service Unavailable",
          error: "Unable to connect to required services",
          timestamp: new Date().toISOString(),
        });
      }
    });
  }

  private initializeRoutes(): void {
    // API base path
    const apiPrefix = "/api/v1";

    // Mount routes
    this.app.use(`${apiPrefix}/auth`, authRoutes);
    this.app.use(`${apiPrefix}/assets`, assetRoutes);
    this.app.use(`${apiPrefix}/nominees`, nomineeRoutes);
    this.app.use(`${apiPrefix}/assignments`, assignmentRoutes);
    this.app.use(`${apiPrefix}/releases`, releaseRoutes);

    // API info endpoint
    this.app.get(`${apiPrefix}`, (req, res) => {
      res.json({
        name: "LifeKey API",
        version: "1.0.0",
        description: "Digital Will & Asset Transfer Platform API",
        endpoints: {
          auth: `${apiPrefix}/auth`,
          assets: `${apiPrefix}/assets`,
          nominees: `${apiPrefix}/nominees`,
          assignments: `${apiPrefix}/assignments`,
          releases: `${apiPrefix}/releases`,
        },
        documentation: `${apiPrefix}/docs`,
        timestamp: new Date().toISOString(),
      });
    });
  }

  private initializeErrorHandling(): void {
    // 404 handler for undefined routes
    this.app.use(notFoundHandler);

    // Global error handler
    this.app.use(errorHandler);
  }

  public async initialize(): Promise<void> {
    try {
      // Test database connection
      const dbConnected = await database.testConnection();
      if (!dbConnected) {
        throw new Error("Database connection failed");
      }

      // Connect to Redis
      await redisClient.connect();
      const redisConnected = await redisClient.testConnection();
      if (!redisConnected) {
        throw new Error("Redis connection failed");
      }

      logger.info("All services initialized successfully");
    } catch (error) {
      logger.error("Failed to initialize services:", error);
      throw error;
    }
  }

  public async shutdown(): Promise<void> {
    try {
      await database.close();
      await redisClient.disconnect();
      logger.info("All services shut down successfully");
    } catch (error) {
      logger.error("Error during shutdown:", error);
      throw error;
    }
  }
}

export default App;
