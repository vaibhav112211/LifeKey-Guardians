import AWS from "aws-sdk";
import config from "../config/env";
import logger from "../utils/logger";
import { v4 as uuidv4 } from "uuid";

export interface FileUploadOptions {
  fileName: string;
  fileContent: Buffer;
  contentType: string;
  userId: string;
  isPublic?: boolean;
  folder?: string;
}

export interface FileMetadata {
  key: string;
  url: string;
  fileName: string;
  contentType: string;
  size: number;
  uploadedAt: Date;
  userId: string;
}

class StorageService {
  private s3: AWS.S3;
  private bucketName: string;

  constructor() {
    AWS.config.update({
      accessKeyId: config.AWS_ACCESS_KEY_ID,
      secretAccessKey: config.AWS_SECRET_ACCESS_KEY,
      region: config.AWS_REGION,
    });

    this.s3 = new AWS.S3();
    this.bucketName = config.AWS_S3_BUCKET;
  }

  /**
   * Upload a file to S3
   */
  async uploadFile(options: FileUploadOptions): Promise<FileMetadata> {
    try {
      const fileExtension = options.fileName.split(".").pop();
      const uniqueFileName = `${uuidv4()}.${fileExtension}`;
      const key = options.folder
        ? `${options.folder}/${options.userId}/${uniqueFileName}`
        : `${options.userId}/${uniqueFileName}`;

      const uploadParams: AWS.S3.PutObjectRequest = {
        Bucket: this.bucketName,
        Key: key,
        Body: options.fileContent,
        ContentType: options.contentType,
        Metadata: {
          originalName: options.fileName,
          userId: options.userId,
          uploadedAt: new Date().toISOString(),
        },
      };

      if (options.isPublic) {
        uploadParams.ACL = "public-read";
      }

      const result = await this.s3.upload(uploadParams).promise();

      const metadata: FileMetadata = {
        key: key,
        url: result.Location,
        fileName: options.fileName,
        contentType: options.contentType,
        size: options.fileContent.length,
        uploadedAt: new Date(),
        userId: options.userId,
      };

      logger.info("File uploaded successfully:", { key, url: result.Location });
      return metadata;
    } catch (error) {
      logger.error("File upload failed:", error);
      throw new Error(`File upload failed: ${error}`);
    }
  }

  /**
   * Download a file from S3
   */
  async downloadFile(key: string): Promise<{ content: Buffer; metadata: any }> {
    try {
      const params: AWS.S3.GetObjectRequest = {
        Bucket: this.bucketName,
        Key: key,
      };

      const result = await this.s3.getObject(params).promise();

      return {
        content: result.Body as Buffer,
        metadata: result.Metadata,
      };
    } catch (error) {
      logger.error("File download failed:", error);
      throw new Error(`File download failed: ${error}`);
    }
  }

  /**
   * Delete a file from S3
   */
  async deleteFile(key: string): Promise<boolean> {
    try {
      const params: AWS.S3.DeleteObjectRequest = {
        Bucket: this.bucketName,
        Key: key,
      };

      await this.s3.deleteObject(params).promise();
      logger.info("File deleted successfully:", { key });
      return true;
    } catch (error) {
      logger.error("File deletion failed:", error);
      return false;
    }
  }

  /**
   * Get a signed URL for secure file access
   */
  async getSignedUrl(
    key: string,
    expiresInSeconds: number = 3600
  ): Promise<string> {
    try {
      const params = {
        Bucket: this.bucketName,
        Key: key,
        Expires: expiresInSeconds,
      };

      const url = await this.s3.getSignedUrlPromise("getObject", params);
      return url;
    } catch (error) {
      logger.error("Failed to generate signed URL:", error);
      throw new Error(`Failed to generate signed URL: ${error}`);
    }
  }

  /**
   * Get a signed URL for file upload
   */
  async getSignedUploadUrl(
    key: string,
    contentType: string,
    expiresInSeconds: number = 3600
  ): Promise<string> {
    try {
      const params = {
        Bucket: this.bucketName,
        Key: key,
        ContentType: contentType,
        Expires: expiresInSeconds,
      };

      const url = await this.s3.getSignedUrlPromise("putObject", params);
      return url;
    } catch (error) {
      logger.error("Failed to generate signed upload URL:", error);
      throw new Error(`Failed to generate signed upload URL: ${error}`);
    }
  }

