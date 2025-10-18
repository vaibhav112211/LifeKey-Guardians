import database from "../config/database";
import {
  Nominee,
  CreateNomineeDTO,
  ContactPreference,
} from "../types/custom.types";
import { v4 as uuidv4 } from "uuid";

export class NomineeModel {
  static async create(
    userId: string,
    nomineeData: CreateNomineeDTO
  ): Promise<Nominee> {
    const id = uuidv4();
    const verificationToken = uuidv4();
    const verificationExpiresAt = new Date();
    verificationExpiresAt.setHours(verificationExpiresAt.getHours() + 24); // 24 hours to verify

    const query = `
      INSERT INTO nominees (
        id, user_id, first_name, last_name, email, phone_number, relationship,
        address, date_of_birth, identification_number, is_verified,
        verification_token, verification_expires_at, contact_preference,
        is_active, created_at, updated_at
      ) 
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)
      RETURNING *
    `;

    const values = [
      id,
      userId,
      nomineeData.first_name,
      nomineeData.last_name,
      nomineeData.email,
      nomineeData.phone_number,
      nomineeData.relationship,
      nomineeData.address,
      nomineeData.date_of_birth,
      nomineeData.identification_number,
      false, // is_verified
      verificationToken,
      verificationExpiresAt,
      nomineeData.contact_preference,
      true, // is_active
      new Date(),
      new Date(),
    ];

    const result = await database.query(query, values);
    return result.rows[0];
  }

  static async findById(id: string): Promise<Nominee | null> {
    const query = "SELECT * FROM nominees WHERE id = $1 AND is_active = true";
    const result = await database.query(query, [id]);
    return result.rows[0] || null;
  }

  static async findByUserId(userId: string): Promise<Nominee[]> {
    const query = `
      SELECT * FROM nominees 
      WHERE user_id = $1 AND is_active = true
      ORDER BY created_at DESC
    `;
    const result = await database.query(query, [userId]);
    return result.rows;
  }

  static async findByEmail(email: string): Promise<Nominee | null> {
    const query =
      "SELECT * FROM nominees WHERE email = $1 AND is_active = true";
    const result = await database.query(query, [email]);
    return result.rows[0] || null;
  }

  static async findByVerificationToken(token: string): Promise<Nominee | null> {
    const query = `
      SELECT * FROM nominees 
      WHERE verification_token = $1 
        AND verification_expires_at > $2 
        AND is_active = true
    `;
    const result = await database.query(query, [token, new Date()]);
    return result.rows[0] || null;
  }

  static async update(
    id: string,
    userId: string,
    updateData: Partial<CreateNomineeDTO>
  ): Promise<Nominee | null> {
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
      UPDATE nominees 
      SET ${updateFields.join(", ")}
      WHERE id = $${paramCounter + 1} AND user_id = $${
      paramCounter + 2
    } AND is_active = true
      RETURNING *
    `;

    const result = await database.query(query, values);
    return result.rows[0] || null;
  }

  static async verify(token: string): Promise<Nominee | null> {
    const query = `
      UPDATE nominees 
      SET is_verified = true, verification_token = NULL, 
          verification_expires_at = NULL, updated_at = $1
      WHERE verification_token = $2 
        AND verification_expires_at > $3 
        AND is_active = true
      RETURNING *
    `;
    const result = await database.query(query, [new Date(), token, new Date()]);
    return result.rows[0] || null;
  }

  static async regenerateVerificationToken(id: string): Promise<string> {
    const newToken = uuidv4();
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24);

    const query = `
      UPDATE nominees 
      SET verification_token = $1, verification_expires_at = $2, updated_at = $3
      WHERE id = $4 AND is_active = true
    `;
    await database.query(query, [newToken, expiresAt, new Date(), id]);
    return newToken;
  }

  static async delete(id: string, userId: string): Promise<void> {
    // First check if this nominee has any active assignments
    const assignmentCheck = `
      SELECT COUNT(*) as count FROM assignments 
      WHERE nominee_id = $1 AND is_active = true
    `;
    const assignmentResult = await database.query(assignmentCheck, [id]);

    if (parseInt(assignmentResult.rows[0].count) > 0) {
      throw new Error("Cannot delete nominee with active asset assignments");
    }

    const query = `
      UPDATE nominees 
      SET is_active = false, updated_at = $1
      WHERE id = $2 AND user_id = $3
    `;
    await database.query(query, [new Date(), id, userId]);
  }

  static async findVerifiedNominees(userId: string): Promise<Nominee[]> {
    const query = `
      SELECT * FROM nominees 
      WHERE user_id = $1 AND is_verified = true AND is_active = true
      ORDER BY created_at DESC
    `;
    const result = await database.query(query, [userId]);
    return result.rows;
  }

  static async findUnverifiedNominees(userId: string): Promise<Nominee[]> {
    const query = `
      SELECT * FROM nominees 
      WHERE user_id = $1 AND is_verified = false AND is_active = true
      ORDER BY created_at DESC
    `;
    const result = await database.query(query, [userId]);
    return result.rows;
  }

  static async getNomineeStatistics(userId: string): Promise<{
    total: number;
    verified: number;
    unverified: number;
    by_relationship: { [key: string]: number };
  }> {
    const queries = [
      "SELECT COUNT(*) as total FROM nominees WHERE user_id = $1 AND is_active = true",
      "SELECT COUNT(*) as verified FROM nominees WHERE user_id = $1 AND is_verified = true AND is_active = true",
      "SELECT COUNT(*) as unverified FROM nominees WHERE user_id = $1 AND is_verified = false AND is_active = true",
      "SELECT relationship, COUNT(*) as count FROM nominees WHERE user_id = $1 AND is_active = true GROUP BY relationship",
    ];

    const [totalResult, verifiedResult, unverifiedResult, relationshipResult] =
      await Promise.all(
        queries.map((query) => database.query(query, [userId]))
      );

    const by_relationship: { [key: string]: number } = {};
    relationshipResult.rows.forEach((row: any) => {
      by_relationship[row.relationship] = parseInt(row.count);
    });

    return {
      total: parseInt(totalResult.rows[0].total),
      verified: parseInt(verifiedResult.rows[0].verified),
      unverified: parseInt(unverifiedResult.rows[0].unverified),
      by_relationship,
    };
  }

  static async search(userId: string, searchTerm: string): Promise<Nominee[]> {
    const query = `
      SELECT * FROM nominees 
      WHERE user_id = $1 AND is_active = true
        AND (
          first_name ILIKE $2 OR 
          last_name ILIKE $2 OR 
          email ILIKE $2 OR 
          relationship ILIKE $2
        )
      ORDER BY created_at DESC
    `;
    const result = await database.query(query, [userId, `%${searchTerm}%`]);
    return result.rows;
  }
}
