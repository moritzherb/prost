# CAPTCHA before sign-in

The app can ask for a CAPTCHA before it makes a guest or signs somebody in by e-mail. It is built and switched off. No provider has been chosen, no account with one exists, and nothing is set in Supabase, neither in staging nor in production.

The owner approved this preparation on 2026-12-21. That approval does not cover choosing a provider, setting one up, or switching anything on, in staging or production: each needs a separate decision. The mandatory tests before activation are in `docs/STAGING_SETUP.md`, "Outstanding before launch".

## How it works

Two switches have to agree:

| Switch | Where | Now |
| --- | --- | --- |
| `VITE_CAPTCHA_PROVIDER` (`turnstile` or `hcaptcha`) and `VITE_CAPTCHA_SITE_KEY` | Build variables of the website and the store app | Not set: off |
| Authentication, Attack Protection, "Enable CAPTCHA protection", with provider and secret key | Supabase dashboard, per project | Off |

With no build variables, the app loads nothing from a provider and makes its guest exactly as before. A build with only one of the two variables, or with another provider name, stops with an error, because a half-set CAPTCHA would stop every new guest.

With both set, `src/net/captcha.ts` loads the provider's script when a token is first needed, gets one token per call and passes it to Supabase. **Supabase verifies it** with the provider, using the secret key, before it makes the guest. The app never sees the secret key, and a changed app cannot skip that check.

| What happens | What the app does |
| --- | --- |
| Challenge passes | One sign-in request with the token |
| Challenge fails or expires, provider blocked or silent for 20 seconds | No sign-in request, no guest. The running game asks again after 5, 10, 20, 40, then every 60 seconds |
| Supabase refuses the token (invalid, expired, used before) | No guest. The next try gets a new token |
| Player closes the question or doesn't answer for 2 minutes | No guest. Games don't ask again for 5 minutes. A step the player starts in Settings may ask at once |
| The game ends without a guest | It works to the end; a note says that it did not count, and why |
| A step in Settings, Account fails the check | It says so (see "Outage"). Signing out and deleting an account get their token first, so nothing is gone when it fails |

Most players should see nothing: Turnstile shows itself only when it wants an answer, hCaptcha runs as an invisible widget. How often a question appears depends on the provider's settings and plan.

### Which calls Supabase checks

Read in the source of Supabase Auth (`internal/api/api.go` and `middleware.go`, version of 2026-12-17). The hosted version can differ, so step 5 below checks it again.

| Needs a token | Needs none |
| --- | --- |
| New guest (`/signup`), sign-in code (`/otp`), password reset (`/recover`), password sign-in (`/token`, password) | Renewing a sign-in, Apple and Google, linking an identity, typing in a code, changing e-mail or password, calls with the service role |

So players who already have a guest or an account keep it and notice nothing.

## Choosing a provider

Supabase supports exactly two: Cloudflare Turnstile and hCaptcha. The app supports both, and switching needs only new values in both places. This is the owner's decision; compare price, limits, data protection terms (EU players, IP address sent to the provider) and how often each one asks real players.

## Provider setup

1. Create an account with the provider and one widget (site) for Prost Hub.
   - Turnstile: widget mode "Managed", "Non-interactive" or "Invisible".
   - hCaptcha: a site key; the app uses it as an invisible widget.
