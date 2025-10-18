import database from "../config/database";
import { User, CreateUserDTO, UpdateUserDTO } from "../types/custom.types";
import { v4 as uuidv4 } from "uuid";

export class UserModel {
  static async create(userData: CreateUserDTO): Promise<User> {
    const id = uuidv4();
    const query = `
      INSERT INTO users (
        id, email, password_hash, first_name, last_name, phone_number, 
        date_of_birth, emergency_contact_email, emergency_contact_phone,
        is_verified, two_factor_enabled, inactivity_threshold_days, 
        release_delay_hours, is_deceased, created_at, updated_at
      ) 
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
      RETURNING *
    `;

    const values = [
      id,
      userData.email,
      userData.password, // This should be hashed before calling this method
      userData.first_name,
      userData.last_name,
      userData.phone_number,
      userData.date_of_birth,
      userData.emergency_contact_email,
      userData.emergency_contact_phone,
      false, // is_verified
      false, // two_factor_enabled
      60, // inactivity_threshold_days
      48, // release_delay_hours
      false, // is_deceased
      new Date(),
      new Date(),
    ];

    const result = await database.query(query, values);
    return result.rows[0];
  }

  static async findById(id: string): Promise<User | null> {
    const query = "SELECT * FROM users WHERE id = $1 AND is_active = true";
    const result = await database.query(query, [id]);
    return result.rows[0] || null;
  }

  static async findByEmail(email: string): Promise<User | null> {
    const query = "SELECT * FROM users WHERE email = $1";
    const result = await database.query(query, [email]);
    return result.rows[0] || null;
  }

  static async update(
    id: string,
    userData: UpdateUserDTO
  ): Promise<User | null> {
    const updateFields: string[] = [];
    const values: any[] = [];
    let paramCounter = 1;

    Object.entries(userData).forEach(([key, value]) => {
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

    const query = `
      UPDATE users 
      SET ${updateFields.join(", ")}
      WHERE id = $${paramCounter + 1} AND is_active = true
      RETURNING *
    `;

    const result = await database.query(query, values);
    return result.rows[0] || null;
  }

  static async updateLastActivity(id: string): Promise<void> {
    const query = `
      UPDATE users 
      SET last_activity_at = $1, updated_at = $2
      WHERE id = $3
    `;
    await database.query(query, [new Date(), new Date(), id]);
  }

  static async updateLastLogin(id: string): Promise<void> {
    const query = `
      UPDATE users 
      SET last_login_at = $1, last_activity_at = $2, updated_at = $3
      WHERE id = $4
    `;
    const now = new Date();
    await database.query(query, [now, now, now, id]);
  }

  static async verifyUser(id: string): Promise<void> {
    const query = `
      UPDATE users 
      SET is_verified = true, updated_at = $1
      WHERE id = $2
    `;
    await database.query(query, [new Date(), id]);
  }

  static async enableTwoFactor(id: string, secret: string): Promise<void> {
    const query = `
      UPDATE users 
      SET two_factor_enabled = true, two_factor_secret = $1, updated_at = $2
      WHERE id = $3
    `;
    await database.query(query, [secret, new Date(), id]);
  }

  static async disableTwoFactor(id: string): Promise<void> {
    const query = `
      UPDATE users 
      SET two_factor_enabled = false, two_factor_secret = NULL, updated_at = $1
      WHERE id = $2
    `;
    await database.query(query, [new Date(), id]);
  }

  static async markAsDeceased(
    id: string,
    verificationSource: string
  ): Promise<void> {
    const query = `
      UPDATE users 
      SET is_deceased = true, death_verified_at = $1, death_verification_source = $2, updated_at = $3
      WHERE id = $4
    `;
    const now = new Date();
    await database.query(query, [now, verificationSource, now, id]);
  }

  static async findInactiveUsers(days: number): Promise<User[]> {
    const query = `
      SELECT * FROM users 
      WHERE last_activity_at < $1 
        AND is_deceased = false 
        AND is_active = true
      ORDER BY last_activity_at ASC
    `;
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);

    const result = await database.query(query, [cutoffDate]);
    return result.rows;
  }

  static async delete(id: string): Promise<void> {
    const query = `
      UPDATE users 
      SET is_active = false, updated_at = $1
      WHERE id = $2
    `;
    await database.query(query, [new Date(), id]);
  }

  static async getAllUsers(
    limit: number = 50,
    offset: number = 0
  ): Promise<{ users: User[]; total: number }> {
    const countQuery =
      "SELECT COUNT(*) as total FROM users WHERE is_active = true";
    const countResult = await database.query(countQuery);
    const total = parseInt(countResult.rows[0].total);

    const query = `
      SELECT * FROM users 
      WHERE is_active = true
      ORDER BY created_at DESC
      LIMIT $1 OFFSET $2
    `;
    const result = await database.query(query, [limit, offset]);

    return {
      users: result.rows,
      total,
    };
  }
}
