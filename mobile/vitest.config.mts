// The store app's own tests: `npm run test:mobile` from the repository root, after `npm ci` here
// (mobile/tsconfig.json extends expo/tsconfig.base). Vitest itself comes from the root install.
export default { test: { include: ['src/**/*.test.ts'] } };
