# Install on your server over SSH

The bot runs as a normal Node.js process under systemd. It needs about 150 MB of RAM and one open outbound connection. No inbound port is required, except the optional health endpoint.

## 1. What you need before you start

| Item | Where to get it |
| --- | --- |
| Server IP or hostname | Your hosting provider |
| SSH user | Usually `root`, or a user with `sudo` |
| SSH key or password | Your hosting provider |
| Bot token | Discord Developer Portal -> your app -> Bot -> Reset Token |
| Application ID | Discord Developer Portal -> your app -> General Information |

The server must run Debian 12+, Ubuntu 22.04+ or Ubuntu 24.04+, with `sudo`. Node.js is installed by the script.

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
ssh root@YOUR_SERVER_IP
```

Use your own user and `sudo` if you do not log in as root. Check the machine:

```bash
cat /etc/os-release
free -h
```

## 4. Get the code onto the server

The repository is private, so the server needs a credential. Choose one method.

**Option A: upload a tarball (simplest, no GitHub credential)**

On your computer, in the project folder:

```bash
git archive --format=tar.gz -o sentinel.tar.gz HEAD
scp sentinel.tar.gz root@YOUR_SERVER_IP:/root/
```

Then on the server:

```bash
mkdir -p /root/sentinel-src
tar -xzf /root/sentinel.tar.gz -C /root/sentinel-src
cd /root/sentinel-src
sudo SRC_DIR=/root/sentinel-src bash deploy/install.sh
```

**Option B: clone with a fine-grained token**

Make a GitHub token with read access to this repository, then:

```bash
read -r -s -p "GitHub token: " GH_TOKEN; echo
git clone "https://${GH_TOKEN}@github.com/hexatonhager/sentinel-discord.git" /root/sentinel-src
unset GH_TOKEN
cd /root/sentinel-src
sudo SRC_DIR=/root/sentinel-src bash /root/sentinel-src/deploy/install.sh
```

Setting `SRC_DIR` is important. The installer then copies your local checkout instead of cloning the private repo again.

**Option C: make the repository public**, then clone without a token:

```bash
git clone https://github.com/hexatonhager/sentinel-discord.git /root/sentinel-src
cd /root/sentinel-src
sudo bash deploy/install.sh
```

## 5. Run the installer

```bash
sudo bash deploy/install.sh
```

The script:

1. Installs Node.js 22, git and build tools.
2. Creates the `sentinel` system user.
3. Copies the code to `/opt/sentinel` and runs `npm install --omit=dev`.
4. Asks for the bot token and application ID, then writes `/etc/sentinel/sentinel.env` with mode 640.
5. Registers the slash commands.
6. Installs and starts `sentinel.service`.

If you have a test server, give its ID when the installer asks. Commands appear there at once. Global commands can take up to one hour.

## 6. Check that it works

```bash
systemctl status sentinel
journalctl -u sentinel -n 50 --no-pager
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

## 7. Open the firewall only if you need the health endpoint

`HEALTH_PORT=8080` listens on all interfaces. Keep it closed to the internet and read it from the server, or allow only your monitoring host:

```bash
ufw allow from YOUR_MONITOR_IP to any port 8080 proto tcp
```

Set `HEALTH_PORT=0` in `/etc/sentinel/sentinel.env` to turn it off.

## 8. Update later

```bash
sudo bash /opt/sentinel/deploy/update.sh
```

The state file at `/opt/sentinel/data/state.json` is not touched. Back it up before big changes.

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| `Used disallowed intents` | Enable Server Members and Message Content intents in the portal, then `systemctl restart sentinel` |
| Commands do not appear | Set `DISCORD_DEV_GUILD_ID` in the env file and run `node scripts/register-commands.js` |
| `Missing Permissions` on actions | Give the bot role Manage Messages, Moderate Members, Kick Members, Ban Members |
| Stat channel names stop updating | Discord allows 2 renames per 10 minutes per channel. Keep `STATS_INTERVAL_SECONDS` at 600 or more |
| Bot restarts in a loop | `journalctl -u sentinel -n 100 --no-pager` shows the reason |
| `deploy/install.sh: No such file or directory` | You are not in the repo folder, or the clone failed. Use the full path: `sudo bash /root/sentinel/deploy/install.sh` |
| `destination path '/opt/sentinel' already exists` | A failed run left a folder behind. Check it with `ls -la /opt/sentinel`, then remove it only if it holds no data |
