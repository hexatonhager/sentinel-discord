# Settings page

The bot includes a small web page for its settings. It edits the same values as
the `/config` command, for every server the bot is in. It also shows the live
health numbers.

- It runs inside the bot process. There is no build step and no extra service.
- It listens on `127.0.0.1:8081` by default. Only the server can open it.
- The login token is `WEB_ADMIN_TOKEN`. The installer creates a random value.
- A login lasts 12 hours. Eight wrong tries from one address block that address
  for 10 minutes.

## Open it on the server

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8081/sentinel/
```

`200` means the page is up. If you get `000`, read the bot log.

From your computer, make an SSH tunnel:

```bash
ssh -L 8081:127.0.0.1:8081 YOUR_USER@YOUR_SERVER
```

Then open <http://127.0.0.1:8081/sentinel/> in your browser.

Read the login token on the server. Do not paste it into a chat:

```bash
grep '^WEB_ADMIN_TOKEN=' ~/sentinel/.env
```

If your `.env` has no `WEB_ADMIN_TOKEN`, the install is older than this
feature. Create a token with the command in [Security](#security), add
`WEB_ADMIN_TOKEN=...` and `WEB_PORT=8081` to `.env`, then restart the bot.

## Put it on combined-command.com

The page is a subpage of the main site, not the main page:
<https://combined-command.com/sentinel>. The bot listens on `127.0.0.1:8081`.
The public path needs one route on the web server. The bot, the cron jobs and
the update need no root. If you do not have root on the web server, you cannot
edit its config yourself. Use a proxy rule in the hosting panel, or send the
block to the person who runs the web server.

The installers set these values in `.env`:

```
WEB_BASE_PATH=/sentinel
WEB_PUBLIC_URL=https://combined-command.com/sentinel
```

### Option A: a path on the main domain (recommended)

This option needs the person who runs Caddy. If that is not you, send them the
block under "If you do not have root on the web server".

1. In the Caddyfile that serves `combined-command.com`, add this block before
   the other handlers:

```
handle /sentinel* {
    reverse_proxy 127.0.0.1:8081
}
```

2. The person who runs Caddy reloads it. This is a root step.
3. Restart the bot so it reads the values:
   `bash ~/sentinel/deploy/service-user.sh restart`.
4. Open <https://combined-command.com/sentinel>.

Caddy passes the path unchanged. The bot removes the `/sentinel` prefix and
keeps its links and login cookie under `/sentinel`. The main page does not
change.

This block uses `127.0.0.1` because Caddy and the bot are on the same server.
If they are on different servers, read "If you do not have root on the web
server".

### Option B: a subdomain

Use this when you want a separate name instead of a subpage.

1. In GoDaddy DNS, add an `A` record: host `sentinel`, value `34.130.199.228`.
2. In the Caddyfile that serves `combined-command.com`, add:

```
sentinel.combined-command.com {
    reverse_proxy 127.0.0.1:8081
}
```

3. The person who runs Caddy reloads it. Caddy gets the HTTPS certificate for
   the new name. This is a root step.
4. On the bot server, set these values in `.env`:

```
WEB_BASE_PATH=/
WEB_PUBLIC_URL=https://sentinel.combined-command.com
```

5. Restart the bot: `bash ~/sentinel/deploy/service-user.sh restart`.
6. Open <https://sentinel.combined-command.com>.

### Option C: Cloudflare Tunnel (no root, no open port)

This gives the page a subdomain (`sentinel.combined-command.com`), not a path on
the main page. Use it only when you cannot edit Caddy. It needs the domain to
use Cloudflare nameservers. **Warning:** changing the nameservers moves all DNS
for `combined-command.com`. The current Caddy site stops unless you recreate it
in Cloudflare.

```bash
mkdir -p ~/.cloudflared ~/.local/bin
curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o ~/.local/bin/cloudflared
chmod +x ~/.local/bin/cloudflared
~/.local/bin/cloudflared tunnel login
~/.local/bin/cloudflared tunnel create sentinel
~/.local/bin/cloudflared tunnel route dns sentinel sentinel.combined-command.com
```

Copy [`deploy/cloudflared-config.yml`](../deploy/cloudflared-config.yml) to
`~/.cloudflared/config.yml` and fill in your tunnel ID and home folder. Start
it in the background:

```bash
nohup ~/.local/bin/cloudflared tunnel --config ~/.cloudflared/config.yml run >> ~/.cloudflared/tunnel.log 2>&1 &
```

To start it after a reboot without root, make a systemd user unit
`~/.config/systemd/user/cloudflared.service` that runs the same command, then
`systemctl --user enable --now cloudflared`.

Set `WEB_PUBLIC_URL=https://sentinel.combined-command.com` and
`WEB_BASE_PATH=/` in `.env`, then restart the bot.

### If you do not have root on the web server

This is the no-root path. The bot is ready at `/sentinel` on its local port.
Send this to the person who runs the Caddy server. It keeps the page under
`/sentinel`:

```
handle /sentinel* {
    reverse_proxy IP_OF_THE_BOT_SERVER:8081
}
```

If your host gives you a control panel, look for a reverse proxy or custom
location setting. Add the path `/sentinel` and the target
`http://IP_OF_THE_BOT_SERVER:8081`. The panel does the reload for you.

If Caddy is on the same server, keep `WEB_HOST=127.0.0.1`. No firewall change
is needed. If Caddy is on another server, set `WEB_HOST` to the private address
that Caddy can reach, and the host must allow port 8081 from the Caddy server
only. Do not open it to the whole internet. Without help from that person, use
Option C, but it gives a subdomain, not a path.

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
- The cookie is `HttpOnly`, `SameSite=Strict` and `Secure` on HTTPS.
- Run the panel on its own path (or name), so the main site does not share its
  cookie.
- To rotate the token, put a new value of 48 hex characters in
  `WEB_ADMIN_TOKEN`, then restart the bot. Every session ends.

Make a new token with:

```bash
node -e "import('node:crypto').then(c=>process.stdout.write(c.randomBytes(24).toString('hex')+'\n'))"
```

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `502 Bad Gateway` from Caddy | The bot is down or the port is wrong. Run `curl -s http://127.0.0.1:8081/sentinel/` on the bot server |
| Log says "The web panel is off" | `WEB_ADMIN_TOKEN` is shorter than 16 characters, or `WEB_PORT=0` |
| The login page comes back | Use `https://` for a public name. A `Secure` cookie is not kept on plain HTTP |
| `403 Cross-site request blocked` | The proxy changes the `Host` header. Use the same name in the browser and the proxy |
| `404` under `/sentinel` | `WEB_BASE_PATH` does not match the path in Caddy |
| `Too many tries` | Wait 10 minutes, or restart the bot to clear the counter |
| Changes do not stay | Check the bot log for "Settings saved from the web panel" and look at `data/state.json` |
