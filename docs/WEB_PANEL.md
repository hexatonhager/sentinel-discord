# Settings page

The bot includes a small web page for its settings. It edits the same values as the `/config` command, for every server the bot is in. It also shows the live health numbers.

- It runs inside the bot process. There is no build step and no extra service.
- It listens on `127.0.0.1:8081` by default. Only the server can open it.
- The login token is `WEB_ADMIN_TOKEN`. The installer creates a random value.
- A login lasts 12 hours. Eight wrong tries from one address block that address for 10 minutes.

## Open it on the server

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8081/
```

`200` means the page is up. If you get `000`, read the bot log.

From your computer, make an SSH tunnel:

```bash
ssh -L 8081:127.0.0.1:8081 YOUR_USER@YOUR_SERVER
```

Then open <http://127.0.0.1:8081> in your browser.

Read the login token on the server. Do not paste it into a chat:

```bash
grep '^WEB_ADMIN_TOKEN=' ~/sentinel/.env
```

## Put it on combined-command.com

On 14 December 2026 `combined-command.com` resolves to `34.130.199.228` through GoDaddy nameservers, and the HTTPS server there is Caddy. That server must forward a name or a path to the bot. Pick one option.

### Option A: a subdomain (recommended)

1. In GoDaddy DNS, add an `A` record: host `sentinel`, value `34.130.199.228`.
2. In the Caddyfile that serves `combined-command.com`, add:

```
sentinel.combined-command.com {
    reverse_proxy 127.0.0.1:8081
}
```

3. Reload Caddy: `sudo systemctl reload caddy`. Caddy gets the HTTPS certificate for the new name.
4. On the bot server, set `WEB_PUBLIC_URL=https://sentinel.combined-command.com` in `.env`, then restart the bot.
5. Open <https://sentinel.combined-command.com>.

### Option B: a path on the main domain

1. In the `combined-command.com` site block, add this before the existing handler:

```
handle /sentinel* {
    reverse_proxy 127.0.0.1:8081
}
```

2. On the bot server, set these values in `.env`, then restart the bot:

```
WEB_BASE_PATH=/sentinel
WEB_PUBLIC_URL=https://combined-command.com/sentinel
```

3. Open <https://combined-command.com/sentinel>.

Caddy passes the path unchanged. The bot removes the `/sentinel` prefix.

### Option C: Cloudflare Tunnel

Use this only when you cannot edit Caddy. It needs the domain to use Cloudflare nameservers. Warning: changing the nameservers moves all DNS for `combined-command.com`. The current Caddy site stops unless you recreate it in Cloudflare.

In Cloudflare Zero Trust, open Networks -> Tunnels and create a tunnel. Add a public hostname `sentinel.combined-command.com` with service `http://127.0.0.1:8081`. Run the connector on the bot server with the command Cloudflare shows, then set `WEB_PUBLIC_URL=https://sentinel.combined-command.com` in `.env` and restart the bot. The official guide is at <https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/>.

## Security

- Keep `WEB_HOST=127.0.0.1`. Do not open port 8081 in the firewall.
- The cookie is `HttpOnly`, `SameSite=Strict` and `Secure` on HTTPS.
- Put the page on its own name, so the main site does not share the address.
- To change the login secret, put a new value of 48 hex characters in `WEB_ADMIN_TOKEN`, then restart the bot. Every session ends.
