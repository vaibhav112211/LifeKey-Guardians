import { UserModel } from "../models/User";
import { AssignmentModel } from "../models/Assignment";
import { ReleaseEventModel } from "../models/ReleaseEvent";
import {
  ReleaseTriggerType,
  ReleaseStatus,
  ContactPreference,
} from "../types/custom.types";
import emailService from "./emailService";
import smsService from "./smsService";
import encryptionService from "./encryptionService";
import config from "../config/env";
import logger from "../utils/logger";

export interface ReleaseAssignmentData {
  assignmentId: string;
  nomineeId: string;
  nomineeName: string;
  nomineeEmail: string;
  nomineePhone?: string;
  contactPreference: ContactPreference;
  assetTitle: string;
  assetType: string;
  encryptedPassword?: string;
  encryptedRecoveryCodes?: string;
  accessInstructions?: string;
  message?: string;
  percentage: number;
}

class ReleaseService {
  /**
   * Initiate a release event
   */
  async initiateRelease(
    userId: string,
    triggerType: ReleaseTriggerType,
    triggerSource: string,
    verificationData?: string
  ): Promise<any> {
    try {
      // Check if there's already an active release for this user
      const existingRelease = await ReleaseEventModel.findActiveReleaseEvent(
        userId
      );
      if (existingRelease) {
        throw new Error(
          "There is already an active release process for this user"
        );
      }

      // Create the release event
      const releaseEvent = await ReleaseEventModel.create(
        userId,
        triggerType,
        triggerSource,
        verificationData
      );

      // Get user information
      const user = await UserModel.findById(userId);
      if (!user) {
        throw new Error("User not found");
      }

      // Handle different trigger types
      switch (triggerType) {
        case ReleaseTriggerType.DEATH_REGISTRY:
          await this.handleDeathRegistryRelease(releaseEvent.id, user);
          break;

        case ReleaseTriggerType.INACTIVITY:
          await this.handleInactivityRelease(releaseEvent.id, user);
          break;

        case ReleaseTriggerType.MANUAL:
          await this.handleManualRelease(releaseEvent.id, user);
          break;

        case ReleaseTriggerType.EMERGENCY_CONTACT:
          await this.handleEmergencyContactRelease(releaseEvent.id, user);
          break;
      }

      logger.info("Release initiated successfully:", {
        releaseEventId: releaseEvent.id,
        userId,
        triggerType,
      });

      return releaseEvent;
    } catch (error) {
      logger.error("Failed to initiate release:", error);
      throw error;
    }
  }

  /**
   * Process a confirmed release
   */
  async processRelease(releaseEventId: string): Promise<void> {
    try {
      const releaseEvent = await ReleaseEventModel.findById(releaseEventId);
      if (!releaseEvent) {
        throw new Error("Release event not found");
      }

      if (releaseEvent.status !== ReleaseStatus.CONFIRMED) {
        throw new Error("Release event is not in confirmed status");
      }

      // Update status to processing
      await ReleaseEventModel.updateStatus(
        releaseEventId,
        ReleaseStatus.PROCESSING
      );

      // Get user assignments for release
      const assignments = await AssignmentModel.findAssignmentsForRelease(
        releaseEvent.user_id
      );

      if (assignments.length === 0) {
        logger.warn("No assignments found for release:", { releaseEventId });
        await ReleaseEventModel.updateStatus(
          releaseEventId,
          ReleaseStatus.COMPLETED
        );
        return;
      }

      // Process each assignment
      const releaseData: ReleaseAssignmentData[] = [];

      for (const assignment of assignments) {
        const assignmentData: ReleaseAssignmentData = {
          assignmentId: assignment.id,
          nomineeId: assignment.nominee_id,
          nomineeName: `${assignment.first_name} ${assignment.last_name}`,
          nomineeEmail: assignment.nominee_email,
          nomineePhone: assignment.nominee_phone,
          contactPreference: assignment.contact_preference,
          assetTitle: assignment.asset_title,
          assetType: assignment.asset_type,
          encryptedPassword: assignment.encrypted_password,
          encryptedRecoveryCodes: assignment.encrypted_recovery_codes,
          accessInstructions: assignment.access_instructions,
          message: assignment.message,
          percentage: assignment.percentage,
        };

        releaseData.push(assignmentData);
      }

      // Group assignments by nominee for notification
      const nomineeGroups = this.groupAssignmentsByNominee(releaseData);

      // Send notifications to each nominee
      for (const [nomineeId, nomineeAssignments] of nomineeGroups.entries()) {
        await this.notifyNominee(nomineeAssignments, releaseEventId);
      }

      // Mark release as completed
      await ReleaseEventModel.updateStatus(
        releaseEventId,
        ReleaseStatus.COMPLETED
      );

      logger.info("Release processed successfully:", {
        releaseEventId,
        assignmentsProcessed: assignments.length,
      });
    } catch (error) {
      logger.error("Failed to process release:", error);

      // Mark release as failed
      if (releaseEventId) {
        await ReleaseEventModel.updateStatus(
          releaseEventId,
          ReleaseStatus.FAILED
        );
      }

      throw error;
    }
  }

