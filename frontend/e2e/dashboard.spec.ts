 import { test, expect } from "@playwright/test";

const accounts = [
  {
    role: "Shop Owner",
    email: process.env.E2E_SHOP_EMAIL,
    password: process.env.E2E_SHOP_PASSWORD,
    dashboard: "/shop/dashboard",
    restricted: "/admin/dashboard",
    menu: "Demand Forecasting"
  },
  {
    role: "Supplier",
    email: process.env.E2E_SUPPLIER_EMAIL,
    password: process.env.E2E_SUPPLIER_PASSWORD,
    dashboard: "/supplier/dashboard",
    restricted: "/shop/dashboard",
    menu: "Incoming orders"
  },
  {
    role: "Admin",
    email: process.env.E2E_ADMIN_EMAIL,
    password: process.env.E2E_ADMIN_PASSWORD,
    dashboard: "/admin/dashboard",
    restricted: "/supplier/dashboard",
    menu: "Verifications"
  }
];

for (const account of accounts) {

  test.describe(`${account.role} dashboard`, () => {

    test.beforeEach(async ({ page }) => {
      test.skip(
        !account.email || !account.password,
        "Test credentials not configured"
      );

      await page.goto("/login");

      await page.locator('input[type="email"]')
        .fill(account.email!);

      await page.locator('input[type="password"]')
        .fill(account.password!);

      await page.getByRole("button", {
        name: "Log in",
        exact: true
      }).click();

      await expect(page).toHaveURL(
        new RegExp(`${account.dashboard}$`)
      );
    });

    test("dashboard and navigation load", async ({ page }) => {
      await expect(
        page.getByRole("navigation", { name: "Main" })
      ).toBeVisible();

      await expect(
        page.getByRole("link", {
          name: account.menu,
          exact: true
        })
      ).toBeVisible();
    });

    test("cannot access another role dashboard", async ({ page }) => {
      await page.goto(account.restricted);

      await expect(page).toHaveURL(
        new RegExp(`${account.dashboard}$`)
      );
    });

    test("logout prevents protected route access", async ({ page }) => {
      await page.getByRole("button", {
        name: "Log out",
        exact: true
      }).click();

      await expect(page).toHaveURL(/\/login/);

      await page.goto(account.dashboard);

      await expect(page).toHaveURL(/\/login/);
    });

  });
}