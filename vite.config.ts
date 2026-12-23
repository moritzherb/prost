/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import eas from './mobile/eas.json';

/**
 * Fetch the two fonts (their Latin part: English, German) right away, side by side with the
 * app's script, instead of only once the styles ask for them. With them at hand on the first
 * picture, nothing starts out in a wide stand-in font and then jumps.
 */
function preloadFonts(): Plugin {
  return {
    name: 'preload-fonts',
    apply: 'build',
    transformIndexHtml(_html, ctx) {
      const fonts = Object.keys(ctx.bundle ?? {}).filter((f) => /\/(archivo|big-shoulders-display)-latin-wght-normal-[^/]+\.woff2$/.test(f));
      return fonts.map((f) => ({
        tag: 'link',
        attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: '', href: `./${f}` },
        injectTo: 'head' as const,
      }));
    },
  };
}

/**
 * Lists every script and style of the build in the page, inside an inert <template> (nothing loads
 * from it). Games load on demand (src/games/lazy.tsx), so their files aren't named anywhere else; the
 * service worker (public/sw.js) reads this list to fetch them all onto the phone for offline use and
 * to keep them when it clears out old builds, and the update check (src/lib/update.ts) fetches them
 * ahead of a reload.
 */
function offlineFiles(): Plugin {
  return {
    name: 'offline-files',
    apply: 'build',
    transformIndexHtml(_html, ctx) {
      const files = Object.keys(ctx.bundle ?? {}).filter((f) => /^assets\/[^/]+\.(js|css)$/.test(f)).sort();
      return [
        {
          tag: 'template',
          attrs: { id: 'offline-files' },
          children: files.map((f) => ({ tag: 'link', attrs: { href: `./${f}` } })),
          injectTo: 'body' as const,
        },
      ];
    },
  };
}

/**
 * The store app's copy has every file inside its one page, so loading games on demand saves
 * nothing there, and the bundler would wrap each inlined game in a lazy loader (about 260 kB more
 * script). For that build each game's `lazyGame(() => import('./X'))` (src/games/lazy.tsx) turns back
 * into a plain import, as it was before games loaded on demand. Hub pages loaded on demand (src/hub/load*.ts) too.
 */
export function eagerGames(): Plugin {
  return {
    name: 'eager-games',
    apply: 'build',
    // The game files as written (before TypeScript is stripped and quotes may change).
    enforce: 'pre',
    transform(code, id) {
      // Hub pages loaded on demand from the app's own start-up code (src/hub/load*.ts): the same, plain imports.
      if (/[\\/]src[\\/]hub[\\/]load\w+\.ts$/.test(id)) {
        const mods: string[] = [];
        const out = code.replace(/import\('(\.\/[\w-]+)'\)/g, (_m, file: string) => `Promise.resolve(__page${mods.push(file) - 1})`);
        if (out.includes('import(')) throw new Error(`eager-games: an import left lazy in ${id}`);
        return { code: `${mods.map((f, n) => `import * as __page${n} from '${f}';`).join('\n')}\n${out}`, map: null };
      }
      if (!/[\\/]src[\\/]games[\\/][^\\/]+[\\/]index\.ts$/.test(id)) return null;
      const imports: string[] = [];
      const out = code.replace(/lazyGame\(\(\) => import\('(\.\/[\w-]+)'\)(?:\.then\(\(m\) => \(\{ default: m\.(\w+) \}\)\))?\)/g, (_m, file: string, named?: string) => {
        const local = `__game${imports.length}`;
        imports.push(named ? `import { ${named} as ${local} } from '${file}';` : `import ${local} from '${file}';`);
        return local;
      });
      if (out.includes('import(')) throw new Error(`eager-games: a game import left lazy in ${id}`);
      return imports.length ? { code: `${imports.join('\n')}\n${out}`, map: null } : null;
    },
  };
}