  /**
   * Cancel a release event
   */
  async cancelRelease(releaseEventId: string, reason?: string): Promise<void> {
    try {
      await ReleaseEventModel.cancel(releaseEventId, reason);
      logger.info("Release cancelled:", { releaseEventId, reason });
    } catch (error) {
      logger.error("Failed to cancel release:", error);
      throw error;
    }
  }

  /**
   * Confirm a release event
   */
  async confirmRelease(releaseEventId: string): Promise<void> {
    try {
      const releaseEvent = await ReleaseEventModel.findById(releaseEventId);
      if (!releaseEvent) {
        throw new Error("Release event not found");
      }

      // Set delay if required
      const user = await UserModel.findById(releaseEvent.user_id);
      if (user && config.RELEASE_CONFIRMATION_REQUIRED) {
        const delayHours =
          user.release_delay_hours || config.RELEASE_DELAY_HOURS;
        await ReleaseEventModel.setReleaseDelay(releaseEventId, delayHours);
      }

      await ReleaseEventModel.updateStatus(
        releaseEventId,
        ReleaseStatus.CONFIRMED
      );

      logger.info("Release confirmed:", { releaseEventId });
    } catch (error) {
      logger.error("Failed to confirm release:", error);
      throw error;
    }
  }

  /**
   * Handle death registry triggered release
   */
  private async handleDeathRegistryRelease(
    releaseEventId: string,
    user: any
  ): Promise<void> {
    // Mark user as deceased
    await UserModel.markAsDeceased(user.id, "death_registry_api");

    // Immediately confirm the release for death registry triggers
    await this.confirmRelease(releaseEventId);
  }

  /**
   * Handle inactivity triggered release
   */
  private async handleInactivityRelease(
    releaseEventId: string,
    user: any
  ): Promise<void> {
    // Notify emergency contact if available
    if (user.emergency_contact_email) {
      const verificationLink = `${
        config.CLIENT_BASE_URL || "https://app.lifekey.com"
      }/verify-status/${releaseEventId}`;

      await emailService.sendEmergencyContactNotification(
        user.emergency_contact_email,
        "Emergency Contact", // We don't store emergency contact name
        `${user.first_name} ${user.last_name}`,
        verificationLink
      );

      if (user.emergency_contact_phone) {
        await smsService.sendEmergencyContactSMS(
          user.emergency_contact_phone,
          "Emergency Contact",
          `${user.first_name} ${user.last_name}`,
          verificationLink
        );
      }

      await ReleaseEventModel.setEmergencyContactNotified(releaseEventId);
      await ReleaseEventModel.updateStatus(
        releaseEventId,
        ReleaseStatus.VERIFICATION_REQUIRED
      );
    } else {
      // No emergency contact, proceed directly to confirmation
      await this.confirmRelease(releaseEventId);
    }
  }

  /**
   * Handle manual triggered release
   */
  private async handleManualRelease(
    releaseEventId: string,
    user: any
  ): Promise<void> {
    // Manual releases require immediate confirmation
    await this.confirmRelease(releaseEventId);
  }

