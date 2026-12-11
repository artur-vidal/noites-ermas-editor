import { execSync } from 'node:child_process';
import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests against the LOCAL Supabase stack (`npm run db:start` first).
 * Keys are read from `supabase status` at runtime; none are stored in the repo.
 */
function localSupabase() {
  const raw = execSync('npx supabase status -o json', { encoding: 'utf8' });
  const json = JSON.parse(raw.slice(raw.indexOf('{'))) as Record<string, string>;
  return {
    url: json.API_URL!,
    publishableKey: json.PUBLISHABLE_KEY!,
    secretKey: json.SECRET_KEY!,
  };
}

const local = localSupabase();
process.env.E2E_SUPABASE_URL = local.url;
process.env.E2E_SUPABASE_SECRET_KEY = local.secretKey;

const PORT = 5174;

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  globalSetup: './e2e/global-setup.ts',
  // On GitHub, failures also become annotations (readable without opening the logs).
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    // Animations never make tests wait or flake (docs/REDESIGN.md §8).
    contextOptions: { reducedMotion: 'reduce' },
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        // Audio must run without a real click in headless tests.
        launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
      },
    },
  ],
  webServer: {
    command: `npx vite --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: {
      VITE_SUPABASE_URL: local.url,
      VITE_SUPABASE_PUBLISHABLE_KEY: local.publishableKey,
    },
  },
});
