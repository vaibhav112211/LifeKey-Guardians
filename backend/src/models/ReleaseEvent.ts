import database from "../config/database";
import {
  ReleaseEvent,
  ReleaseTriggerType,
  ReleaseStatus,
} from "../types/custom.types";
import { v4 as uuidv4 } from "uuid";

export class ReleaseEventModel {
  static async create(
    userId: string,
    triggerType: ReleaseTriggerType,
    triggerSource: string,
    verificationData?: string
  ): Promise<ReleaseEvent> {
    const id = uuidv4();

    const query = `
      INSERT INTO release_events (
        id, user_id, trigger_type, trigger_source, status, initiated_at,
        verification_data, created_at, updated_at
      ) 
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING *
    `;

    const now = new Date();
    const values = [
      id,
      userId,
      triggerType,
      triggerSource,
      ReleaseStatus.PENDING,
      now,
      verificationData,
      now,
      now,
    ];

    const result = await database.query(query, values);
    return result.rows[0];
  }

  static async findById(id: string): Promise<ReleaseEvent | null> {
    const query = "SELECT * FROM release_events WHERE id = $1";
    const result = await database.query(query, [id]);
    return result.rows[0] || null;
  }

  static async findByUserId(
    userId: string,
    limit: number = 10
  ): Promise<ReleaseEvent[]> {
    const query = `
      SELECT * FROM release_events 
      WHERE user_id = $1
      ORDER BY initiated_at DESC
      LIMIT $2
    `;
    const result = await database.query(query, [userId, limit]);
    return result.rows;
  }

  static async findActiveReleaseEvent(
    userId: string
  ): Promise<ReleaseEvent | null> {
    const query = `
      SELECT * FROM release_events 
      WHERE user_id = $1 
        AND status IN ('pending', 'verification_required', 'confirmed', 'processing')
      ORDER BY initiated_at DESC
      LIMIT 1
    `;
    const result = await database.query(query, [userId]);
    return result.rows[0] || null;
  }

  static async updateStatus(
    id: string,
    status: ReleaseStatus
  ): Promise<ReleaseEvent | null> {
    const updateFields = ["status = $1", "updated_at = $2"];
    const values = [status, new Date()];
    let paramCounter = 3;

    // Add timestamp fields based on status
    switch (status) {
      case ReleaseStatus.CONFIRMED:
        updateFields.push(`confirmed_at = $${paramCounter}`);
        values.push(new Date());
        paramCounter++;
        break;
      case ReleaseStatus.COMPLETED:
        updateFields.push(`released_at = $${paramCounter}`);
        values.push(new Date());
        paramCounter++;
        break;
      case ReleaseStatus.CANCELLED:
        updateFields.push(`cancelled_at = $${paramCounter}`);
        values.push(new Date());
        paramCounter++;
        break;
    }

    values.push(id);

    const query = `
      UPDATE release_events 
      SET ${updateFields.join(", ")}
      WHERE id = $${paramCounter}
      RETURNING *
    `;

    const result = await database.query(query, values);
    return result.rows[0] || null;
  }

  static async setEmergencyContactNotified(
    id: string,
    response?: string
  ): Promise<void> {
    const query = `
      UPDATE release_events 
      SET emergency_contact_notified_at = $1, 
          emergency_contact_response = $2, 
          updated_at = $3
      WHERE id = $4
    `;
    await database.query(query, [new Date(), response, new Date(), id]);
  }

  static async setReleaseDelay(id: string, delayHours: number): Promise<void> {
    const delayUntil = new Date();
    delayUntil.setHours(delayUntil.getHours() + delayHours);

    const query = `
      UPDATE release_events 
      SET release_delay_until = $1, updated_at = $2
      WHERE id = $3
    `;
    await database.query(query, [delayUntil, new Date(), id]);
  }

  static async findPendingReleases(): Promise<ReleaseEvent[]> {
    const query = `
      SELECT * FROM release_events 
      WHERE status = 'confirmed' 
        AND (release_delay_until IS NULL OR release_delay_until <= $1)
      ORDER BY confirmed_at ASC
    `;
    const result = await database.query(query, [new Date()]);
    return result.rows;
  }

  static async findDelayedReleases(): Promise<ReleaseEvent[]> {
    const query = `
      SELECT * FROM release_events 
      WHERE status = 'confirmed' 
        AND release_delay_until IS NOT NULL 
        AND release_delay_until > $1
      ORDER BY release_delay_until ASC
    `;
    const result = await database.query(query, [new Date()]);
    return result.rows;
  }

  static async findExpiredVerifications(): Promise<ReleaseEvent[]> {
    const expiryTime = new Date();
    expiryTime.setHours(expiryTime.getHours() - 72); // 72 hours to respond

    const query = `
      SELECT * FROM release_events 
      WHERE status = 'verification_required' 
        AND initiated_at < $1
      ORDER BY initiated_at ASC
    `;
    const result = await database.query(query, [expiryTime]);
    return result.rows;
  }

  static async cancel(
    id: string,
    reason?: string
  ): Promise<ReleaseEvent | null> {
    const query = `
      UPDATE release_events 
      SET status = 'cancelled', 
          cancelled_at = $1, 
          verification_data = $2,
          updated_at = $3
      WHERE id = $4
      RETURNING *
    `;
    const result = await database.query(query, [
      new Date(),
      reason,
      new Date(),
      id,
    ]);
    return result.rows[0] || null;
  }

  static async getReleaseStatistics(): Promise<{
    total_releases: number;
    by_status: { [key: string]: number };
    by_trigger_type: { [key: string]: number };
    avg_processing_time_hours: number;
  }> {
    const queries = [
      "SELECT COUNT(*) as total FROM release_events",
      "SELECT status, COUNT(*) as count FROM release_events GROUP BY status",
      "SELECT trigger_type, COUNT(*) as count FROM release_events GROUP BY trigger_type",
      `SELECT AVG(EXTRACT(EPOCH FROM (released_at - confirmed_at))/3600) as avg_hours 
       FROM release_events 
       WHERE released_at IS NOT NULL AND confirmed_at IS NOT NULL`,
    ];

    const [totalResult, statusResult, triggerResult, avgTimeResult] =
      await Promise.all(queries.map((query) => database.query(query)));

    const by_status: { [key: string]: number } = {};
    statusResult.rows.forEach((row: any) => {
      by_status[row.status] = parseInt(row.count);
    });

    const by_trigger_type: { [key: string]: number } = {};
    triggerResult.rows.forEach((row: any) => {
      by_trigger_type[row.trigger_type] = parseInt(row.count);
    });

    return {
      total_releases: parseInt(totalResult.rows[0].total),
      by_status,
      by_trigger_type,
      avg_processing_time_hours: parseFloat(
        avgTimeResult.rows[0].avg_hours || "0"
      ),
    };
  }

  static async findRecentReleases(
    days: number = 30,
    limit: number = 50
  ): Promise<ReleaseEvent[]> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);

    const query = `
      SELECT re.*, u.first_name, u.last_name, u.email
      FROM release_events re
      JOIN users u ON re.user_id = u.id
      WHERE re.initiated_at >= $1
      ORDER BY re.initiated_at DESC
      LIMIT $2
    `;
    const result = await database.query(query, [cutoffDate, limit]);
    return result.rows;
  }
}
