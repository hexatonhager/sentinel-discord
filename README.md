# Sentinel

A Discord bot that moderates a server automatically and reports live server health.

- **Automatic moderation**: spam, duplicate text, blocked words, invite links, link filters, mention floods, @everyone abuse, caps and emoji floods.
- **Raid protection**: detects join floods, then times out new accounts while the raid lasts.
- **Live health**: `/stats` shows bot status, gateway ping, CPU, memory, uptime, message rate, error count, member counts, boosts and how much protection is configured.
- **Health endpoint**: `GET /health` returns JSON for Uptime Kuma, Better Stack or your own monitor.
- **Admin JSON API**: optional token-protected routes under `/api/admin/` for status, channels, sending a message as the bot and recent moderation events. Used by the Command Room Android app. See [docs/ADMIN_API.md](docs/ADMIN_API.md).
- **Settings page**: a small web page at `/sentinel` on your domain, for every setting, with the same live health numbers. Log in with Discord (Manage Server) or with an admin token, then turn the token off so Discord is the only way in.
- **Install check**: `npm run verify` proves that the token, the intents and the bot permissions are correct, and names the fix when they are not.
- **Stat channels**: optional voice/text channel names that update every 10 minutes.
- **Moderation tools**: `/warn`, `/warnings`, `/unwarn`, `/timeout`, `/kick`, `/ban`, `/purge`, `/raidmode`.
- **One JSON state file**: no database to install. Back up `data/state.json`.

## Quick start on a server

```bash
git clone https://github.com/hexatonhager/sentinel-discord.git ~/sentinel
cd ~/sentinel

# With root:
sudo bash deploy/install.sh

# Without root:
bash deploy/install-user.sh
```

The full runbook, including the Discord application setup and the invite URL, is in [docs/SSH_INSTALL.md](docs/SSH_INSTALL.md). The settings page and the domain setup are in [docs/WEB_PANEL.md](docs/WEB_PANEL.md), and the Discord login is in [docs/DISCORD_LOGIN.md](docs/DISCORD_LOGIN.md).

