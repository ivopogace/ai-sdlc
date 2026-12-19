# Per stack: host checks, public URL, one origin

Part of ai-sdlc-testdrive. Through the tunnel the app sees requests for
`<route>.<tunnel>.opentunnel.xyz` over https. Three things commonly break.

## 1. The host check

Many dev servers refuse an unknown `Host` header ("Blocked request. This
host is not allowed", "Invalid Host header", Django's DisallowedHost, Rails's
"Blocked hosts"). Allow the tunnel's domain only, never every host: prefer a
flag or an environment variable, which needs no revert. `testdrive detect` names
the stack's check as `hostCheck`, and `testdrive check` recognises each one's
error text and prints its fix.

| Stack | Allow the tunnel |
|---|---|
| Vite, and frameworks on it (SvelteKit, Nuxt, Astro, Remix) | `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.opentunnel.xyz` in the environment |
| Angular `ng serve` | `ng serve --allowed-hosts .opentunnel.xyz` (through a script: `npm start -- --allowed-hosts .opentunnel.xyz`); on older webpack builders `--disable-host-check` |
| webpack-dev-server, Vue CLI | `--allowed-hosts .opentunnel.xyz` |
| Create React App | no way to allow one domain: serve a build instead (`npm run build`, then `npx serve -s build -l 3000`); `DANGEROUSLY_DISABLE_HOST_CHECK` allows every host, so only with your human partner's yes |
| Next.js dev | serves any host; for cross-origin dev assets add the domain to `allowedDevOrigins` in `next.config` (temporary edit) |
| Django | `ALLOWED_HOSTS` and `CSRF_TRUSTED_ORIGINS` (`https://*.opentunnel.xyz`), from the environment if settings read it, else a temporary edit |
| Rails | `config.hosts << ".opentunnel.xyz"` in `config/environments/development.rb` (temporary edit) |
| Spring Boot, Express, Flask, FastAPI, Laravel, Go, .NET | no host check by default |

A production-like run (build, then serve the build: `vite preview` with the
same variable, `next build && next start`, the backend serving the built
SPA, the project's container) often has no host check at all, is faster on
a phone, and is closer to what users get. Prefer it when the project has
one and your human partner is not testing hot reload.

A temporary edit to a tracked file is reverted in step 8, and is never
committed.

## 2. The public URL

Apps that build absolute URLs, set cookies or check origins need the
public URL. Look for the setting by name in the configuration and `.env`
example: `APP_URL` (Laravel), `NEXTAUTH_URL` / `AUTH_URL`, `PUBLIC_URL`,
`BASE_URL`, `SITE_URL`, `ORIGIN` (SvelteKit adapter-node),
`CSRF_TRUSTED_ORIGINS`, an OAuth redirect URI, a `*_PUBLIC_ORIGIN`. Set it
to the tunnel URL when starting. A `Secure` cookie works, since the tunnel
is https; a cookie pinned to `localhost` as its domain does not.

Sign-in through an outside identity provider (Google, GitHub, Auth0) needs
the tunnel URL registered as a redirect URI there. Do not change a real
provider's settings: use the project's local or test sign-in, or ask.

## 3. One origin

The tunnel exposes one port. A frontend on one port calling an API on
another works only if the browser can reach the API at the same public
origin. In order of preference:

1. the project's dev proxy (Vite `server.proxy`, Angular `proxy.conf.json`,
   Next rewrites), so `/api` goes through the frontend's port;
2. the backend serving the built frontend;
3. a compose gateway (nginx, Traefik) that already joins them;
4. a second link for the API, `testdrive up <api port> --also`, and the
   frontend's API URL set to the URL it prints, with CORS allowing the frontend's tunnel
   origin. Last resort: it changes more configuration.

## Test data

Use the project's seed or fixture command (`db:seed`, `loaddata`,
`prisma db seed`, a demo profile), a local database (the compose file's, or
a throwaway container), and a test account with a throwaway password.
Payment and mail in a stub or sandbox mode only.
