import express from "express";
import cors from "cors";
import "dotenv/config";
import { randomUUID } from "crypto";
import { pool, initializeDatabase } from "./db.js";

const app = express();
const port = Number(process.env.PORT || 3001);
const categories = ["Завтрак", "Обед", "Ужин", "Десерт"];

app.use(cors());
app.use(express.json());

function normalizeRecipe(row) {
  let ingredients = row.ingredients;
  if (typeof ingredients === "string") {
    try {
      ingredients = JSON.parse(ingredients);
    } catch {
      ingredients = [];
    }
  }
  if (!Array.isArray(ingredients)) ingredients = [];

  return {
    id: String(row.id),
    title: row.title,
    category: row.category,
    servings: Number(row.servings),
    cookingTime: Number(row.cookingTime),
    ingredients,
    instructions: row.instructions,
    favorite: Boolean(row.favorite),
    reviews: [],
  };
}

function validateRecipe(body, partial = false) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    throw new Error("Тело запроса должно быть объектом");
  }

  const allowed = [
    "title",
    "category",
    "servings",
    "cookingTime",
    "ingredients",
    "instructions",
    "favorite",
  ];
  const unknown = Object.keys(body).filter((key) => !allowed.includes(key));
  if (unknown.length > 0) {
    throw new Error(`Неизвестные поля: ${unknown.join(", ")}`);
  }

  const required = ["title", "category", "servings", "cookingTime", "ingredients", "instructions"];
  if (!partial) {
    for (const key of required) {
      if (body[key] === undefined) throw new Error(`Поле "${key}" обязательно`);
    }
  }

  if (body.title !== undefined &&
      (typeof body.title !== "string" ||
       !body.title.trim() ||
       body.title.trim().length > 80)) {
    throw new Error('Поле "title" должно быть непустой строкой длиной не более 80 символов');
  }
  if (body.category !== undefined && !categories.includes(body.category)) {
    throw new Error("Указана неизвестная категория");
  }
  if (body.servings !== undefined &&
      (!Number.isInteger(body.servings) || body.servings <= 0)) {
    throw new Error('Поле "servings" должно быть положительным целым числом');
  }
  if (body.cookingTime !== undefined &&
      (!Number.isInteger(body.cookingTime) || body.cookingTime <= 0)) {
    throw new Error('Поле "cookingTime" должно быть положительным целым числом');
  }
  if (body.ingredients !== undefined &&
      (!Array.isArray(body.ingredients) ||
       body.ingredients.some((item) => typeof item !== "string"))) {
    throw new Error('Поле "ingredients" должно быть массивом строк');
  }
  if (body.instructions !== undefined &&
      (typeof body.instructions !== "string" || !body.instructions.trim())) {
    throw new Error('Поле "instructions" должно быть непустой строкой');
  }
  if (body.favorite !== undefined && typeof body.favorite !== "boolean") {
    throw new Error('Поле "favorite" должно быть логическим');
  }
}

app.get("/api/recipes", async (request, response, next) => {
  try {
    const search = typeof request.query.search === "string"
      ? request.query.search.trim()
      : "";
    let sql = "SELECT * FROM recipes";
    const params = [];
    if (search) {
      sql += " WHERE title LIKE ? OR instructions LIKE ? OR ingredients LIKE ?";
      const pattern = `%${search}%`;
      params.push(pattern, pattern, pattern);
    }
    sql += " ORDER BY createdAt DESC, id ASC";
    const [rows] = await pool.query(sql, params);
    response.json(rows.map(normalizeRecipe));
  } catch (error) {
    next(error);
  }
});

app.post("/api/recipes", async (request, response, next) => {
  try {
    validateRecipe(request.body);
    const id = randomUUID();
    const recipe = request.body;
    await pool.execute(
      `INSERT INTO recipes
       (id, title, category, servings, cookingTime, ingredients, instructions, favorite)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        recipe.title.trim(),
        recipe.category,
        recipe.servings,
        recipe.cookingTime,
        JSON.stringify(recipe.ingredients),
        recipe.instructions.trim(),
        recipe.favorite ?? false,
      ],
    );
    const [rows] = await pool.execute("SELECT * FROM recipes WHERE id = ?", [id]);
    response.status(201).json(normalizeRecipe(rows[0]));
  } catch (error) {
    next(error);
  }
});

app.patch("/api/recipes/:id", async (request, response, next) => {
  try {
    validateRecipe(request.body, true);
    const { id } = request.params;
    const [existingRows] = await pool.execute(
      "SELECT * FROM recipes WHERE id = ?",
      [id],
    );
    if (existingRows.length === 0) {
      response.status(404).json({ error: "Рецепт не найден" });
      return;
    }

    const fields = [
      "title",
      "category",
      "servings",
      "cookingTime",
      "ingredients",
      "instructions",
      "favorite",
    ];
    const updates = [];
    const values = [];
    for (const field of fields) {
      if (Object.prototype.hasOwnProperty.call(request.body, field)) {
        updates.push(`${field} = ?`);
        values.push(field === "ingredients"
          ? JSON.stringify(request.body[field])
          : typeof request.body[field] === "string"
            ? request.body[field].trim()
            : request.body[field]);
      }
    }
    if (updates.length > 0) {
      values.push(id);
      await pool.execute(
        `UPDATE recipes SET ${updates.join(", ")} WHERE id = ?`,
        values,
      );
    }
    const [rows] = await pool.execute("SELECT * FROM recipes WHERE id = ?", [id]);
    response.json(normalizeRecipe(rows[0]));
  } catch (error) {
    next(error);
  }
});

app.delete("/api/recipes/:id", async (request, response, next) => {
  try {
    const { id } = request.params;
    const [result] = await pool.execute(
      "DELETE FROM recipes WHERE id = ?",
      [id],
    );
    if (result.affectedRows === 0) {
      response.status(404).json({ error: "Рецепт не найден" });
      return;
    }
    response.status(204).send();
  } catch (error) {
    next(error);
  }
});

app.use((error, request, response, next) => {
  if (error.code === "ECONNREFUSED" || error.code === "ER_BAD_DB_ERROR") {
    response.status(503).json({ error: "База данных недоступна" });
    return;
  }
  if (error.message) {
    response.status(400).json({ error: error.message });
    return;
  }
  response.status(500).json({ error: "Внутренняя ошибка сервера" });
});

initializeDatabase()
  .then(() => {
    app.listen(port, () => {
      console.log(`Сервер запущен: http://localhost:${port}`);
    });
  })
  .catch((error) => {
    console.error("Не удалось подключиться к MySQL:", error.message);
    process.exit(1);
  });
