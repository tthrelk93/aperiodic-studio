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

test("builds and edits depth-aware layers without downloading models in CI", async ({ page }) => {
  await page.goto("/?mockDepth=1");
  const fixture = await page.screenshot();
  await page.locator('input[type="file"]').setInputFiles({ name: "depth-fixture.png", mimeType: "image/png", buffer: fixture });
  await expect(page.getByText(/tiles · \d+\.\d+s/)).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "Depth-aware size" }).click();
  await expect(page.getByRole("heading", { name: "Download the depth model?" })).toBeVisible();
  await page.getByRole("button", { name: "Download & continue" }).click();
  await expect(page.getByText(/Depth map ready/).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("slider", { name: "Near tile size" })).toHaveValue("2.5");

  await page.getByLabel("Preview", { exact: true }).selectOption("depth");
  await expect(page.getByLabel("depth preview")).toBeVisible();
  await page.getByRole("button", { name: "Depth-aware size" }).click();
  await page.getByRole("button", { name: "Depth-aware size" }).click();
  await expect(page.getByText(/tiles · \d+\.\d+s/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("slider", { name: "Near tile size" }).fill("3.5");
  await expect(page.getByText(/tiles · \d+\.\d+s/)).toBeVisible({ timeout: 20_000 });

  await page.getByRole("button", { name: "Subject emphasis" }).click();
  await expect(page.getByRole("heading", { name: "Download the subject model?" })).toBeVisible();
  await page.getByRole("button", { name: "Download & continue" }).click();
  await expect(page.getByText("Subject map ready", { exact: true }).first()).toBeVisible({ timeout: 20_000 });
  await page.getByLabel("Preview", { exact: true }).selectOption("subject");
  await expect(page.getByLabel("subject preview")).toBeVisible();

  await page.getByRole("button", { name: "Edit depth & subject maps" }).click();
  await expect(page.getByRole("dialog", { name: "Depth and subject map editor" })).toBeVisible();
  const editor = page.getByLabel("Edit depth map");
  const box = await editor.boundingBox();
  if (!box) throw new Error("Depth editor canvas has no bounds");
  await editor.dispatchEvent("pointerdown", { pointerId: 1, clientX: box.x + box.width * 0.4, clientY: box.y + box.height * 0.4 });
  await editor.dispatchEvent("pointermove", { pointerId: 1, clientX: box.x + box.width * 0.55, clientY: box.y + box.height * 0.55 });
  await editor.dispatchEvent("pointerup", { pointerId: 1, clientX: box.x + box.width * 0.55, clientY: box.y + box.height * 0.55 });
  await expect(page.getByRole("button", { name: "Undo" })).toBeEnabled();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByRole("button", { name: "Redo" })).toBeEnabled();
  await page.getByRole("button", { name: "Redo" }).click();
  await page.getByRole("button", { name: "Close depth editor" }).click();

  await page.getByRole("button", { name: "Compare" }).click();
  await expect(page.locator(".preview-panel")).toHaveCount(3, { timeout: 20_000 });
  await page.getByRole("button", { name: "Mixed" }).click();
  await expect(page.getByText("Organic regions")).toBeVisible();
  await expect(page.getByText(/tiles · \d+\.\d+s/)).toBeVisible({ timeout: 20_000 });
});