  /**
   * Handle emergency contact triggered release
   */
  private async handleEmergencyContactRelease(
    releaseEventId: string,
    user: any
  ): Promise<void> {
    // Emergency contact confirmation, proceed to release
    await this.confirmRelease(releaseEventId);
  }

  /**
   * Group assignments by nominee
   */
  private groupAssignmentsByNominee(
    assignments: ReleaseAssignmentData[]
  ): Map<string, ReleaseAssignmentData[]> {
    const groups = new Map<string, ReleaseAssignmentData[]>();

    assignments.forEach((assignment) => {
      const existing = groups.get(assignment.nomineeId) || [];
      existing.push(assignment);
      groups.set(assignment.nomineeId, existing);
    });

    return groups;
  }

  /**
   * Notify nominee of asset access
   */
  private async notifyNominee(
    assignments: ReleaseAssignmentData[],
    releaseEventId: string
  ): Promise<void> {
    if (assignments.length === 0) return;

    const nominee = assignments[0]; // Get nominee info from first assignment
    const assets = assignments.map((a) => ({
      title: a.assetTitle,
      type: a.assetType,
    }));
    const accessLink = `${
      config.CLIENT_BASE_URL || "https://app.lifekey.com"
    }/access/${releaseEventId}/${nominee.nomineeId}`;

    try {
      // Send email notification
      await emailService.sendReleaseNotificationEmail(
        nominee.nomineeEmail,
        nominee.nomineeName,
        "Deceased User", // We would need to get owner name from context
        assets,
        accessLink
      );

      // Send SMS if preferred or as backup
      if (
        nominee.nomineePhone &&
        (nominee.contactPreference === ContactPreference.PHONE ||
          nominee.contactPreference === ContactPreference.BOTH)
      ) {
        await smsService.sendReleaseNotificationSMS(
          nominee.nomineePhone,
          nominee.nomineeName,
          "Deceased User",
          accessLink
        );
      }

      logger.info("Nominee notified successfully:", {
        nomineeId: nominee.nomineeId,
        releaseEventId,
        assetsCount: assignments.length,
      });
    } catch (error) {
      logger.error("Failed to notify nominee:", error);
      // Don't throw error, continue with other nominees
    }
  }

  /**
   * Get decrypted asset data for nominee access
   */
  async getDecryptedAssetData(
    assignmentId: string,
    nomineeId: string
  ): Promise<any> {
    try {
      const assignment = await AssignmentModel.findById(assignmentId);
      if (!assignment || assignment.nominee_id !== nomineeId) {
        throw new Error("Assignment not found or access denied");
      }

      // Decrypt sensitive data
      const decryptedData = {
        assetTitle: assignment.asset_title,
        assetType: assignment.asset_type,
        accessInstructions: assignment.access_instructions,
        message: assignment.message,
        percentage: assignment.percentage,
      };

      // Only decrypt password and recovery codes if they exist
      if (assignment.encrypted_password) {
        try {
          decryptedData.password = encryptionService.decryptFromString(
            assignment.encrypted_password
          );
        } catch (error) {
          logger.warn(
            "Failed to decrypt password for assignment:",
            assignmentId
          );
        }
      }

      if (assignment.encrypted_recovery_codes) {
        try {
          decryptedData.recoveryCodes = encryptionService.decryptFromString(
            assignment.encrypted_recovery_codes
          );
        } catch (error) {
          logger.warn(
            "Failed to decrypt recovery codes for assignment:",
            assignmentId
          );
        }
      }

      return decryptedData;
    } catch (error) {
      logger.error("Failed to get decrypted asset data:", error);
      throw error;
    }
  }

  /**
   * Monitor and process pending releases
   */
  async processPendingReleases(): Promise<void> {
    try {
      const pendingReleases = await ReleaseEventModel.findPendingReleases();

      for (const release of pendingReleases) {
        await this.processRelease(release.id);
      }

      logger.info("Processed pending releases:", {
        count: pendingReleases.length,
      });
    } catch (error) {
      logger.error("Failed to process pending releases:", error);
    }
  }
}

export default new ReleaseService();
