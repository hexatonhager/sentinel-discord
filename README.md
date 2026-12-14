# Sentinel

A Discord bot that moderates a server automatically and reports live server health.

- **Automatic moderation**: spam, duplicate text, blocked words, invite links, link filters, mention floods, @everyone abuse, caps and emoji floods.
- **Raid protection**: detects join floods, then times out new accounts while the raid lasts.
- **Live health**: `/stats` shows bot status, gateway ping, CPU, memory, uptime, message rate, error count, member counts, boosts and how much protection is configured.
- **Health endpoint**: `GET /health` returns JSON for Uptime Kuma, Better Stack or your own monitor.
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

The full runbook, including the Discord application setup and the invite URL, is in [docs/SSH_INSTALL.md](docs/SSH_INSTALL.md).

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
| `HEALTH_PORT` | `0` | Port for `/health`. `0` turns it off |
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
  automod/
    index.js          message and join event wiring
    rules.js          detection rules
    actions.js        delete, warn, timeout, kick, ban, logs
  commands/           slash commands
scripts/
  register-commands.js
  check.js            token-free smoke test
deploy/
  install.sh          root installer with a system service
  install-user.sh     no-root installer for a home folder
  update.sh           update script
  sentinel.service    systemd unit
docs/
  SSH_INSTALL.md      full deployment runbook
```

## Checks

```bash
npm run check
```

This tests the command registry, the detection rules and the health score without a token.

## Roadmap

Ideas for the periodic updates:

- Web dashboard with charts for member counts and automod actions
- Persist daily counters across restarts
- Image and attachment scanning
- Per-rule escalation instead of one shared warning ladder
- Multi-server stat aggregation
