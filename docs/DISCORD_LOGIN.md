# Log in with Discord

The settings page has two ways in: Discord, or the `WEB_ADMIN_TOKEN` value.
Discord needs a public HTTPS address, because Discord refuses `http` redirect
addresses.

## 1. Get the page on HTTPS first

`combined-command.com` already has an `A` record. A path needs no new DNS
record. Add this block to the Caddyfile for that name, before the other
handlers:

```
handle /sentinel* {
    reverse_proxy 127.0.0.1:8081
}
```

If Caddy and the bot are on different servers, use the address of the bot
server in place of `127.0.0.1`, allow TCP 8081 from the Caddy address only, and
set `WEB_HOST` on the bot server to the address Caddy can reach.

The person who runs Caddy reloads it. Then this must print `200`:

```bash
curl -sI https://combined-command.com/sentinel/login | head -1
```

## 2. Add the redirect address in the Discord app

Discord Developer Portal, your app, **OAuth2**, **Redirects**, **Add
Redirect**. Paste this value and save it:

```
https://combined-command.com/sentinel/auth/discord/callback
```

The value must match exactly, letter for letter. The bot prints the address it
expects in its log.

## 3. Put the client secret on the bot server

On the same OAuth2 page, click **Reset Secret** and copy the value. Then run:

```bash
bash ~/sentinel/deploy/set-discord-login.sh
```

The script prints the redirect address, asks for the secret without showing it,
writes `DISCORD_CLIENT_SECRET` to `.env`, and restarts the bot.

## Who can change settings

- A user with **Manage Server** or **Administrator** in a server the bot is in.
  That user sees only those servers.
- A user ID in `WEB_ADMIN_USER_IDS` sees every server.

For a user ID, turn on Developer Mode in Discord, right-click the user, and
choose **Copy User ID**.

A Discord session lasts 12 hours. It also ends when the bot restarts, so the
04:30 update logs everyone out. Log in again after it.

## Make Discord the only way in

First log in with Discord in the browser and check that it works. The admin
token still works while `WEB_ADMIN_TOKEN` is set. Then run:

```bash
bash ~/sentinel/deploy/disable-token-login.sh
```

The script empties `WEB_ADMIN_TOKEN`, restarts the bot, and checks the log. The
login page then shows only **Log in with Discord**. Daily updates keep the token
off. If Discord login is not ready, the script stops and changes nothing.

## No root on the web server? Use ngrok

This gives the page a public HTTPS name like `name.ngrok-free.dev`. Your own
domain does not change, and you do not need root.

1. Make a free account at <https://dashboard.ngrok.com/signup>.
2. Copy the authtoken from <https://dashboard.ngrok.com/get-started/your-authtoken>.
3. On the bot server, install the agent in your home folder:

```bash
cd ~
curl -fsSL https://bin.ngrok.com/c/bNyj1mQVY4c/ngrok-v3-stable-linux-amd64.tgz | tar -xz
mkdir -p ~/.local/bin && mv ngrok ~/.local/bin/
bash ~/sentinel/deploy/update-user.sh
bash ~/sentinel/deploy/ngrok-user.sh token
```

The `token` command does not show what you type. It checks the value before it
saves it, so a pasted command, a short value or a value with spaces is refused.
Keep the token on the server only. Do not paste it in a chat.

4. Run the helper:

```bash
bash ~/sentinel/deploy/ngrok-user.sh install
```

It starts the tunnel, sets `WEB_BASE_PATH=/`, `WEB_PUBLIC_URL` and
`DISCORD_REDIRECT_URI` in `.env`, restarts the bot, and adds cron jobs. The
tunnel then starts at boot and comes back within 2 minutes if it stops.

5. Add the redirect address that the script prints to the Discord app, in
   **OAuth2 -> Redirects**. It looks like
   `https://name.ngrok-free.dev/auth/discord/callback`.
6. Run `bash ~/sentinel/deploy/set-discord-login.sh` and paste the client secret.
7. Open the printed address on your phone. The free plan shows a "You are about
   to visit" page once. Tap **Visit**, then log in with Discord.

Control the tunnel:

```bash
bash ~/sentinel/deploy/ngrok-user.sh status
bash ~/sentinel/deploy/ngrok-user.sh restart
bash ~/sentinel/deploy/ngrok-user.sh remove   # stop it and remove the cron jobs
```

Notes:

- The free plan allows 1 GB and 20,000 requests a month. The panel uses little.
- A tunnel address is public. Discord login or the admin token still guards it.
- The ngrok address is not on your domain. Use the Caddy route above when the
  person who runs the web server can add it.

## When it fails

| What you see | What to do |
| --- | --- |
| Discord says `Invalid OAuth2 redirect_uri` | Add the exact address from step 2 again |
| No Discord button | `DISCORD_CLIENT_SECRET` or `WEB_PUBLIC_URL` is empty. Run the script in step 3 |
| `That Discord account cannot change the settings` | Use an account with Manage Server, or add the user ID to `WEB_ADMIN_USER_IDS` |
| `That login link is old or not from this site` | Start again from the login page. The link lives 10 minutes |
| Page shows `502` | The bot is down, or Caddy cannot reach port 8081 |
| ngrok says `ERR_NGROK_105` | The saved value is not an authtoken. Run `bash ~/sentinel/deploy/ngrok-user.sh token` again |
| ngrok says `ERR_NGROK_4018` | The authtoken is wrong or revoked. Add a new one with the command in step 3 of the ngrok section |
