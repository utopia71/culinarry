import type { Recipe } from "./types.js";

const STORAGE_KEY = "culinary-book-recents";
const MAX_RECENT = 5;

export function readRecentIds(): string[] {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];

  try {
    const value: unknown = JSON.parse(raw);
    if (
      Array.isArray(value) &&
      value.every((item): item is string => typeof item === "string")
    ) {
      return value;
    }
  } catch {
    return [];
  }

  return [];
}

export function addRecentRecipe(id: string): string[] {
  const updated = [
    id,
    ...readRecentIds().filter((savedId) => savedId !== id),
  ].slice(0, MAX_RECENT);

  localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export function getRecentRecipes(recipes: Recipe[]): Recipe[] {
  const ids = readRecentIds();
  return ids
    .map((id) => recipes.find((recipe) => recipe.id === id))
    .filter((recipe): recipe is Recipe => recipe !== undefined);
}
