import { firstPage, launchContext, waitForEnterOrClose } from '../browser.ts';
import { APP_HOST } from '../config.ts';
import type { CommandEnv } from './shared.ts';

/** Plain, unguarded browsing so the user can log in by hand (incl. 2FA). Nothing is recorded. */
export async function runLogin(env: CommandEnv): Promise<void> {
  const context = await launchContext(env.paths, { strictGuard: false });
  env.debug.log(`profile dir: ${env.paths.profileDir}`);
  const page = await firstPage(context);
  await page.goto(`https://${APP_HOST}`).catch(() => undefined);
  console.log('Log in to Gizmo in the browser window (including 2FA).');
  console.log('When you can see your decks, press Enter here (or just close the browser).');
  await waitForEnterOrClose(context);
  await context.close().catch(() => undefined);
  console.log(`Session saved in the browser profile (${env.paths.profileDir}). Keep it private.`);
}
