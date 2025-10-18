export interface User {
  id: string;
  email: string;
  password_hash: string;
  first_name: string;
  last_name: string;
  phone_number?: string;
  date_of_birth: Date;
  profile_picture_url?: string;
  is_verified: boolean;
  two_factor_enabled: boolean;
  two_factor_secret?: string;
  last_login_at?: Date;
  last_activity_at?: Date;
  emergency_contact_email?: string;
  emergency_contact_phone?: string;
  inactivity_threshold_days: number;
  release_delay_hours: number;
  is_deceased: boolean;
  death_verified_at?: Date;
  death_verification_source?: string;
  created_at: Date;
  updated_at: Date;
}

export interface Asset {
  id: string;
  user_id: string;
  type: AssetType;
  title: string;
  description?: string;
  account_email?: string;
  account_username?: string;
  encrypted_password?: string;
  encrypted_recovery_codes?: string;
  website_url?: string;
  additional_info?: string;
  file_urls?: string[];
  estimated_value?: number;
  currency?: string;
  category: AssetCategory;
  priority: AssetPriority;
  requires_2fa: boolean;
  backup_codes?: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface Nominee {
  id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone_number?: string;
  relationship: string;
  address?: string;
  date_of_birth?: Date;
  identification_number?: string;
  is_verified: boolean;
  verification_token?: string;
  verification_expires_at?: Date;
  contact_preference: ContactPreference;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface Assignment {
  id: string;
  user_id: string;
  asset_id: string;
  nominee_id: string;
  percentage: number;
  conditions?: string;
  message?: string;
  access_instructions?: string;
  requires_confirmation: boolean;
  delay_hours: number;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface ReleaseEvent {
  id: string;
  user_id: string;
  trigger_type: ReleaseTriggerType;
  trigger_source: string;
  status: ReleaseStatus;
  initiated_at: Date;
  confirmed_at?: Date;
  released_at?: Date;
  cancelled_at?: Date;
  verification_data?: string;
  emergency_contact_notified_at?: Date;
  emergency_contact_response?: string;
  release_delay_until?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface ReleaseAssignment {
  id: string;
  release_event_id: string;
  assignment_id: string;
  nominee_id: string;
  asset_id: string;
  status: ReleaseAssignmentStatus;
  access_granted_at?: Date;
  nominee_notified_at?: Date;
  nominee_acknowledged_at?: Date;
  decrypted_data?: string;
  access_instructions?: string;
  created_at: Date;
  updated_at: Date;
}

export interface AuditLog {
  id: string;
  user_id?: string;
  action: string;
  resource_type: string;
  resource_id?: string;
  old_values?: string;
  new_values?: string;
  ip_address?: string;
  user_agent?: string;
  created_at: Date;
}

// Enums
export enum AssetType {
  EMAIL = "email",
  SOCIAL_MEDIA = "social_media",
  BANK_ACCOUNT = "bank_account",
  CRYPTO_WALLET = "crypto_wallet",
  CLOUD_STORAGE = "cloud_storage",
  SUBSCRIPTION = "subscription",
  DOMAIN = "domain",
  NFT = "nft",
  INVESTMENT = "investment",
  INSURANCE = "insurance",
  UTILITY = "utility",
  OTHER = "other",
}

export enum AssetCategory {
  FINANCIAL = "financial",
  DIGITAL = "digital",
  PERSONAL = "personal",
  BUSINESS = "business",
  LEGAL = "legal",
}

export enum AssetPriority {
  HIGH = "high",
  MEDIUM = "medium",
  LOW = "low",
}

export enum ContactPreference {
  EMAIL = "email",
  PHONE = "phone",
  BOTH = "both",
}

export enum ReleaseTriggerType {
  DEATH_REGISTRY = "death_registry",
  INACTIVITY = "inactivity",
  MANUAL = "manual",
  EMERGENCY_CONTACT = "emergency_contact",
}

export enum ReleaseStatus {
  PENDING = "pending",
  VERIFICATION_REQUIRED = "verification_required",
  CONFIRMED = "confirmed",
  PROCESSING = "processing",
  COMPLETED = "completed",
  CANCELLED = "cancelled",
  FAILED = "failed",
}

export enum ReleaseAssignmentStatus {
  PENDING = "pending",
  GRANTED = "granted",
  ACCESSED = "accessed",
  FAILED = "failed",
}

// Create User Data Transfer Objects
export interface CreateUserDTO {
  email: string;
  password: string;
  first_name: string;
  last_name: string;
  phone_number?: string;
  date_of_birth: Date;
  emergency_contact_email?: string;
  emergency_contact_phone?: string;
}

export interface UpdateUserDTO {
  first_name?: string;
  last_name?: string;
  phone_number?: string;
  profile_picture_url?: string;
  emergency_contact_email?: string;
  emergency_contact_phone?: string;
  inactivity_threshold_days?: number;
  release_delay_hours?: number;
}

export interface CreateAssetDTO {
  type: AssetType;
  title: string;
  description?: string;
  account_email?: string;
  account_username?: string;
  password?: string;
  recovery_codes?: string;
  website_url?: string;
  additional_info?: string;
  estimated_value?: number;
  currency?: string;
  category: AssetCategory;
  priority: AssetPriority;
  requires_2fa: boolean;
  backup_codes?: string;
}

export interface CreateNomineeDTO {
  first_name: string;
  last_name: string;
  email: string;
  phone_number?: string;
  relationship: string;
  address?: string;
  date_of_birth?: Date;
  identification_number?: string;
  contact_preference: ContactPreference;
}

export interface CreateAssignmentDTO {
  asset_id: string;
  nominee_id: string;
  percentage: number;
  conditions?: string;
  message?: string;
  access_instructions?: string;
  requires_confirmation: boolean;
  delay_hours: number;
}
