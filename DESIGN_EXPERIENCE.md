# Aetherion signature experience

The entry experience combines a midnight glass interface, an original platinum A sculpture, scroll-revealed institutional chapters, responsive account access, and return-aware local-time greetings. The same three-sail identity appears in the favicon, wordmark, opening screen, conversation avatar, and thinking animation. The conversation workspace shares the entry screen's glass surfaces, typography, and motion language.

## What works

- Country/region search across 245 supported dialing regions, including shared codes such as United States and Canada (+1).
- National numbers, formatting spaces, and pasted international numbers normalize to E.164 before OTP requests. Region selection is remembered on this browser; the phone number is not stored by this feature.
- Separate email/phone sign-in and signup, Google/GitHub provider entry, fixed OTP destination, resend cooldown, and inline recovery messages. Existing backend identity exchange still verifies the provider session.
- Local time uses the device clock and time zone, independently of the phone region. Greetings distinguish first visits and returns after seconds, minutes, hours, or days, with rotating invitations for the local time of day. Navigation and clock ticks do not randomly change the greeting, and existing text stays steady while a draft is present.
- Visit continuity stores only local presence timestamps and a copy sequence in `aetherion_greeting_presence_v1`. It stores no identity, message content, or IP address. Blocked or malformed storage falls back to an in-memory experience.
- Motion can be paused. Reduced-motion preferences, hidden tabs, and offscreen views stop automatic sculpture animation; the renderer loads near the viewport and has an SVG fallback. Mobile scrolling remains native.
- The opening screen uses an indeterminate loading indicator. Response animations distinguish demonstration output from live work and follow the actual response state.

The new sculpture is built from three closed, curved solid sails in `dashboard/src/components/SignatureSculpture.jsx`, rendered with Three.js studio reflections, pearl-chrome materials, and subtle pointer parallax. It is newly modeled procedural browser geometry, not a Blender export. The previous orbital GLB assets and their refinement script remain historical assets; the entry and chat views no longer load them. `BrandMark.jsx` provides the matching lightweight SVG identity and accessible thinking signature. No remote 3D assets or environment maps are fetched.

## Enable account access

Use the identity configuration documented in [LIVE_WORKSPACE.md](LIVE_WORKSPACE.md). Configure Supabase email, SMS, Google and GitHub providers and the deployed `/workspace` redirect URL. Configure the email template with `{{ .Token }}` for the code-entry interface. Sign-in sends `shouldCreateUser: false`; the separate Create account action enables signup. See [Supabase OTP reference](https://supabase.com/docs/reference/javascript/auth-signinwithotp) and [phone login setup](https://supabase.com/docs/guides/auth/phone-login).

Provider credentials and SMS delivery are deployment requirements. An unconfigured installation says so inline; it does not fabricate successful authentication. Public previews remain labeled demonstrations and do not establish real sessions.

## Optional network country suggestion

`GET /api/experience/context` returns only a country code and source, with `Cache-Control: private, no-store`. The lookup uses the request IP against a local MaxMind-compatible country MMDB. It makes no third-party geolocation request, does not return the address, and does not persist it in this feature. Hosting access logs remain governed by the operator's logging policy. A missing database or unavailable region never blocks sign-in.

1. Obtain and maintain a licensed country MMDB; place it in `deploy/workspace/geoip/`. Database files are ignored by Git.
2. Set `AETHERION_GEOIP_DATABASE=/geoip/GeoLite2-Country.mmdb` (or the actual filename). The Compose service mounts this directory read-only. Ensure the service user can read the file.
3. Set `AETHERION_TRUSTED_PROXY_CIDRS` to only the actual reverse proxy IPs/subnets on your deployment. Leave it blank for direct connections. Never use a catch-all range. The Docker command disables Uvicorn's implicit proxy-header rewriting so the application can check the raw peer; use `--no-proxy-headers` for other launch commands too.
4. Verify through the deployed proxy that a genuine visitor gets the expected coarse country and spoofed forwarding headers cannot override it. The right-to-left forwarding-chain walk stops at the first untrusted hop. VPN/proxy regions may differ from a user's home country; the user can always change the selection.

Country lookup is a suggestion, never authentication, authorization, precise location, or proof of residence. The browser first uses a saved selection or explicit language region, and will not replace a region once the user starts entering their number. If the backend cannot suggest a country, selection remains available manually. The clock never depends on geolocation. See [MaxMind DB reader](https://maxminddb.readthedocs.io/en/latest/).

## Verification

The shared Artifact Studio has Read, Write, Changes and History views, keyboard saving, Markdown export, and an expandable desktop layout. Saved demo documents retain the latest 20 revisions locally; live documents use the existing versioned workspace API. Unsaved document edits survive panel switches in this tab and trigger a browser unload warning. They are not durable offline saves. Conflict recovery preserves the user's draft and requires an explicit choice of base revision; late save responses preserve newer typing. Large comparisons bound alignment work and display at most 1,200 rows while export retains the whole document.

Settings and profile are available from the workspace sidebar in both demo and authenticated views. Profile editing retains the existing nickname and seven Council-name controls. Appearance supports Midnight glass or Deep contrast, larger reading text, and ambient motion. Device reduced-motion preferences take precedence. Voice settings provide a browser-supported speech language and reading speed, without starting the microphone or playback. Appearance and voice settings are local to the device; a storage failure is reported inline. Account controls explain storage scope, support resetting device preferences, and return preview users to account access or sign authenticated users out of the current browser session. Provider-backed logout uses the provider's local sign-out scope; it is not a server-wide token revocation feature.

Run `node --test tests/experience.test.mjs tests/greetingExperience.test.mjs tests/artifactStudio.test.mjs tests/workspacePreferences.test.mjs` in `dashboard`. The development-only `tests/studio-harness.html` fixture exercises concurrent revisions, failed saves, and typing while a save is held; it is not included in the production build. Review the real preview's save/history flow, desktop and mobile studio/settings, preference restoration after reload, profile updates, and leave-preview action in the browser.

Run `node --test tests/experience.test.mjs tests/greetingExperience.test.mjs` from `dashboard` and build with `npm run build`. These cover dialing normalization, shared codes, time zones/DST, visit intervals, copy rotation, navigation stability, visibility transitions, and storage failure. For changes to the optional country backend, run `tests/test_experience_context.py` alongside the conversation, live workspace, and institution identity tests. Review desktop/mobile entry, country search, Escape focus return, validation, demo entry, composer menus, stopping output, and reduced motion in the browser.

This change improves the experience over the existing institution architecture. It does not claim all catalog agents are independent live services or that production authentication, SMS delivery, or hosting has been provisioned.
