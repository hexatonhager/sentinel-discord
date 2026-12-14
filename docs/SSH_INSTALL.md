# Install on your server over SSH

The bot runs as a normal Node.js process. It needs about 150 MB of RAM and one open outbound connection. No inbound port is required, except the optional health endpoint.

You can install it as root or as a normal user. The normal user path does not need `sudo` at any point.

## 1. What you need before you start

| Item | Where to get it |
| --- | --- |
| Server IP or hostname | Your hosting provider |
| SSH user | Your normal login. Root is optional |
| SSH key or password | Your hosting provider |
| Bot token | Discord Developer Portal -> your app -> Bot -> Reset Token |
| Application ID | Discord Developer Portal -> your app -> General Information |

The server must run Debian 12+, Ubuntu 22.04+ or a similar Linux. Node.js is installed by the script.

## 2. Create the Discord application

1. Open <https://discord.com/developers/applications> and click **New Application**. Name it `Sentinel`.
2. On **Bot**, click **Reset Token** and copy the token. You will not see it again.
3. On **Bot**, enable these privileged intents:
   - **SERVER MEMBERS INTENT** (required for joins and timeouts)
   - **MESSAGE CONTENT INTENT** (required for word and spam checks)
   - **PRESENCE INTENT** (optional; only if you want online counts)
4. On **Installation**, use the install link with scopes `bot` and `applications.commands`, or open this URL with your application ID:

```
https://discord.com/api/oauth2/authorize?client_id=YOUR_APP_ID&permissions=1099780156630&scope=bot%20applications.commands
```

Discord may ask you to add the app to a server. You need the **Manage Server** permission there.

## 3. Connect to the server

```bash
ssh YOUR_USER@YOUR_SERVER_IP
```

Check the machine:

```bash
cat /etc/os-release
free -h
command -v sudo
```

If the last command prints nothing, use the **without root** path.

## 4. Get the code onto the server

The repository is public, so no GitHub credential is needed.

```bash
git clone https://github.com/hexatonhager/sentinel-discord.git ~/sentinel
cd ~/sentinel
```

If the server cannot reach GitHub, download the ZIP from the repository page, upload it with `scp`, and unpack it with `unzip`. Then run the installer from that folder.

## 5. Run the installer

### With root

```bash
sudo bash deploy/install.sh
```

The script installs Node.js 22, git and build tools, creates the `sentinel` system user, copies the code to `/opt/sentinel`, and starts a system service. The token goes to `/etc/sentinel/sentinel.env` with mode 640.

### Without root

```bash
bash deploy/install-user.sh
```

The script:

1. Uses Node.js 20 or newer. If the server has an older one, it downloads a private copy into `~/.local/node`.
2. Installs the packages in the current folder.
3. Asks for the bot token and application ID, then writes `.env` with mode 600.
4. Creates a random login token for the settings page.
5. Registers the slash commands.
6. Starts the bot with a systemd user service. If user services are not available, it uses `nohup` and writes `start.sh` and `stop.sh`.
7. Runs the install check.

Both installers ask for a test server ID. If you give it, commands appear at once. If you skip it, global commands can take up to one hour.

Keep the folder where you cloned the code. The no-root install runs from that folder.

## 6. Check that it works

Both installers finish with the install check. It logs in with the bot token and the same intents, then reads the bot permissions in every server. It prints `OK` or `FAIL` and names the fix for a bad token, a missing intent or a missing permission. Run it again at any time:

```bash
cd ~/sentinel
npm run verify
```

The check exits with code 1 when a test fails. The settings page is on `127.0.0.1:8081`; read the login token with `grep '^WEB_ADMIN_TOKEN=' .env` and see [WEB_PANEL.md](WEB_PANEL.md) for the domain.

Logs:

```bash
systemctl --user status sentinel     # without root
sudo systemctl status sentinel       # with root
tail -n 50 ~/sentinel/sentinel.log
curl -s http://127.0.0.1:8080/health
```

In Discord:

```
/config channel target:mod-log channel:#mod-log
/config words add word:example
/stats
```

If `/stats` shows the bot as **Healthy**, the install is done.

## 7. Keep it running after logout (no root)

A systemd user service stops when you log out, unless lingering is on. Ask an administrator for:

```bash
sudo loginctl enable-linger YOUR_USER
```

If you cannot get that, the bot stops at logout. Start it again with `bash ~/sentinel/start.sh`, or use `nohup`:

```bash
cd ~/sentinel
nohup bash start.sh >> sentinel.log 2>&1 &
```

Your host may offer its own process manager. Use that when it exists.

## 8. Open the firewall only if you need the health endpoint

`HEALTH_PORT=8080` listens on all interfaces. Keep it closed to the internet, or allow only your monitoring host. This needs root:

```bash
ufw allow from YOUR_MONITOR_IP to any port 8080 proto tcp
```

Without root, ask your host. To turn the endpoint off, set `HEALTH_PORT=0` in the env file and restart.

## 9. Update later

With root:

```bash
sudo bash /opt/sentinel/deploy/update.sh
```

Without root:

```bash
bash ~/sentinel/deploy/update-user.sh
```

The script pulls `main`, installs the packages, registers the slash commands, restarts the bot and runs the install check. It stops when the check fails. When there is nothing new, it changes nothing.

### Update automatically

Cron can run the same script every day. This needs no root:

```bash
( crontab -l 2>/dev/null; printf '30 4 * * * bash %s/deploy/update-user.sh >> %s/update.log 2>&1\n' "$HOME/sentinel" "$HOME/sentinel" ) | crontab -
```

This runs the update at 04:30 each day and writes the result to `~/sentinel/update.log`. Read the log with:

```bash
tail -n 50 ~/sentinel/update.log
```

Cron runs even when you are logged out. If the bot runs as a systemd user service, turn on lingering (section 7) so the service can restart at that time. Without lingering, the update still installs the new code, but the bot only starts again at your next login.

To remove the job, run `crontab -e` and delete the line that names `update-user.sh`.

The state file is `data/state.json`. Updates do not touch it.
Back it up before big changes.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Used disallowed intents` | Enable Server Members and Message Content intents in the portal, then restart |
| Commands do not appear | Set `DISCORD_DEV_GUILD_ID` in the env file and run `node scripts/register-commands.js` |
| `Missing Permissions` on actions | Give the bot role Manage Messages, Moderate Members, Kick Members, Ban Members |
| `FAIL Login failed` | Read the line under it. It names the token or the intent problem |
| Settings page does not open | Check `WEB_PORT` and `WEB_ADMIN_TOKEN`, then read [WEB_PANEL.md](WEB_PANEL.md) |
| Bot restarts in a loop | `journalctl -u sentinel -n 100 --no-pager`, or read `sentinel.log` |