/**
 * The address the store app's page runs under: room links, QR codes and the legal page start with it.
 * Only a build on the production backend (or on none) gets the website, because the website plays on
 * that backend. Any other build (staging) gets a name that can never exist (.invalid, RFC 2606), so
 * nothing it shows or opens reaches production; its room links open the app instead (joinLink in
 * src/lib/router.ts).
 */
export const webUrl = (supabaseUrl = '') =>
  !supabaseUrl.trim() || supabaseUrl.trim().replace(/\/+$/, '') === 'https://tjvbycnhkilhvvgmnfki.supabase.co' ? 'https://moritzherb.github.io/prost/' : 'https://staging.prost.invalid/';

/**
 * The store app's copy (`npm run build:app`): the whole app in one HTML file, script, styles,
 * fonts and pictures inside, so the app shows it offline from its own bundle. Also written as a
 * module (html.js) the React Native side imports. No home-screen icons, start-up images, manifest or
 * service worker: the app is the app.
 */
function singleFile(site: string): Plugin {
  return {
    name: 'single-file',
    apply: 'build',
    enforce: 'post',
    transformIndexHtml(html) {
      return html.replace(/\s*<link rel="(icon|apple-touch-icon|apple-touch-startup-image|manifest)"[^>]*>/g, '').replace(/\s*<meta name="(apple-mobile-web-app-[a-z-]+|mobile-web-app-capable)"[^>]*>/g, '');
    },
    // 'post': after Vite has swapped its own placeholder for each import() (__VITE_PRELOAD__ and a hash).
    // Taking the script before that left them in, and the app never got past its start-up screen.
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const page = bundle['index.html'];
        if (!page || page.type !== 'asset') throw new Error('single-file: no index.html');
        let html = String(page.source);
        for (const [name, file] of Object.entries(bundle)) {
          const tag = (attr: 'src' | 'href') => new RegExp(`<(script|link)[^>]*${attr}="\\./${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>(</script>)?`);
          if (file.type === 'chunk') {
            if (!file.isEntry) throw new Error(`single-file: a second script chunk (${name})`);
            const code = file.code.replace(/<\/(script)/gi, '<\\/$1');
            if (/__VITE_[A-Z_]+__/.test(code)) throw new Error('single-file: a Vite placeholder is left in the script');
            // Stops the build at a script no phone can read: nothing else would before the app opens.
            this.parse(code);
            html = html.replace(tag('src'), () => `<script type="module">${code}</script>`);
            delete bundle[name];
          } else if (name.endsWith('.css')) {
            html = html.replace(tag('href'), () => `<style>${String(file.source)}</style>`);
            delete bundle[name];
          }
        }
        const left = Object.keys(bundle).filter((n) => n !== 'index.html');
        if (left.length) throw new Error(`single-file: files left outside the page: ${left.join(', ')}`);
        if (/<(script|link)[^>]+(src|href)="\.\//.test(html)) throw new Error('single-file: the page still points at a file');
        page.source = html;
        this.emitFile({ type: 'asset', fileName: 'html.js', source: `// Made by \`npm run build:app\` (vite.config.ts). Don't edit.\nexport default ${JSON.stringify(html)};\nexport const webUrl = ${JSON.stringify(site)};\n` });
        this.emitFile({ type: 'asset', fileName: 'html.d.ts', source: 'declare const html: string;\nexport default html;\nexport declare const webUrl: string;\n' });
      },
    },
  };
}

/** The CAPTCHA (src/net/captcha.ts, docs/CAPTCHA.md) is off or set up completely: a half-set one would stop every new guest. */
function checkCaptcha(mode: string) {
  const env = loadEnv(mode, '.', 'VITE_CAPTCHA_');
  const provider = env.VITE_CAPTCHA_PROVIDER?.trim() ?? '';
  const key = env.VITE_CAPTCHA_SITE_KEY?.trim() ?? '';
  if (!provider !== !key) throw new Error('CAPTCHA: set both VITE_CAPTCHA_PROVIDER and VITE_CAPTCHA_SITE_KEY, or neither.');
  if (provider && provider !== 'turnstile' && provider !== 'hcaptcha') throw new Error(`CAPTCHA: unknown provider "${provider}" (turnstile or hcaptcha).`);
}