  /**
   * List files for a user
   */
  async listUserFiles(
    userId: string,
    folder?: string
  ): Promise<AWS.S3.Object[]> {
    try {
      const prefix = folder ? `${folder}/${userId}/` : `${userId}/`;

      const params: AWS.S3.ListObjectsV2Request = {
        Bucket: this.bucketName,
        Prefix: prefix,
      };

      const result = await this.s3.listObjectsV2(params).promise();
      return result.Contents || [];
    } catch (error) {
      logger.error("Failed to list user files:", error);
      throw new Error(`Failed to list user files: ${error}`);
    }
  }

  /**
   * Check if file exists
   */
  async fileExists(key: string): Promise<boolean> {
    try {
      const params: AWS.S3.HeadObjectRequest = {
        Bucket: this.bucketName,
        Key: key,
      };

      await this.s3.headObject(params).promise();
      return true;
    } catch (error) {
      if ((error as AWS.AWSError).statusCode === 404) {
        return false;
      }
      throw error;
    }
  }

  /**
   * Copy a file within S3
   */
  async copyFile(sourceKey: string, destinationKey: string): Promise<boolean> {
    try {
      const params: AWS.S3.CopyObjectRequest = {
        Bucket: this.bucketName,
        CopySource: `${this.bucketName}/${sourceKey}`,
        Key: destinationKey,
      };

      await this.s3.copyObject(params).promise();
      logger.info("File copied successfully:", { sourceKey, destinationKey });
      return true;
    } catch (error) {
      logger.error("File copy failed:", error);
      return false;
    }
  }

  /**
   * Get file metadata
   */
  async getFileMetadata(key: string): Promise<any> {
    try {
      const params: AWS.S3.HeadObjectRequest = {
        Bucket: this.bucketName,
        Key: key,
      };

      const result = await this.s3.headObject(params).promise();
      return {
        contentType: result.ContentType,
        contentLength: result.ContentLength,
        lastModified: result.LastModified,
        metadata: result.Metadata,
        etag: result.ETag,
      };
    } catch (error) {
      logger.error("Failed to get file metadata:", error);
      throw new Error(`Failed to get file metadata: ${error}`);
    }
  }

  /**
   * Move file (copy then delete original)
   */
  async moveFile(sourceKey: string, destinationKey: string): Promise<boolean> {
    try {
      const copySuccess = await this.copyFile(sourceKey, destinationKey);
      if (copySuccess) {
        const deleteSuccess = await this.deleteFile(sourceKey);
        return deleteSuccess;
      }
      return false;
    } catch (error) {
      logger.error("File move failed:", error);
      return false;
    }
  }

  /**
   * Bulk delete files
   */
  async deleteFiles(
    keys: string[]
  ): Promise<{ successful: string[]; failed: string[] }> {
    const results = {
      successful: [] as string[],
      failed: [] as string[],
    };

    try {
      const deleteParams: AWS.S3.DeleteObjectsRequest = {
        Bucket: this.bucketName,
        Delete: {
          Objects: keys.map((key) => ({ Key: key })),
        },
      };

      const result = await this.s3.deleteObjects(deleteParams).promise();

      // Track successful deletions
      if (result.Deleted) {
        results.successful = result.Deleted.map(
          (item) => item.Key || ""
        ).filter((key) => key);
      }

      // Track failed deletions
      if (result.Errors) {
        results.failed = result.Errors.map((error) => error.Key || "").filter(
          (key) => key
        );
      }

      logger.info("Bulk delete completed:", results);
      return results;
    } catch (error) {
      logger.error("Bulk delete failed:", error);
      // If bulk delete fails, mark all as failed
      results.failed = keys;
      return results;
    }
  }

  /**
   * Get storage usage for a user
   */
  async getUserStorageUsage(
    userId: string
  ): Promise<{ totalFiles: number; totalSize: number }> {
    try {
      const files = await this.listUserFiles(userId);
      const totalFiles = files.length;
      const totalSize = files.reduce((sum, file) => sum + (file.Size || 0), 0);

      return { totalFiles, totalSize };
    } catch (error) {
      logger.error("Failed to get user storage usage:", error);
      return { totalFiles: 0, totalSize: 0 };
    }
  }
}

export default new StorageService();
