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

The admin token still works while `WEB_ADMIN_TOKEN` is set. To turn it off, set
`WEB_ADMIN_TOKEN=` (empty) and restart. Do that only after Discord login works.

## When it fails

| What you see | What to do |
| --- | --- |
| Discord says `Invalid OAuth2 redirect_uri` | Add the exact address from step 2 again |
| No Discord button | `DISCORD_CLIENT_SECRET` or `WEB_PUBLIC_URL` is empty. Run the script in step 3 |
| `That Discord account cannot change the settings` | Use an account with Manage Server, or add the user ID to `WEB_ADMIN_USER_IDS` |
| `That login link is old or not from this site` | Start again from the login page. The link lives 10 minutes |
| Page shows `502` | The bot is down, or Caddy cannot reach port 8081 |
