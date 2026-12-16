# Settings page

The bot includes a small web page for its settings. It edits the same values as
the `/config` command, for every server the bot is in. It also shows the live
health numbers.

- It runs inside the bot process. There is no build step and no extra service.
- It listens on `127.0.0.1:8081` by default. Only the server can open it.
- You can log in with Discord, or with the admin token.
- A login lasts 12 hours. Eight wrong tries from one address block that address
  for 10 minutes.
- `WEB_BASE_PATH` must match the public address. Use `/sentinel` for a path on
  your domain. Use `/` when the page has its own name, as with ngrok.

## Open it on the server

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8081/sentinel/
```

`200` means the page is up. If you get `000`, read the bot log. With
`WEB_BASE_PATH=/`, use `http://127.0.0.1:8081/` in the command and in the
tunnel.

From your computer, open a tunnel with your SSH program, then open the page on
`127.0.0.1:8081`. The exact commands are in
[DISCORD_LOGIN.md](DISCORD_LOGIN.md) and in the `README`.

## Put it on the public internet

The page needs a public HTTPS address for Discord login. Discord refuses `http`
redirect addresses. There are two ways to get one.

### Option A: a path on your domain

This needs the person who runs Caddy. The main page stays unchanged.

Add this block inside the `combined-command.com { ... }` block, before the
static file handler:

```
handle /sentinel* {
    reverse_proxy 127.0.0.1:8081
}
```

Then reload Caddy on the web server. This is a root step:

```bash
caddy validate --config /etc/caddy/Caddyfile
systemctl reload caddy
```

Test it. `HTTP/2 200` means the route works:

```bash
curl -sI https://combined-command.com/sentinel/login | head -1
```

Keep these values in `.env`:

```
WEB_BASE_PATH=/sentinel
WEB_PUBLIC_URL=https://combined-command.com/sentinel
```

No DNS change is needed. A path is not a name, so the `A` record stays as it
is. Caddy uses the HTTPS certificate that already exists for the name.

If Caddy and the bot are on different servers, use the bot server's address in
the block, allow TCP 8081 from the Caddy address only, and set `WEB_HOST` on the
bot to the address Caddy can reach.

### Option B: ngrok, with no root

This gives the page a public HTTPS name like `name.ngrok-free.dev`. The address
is not on your domain, but the page and the Discord login work.

The helper sets the base path to `/` and writes the public address:

```
WEB_BASE_PATH=/
WEB_PUBLIC_URL=https://name.ngrok-free.dev
DISCORD_REDIRECT_URI=https://name.ngrok-free.dev/auth/discord/callback
```

It also restarts the bot and adds cron jobs, so the tunnel starts at boot and
comes back within 2 minutes if it stops. The install steps are in
[DISCORD_LOGIN.md](DISCORD_LOGIN.md#no-root-on-the-web-server-use-ngrok).

With the base path `/`, every link on the page and the login cookie start at
`/`. The `/sentinel` address stops working on the local port. To go back to the
domain path, set `WEB_BASE_PATH=/sentinel` and remove the tunnel.

### Option C: a subdomain or Cloudflare Tunnel

A subdomain (`sentinel.combined-command.com`) also works. Add the DNS record,
point Caddy at `127.0.0.1:8081`, then set `WEB_BASE_PATH=/` and
`WEB_PUBLIC_URL=https://sentinel.combined-command.com`.

[`deploy/cloudflared-config.yml`](../deploy/cloudflared-config.yml) has a
Cloudflare Tunnel example for a host with no root. It needs the domain to use
Cloudflare nameservers. **Warning:** changing the nameservers moves all DNS for
`combined-command.com`.

## Log in with Discord

The login page shows **Log in with Discord**. It needs three things:

1. A public HTTPS address (Option A or B).
2. The exact redirect address in the Discord app, under
   **OAuth2 -> Redirects**: `https://YOUR_ADDRESS/auth/discord/callback`.
   With the domain path that is
   `https://combined-command.com/sentinel/auth/discord/callback`.
3. The client secret in `.env`. Run
   `bash ~/sentinel/deploy/set-discord-login.sh` and paste it when asked.

Who can change settings:

- A user with **Manage Server** or **Administrator** in a server the bot is in.
  That user sees only those servers.
- A user ID in `WEB_ADMIN_USER_IDS` sees every server.

A Discord session lasts 12 hours and ends at every bot restart. The 04:30
update is a restart, so log in again after it.

The admin token still works while `WEB_ADMIN_TOKEN` is set, under "Use the admin
token instead". After Discord login works, run
`bash ~/sentinel/deploy/disable-token-login.sh` to turn the token off and make
Discord the only way in. Daily updates keep it off.

The bot log prints the redirect address it expects:

```bash
grep 'Discord login redirect' ~/sentinel/sentinel.log | tail -1
```

Compare it with the value in the portal, character by character. The full
steps are in [DISCORD_LOGIN.md](DISCORD_LOGIN.md).

## What you can change

| Section | Values |
| --- | --- |
| General | Automatic moderation on or off |
| Modules | Spam, duplicates, mentions, invites, links, blocked words, caps, emojis, raid mode |
| Detection limits | Message counts, windows, maximum mentions and emojis, account age |
| Actions | Delete, warn, timeout, kick or ban for each rule |
| Channels | Mod log, alerts, member counter, online counter, health counter |
| Blocked words | One word per line or comma separated, up to 200 |
| Link allowlist | Domains that the link filter always allows |

A wrong number is clamped to the allowed range and the page says so. A change
takes effect at once. `/stats` in Discord shows the result.

The reset button puts every setting for that server back to the default.
Warnings are kept.

## Security

- Keep `WEB_HOST=127.0.0.1`. Do not open port 8081 in the firewall.
- Use HTTPS. The login form sends the token in the request body.
- The cookie is `HttpOnly`, `SameSite=Lax` and `Secure` on HTTPS. `Lax` lets
  the Discord login return to the panel.
- The Discord client secret is as sensitive as the bot token. Keep it in `.env`
  with mode 600 and never commit it.
- A tunnel address is public. Discord login or the token still guards the page.
- A new admin token of 48 hex characters ends every token session after a
  restart.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `502 Bad Gateway` from Caddy | The bot is down or the port is wrong. Run the local check above |
| Log says "The web panel is off" | No login method is ready. Set the Discord secret, or a token of 16+ characters |
| `404` under `/sentinel` | `WEB_BASE_PATH` does not match the path in Caddy |
| A link on the page gives `404` | `WEB_BASE_PATH` is wrong for this address. `/` for a root name, `/sentinel` for the domain path |
| Discord says `Invalid OAuth2 redirect_uri` | The portal value is not exactly the address in the log line |
| No Discord button on the login page | The client secret or `WEB_PUBLIC_URL` is empty. Run `deploy/set-discord-login.sh` |
| Only the admin token shows, no Discord | The client secret is not set. Run `deploy/set-discord-login.sh` |
| Token box is gone, only Discord | That is right after `deploy/disable-token-login.sh`. Log in with Discord |
| `That Discord account cannot change the settings` | The account needs Manage Server, or its user ID must be in `WEB_ADMIN_USER_IDS` |
| `That login link is old or not from this site` | Start again from the login page. The link lives 10 minutes |
| ngrok says `ERR_NGROK_4018` | The authtoken is wrong or revoked. Add the new one again |
| `403 Cross-site request blocked` | `WEB_PUBLIC_URL` does not match the address in the browser. Set it to the exact address you open |
| Too many tries | Wait 10 minutes, or restart the bot to clear the counter |
