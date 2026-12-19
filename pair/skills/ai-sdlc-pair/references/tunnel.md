# The tunnel: OpenTunnel

Part of ai-sdlc-pair. [OpenTunnel](https://github.com/anomalyco/opentunnel)
gives a local port a public `https://<route>.<tunnel>.opentunnel.xyz`
address. The TLS ends on this machine, so the relay never sees the traffic
in plain text, and websockets (hot reload) pass through.

## Install

The npm package `opentunnel` is a small launcher for a prebuilt binary.
Install it outside the repository, so nothing lands in the project:

```bash
npm install --silent --prefix ~/.ai-sdlc-pair/cli opentunnel
echo 'OT="$HOME/.ai-sdlc-pair/cli/node_modules/.bin/opentunnel"' >> ~/.ai-sdlc-pair/<repo>.env
```

## Network: allowlist and proxies

- A sandbox or cloud container with an outbound allowlist must allow
  `opentunnel.xyz`, `api.opentunnel.xyz` and `*.opentunnel.xyz`. Check
  first: `curl -sS -o /dev/null -w '%{http_code}\n' https://opentunnel.xyz/`
  answers 200; a 403 on CONNECT means the host is not allowed. Stop there
  and tell your human partner which host to add, in which setting; do not
  look for a way round it.
- Behind an HTTPS proxy that inspects TLS (common in cloud agent sandboxes),
  the CLI goes through `HTTPS_PROXY` by itself but must trust the proxy's
  CA: pass `--ca-cert <bundle>` (or set `OPENTUNNEL_CA_CERT`). `pair ca`
  prints the bundle named by `NODE_EXTRA_CA_CERTS`, `SSL_CERT_FILE`,
  `REQUESTS_CA_BUNDLE` or `CURL_CA_BUNDLE` when a proxy is set. Never turn
  TLS verification off and never unset the proxy.
- On a plain laptop network neither applies.

## Commands

```bash
$OT route add 5173              # first run: creates the tunnel, waits for its certificate (under a minute), prints the URL, starts the service
$OT route add 5173              # again with the same target: keeps the same route and URL
$OT route add 127.0.0.1:8080    # a host:port target
$OT route list                  # the URLs again
$OT status                      # routes, and "Service: connected"
$OT route remove <route>
$OT down                        # stop the service (and its start at login)
$OT delete --yes                # drop the tunnel and its hostname for good
$OT serve                       # foreground service, for containers without systemd
```

Leave the random route name: `--name` makes a readable, guessable URL.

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
