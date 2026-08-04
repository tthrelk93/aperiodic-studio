import { expect, test } from "@playwright/test";

test("imports an image and switches among all composition modes", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Build an image from geometry/ })).toBeVisible();
  const fixture = await page.screenshot();
  await page.locator('input[type="file"]').setInputFiles({ name: "fixture.png", mimeType: "image/png", buffer: fixture });
  await expect(page.getByText(/tiles · \d+\.\d+s/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("canvas-shell")).toBeVisible();
  await expect(page.getByRole("button", { name: "PNG" })).toBeEnabled();

  await page.getByRole("button", { name: "Compare" }).click();
  await expect(page.getByText("Penrose rhombs", { exact: true }).last()).toBeVisible({ timeout: 20_000 });
  await expect(page.locator(".preview-panel")).toHaveCount(3);

  await page.getByRole("button", { name: "Mixed" }).click();
  await expect(page.getByText("Organic regions")).toBeVisible();
  await expect(page.getByText(/tiles · \d+\.\d+s/)).toBeVisible({ timeout: 20_000 });
});
