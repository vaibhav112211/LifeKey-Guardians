import database from "../config/database";
import { Assignment, CreateAssignmentDTO } from "../types/custom.types";
import { v4 as uuidv4 } from "uuid";

export class AssignmentModel {
  static async create(
    userId: string,
    assignmentData: CreateAssignmentDTO
  ): Promise<Assignment> {
    const id = uuidv4();

    // Validate that the asset and nominee belong to the user
    const validationQuery = `
      SELECT 
        (SELECT COUNT(*) FROM assets WHERE id = $1 AND user_id = $2 AND is_active = true) as asset_count,
        (SELECT COUNT(*) FROM nominees WHERE id = $3 AND user_id = $4 AND is_active = true) as nominee_count
    `;
    const validationResult = await database.query(validationQuery, [
      assignmentData.asset_id,
      userId,
      assignmentData.nominee_id,
      userId,
    ]);

    const { asset_count, nominee_count } = validationResult.rows[0];

    if (asset_count === 0) {
      throw new Error("Asset not found or does not belong to user");
    }

    if (nominee_count === 0) {
      throw new Error("Nominee not found or does not belong to user");
    }

    const query = `
      INSERT INTO assignments (
        id, user_id, asset_id, nominee_id, percentage, conditions, message,
        access_instructions, requires_confirmation, delay_hours, is_active,
        created_at, updated_at
      ) 
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
      RETURNING *
    `;

    const values = [
      id,
      userId,
      assignmentData.asset_id,
      assignmentData.nominee_id,
      assignmentData.percentage,
      assignmentData.conditions,
      assignmentData.message,
      assignmentData.access_instructions,
      assignmentData.requires_confirmation,
      assignmentData.delay_hours,
      true, // is_active
      new Date(),
      new Date(),
    ];

    const result = await database.query(query, values);
    return result.rows[0];
  }

  static async findById(id: string): Promise<Assignment | null> {
    const query =
      "SELECT * FROM assignments WHERE id = $1 AND is_active = true";
    const result = await database.query(query, [id]);
    return result.rows[0] || null;
  }

  static async findByUserId(userId: string): Promise<Assignment[]> {
    const query = `
      SELECT a.*, 
             ast.title as asset_title, ast.type as asset_type,
             n.first_name, n.last_name, n.email as nominee_email
      FROM assignments a
      JOIN assets ast ON a.asset_id = ast.id
      JOIN nominees n ON a.nominee_id = n.id
      WHERE a.user_id = $1 AND a.is_active = true
      ORDER BY a.created_at DESC
    `;
    const result = await database.query(query, [userId]);
    return result.rows;
  }

  static async findByAssetId(assetId: string): Promise<Assignment[]> {
    const query = `
      SELECT a.*, n.first_name, n.last_name, n.email as nominee_email
      FROM assignments a
      JOIN nominees n ON a.nominee_id = n.id
      WHERE a.asset_id = $1 AND a.is_active = true
      ORDER BY a.percentage DESC
    `;
    const result = await database.query(query, [assetId]);
    return result.rows;
  }

  static async findByNomineeId(nomineeId: string): Promise<Assignment[]> {
    const query = `
      SELECT a.*, 
             ast.title as asset_title, ast.type as asset_type
      FROM assignments a
      JOIN assets ast ON a.asset_id = ast.id
      WHERE a.nominee_id = $1 AND a.is_active = true
      ORDER BY a.created_at DESC
    `;
    const result = await database.query(query, [nomineeId]);
    return result.rows;
  }

  static async update(
    id: string,
    userId: string,
    updateData: Partial<CreateAssignmentDTO>
  ): Promise<Assignment | null> {
    const updateFields: string[] = [];
    const values: any[] = [];
    let paramCounter = 1;

    Object.entries(updateData).forEach(([key, value]) => {
      if (value !== undefined) {
        updateFields.push(`${key} = $${paramCounter}`);
        values.push(value);
        paramCounter++;
      }
    });

    if (updateFields.length === 0) {
      return await this.findById(id);
    }

    updateFields.push(`updated_at = $${paramCounter}`);
    values.push(new Date());
    values.push(id);
    values.push(userId);

    const query = `
      UPDATE assignments 
      SET ${updateFields.join(", ")}
      WHERE id = $${paramCounter + 1} AND user_id = $${
      paramCounter + 2
    } AND is_active = true
      RETURNING *
    `;

    const result = await database.query(query, values);
    return result.rows[0] || null;
  }

  static async delete(id: string, userId: string): Promise<void> {
    const query = `
      UPDATE assignments 
      SET is_active = false, updated_at = $1
      WHERE id = $2 AND user_id = $3
    `;
    await database.query(query, [new Date(), id, userId]);
  }

  static async validateAssignmentPercentages(
    assetId: string,
    excludeAssignmentId?: string
  ): Promise<boolean> {
    let query = `
      SELECT SUM(percentage) as total_percentage 
      FROM assignments 
      WHERE asset_id = $1 AND is_active = true
    `;
    const values: any[] = [assetId];

    if (excludeAssignmentId) {
      query += " AND id != $2";
      values.push(excludeAssignmentId);
    }

    const result = await database.query(query, values);
    const totalPercentage = parseFloat(result.rows[0].total_percentage || "0");

    return totalPercentage <= 100;
  }

  static async getAssignmentStatistics(userId: string): Promise<{
    total_assignments: number;
    unique_assets_assigned: number;
    unique_nominees_assigned: number;
    avg_percentage_per_assignment: number;
  }> {
    const query = `
      SELECT 
        COUNT(*) as total_assignments,
        COUNT(DISTINCT asset_id) as unique_assets_assigned,
        COUNT(DISTINCT nominee_id) as unique_nominees_assigned,
        AVG(percentage) as avg_percentage_per_assignment
      FROM assignments 
      WHERE user_id = $1 AND is_active = true
    `;

    const result = await database.query(query, [userId]);
    return {
      total_assignments: parseInt(result.rows[0].total_assignments),
      unique_assets_assigned: parseInt(result.rows[0].unique_assets_assigned),
      unique_nominees_assigned: parseInt(
        result.rows[0].unique_nominees_assigned
      ),
      avg_percentage_per_assignment: parseFloat(
        result.rows[0].avg_percentage_per_assignment || "0"
      ),
    };
  }

  static async findAssignmentsForRelease(
    userId: string
  ): Promise<Assignment[]> {
    const query = `
      SELECT a.*, 
             ast.title as asset_title, ast.type as asset_type, ast.encrypted_password, ast.encrypted_recovery_codes,
             n.first_name, n.last_name, n.email as nominee_email, n.phone_number as nominee_phone,
             n.contact_preference
      FROM assignments a
      JOIN assets ast ON a.asset_id = ast.id
      JOIN nominees n ON a.nominee_id = n.id
      WHERE a.user_id = $1 AND a.is_active = true AND n.is_verified = true
      ORDER BY a.percentage DESC, a.created_at ASC
    `;

    const result = await database.query(query, [userId]);
    return result.rows;
  }

  static async checkDuplicateAssignment(
    userId: string,
    assetId: string,
    nomineeId: string
  ): Promise<boolean> {
    const query = `
      SELECT COUNT(*) as count 
      FROM assignments 
      WHERE user_id = $1 AND asset_id = $2 AND nominee_id = $3 AND is_active = true
    `;

    const result = await database.query(query, [userId, assetId, nomineeId]);
    return parseInt(result.rows[0].count) > 0;
  }
}