type Env = Record<string, string | undefined>;
const STAGING_URL = 'https://ogbcrkazhvsjiiuxuiay.supabase.co';

/**
 * What stops a preview or TestFlight build, the test app for phones: anything but staging, and any live service.
 * Names only, never values: this ends up in a build log. RevenueCat's staging keys are refused too
 * until that project exists; allow them here then.
 */
export function previewProblems(env: Env): string[] {
  const problems: string[] = [];
  if (env.VITE_SUPABASE_URL !== STAGING_URL) problems.push('VITE_SUPABASE_URL is not staging');
  if (!env.VITE_SUPABASE_ANON_KEY?.startsWith('sb_publishable_') || env.VITE_SUPABASE_ANON_KEY !== eas.build.preview.env.VITE_SUPABASE_ANON_KEY)
    problems.push('VITE_SUPABASE_ANON_KEY is not the public key in mobile/eas.json');
  for (const [name, value] of Object.entries(env))
    if (value && /^(VITE_|EXPO_PUBLIC_|ADMOB_)/.test(name) && name !== 'VITE_SUPABASE_URL' && name !== 'VITE_SUPABASE_ANON_KEY') problems.push(`${name} must not be set`);
  return problems;
}

/** For every EAS profile but `production` and `development`, so a new one is checked too, and for any build with PROST_BUILD (mobile/eas.json). */
function checkPreview(mode: string) {
  // The page reads the .env files here, the native side those in mobile/.
  const env: Env = { ...loadEnv('production', 'mobile', ''), ...loadEnv(mode, '.', '') };
  if (env.PROST_BUILD !== 'preview' && [undefined, '', 'production', 'development'].includes(env.EAS_BUILD_PROFILE)) return;
  const problems = previewProblems(env);
  if (problems.length) throw new Error(`Preview build stopped: ${problems.join('; ')}.`);
}

// Relative base so the build works from any folder (GitHub Pages, Netlify, a USB stick...).
export default defineConfig(({ mode }) => {
  checkCaptcha(mode);
  if (mode === 'app') checkPreview(mode);
  return mode === 'app'
    ? {
        base: './',
        publicDir: false,
        plugins: [react(), eagerGames(), singleFile(webUrl(loadEnv(mode, '.', 'VITE_SUPABASE_').VITE_SUPABASE_URL))],
        build: {
          outDir: 'mobile/web',
          emptyOutDir: true,
          // Everything inside the page: fonts and pictures as data: addresses.
          assetsInlineLimit: () => true,
          cssCodeSplit: false,
          modulePreload: false,
          chunkSizeWarningLimit: 4000,
          // One script: what the web build loads on its own (the 3D box) is inside it here.
          rollupOptions: { output: { codeSplitting: false } },
        },
      }
    : {
        base: './',
        plugins: [react(), preloadFonts(), offlineFiles()],
        server: { host: true },
        // `npm test`: the web app and the Supabase functions, which install from this folder.
        // The store app (mobile/) has its own packages and tsconfig (it extends expo/tsconfig.base,
        // found only after `npm ci` in mobile/), so its tests run with `npm run test:mobile`.
        // Web tests may read mobile/ data files (JSON) but never its TypeScript: Vite compiles each
        // .ts file with its nearest tsconfig, and without mobile/node_modules that one can't load.
        // Some tests start a database of their own, which can take over the default 5 s on a busy machine.
        test: { include: ['src/**/*.test.{ts,tsx}', 'supabase/**/*.test.ts'], setupFiles: ['src/testSetup.ts'], testTimeout: 20_000, hookTimeout: 60_000 },
      };
});
