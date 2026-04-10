import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Capacitor configuration for the iOS / Android shell.
 *
 * This file is read when you run `npx cap sync` after producing the static
 * Next.js bundle with `BUILD_TARGET=capacitor npm run build` (output goes to
 * `frontend/out/`).
 *
 * IMPORTANT: install Capacitor first (it is NOT yet in package.json):
 *
 *   cd frontend
 *   npm install --save @capacitor/core
 *   npm install --save-dev @capacitor/cli
 *   npm install --save @capacitor/ios @capacitor/android
 *   BUILD_TARGET=capacitor npm run build
 *   npx cap add ios       # only works on macOS — run on Codemagic / GH Actions if on Windows
 *   npx cap sync ios
 *
 * See CAPACITOR_MIGRATION.md at the repo root for the full publication
 * checklist (NextAuth replacement, API route migration, build pipeline, etc).
 */
const config: CapacitorConfig = {
  appId: "com.tudominio.palomaos",
  appName: "PalomaOS",
  webDir: "out",
  ios: {
    contentInset: "always",
  },
  // Uncomment ONLY for the "remote shell" approach (Option A): the app would
  // load your deployed Next.js site instead of bundling it. High risk of
  // App Store rejection (guideline 4.2 — Minimum Functionality).
  // server: {
  //   url: "https://app.tudominio.com",
  //   cleartext: false,
  // },
};

export default config;
