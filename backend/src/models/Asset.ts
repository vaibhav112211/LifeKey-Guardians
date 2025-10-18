import database from "../config/database";
import {
  Asset,
  CreateAssetDTO,
  AssetType,
  AssetCategory,
  AssetPriority,
} from "../types/custom.types";
import { v4 as uuidv4 } from "uuid";

export class AssetModel {
  static async create(
    userId: string,
    assetData: CreateAssetDTO,
    encryptedPassword?: string,
    encryptedRecoveryCodes?: string
  ): Promise<Asset> {
    const id = uuidv4();
    const query = `
      INSERT INTO assets (
        id, user_id, type, title, description, account_email, account_username,
        encrypted_password, encrypted_recovery_codes, website_url, additional_info,
        estimated_value, currency, category, priority, requires_2fa, backup_codes,
        is_active, created_at, updated_at
      ) 
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20)
      RETURNING *
    `;

    const values = [
      id,
      userId,
      assetData.type,
      assetData.title,
      assetData.description,
      assetData.account_email,
      assetData.account_username,
      encryptedPassword,
      encryptedRecoveryCodes,
      assetData.website_url,
      assetData.additional_info,
      assetData.estimated_value,
      assetData.currency,
      assetData.category,
      assetData.priority,
      assetData.requires_2fa,
      assetData.backup_codes,
      true, // is_active
      new Date(),
      new Date(),
    ];

    const result = await database.query(query, values);
    return result.rows[0];
  }

  static async findById(id: string): Promise<Asset | null> {
    const query = "SELECT * FROM assets WHERE id = $1 AND is_active = true";
    const result = await database.query(query, [id]);
    return result.rows[0] || null;
  }

  static async findByUserId(
    userId: string,
    limit: number = 50,
    offset: number = 0
  ): Promise<{ assets: Asset[]; total: number }> {
    const countQuery =
      "SELECT COUNT(*) as total FROM assets WHERE user_id = $1 AND is_active = true";
    const countResult = await database.query(countQuery, [userId]);
    const total = parseInt(countResult.rows[0].total);

    const query = `
      SELECT * FROM assets 
      WHERE user_id = $1 AND is_active = true
      ORDER BY priority DESC, created_at DESC
      LIMIT $2 OFFSET $3
    `;
    const result = await database.query(query, [userId, limit, offset]);

    return {
      assets: result.rows,
      total,
    };
  }

  static async findByType(userId: string, type: AssetType): Promise<Asset[]> {
    const query = `
      SELECT * FROM assets 
      WHERE user_id = $1 AND type = $2 AND is_active = true
      ORDER BY created_at DESC
    `;
    const result = await database.query(query, [userId, type]);
    return result.rows;
  }

  static async findByCategory(
    userId: string,
    category: AssetCategory
  ): Promise<Asset[]> {
    const query = `
      SELECT * FROM assets 
      WHERE user_id = $1 AND category = $2 AND is_active = true
      ORDER BY priority DESC, created_at DESC
    `;
    const result = await database.query(query, [userId, category]);
    return result.rows;
  }

  static async update(
    id: string,
    userId: string,
    updateData: Partial<CreateAssetDTO>
  ): Promise<Asset | null> {
    const updateFields: string[] = [];
    const values: any[] = [];
    let paramCounter = 1;

    Object.entries(updateData).forEach(([key, value]) => {
      if (value !== undefined) {
        if (key === "password") {
          updateFields.push(`encrypted_password = $${paramCounter}`);
        } else if (key === "recovery_codes") {
          updateFields.push(`encrypted_recovery_codes = $${paramCounter}`);
        } else {
          updateFields.push(`${key} = $${paramCounter}`);
        }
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
      UPDATE assets 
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
      UPDATE assets 
      SET is_active = false, updated_at = $1
      WHERE id = $2 AND user_id = $3
    `;
    await database.query(query, [new Date(), id, userId]);
  }

  static async addFileUrl(assetId: string, fileUrl: string): Promise<void> {
    const query = `
      UPDATE assets 
      SET file_urls = array_append(COALESCE(file_urls, ARRAY[]::text[]), $1),
          updated_at = $2
      WHERE id = $3
    `;
    await database.query(query, [fileUrl, new Date(), assetId]);
  }

  static async removeFileUrl(assetId: string, fileUrl: string): Promise<void> {
    const query = `
      UPDATE assets 
      SET file_urls = array_remove(file_urls, $1),
          updated_at = $2
      WHERE id = $3
    `;
    await database.query(query, [fileUrl, new Date(), assetId]);
  }

  static async getAssetStatistics(userId: string): Promise<{
    total: number;
    by_category: { [key: string]: number };
    by_priority: { [key: string]: number };
    total_estimated_value: number;
  }> {
    const queries = [
      "SELECT COUNT(*) as total FROM assets WHERE user_id = $1 AND is_active = true",
      "SELECT category, COUNT(*) as count FROM assets WHERE user_id = $1 AND is_active = true GROUP BY category",
      "SELECT priority, COUNT(*) as count FROM assets WHERE user_id = $1 AND is_active = true GROUP BY priority",
      "SELECT SUM(estimated_value) as total_value FROM assets WHERE user_id = $1 AND is_active = true AND estimated_value IS NOT NULL",
    ];

    const [totalResult, categoryResult, priorityResult, valueResult] =
      await Promise.all(
        queries.map((query) => database.query(query, [userId]))
      );

    const by_category: { [key: string]: number } = {};
    categoryResult.rows.forEach((row: any) => {
      by_category[row.category] = parseInt(row.count);
    });

    const by_priority: { [key: string]: number } = {};
    priorityResult.rows.forEach((row: any) => {
      by_priority[row.priority] = parseInt(row.count);
    });

    return {
      total: parseInt(totalResult.rows[0].total),
      by_category,
      by_priority,
      total_estimated_value: parseFloat(valueResult.rows[0].total_value || "0"),
    };
  }

  static async search(
    userId: string,
    searchTerm: string,
    limit: number = 20
  ): Promise<Asset[]> {
    const query = `
      SELECT * FROM assets 
      WHERE user_id = $1 AND is_active = true
        AND (
          title ILIKE $2 OR 
          description ILIKE $2 OR 
          account_email ILIKE $2 OR 
          website_url ILIKE $2
        )
      ORDER BY priority DESC, created_at DESC
      LIMIT $3
    `;
    const result = await database.query(query, [
      userId,
      `%${searchTerm}%`,
      limit,
    ]);
    return result.rows;
  }
}
