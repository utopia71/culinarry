import express from "express";
import cors from "cors";
import cookieParser from "cookie-parser";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import "dotenv/config";
import { randomUUID } from "crypto";
import { pool, initializeDatabase } from "./db.js";

const app = express();
const port = Number(process.env.PORT || 3001);
const clientOrigin = process.env.CLIENT_ORIGIN || "http://localhost:3000";
const jwtSecret = process.env.JWT_SECRET;
const categories = ["Завтрак", "Обед", "Ужин", "Десерт"];

if (!jwtSecret) {
  throw new Error("JWT_SECRET не задан в файле .env");
}

app.use(cors({
  origin(origin, callback) {
    const allowedOrigins = [
      clientOrigin,
      "http://localhost:3000",
      "http://127.0.0.1:3000",
    ];
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
      return;
    }
    callback(null, false);
  },
  credentials: true,
}));
app.use(express.json());
app.use(cookieParser());

const cookieName = "culinary_token";

function setAuthCookie(response, userId) {
  const token = jwt.sign({ userId }, jwtSecret, { expiresIn: "1h" });
  response.cookie(cookieName, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: 60 * 60 * 1000,
    path: "/",
  });
}

function clearAuthCookie(response) {
  response.clearCookie(cookieName, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
  });
}

function requireAuth(request, response, next) {
  const token = request.cookies?.[cookieName];
  if (!token) {
    response.status(401).json({ error: "Необходима авторизация" });
    return;
  }
  try {
    const payload = jwt.verify(token, jwtSecret);
    if (!payload || typeof payload !== "object" ||
        !Number.isInteger(payload.userId)) {
      response.status(401).json({ error: "Недействительный токен" });
      return;
    }
    request.user = { id: payload.userId };
    next();
  } catch {
    response.status(401).json({ error: "Недействительный или истекший токен" });
  }
}

function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    createdAt: row.created_at,
  };
}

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
    "title", "category", "servings", "cookingTime",
    "ingredients", "instructions", "favorite", "reviews", "imageUrl",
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

app.post("/api/auth/register", async (request, response) => {
  try {
    const { name, email, password, confirmPassword } = request.body || {};
    if (typeof name !== "string" || !name.trim()) {
      response.status(400).json({ error: "Укажите имя" });
      return;
    }
    if (typeof email !== "string" || !email.trim()) {
      response.status(400).json({ error: "Укажите email" });
      return;
    }
    if (typeof password !== "string" || password.length < 8) {
      response.status(400).json({ error: "Пароль должен содержать не менее восьми символов" });
      return;
    }
    if (typeof confirmPassword === "string" &&
        password !== confirmPassword) {
      response.status(400).json({ error: "Пароли не совпадают" });
      return;
    }
    if (new TextEncoder().encode(password).length > 72) {
      response.status(400).json({ error: "Пароль не должен превышать 72 байта" });
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [result] = await connection.execute(
        "INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)",
        [name.trim(), normalizedEmail, passwordHash],
      );
      const userId = result.insertId;
      await connection.execute(
        "UPDATE recipes SET user_id = ? WHERE user_id IS NULL",
        [userId],
      );
      await connection.commit();
      setAuthCookie(response, userId);
      response.status(201).json({
        user: { id: userId, name: name.trim(), email: normalizedEmail },
      });
    } catch (error) {
      await connection.rollback();
      if (error.code === "ER_DUP_ENTRY") {
        response.status(409).json({ error: "Этот email уже зарегистрирован" });
        return;
      }
      throw error;
    } finally {
      connection.release();
    }
  } catch (error) {
    response.status(500).json({ error: error.message || "Ошибка регистрации" });
  }
});

