# The tunnel: OpenTunnel

Part of ai-sdlc-testdrive. [OpenTunnel](https://github.com/anomalyco/opentunnel)
gives a local port a public `https://<route>.<tunnel>.opentunnel.xyz`
address. The TLS ends on this machine, so the relay never sees the traffic
in plain text, and websockets (hot reload) pass through.

## How the helper runs it

`testdrive up`, `testdrive check`, `testdrive down` and `testdrive status` are the only way
this skill touches OpenTunnel. They:

- install the CLI on first use into `~/.ai-sdlc-testdrive/cli`
  (`npm install --prefix ~/.ai-sdlc-testdrive/cli opentunnel@0.7`), never into
  the project;
- pass `--profile ai-sdlc-testdrive-<repo>-<hash>` on every call. One profile
  owns one tunnel, so the person's own tunnel (the `default` profile) and
  another repository's test drive are never touched, and `down` can
  delete this tunnel without asking;
- pass `--ca-cert` when a TLS-inspecting proxy is set (below);
- keep the session in `~/.ai-sdlc-testdrive/<repo>-<hash>.json` and every
  `up`, `check` and `down` in `~/.ai-sdlc-testdrive/log.jsonl`;
- leave a small watchdog that runs `down` when the session expires (four
  hours by default), so a session that ended without step 8 still closes.

Without `--name` a route gets a random 16-character name, so its URL
cannot be guessed; the helper never names one.

## Network: allowlist and proxies

- A sandbox or cloud container with an outbound allowlist must allow
  `opentunnel.xyz`, `api.opentunnel.xyz` and `*.opentunnel.xyz`. `testdrive up`
  says so in `why` when the proxy refuses. Stop there and tell your human
  partner which hosts to add, in which setting; do not look for a way
  round it.
- Behind an HTTPS proxy that inspects TLS (common in cloud agent
  sandboxes), the CLI goes through `HTTPS_PROXY` by itself but must trust
  the proxy's CA. The helper passes `--ca-cert` with the bundle named by
  `OPENTUNNEL_CA_CERT`, `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`,
  `REQUESTS_CA_BUNDLE` or `CURL_CA_BUNDLE` (`testdrive ca` prints which). Never
  turn TLS verification off and never unset the proxy.
- On a plain laptop network neither applies.

## By hand, only to debug

```bash
OT="$HOME/.ai-sdlc-testdrive/cli/node_modules/.bin/opentunnel"
P=$(node <skill>/scripts/testdrive.mjs status | node -pe 'JSON.parse(require("fs").readFileSync(0)).profile')
$OT status --profile "$P"       # routes, and "Service: connected"
$OT route list --profile "$P"
```

Always with `--profile`: OpenTunnel's commands without it act on the
person's own tunnel.

## Outside check with headless Playwright

Run the script from a scratch folder outside the repository, so
`require('playwright')` finds a copy whose browser is installed. Behind a
proxy, give the browser the proxy too:

```js
const { chromium } = require("playwright")
;(async () => {
  const browser = await chromium.launch({ proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined })
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const bad = []
  page.on("response", (r) => r.status() >= 400 && bad.push(`${r.status()} ${r.url()}`))
  page.on("console", (m) => m.type() === "error" && bad.push(m.text()))
  await page.goto(process.env.URL, { waitUntil: "networkidle" })
  await page.screenshot({ path: "first-page.png" })
  console.log(bad.length ? bad.join("\n") : "clean")
  await browser.close()
})()
```
