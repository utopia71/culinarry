import mysql from "mysql2/promise";
import "dotenv/config";

const dbName = process.env.DB_NAME || "culinary_app";

const adminConfig = {
  host: process.env.DB_HOST || "localhost",
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || "root",
  password: process.env.DB_PASSWORD || "",
  connectionLimit: 10,
  charset: "utf8mb4",
  allowPublicKeyRetrieval: true,
};

const adminPool = mysql.createPool(adminConfig);
const pool = mysql.createPool({
  ...adminConfig,
  database: dbName,
});

async function initializeDatabase() {
  await adminPool.query(
    "CREATE DATABASE IF NOT EXISTS ?? CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci",
    [dbName],
  );
  await pool.query(`
    CREATE TABLE IF NOT EXISTS recipes (
      id VARCHAR(64) PRIMARY KEY,
      title VARCHAR(80) NOT NULL,
      category VARCHAR(30) NOT NULL,
      servings INT NOT NULL,
      cookingTime INT NOT NULL,
      ingredients JSON NOT NULL,
      instructions TEXT NOT NULL,
      favorite BOOLEAN NOT NULL DEFAULT FALSE,
      createdAt TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(80) NOT NULL,
      email VARCHAR(254) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`
    SELECT 1
    FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'recipes'
      AND COLUMN_NAME = 'user_id'
  `).then(async ([columns]) => {
    if (columns.length === 0) {
      await pool.query("ALTER TABLE recipes ADD COLUMN user_id INT NULL");
      await pool.query("CREATE INDEX idx_recipes_user_id ON recipes(user_id)");
      await pool.query(`
        ALTER TABLE recipes
        ADD CONSTRAINT fk_recipes_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE SET NULL
      `);
    }
  });
}

export { pool, initializeDatabase };