app.post("/api/auth/login", async (request, response) => {
  const { email, password } = request.body || {};
  if (typeof email !== "string" || typeof password !== "string") {
    response.status(400).json({ error: "Укажите email и пароль" });
    return;
  }
  try {
    const [rows] = await pool.execute(
      "SELECT id, name, email, password_hash, created_at FROM users WHERE email = ?",
      [email.trim().toLowerCase()],
    );
    if (rows.length === 0) {
      response.status(401).json({ error: "Неверная почта или пароль" });
      return;
    }
    const isCorrect = await bcrypt.compare(password, rows[0].password_hash);
    if (!isCorrect) {
      response.status(401).json({ error: "Неверная почта или пароль" });
      return;
    }
    setAuthCookie(response, rows[0].id);
    response.json({ user: publicUser(rows[0]) });
  } catch (error) {
    response.status(500).json({ error: error.message || "Ошибка входа" });
  }
});

app.get("/api/auth/me", requireAuth, async (request, response) => {
  try {
    const [rows] = await pool.execute(
      "SELECT id, name, email, created_at FROM users WHERE id = ?",
      [request.user.id],
    );
    if (rows.length === 0) {
      clearAuthCookie(response);
      response.status(401).json({ error: "Пользователь не найден" });
      return;
    }
    response.json({ user: publicUser(rows[0]) });
  } catch (error) {
    response.status(500).json({ error: error.message || "Ошибка проверки пользователя" });
  }
});

app.post("/api/auth/logout", (request, response) => {
  clearAuthCookie(response);
  response.json({ message: "Вы вышли из аккаунта" });
});

app.use("/api/recipes", requireAuth);

async function findRecipe(id, userId) {
  const [rows] = await pool.execute(
    "SELECT * FROM recipes WHERE id = ? AND user_id = ?",
    [id, userId],
  );
  return rows[0] || null;
}

app.get("/api/recipes", async (request, response, next) => {
  try {
    const search = typeof request.query.search === "string"
      ? request.query.search.trim()
      : "";
    let sql = "SELECT * FROM recipes WHERE user_id = ?";
    const params = [request.user.id];
    if (search) {
      sql += " AND (title LIKE ? OR instructions LIKE ? OR ingredients LIKE ?)";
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

app.get("/api/recipes/:id", async (request, response) => {
  const recipe = await findRecipe(request.params.id, request.user.id);
  if (!recipe) {
    response.status(404).json({ error: "Рецепт не найден" });
    return;
  }
  response.json(normalizeRecipe(recipe));
});

app.post("/api/recipes", async (request, response, next) => {
  try {
    validateRecipe(request.body);
    const id = randomUUID();
    const recipe = request.body;
    await pool.execute(
      `INSERT INTO recipes
       (id, title, category, servings, cookingTime, ingredients, instructions, favorite, user_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        recipe.title.trim(),
        recipe.category,
        recipe.servings,
        recipe.cookingTime,
        JSON.stringify(recipe.ingredients),
        recipe.instructions.trim(),
        recipe.favorite ?? false,
        request.user.id,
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
    const recipe = await findRecipe(request.params.id, request.user.id);
    if (!recipe) {
      response.status(404).json({ error: "Рецепт не найден" });
      return;
    }
    const fields = [
      "title", "category", "servings", "cookingTime",
      "ingredients", "instructions", "favorite",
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
    if (Object.prototype.hasOwnProperty.call(request.body, "reviews")) {
      updates.push("reviews = ?");
      values.push(JSON.stringify(request.body.reviews));
    }
    if (updates.length > 0) {
      values.push(request.params.id, request.user.id);
      await pool.execute(
        `UPDATE recipes SET ${updates.join(", ")} WHERE id = ? AND user_id = ?`,
        values,
      );
    }
    const updated = await findRecipe(request.params.id, request.user.id);
    response.json(normalizeRecipe(updated));
  } catch (error) {
    next(error);
  }
});

app.delete("/api/recipes/:id", async (request, response, next) => {
  try {
    const [result] = await pool.execute(
      "DELETE FROM recipes WHERE id = ? AND user_id = ?",
      [request.params.id, request.user.id],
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
