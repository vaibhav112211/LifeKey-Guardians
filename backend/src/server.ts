import "dotenv/config";
import App from "./app";
import config from "./config/env";
import logger from "./utils/logger";

const app = new App();

// Graceful shutdown handling
const gracefulShutdown = async (signal: string) => {
  logger.info(`Received ${signal}. Starting graceful shutdown...`);

  try {
    await app.shutdown();
    logger.info("Graceful shutdown completed successfully");
    process.exit(0);
  } catch (error) {
    logger.error("Error during graceful shutdown:", error);
    process.exit(1);
  }
};

// Handle process signals
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

// Handle uncaught exceptions
process.on("uncaughtException", (error: Error) => {
  logger.error("Uncaught Exception:", error);
  gracefulShutdown("uncaughtException");
});

// Handle unhandled promise rejections
process.on("unhandledRejection", (reason: any, promise: Promise<any>) => {
  logger.error("Unhandled Rejection at:", promise, "reason:", reason);
  gracefulShutdown("unhandledRejection");
});

// Start the server
const startServer = async () => {
  try {
    // Initialize the application
    await app.initialize();

    // Start listening on the specified port
    const server = app.app.listen(config.PORT, () => {
      logger.info(`
🚀 LifeKey API Server Started
📍 Environment: ${config.NODE_ENV}
🔗 URL: http://localhost:${config.PORT}
📊 Health Check: http://localhost:${config.PORT}/health
📋 API Status: http://localhost:${config.PORT}/api/status
📚 API Info: http://localhost:${config.PORT}/api/v1
⏰ Started at: ${new Date().toISOString()}
      `);
    });

    // Set server timeout
    server.timeout = 30000; // 30 seconds

    // Handle server errors
    server.on("error", (error: NodeJS.ErrnoException) => {
      if (error.syscall !== "listen") {
        throw error;
      }

      const bind =
        typeof config.PORT === "string"
          ? "Pipe " + config.PORT
          : "Port " + config.PORT;

      switch (error.code) {
        case "EACCES":
          logger.error(`${bind} requires elevated privileges`);
          process.exit(1);
          break;
        case "EADDRINUSE":
          logger.error(`${bind} is already in use`);
          process.exit(1);
          break;
        default:
          throw error;
      }
    });

    return server;
  } catch (error) {
    logger.error("Failed to start server:", error);
    process.exit(1);
  }
};

// Start the application
startServer().catch((error) => {
  logger.error("Startup error:", error);
  process.exit(1);
});

export default app;
