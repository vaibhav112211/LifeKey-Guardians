import dotenv from "dotenv";

dotenv.config();

interface Config {
  // Server Configuration
  NODE_ENV: string;
  PORT: number;

  // Database Configuration
  DB_HOST: string;
  DB_PORT: number;
  DB_NAME: string;
  DB_USER: string;
  DB_PASSWORD: string;
  DB_SSL: boolean;

  // Redis Configuration
  REDIS_URL: string;
  REDIS_PASSWORD?: string;

  // JWT Configuration
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  JWT_REFRESH_SECRET: string;
  JWT_REFRESH_EXPIRES_IN: string;

  // Encryption Configuration
  ENCRYPTION_KEY: string;
  ENCRYPTION_ALGORITHM: string;

  // Email Configuration
  EMAIL_SERVICE: string;
  EMAIL_HOST: string;
  EMAIL_PORT: number;
  EMAIL_USER: string;
  EMAIL_PASSWORD: string;
  EMAIL_FROM: string;

  // SMS Configuration (Twilio)
  TWILIO_ACCOUNT_SID: string;
  TWILIO_AUTH_TOKEN: string;
  TWILIO_PHONE_NUMBER: string;

  // AWS Configuration
  AWS_ACCESS_KEY_ID: string;
  AWS_SECRET_ACCESS_KEY: string;
  AWS_REGION: string;
  AWS_S3_BUCKET: string;

  // Rate Limiting
  RATE_LIMIT_WINDOW_MS: number;
  RATE_LIMIT_MAX_REQUESTS: number;

  // Session Configuration
  SESSION_SECRET: string;
  SESSION_NAME: string;

  // Two-Factor Authentication
  TWO_FA_SERVICE_NAME: string;
  TWO_FA_ISSUER: string;

  // External APIs
  DEATH_REGISTRY_API_KEY: string;
  DEATH_REGISTRY_API_URL: string;

  // File Upload
  MAX_FILE_SIZE: number;
  ALLOWED_FILE_TYPES: string[];

  // Logging
  LOG_LEVEL: string;
  LOG_FILE_PATH: string;

  // Monitoring
  INACTIVITY_THRESHOLD_DAYS: number;
  EMERGENCY_CONTACT_GRACE_PERIOD_DAYS: number;

  // Release Mechanism
  RELEASE_CONFIRMATION_REQUIRED: boolean;
  RELEASE_DELAY_HOURS: number;
}

const config: Config = {
  NODE_ENV: process.env.NODE_ENV || "development",
  PORT: parseInt(process.env.PORT || "3001", 10),

  DB_HOST: process.env.DB_HOST || "localhost",
  DB_PORT: parseInt(process.env.DB_PORT || "5432", 10),
  DB_NAME: process.env.DB_NAME || "lifekey_db",
  DB_USER: process.env.DB_USER || "postgres",
  DB_PASSWORD: process.env.DB_PASSWORD || "",
  DB_SSL: process.env.DB_SSL === "true",

  REDIS_URL: process.env.REDIS_URL || "redis://localhost:6379",
  REDIS_PASSWORD: process.env.REDIS_PASSWORD,

  JWT_SECRET: process.env.JWT_SECRET || "fallback-secret-change-in-production",
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || "24h",
  JWT_REFRESH_SECRET:
    process.env.JWT_REFRESH_SECRET ||
    "fallback-refresh-secret-change-in-production",
  JWT_REFRESH_EXPIRES_IN: process.env.JWT_REFRESH_EXPIRES_IN || "7d",

  ENCRYPTION_KEY:
    process.env.ENCRYPTION_KEY || "fallback-32-char-key-change-prod",
  ENCRYPTION_ALGORITHM: process.env.ENCRYPTION_ALGORITHM || "aes-256-gcm",

  EMAIL_SERVICE: process.env.EMAIL_SERVICE || "gmail",
  EMAIL_HOST: process.env.EMAIL_HOST || "smtp.gmail.com",
  EMAIL_PORT: parseInt(process.env.EMAIL_PORT || "587", 10),
  EMAIL_USER: process.env.EMAIL_USER || "",
  EMAIL_PASSWORD: process.env.EMAIL_PASSWORD || "",
  EMAIL_FROM: process.env.EMAIL_FROM || "noreply@lifekey.com",

  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID || "",
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN || "",
  TWILIO_PHONE_NUMBER: process.env.TWILIO_PHONE_NUMBER || "",

  AWS_ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID || "",
  AWS_SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY || "",
  AWS_REGION: process.env.AWS_REGION || "us-east-1",
  AWS_S3_BUCKET: process.env.AWS_S3_BUCKET || "lifekey-storage",

  RATE_LIMIT_WINDOW_MS: parseInt(
    process.env.RATE_LIMIT_WINDOW_MS || "900000",
    10
  ),
  RATE_LIMIT_MAX_REQUESTS: parseInt(
    process.env.RATE_LIMIT_MAX_REQUESTS || "100",
    10
  ),

  SESSION_SECRET: process.env.SESSION_SECRET || "fallback-session-secret",
  SESSION_NAME: process.env.SESSION_NAME || "lifekey_session",

  TWO_FA_SERVICE_NAME: process.env.TWO_FA_SERVICE_NAME || "LifeKey",
  TWO_FA_ISSUER: process.env.TWO_FA_ISSUER || "LifeKey Digital Will Platform",

  DEATH_REGISTRY_API_KEY: process.env.DEATH_REGISTRY_API_KEY || "",
  DEATH_REGISTRY_API_URL:
    process.env.DEATH_REGISTRY_API_URL || "https://api.deathregistry.gov/v1",

  MAX_FILE_SIZE: parseInt(process.env.MAX_FILE_SIZE || "10485760", 10), // 10MB
  ALLOWED_FILE_TYPES: (
    process.env.ALLOWED_FILE_TYPES || "pdf,doc,docx,jpg,jpeg,png,txt"
  ).split(","),

  LOG_LEVEL: process.env.LOG_LEVEL || "info",
  LOG_FILE_PATH: process.env.LOG_FILE_PATH || "./logs/app.log",

  INACTIVITY_THRESHOLD_DAYS: parseInt(
    process.env.INACTIVITY_THRESHOLD_DAYS || "60",
    10
  ),
  EMERGENCY_CONTACT_GRACE_PERIOD_DAYS: parseInt(
    process.env.EMERGENCY_CONTACT_GRACE_PERIOD_DAYS || "7",
    10
  ),

  RELEASE_CONFIRMATION_REQUIRED:
    process.env.RELEASE_CONFIRMATION_REQUIRED === "true",
  RELEASE_DELAY_HOURS: parseInt(process.env.RELEASE_DELAY_HOURS || "48", 10),
};

export default config;
