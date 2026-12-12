import { test, expect } from "@playwright/test";

test.describe("Public pages", () => {

  test("landing page loads successfully", async ({ page }) => {
    const response = await page.goto("/");

    expect(response?.status()).toBe(200);

    await expect(page.locator("body")).toBeVisible();
  });

  test("login page displays authentication form", async ({ page }) => {
    await page.goto("/login");

    await expect(
      page.getByText("Welcome back", { exact: true })
    ).toBeVisible();

    await expect(
      page.locator('input[type="email"]')
    ).toBeVisible();

    await expect(
      page.locator('input[type="password"]')
    ).toBeVisible();

    await expect(
      page.getByRole("button", { name: "Log in", exact: true })
    ).toBeVisible();
  });

  test("registration page opens from login", async ({ page }) => {
    await page.goto("/login");

    await page.getByRole("link", {
      name: "Create an account"
    }).click();

    await expect(page).toHaveURL(/\/register/);
  });

  test("forgot password page opens", async ({ page }) => {
    await page.goto("/login");

    await page.getByRole("link", {
      name: "Forgot your password?"
    }).click();

    await expect(page).toHaveURL(/\/forgot-password/);
  });
});

test.describe("Login validation", () => {

  test("rejects empty login fields", async ({ page }) => {
    await page.goto("/login");

    await page.getByRole("button", {
      name: "Log in",
      exact: true
    }).click();

    await expect(
      page.getByText("Enter a valid email", { exact: true })
    ).toBeVisible();

    await expect(
      page.getByText("Enter your password", { exact: true })
    ).toBeVisible();
  });

  test("rejects invalid credentials", async ({ page }) => {
    await page.goto("/login");

    await page.locator('input[type="email"]').fill(
      `nonexistent-${Date.now()}@example.test`
    );

    await page.locator('input[type="password"]').fill(
      "InvalidPassword123"
    );

    await page.getByRole("button", {
      name: "Log in",
      exact: true
    }).click();

    await expect(
      page.getByText("Invalid email or password", { exact: true })
    ).toBeVisible();

    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("Protected routes", () => {

  const protectedRoutes = [
    "/shop/dashboard",
    "/shop/inventory",
    "/shop/forecasting",
    "/supplier/dashboard",
    "/admin/dashboard"
  ];

  for (const route of protectedRoutes) {

    test(`redirects unauthenticated users from ${route}`, async ({ page }) => {
      await page.goto(route);

      await expect(page).toHaveURL(/\/login(?:\?|$)/);
    });

  }
});