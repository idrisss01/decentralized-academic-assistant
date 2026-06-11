import { expect, test } from "@playwright/test";

const baseUrl =
  process.env.ACADEMIC_ASSISTANT_WEB_URL ?? process.env.WEB_BASE_URL ?? "";

test.describe("Academic Assistant DApp smoke", () => {
  test.skip(
    !baseUrl,
    "Set ACADEMIC_ASSISTANT_WEB_URL or WEB_BASE_URL before running DApp smoke tests.",
  );

  test.beforeEach(async ({ page }) => {
    await page.goto(baseUrl);
    await page.getByRole("button", { name: "Demo session" }).click();
  });

  test("starts a demo session and loads the group-filtered feed", async ({
    page,
  }) => {
    await expect(page.getByText(/0x0000/i)).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Announcements" }),
    ).toBeVisible();
    await expect(page.getByText(/Midterm exam schedule/i)).toBeVisible();
  });

  test("asks a permitted course-memory question", async ({ page }) => {
    await page
      .getByPlaceholder("Ask about exams, documents, deadlines...")
      .fill("When is the midterm?");
    await page.getByRole("button", { name: "Send" }).click();

    await expect(page.getByText(/closest match/i)).toBeVisible();
    await expect(page.getByText(/Midterm exam schedule/i)).toBeVisible();
  });

  test("publishes and acknowledges an announcement", async ({ page }) => {
    await page.getByRole("button", { name: "Professor" }).click();
    await page
      .locator("#announcementForm input[name='title']")
      .fill("Lab deadline");
    await page
      .locator("#announcementForm input[name='category']")
      .fill("deadline");
    await page.locator("#announcementForm input[name='groupIds']").fill("MF1");
    await page
      .locator("#announcementForm textarea[name='body']")
      .fill("Submit the Merkle proof lab before Monday.");
    await page.getByRole("button", { name: "Publish" }).click();

    await page.getByRole("button", { name: "Student" }).click();
    await expect(page.getByText(/Lab deadline/i)).toBeVisible();
    await page.locator(".ack-button").last().click();
    await expect(page.getByText(/Acknowledged/i)).toBeVisible();
  });
});