The no-root installer keeps the bot online after logout and after a reboot. It uses cron when lingering is off. No root is needed. See [Keep it online without root](#keep-it-online-without-root).

To log in to the settings page with Discord, first put it on HTTPS, then run `bash ~/sentinel/deploy/set-discord-login.sh`. After Discord login works, run `bash ~/sentinel/deploy/disable-token-login.sh` to turn the admin token off. The domain steps are in [docs/DISCORD_LOGIN.md](docs/DISCORD_LOGIN.md).

## Keep it online without root

Without lingering, the no-root installer uses your own crontab. The bot starts
after a reboot, a watchdog starts it again within 2 minutes if it stops, and the
daily update runs at 04:30. Cron runs while you are logged out.

Repair or add the jobs at any time:

```bash
bash ~/sentinel/deploy/autostart-user.sh
```

Check and control the bot:

```bash
bash ~/sentinel/deploy/service-user.sh status
bash ~/sentinel/deploy/service-user.sh restart
```

## Run locally

```bash
cp .env.example .env      # fill in DISCORD_TOKEN and DISCORD_CLIENT_ID
npm install
npm run register          # add DISCORD_DEV_GUILD_ID for instant commands
npm start
```

Node.js 20.6 or newer is required. Node.js 22 LTS is recommended.

## Environment

| Variable | Default | Purpose |
| --- | --- | --- |
| `DISCORD_TOKEN` | required | Bot token |
| `DISCORD_CLIENT_ID` | required | Application ID |
| `DISCORD_DEV_GUILD_ID` | empty | Register commands to one server instantly |
| `DISCORD_CLIENT_SECRET` | empty | Turns on "Log in with Discord" for the settings page |
| `DISCORD_REDIRECT_URI` | empty | Overrides the redirect address built from `WEB_PUBLIC_URL` |
| `WEB_ADMIN_USER_IDS` | empty | Discord user IDs with access to every server, comma separated |
| `HEALTH_PORT` | `0` | Port for `/health`. `0` turns it off |
| `WEB_PORT` | `0` | Port for the settings page. The installers set `8081` |
| `WEB_HOST` | `127.0.0.1` | Address for the settings page. Keep it on localhost |
| `WEB_ADMIN_TOKEN` | empty | Token login for the settings page, 16+ characters. Optional when Discord login is on |
| `ADMIN_API_TOKEN` | empty | Token for the JSON admin API (`/api/admin/...`), 16+ characters. Empty turns the API off. See [docs/ADMIN_API.md](docs/ADMIN_API.md) |
| `WEB_PUBLIC_URL` | empty | Address shown in the page. It does not change the server |
| `WEB_BASE_PATH` | `/` | Path prefix when a proxy mounts the page under a path. The installers set `/sentinel` |
| `STATS_INTERVAL_SECONDS` | `600` | Stat channel refresh interval, minimum 600 |
| `LOG_LEVEL` | `info` | `error`, `warn`, `info` or `debug` |
| `DATA_DIR` | `./data` | State file folder |
| `ENABLE_PRESENCE` | `false` | Set `true` after enabling the Presence intent |

`ENABLE_PRESENCE` is off by default because Discord requires you to enable the intent in the portal first. Without it, the online count shows as unavailable.

## Commands

| Command | Permission | What it does |
| --- | --- | --- |
| `/stats [public]` | everyone | Live health and activity report |
| `/config view` | Manage Server | Show current settings |
| `/config toggle` | Manage Server | Turn a module on or off |
| `/config channel` | Manage Server | Set mod log, alert or stat channel |
| `/config limit` | Manage Server | Change a detection limit |
| `/config action` | Manage Server | Pick delete, warn, timeout, kick or ban |
| `/config words` | Manage Server | Add, remove or list blocked words |
| `/config reset` | Manage Server | Restore defaults |
| `/warn`, `/warnings`, `/unwarn` | Moderate Members | Warning records with escalation |
| `/timeout`, `/kick`, `/ban` | Moderate Members | Standard moderation |
| `/purge` | Manage Messages | Bulk delete up to 100 messages |
| `/raidmode` | Moderate Members | Manual raid mode on, off or status |
| `/build channel` | Manage Server | Create a text, voice, category, announcement or forum channel |
| `/build role` | Manage Server | Create a role with a color, hoist and mentionable options |
| `/welcome set`, `leave`, `off`, `view` | Manage Server | Set welcome and leave messages and their channels |
| `/autorole add`, `remove`, `list` | Manage Server | Choose roles that new members get on join |
| `/autoresponder add`, `remove`, `list` | Manage Server | Reply automatically when someone types an exact message |
| `/rolemenu create`, `delete`, `list` | Manage Server | Post a menu where members pick their own roles |
| `/tempvoice set`, `off`, `view` | Manage Server | Set up join-to-create temporary voice rooms |
| `/facelift` | Manage Server | Set up the full community layout once: categories, channels, roles, rules, welcome message, member command list, admin command list, role menu, music area, staff area and temporary voice channel. Use `preview:true` to see the plan first, and `force:true` to add anything missing later |
| `/help`, `/ping`, `/serverinfo`, `/userinfo`, `/avatar` | everyone | Member help and server or member details |
| `/poll`, `/remindme`, `/suggest`, `/roll`, `/coinflip`, `/eightball` | everyone | Polls, reminders, suggestions and fun commands |
| `/music play`, `pause`, `resume`, `skip`, `queue`, `volume`, `stop`, `leave` | everyone | Play music in a voice channel. Type a song name to search SoundCloud, or paste a SoundCloud or direct audio link |

### Permissions the bot needs

- **View Channels**, **Send Messages**, **Embed Links**, **Read Message History**: talk in channels and post messages, role menus and welcome messages.
- **Manage Messages**: automod deletes and `/purge`.
- **Kick Members**, **Ban Members**, **Moderate Members**: moderation commands and warnings.
- **Manage Channels**: `/build channel`, welcome/leave channel checks and temporary voice rooms.
- **Manage Roles**: `/build role`, `/autorole` and `/rolemenu`.
- **Move Members**: move a member into their new temporary voice room.
- **Connect** and **Speak**: join a voice channel and play music.
- **Manage Server**: only needed for the admin commands to appear for server managers (Discord checks the user's permission, not the bot's).

Music needs **FFmpeg** and **yt-dlp** on the host, plus the `@discordjs/voice` and `opusscript` npm packages. The bot searches SoundCloud for song names and also plays SoundCloud links and direct audio links. YouTube blocks the bot server, so YouTube links do not play.

Keep the Sentinel bot role above any role it must give or take. For temporary voice rooms, the bot also needs View Channel on the join-to-create channel.

## How detection works

Each message is checked against the enabled rules. Staff with **Manage Messages** or **Administrator** are exempt, and so are users and channels you add later.

Default behaviour:

| Rule | Trigger | Action |
| --- | --- | --- |
| Spam | 6 messages in 8 seconds | 10 minute timeout |
| Duplicates | 3 identical messages in 20 seconds | Warn |
| Blocked words | Word match, tolerant of leetspeak and padding | Delete |
| Invites | `discord.gg`, `discord.com/invite`, `dsc.gg` | Delete |
| Links | Non-allowlisted domain, when enabled | Delete |
| Mentions | More than 6 users or roles | Delete |
| @everyone | Use without the Mention Everyone permission | Delete |
| Caps | 70% or more capitals in 15+ letters | Delete |
| Emojis | More than 12 in one message | Delete |
| Raid | 12 joins in 60 seconds | Alert and 10 minute timeout for accounts under 7 days |

Warnings escalate: 3 warnings give a 1 hour timeout, 5 warnings give a kick. Change these in `data/state.json` or extend the escalation list in code.

The word filter removes separators, so `b a d w o r d` matches `badword`. It also folds common leetspeak (`0` to `o`, `4` to `a`, and so on). Compact matching only runs for terms with 5 or more characters to limit false positives.

## Health score

The score starts at 100 and loses points for slow gateway ping, high CPU, high memory use, recent errors and a fresh restart. The status is Healthy (90+), Degraded (70+), Unstable (50+) or Critical.

`/stats` also shows a **protection score**: the share of recommended settings that are on. Add blocked words and a mod log channel to reach 100.

## Project layout

```
src/
  index.js            entry point, intents, shutdown
  config.js           environment validation
  health.js           CPU, memory, errors, score
  store.js            JSON settings and warning records
  stats.js            guild metrics, embeds, stat channels
  http.js             /health endpoint
  intents.js          gateway intents shared with the check
  settings-schema.js  the editable settings, used by /config and the panel
  moderation-log.js   newest 100 moderation events in memory, for the admin API
  web/
    server.js         settings page: login, save, reset
    admin-api.js      JSON admin API: status, channels, send, moderation
    discord.js        Discord OAuth login
    pages.js          HTML for the page
    forms.js          form validation
  automod/
    index.js          message and join event wiring
    rules.js          detection rules
    actions.js        delete, warn, timeout, kick, ban, logs
  commands/           slash commands
scripts/
  register-commands.js
  check.js            token-free smoke test
  verify.js           live login, intent and permission check
deploy/
  install.sh          root installer with a system service
  install-user.sh     no-root installer for a home folder
  update.sh           update script with root
  update-user.sh      update script without root
  autostart-user.sh   cron jobs: reboot, watchdog and daily update (no root)
  service-user.sh     start, stop, restart or status without root
  set-discord-login.sh  turn on Discord login (no root)
  disable-token-login.sh  turn off token login; Discord only (no root)
  cloudflared-config.yml  Cloudflare Tunnel example
  sentinel.service    systemd unit
docs/
  SSH_INSTALL.md      full deployment runbook
  WEB_PANEL.md        settings page, domain and security
  ADMIN_API.md        JSON admin API (status, channels, send, moderation)
  DISCORD_LOGIN.md    Discord login and the redirect address
```

## Checks

```bash
npm run check
```

This tests the command registry, the detection rules, the settings form, the health score and the admin JSON API without a token.

To prove that the real bot can log in and use its permissions:

```bash
npm run verify
```

It reads `.env`, logs in with the bot token, and prints `OK` or `FAIL` with a fix for each problem. The installers run it at the end.

## Roadmap

Ideas for the periodic updates:

- Charts for member counts and automod actions
- Persist daily counters across restarts
- Image and attachment scanning
- Per-rule escalation instead of one shared warning ladder
- Multi-server stat aggregation