2. Allowed hostname: `moritzherb.github.io`. The store app shows its page under the same address, so it needs no second entry. If the website moves to its own domain, add it here and check `webUrl` in `vite.config.ts`.
3. The site key is public and goes into the build variables. The secret key goes into the Supabase dashboard only: never into the repository, GitHub, EAS or a chat.
4. For staging, make a second widget with the hostnames `localhost` and `staging.prost.invalid` (the address of a staging app's page; if the provider refuses a name that cannot exist, choose another one in `webUrl` first), or use the test keys the provider publishes. Test keys let everybody through and must never be used in production.

## Launch activation

The order matters. As soon as Supabase demands a token, every app version without CAPTCHA support can no longer make guests, send sign-in codes or sign in with a password.

1. Choose the provider and finish the provider setup above.
2. Name the provider in the privacy policy (`public/privacy.html`, German and English) and in the store privacy answers (`docs/PREMIUM_STORE_PRIVACY.md`): what it receives, why, and the legal basis. Have the text checked.
3. Staging: build with the two variables, then switch CAPTCHA on in the staging project only (`ogbcrkazhvsjiiuxuiay`).
4. Test on staging with the real provider: a new guest from a first game, a question that has to be answered, one that is closed, a sign-in code, a password reset, a password sign-in, signing out, deleting an account.
5. Check there too that renewing a sign-in, Apple, Google and typing in a code still work without a token.
6. Repeat step 4 in the store app on a real iPhone and a real Android phone. Watch that the question opens inside the app and that its "Privacy" and "Terms" links open the browser.
7. Production, with Supabase still off: set the variables for the website (GitHub, Settings, Secrets and variables, Actions, Variables) and for the store app (EAS environment `production`), then release both. From here on the app asks for tokens and Supabase ignores them, so a wrong site key already stops new guests: try one new guest on the released website and app.
8. Wait until nearly all players have a version with the CAPTCHA, or accept that the others can't make new guests. For a first launch, release with the variables set, so no older store version exists.
9. Only when everything in "Ready before activation" below is true: switch it on in the production project: Authentication, Attack Protection, provider, secret key.
10. Make a new guest on the website and in the store app, then watch the Auth logs for `captcha_failed` and the number of new guests for a day.

## Outage

The owner decided on 2026-12-21 that new guests stay blocked while the check does not work (fail closed): a new guest must never get past the CAPTCHA while Supabase demands it. Players who already have a guest or an account are not affected, and every game can be played to its end.

The player is told what is wrong, in English and German:

| Where | Message when the check is unavailable |
| --- | --- |
| End of a game | "Game not counted: the security check isn't available right now. No Dice Coins or XP this time." |
| Dice Coins, shop, Season Pass, friends, backup and shared boards, account steps | "The security check isn't available right now, so this doesn't work yet. Nothing is lost. Try again in a few minutes." |

"Unavailable" covers a blocked, silent or failing provider, a token that Supabase refuses, and a provider that Supabase itself can't reach. A phone without internet still says that it has no connection. A player who closed the question is told that the check was not finished.

## Rollback

Two steps, in this order. Step 1 alone is enough when the provider works and only the switch has to go. In an outage both are needed, because versions with the CAPTCHA still wait for a token that never comes.

1. **Supabase:** Authentication, Attack Protection, turn off "Enable CAPTCHA protection". Works at once, for every version.
2. **Release without the CAPTCHA:** the same code, built with `VITE_CAPTCHA_PROVIDER` and `VITE_CAPTCHA_SITE_KEY` empty. It loads nothing from a provider.
   - Website: empty the two GitHub variables and run the deploy workflow again.
   - Store app: release the prepared build (below). Players get it once the store has approved it and their phone has updated.

Never step 2 first: while Supabase still demands a token, the version without the CAPTCHA can't make guests either.

### Ready before activation

No activation before all of this is true:

- The rollback has been done once on hosted staging with the real provider, both steps, on the website and both phones, and the time each step took is written down.
- A store build without the CAPTCHA, from the same commit and with a **higher** build number than the released one, is uploaded for iOS and Android and has passed a new guest on a phone. The stores refuse a lower number; EAS counts up by itself, so build this one second. After every store release with the CAPTCHA, make the matching build without it again.
- It is written down who may switch Supabase and who may release, and both can reach the dashboards.

## What has been tested

| Test | Provider | Supabase |
| --- | --- | --- |
| Unit tests: `src/net/captcha.test.ts`, `account.test.ts`, `mobile/src/bridge.test.ts` | Fake | Fake |
| The app in Chromium, both providers, English and German: passes, fails, invalid, used twice, question answered, question closed, script blocked, account step | **Fake** script and fake verification | Supabase Auth's own server, built from its source and run locally with CAPTCHA protection on |
| Outage and rollback in Chromium, both providers, English and German: provider blocked, Supabase can't reach it, every message above, both rollback steps and the wrong order | **Fake** | The same local server |
| CAPTCHA off in Chromium | None asked | The staging project |

**Not tested:** a real CAPTCHA from either provider, the CAPTCHA switch of a hosted Supabase project, and the store app on a phone. The provider hosts can't be reached from the development environment. The app's use of the two scripts follows their published type definitions. The addresses of the frames the store app lets in (`challenges.cloudflare.com`, `newassets.hcaptcha.com`, in `mobile/src/bridge.ts`) have to be confirmed in step 6.
