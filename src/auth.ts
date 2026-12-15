export interface AuthUser {
  id: number;
  name: string;
  email: string;
  createdAt?: string;
}

async function authRequest<T>(
  url: string,
  options: RequestInit,
): Promise<T> {
  const response = await fetch(url, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof data === "object" && data !== null &&
      "error" in data && typeof data.error === "string"
        ? data.error
        : "Ошибка авторизации";
    throw new Error(message);
  }
  return data as T;
}

export async function registerUser(
  name: string,
  email: string,
  password: string,
  confirmPassword: string = password,
): Promise<AuthUser> {
  const data = await authRequest<{ user: AuthUser }>(
    "http://localhost:3001/api/auth/register",
    {
      method: "POST",
      body: JSON.stringify({
        name,
        email,
        password,
        confirmPassword,
      }),
    },
  );
  return data.user;
}

export async function loginUser(
  email: string,
  password: string,
): Promise<AuthUser> {
  const data = await authRequest<{ user: AuthUser }>(
    "http://localhost:3001/api/auth/login",
    {
      method: "POST",
      body: JSON.stringify({ email, password }),
    },
  );
  return data.user;
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    const data = await authRequest<{ user: AuthUser }>(
      "http://localhost:3001/api/auth/me",
      { method: "GET" },
    );
    return data.user;
  } catch {
    return null;
  }
}

export async function logoutUser(): Promise<void> {
  await authRequest<{ message: string }>(
    "http://localhost:3001/api/auth/logout",
    { method: "POST" },
  );
}

export function initAuth(onAuthenticated: (user: AuthUser) => void): void {
  const authPanel = document.querySelector<HTMLElement>("#auth-panel")!;
  const mainContent = document.querySelector<HTMLElement>("#main-content")!;
  const loginForm = document.querySelector<HTMLFormElement>("#login-form")!;
  const registerForm = document.querySelector<HTMLFormElement>("#register-form")!;
  const showRegister = document.querySelector<HTMLButtonElement>("#show-register")!;
  const showLogin = document.querySelector<HTMLButtonElement>("#show-login")!;
  const logoutButton = document.querySelector<HTMLButtonElement>("#logout-button")!;
  const userName = document.querySelector<HTMLSpanElement>("#user-name")!;
  const loginMessage = document.querySelector<HTMLParagraphElement>("#login-message")!;
  const registerMessage = document.querySelector<HTMLParagraphElement>("#register-message")!;

  function showUser(user: AuthUser): void {
    authPanel.hidden = true;
    mainContent.hidden = false;
    const registrationDate = user.createdAt
      ? new Date(user.createdAt).toLocaleDateString("ru-RU")
      : "";
    userName.textContent = registrationDate
      ? `Вы вошли как: ${user.name}. Дата регистрации: ${registrationDate}`
      : `Вы вошли как: ${user.name}`;
    onAuthenticated(user);
  }

  function showLoginForm(): void {
    authPanel.hidden = false;
    mainContent.hidden = true;
    loginForm.hidden = false;
    registerForm.hidden = true;
    showRegister.hidden = false;
    showLogin.hidden = true;
  }

  showRegister.addEventListener("click", () => {
    loginForm.hidden = true;
    registerForm.hidden = false;
    showRegister.hidden = true;
    showLogin.hidden = false;
  });

  showLogin.addEventListener("click", showLoginForm);

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(loginForm);
    const email = String(formData.get("email") || "").trim();
    const password = String(formData.get("password") || "");
    loginMessage.textContent = "";
    try {
      const user = await loginUser(email, password);
      showUser(user);
    } catch (error) {
      loginMessage.textContent =
        error instanceof Error ? error.message : "Не удалось войти";
    }
  });

  registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(registerForm);
    const name = String(formData.get("name") || "").trim();
    const email = String(formData.get("email") || "").trim();
    const password = String(formData.get("password") || "");
    const passwordConfirm = String(formData.get("passwordConfirm") || "");
    registerMessage.textContent = "";
    if (password !== passwordConfirm) {
      registerMessage.textContent = "Пароли не совпадают";
      return;
    }
    if (password.length < 8) {
      registerMessage.textContent = "Пароль должен содержать не менее восьми символов";
      return;
    }
    try {
      const user = await registerUser(name, email, password, passwordConfirm);
      showUser(user);
    } catch (error) {
      registerMessage.textContent =
        error instanceof Error ? error.message : "Не удалось создать аккаунт";
    }
  });

  logoutButton.addEventListener("click", async () => {
    try {
      await logoutUser();
      showLoginForm();
    } catch (error) {
      loginMessage.textContent =
        error instanceof Error ? error.message : "Не удалось выйти";
    }
  });

  void getCurrentUser().then((user) => {
    if (user) {
      showUser(user);
    } else {
      showLoginForm();
    }
  });
}
