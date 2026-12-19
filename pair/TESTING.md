# What was tested

On 19 Dec 2026, with OpenTunnel 0.7.0.

## Unit tests

`node --test pair/test/*.test.mjs`: 14 tests. Detection on real project
shapes (Vite with pnpm, a port in the script, PORT in `.env`, Angular,
Compose with a database and a web service, Spring Boot with and without
`server.port`, Django, Rails, a Procfile, a frontend and a backend in two
folders, an empty folder, Rust without a port); ports in command lines and
server logs; `ports()` and `wait` against real listening servers (new
listener, a port named in the log, a timeout); the proxy CA lookup; the
CLI; the OpenCode plugin and the root entry.

## End to end

A Vite 6 app in a cloud agent sandbox behind a TLS-inspecting proxy:
`pair detect` decided `npm run dev` on 5173; `opentunnel --ca-cert <bundle>
route add 5173` created the tunnel and a random route; without the host
setting the public URL answered Vite's "Blocked request. This host is not
allowed", with `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.opentunnel.xyz` it
answered 200; `pair wait` found the port from the log; headless Chromium at
390x844 through the proxy rendered the page with no failed response or
console error; `route remove`, `down` and `delete --yes` left no service,
and the URL stopped answering.
