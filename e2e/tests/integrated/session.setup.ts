import { expect, test } from '@playwright/test';
import { password, SESSION_FILE, username } from '../../support/facility';
import { signIn } from '../../support/login';

// The server limits sign-ins, so the integrated tests share one session.
test('sign in', async ({ page }) => {
  await page.goto('/plants');
  await signIn(page, username, password);
  await expect(page).not.toHaveURL(/\/login/);
  await page.context().storageState({ path: SESSION_FILE });
});
