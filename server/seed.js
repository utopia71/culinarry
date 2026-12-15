import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { pool, initializeDatabase } from "./db.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function seed() {
  await initializeDatabase();
  const sourcePath = path.join(__dirname, "..", "db.json");
  const data = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
  const recipes = data.recipes || [];

  await pool.query("DELETE FROM recipes");
  for (const recipe of recipes) {
    await pool.execute(
      `INSERT INTO recipes
       (id, title, category, servings, cookingTime, ingredients, instructions, favorite)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        String(recipe.id),
        recipe.title,
        recipe.category,
        recipe.servings,
        recipe.cookingTime,
        JSON.stringify(recipe.ingredients || []),
        recipe.instructions,
        Boolean(recipe.favorite),
      ],
    );
  }
  console.log(`Загружено рецептов: ${recipes.length}`);
  await pool.end();
  process.exit(0);
}

seed().catch((error) => {
  console.error("Ошибка импорта:", error.message);
  process.exit(1);
});
