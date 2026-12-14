# Install on your server over SSH

The bot runs as a normal Node.js process. It needs about 150 MB of RAM and one open outbound connection. No inbound port is required, except the optional health endpoint and settings page.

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
6. Keeps the bot online with cron jobs: at reboot, every 2 minutes if it stopped, and the daily update. If your account already has lingering on, it uses a systemd user service instead. It also writes `start.sh` and `stop.sh`.
7. Runs the install check and stops with an error when a test fails.

Both installers ask for a test server ID. If you give it, commands appear at once. If you skip it, global commands can take up to one hour.

Keep the folder where you cloned the code. The no-root install runs from that folder.

## 6. Check that it works

The installer runs the check for you. Run it again at any time from the bot folder:

```bash
cd ~/sentinel
npm run verify
```

The check logs in with the bot token and the same intents, then reads the bot permissions in every server. It prints `OK` or `FAIL` and names the fix for a bad token, a missing intent or a missing permission. It exits with code 1 when a test fails.

The settings page is on `127.0.0.1:8081`. The login value is in `.env`, and [WEB_PANEL.md](WEB_PANEL.md) covers the address and the domain.

### Log in with Discord (optional)

The page can log in with Discord instead of the token. Discord needs a public HTTPS address first. Two options:

- A path on your domain: the person who runs Caddy adds the `/sentinel` route. The base path stays `/sentinel`.
- A no-root tunnel (ngrok): the page gets its own HTTPS name, so the base path becomes `/`.

Both options, with every step, are in [DISCORD_LOGIN.md](DISCORD_LOGIN.md). Keep the base path that matches your public address. `update-user.sh` only fills in a missing value, so it will not change your choice.

Logs and status:

```bash
bash ~/sentinel/deploy/service-user.sh status
tail -n 50 ~/sentinel/sentinel.log
curl -s http://127.0.0.1:8080/health
```

In Discord:

```
/config channel target:mod-log channel:#mod-log
/config channel target:alerts channel:#mod-log
/config words add word:example
/stats
```

If `/stats` shows the bot as **Healthy**, the install is done.

## 7. Keep it running after logout and reboot (no root)

Cron runs as your user, also when you are logged out. `autostart-user.sh` adds
three jobs to your own crontab:

| Job | When | What it does |
| --- | --- | --- |
| `@reboot` | At server boot | Starts the bot |
| Watchdog | Every 2 minutes | Starts the bot again if it stopped |
| Update | Every day at 04:30 | Pulls new code and restarts the bot |

Run it once:

```bash
bash ~/sentinel/deploy/autostart-user.sh
```

It turns off and moves away an old systemd user service, writes the jobs, and
starts the bot with `nohup`. Check it:

```bash
crontab -l | grep sentinel
bash ~/sentinel/deploy/service-user.sh status
```

Control it:

```bash
bash ~/sentinel/deploy/service-user.sh restart
bash ~/sentinel/deploy/service-user.sh stop
```

Remove the jobs:

```bash
bash ~/sentinel/deploy/autostart-user.sh remove
```

The host must run cron and allow `crontab`. If the home folder is on a network
disk, the 2-minute watchdog starts the bot when the folder is available.

## 8. Open the firewall only if you need the health endpoint

`HEALTH_PORT=8080` listens on all interfaces. Keep it closed to the internet, or allow only your monitoring host. This needs root:

```bash
ufw allow from YOUR_MONITOR_IP to any port 8080 proto tcp
```

Without root, ask your host. To turn the endpoint off, set `HEALTH_PORT=0` in the env file and restart.

The settings page listens on `127.0.0.1` only. Do not open its port. Put a proxy in front of it, as [WEB_PANEL.md](WEB_PANEL.md) shows. A tunnel needs no open port at all.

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

`update-user.sh` keeps your settings page values. It only fills in a value that
is missing or empty, so a base path of `/` for the tunnel stays as it is.

### Update automatically

`autostart-user.sh` (section 7) already adds the daily update. Check it:

```bash
crontab -l | grep update-user
```

It runs at 04:30 and writes to `~/sentinel/update.log`. The update script
restarts the bot with `deploy/service-user.sh`, so new code starts even while
you are logged out. Read the log:

```bash
tail -n 50 ~/sentinel/update.log
```

Change the time:

```bash
UPDATE_TIME="0 5 * * *" bash ~/sentinel/deploy/autostart-user.sh
```

This replaces the Sentinel jobs and keeps your other cron lines. Remove the
jobs with `bash ~/sentinel/deploy/autostart-user.sh remove`.

The state file is `data/state.json`. Updates do not touch it. Back it up before big changes.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Used disallowed intents` | Enable Server Members and Message Content intents in the portal, then restart |
| Commands do not appear | Set `DISCORD_DEV_GUILD_ID` in the env file and run `node scripts/register-commands.js` |
| `Missing Permissions` on actions | Give the bot role Manage Messages, Moderate Members, Kick Members, Ban Members |
| `FAIL Login failed` | Read the line under it. It names the token or the intent problem |
| Settings page does not open | Run the local check above, then read [WEB_PANEL.md](WEB_PANEL.md) |
| The page gives `404` after the tunnel | `WEB_BASE_PATH` must be `/` for a tunnel address |
| Bot restarts in a loop | `journalctl -u sentinel -n 100 --no-pager`, or read `sentinel.log` |
