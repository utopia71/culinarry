import { describe, it, expect } from "vitest";
import { paginate, filterRecipes } from "../../src/recipes";
import type { Recipe } from "../../src/types";

describe("paginate", () => {
  it("возвращает элементы второй страницы", () => {
    const items = ["A", "B", "C", "D", "E"];
    const result = paginate(items, 2, 2);
    expect(result).toEqual(["C", "D"]);
  });

  it("возвращает пустой массив за пределами списка", () => {
    expect(paginate(["A"], 3, 2)).toEqual([]);
  });

  it("возвращает первую страницу", () => {
    expect(paginate([1, 2, 3], 1, 2)).toEqual([1, 2]);
  });

  it("возвращает последнюю неполную страницу", () => {
    expect(paginate([1, 2, 3], 2, 2)).toEqual([3]);
  });

  it("работает с пустым массивом", () => {
    expect(paginate([], 1, 2)).toEqual([]);
  });
});

describe("filterRecipes", () => {
  it("ищет без учёта регистра", () => {
    const recipes: Recipe[] = [
      {
        id: "1",
        title: "Сырники",
        category: "Десерт",
        servings: 4,
        cookingTime: 30,
        ingredients: ["творог"],
        instructions: "Приготовить сырники",
        favorite: false,
        reviews: [],
      },
      {
        id: "2",
        title: "Борщ",
        category: "Обед",
        servings: 4,
        cookingTime: 60,
        ingredients: ["свекла"],
        instructions: "Приготовить борщ",
        favorite: false,
        reviews: [],
      },
      {
        id: "3",
        title: "Печенье с шоколадом",
        category: "Десерт",
        servings: 5,
        cookingTime: 25,
        ingredients: ["мука", "шоколад"],
        instructions: "Приготовить печенье",
        favorite: false,
        reviews: [],
      },
    ];

    const result = filterRecipes(recipes, {
      query: "СЫРНИКИ",
      category: "Все",
      favoritesOnly: false,
      under30Only: false,
      sortByCookingTime: "none",
    });

    expect(result).toHaveLength(1);
    expect(result[0]?.title).toBe("Сырники");
  });
});
