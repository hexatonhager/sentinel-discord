# Admin JSON API

A small JSON API for trusted tools, such as the Command Room server. It runs
inside the existing web server, under the same base path as the settings page
(`WEB_BASE_PATH`). For example, with `WEB_BASE_PATH=/sentinel` and
`WEB_PORT=8081`, the status route is:

```
http://127.0.0.1:8081/sentinel/api/admin/status
```

## Turn it on

Set `ADMIN_API_TOKEN` in the bot `.env` file to a random value of at least 16
characters. Keep it secret. Never put it in a web page, app or commit.

```bash
# On the bot server: create a token and save it in .env (not in the repo).
ADMIN_API_TOKEN=<random 16+ characters>
WEB_PORT=8081
WEB_HOST=127.0.0.1
WEB_BASE_PATH=/sentinel
```

Then restart the bot:

```bash
bash ~/sentinel/deploy/service-user.sh restart
```

The API is off when `ADMIN_API_TOKEN` is empty. When the token is set, the web
server also starts even if `WEB_ADMIN_TOKEN` and Discord login are both off.

## Authentication

Send the token in one of these headers:

```
X-Sentinel-Key: <ADMIN_API_TOKEN>
Authorization: Bearer <ADMIN_API_TOKEN>
```

A wrong or missing token gets `401 {"error":"Unauthorized."}`. The cookie
session of the HTML settings page is not used by this API.

## Routes

### `GET /api/admin/status`

Bot health, latency, uptime and the last error.

```json
{
  "service": "sentinel",
  "version": "0.1.0",
  "online": true,
  "status": "Healthy",
  "score": 98,
  "issues": [],
  "uptimeSeconds": 3600,
  "pingMs": 42,
  "guilds": 1,
  "members": 25,
  "cpuPercent": 3,
  "memoryMb": 118,
  "recentErrors": 0,
  "lastError": null,
  "startedAt": "2026-12-18T08:00:00.000Z",
  "timestamp": "2026-12-18T09:00:00.000Z"
}
```

`lastError` is `{"message": "...", "at": "..."}` after an error, or `null`.
The newest 100 errors are counted in `recentErrors` (5 minute window).
`online` is `true` when the Discord client is logged in.

### `GET /api/admin/channels`

Text channels the bot can see, sorted by server then channel name. Threads and
voice channels are left out. At most 300 channels.

```json
{
  "channels": [
    { "id": "123456789012345678", "name": "announcements", "guildId": "111111111111111111", "guildName": "My Server" }
  ]
}
```

### `POST /api/admin/send`

Send a message to a channel as the bot. Request body must be JSON:

```json
{ "channel_id": "123456789012345678", "text": "Server restart at 20:00 UTC" }
```

- `channel_id`: 10-25 digits (a Discord channel id).
- `text`: 1-2000 characters after trimming.
- Mentions are not parsed (`allowedMentions: { parse: [] }`), so a message
  cannot ping users, roles or `@everyone` by accident.
- The channel must be in the bot cache and must be a text channel.

Success:

```json
{ "ok": true, "channel_id": "123456789012345678", "message_id": "900000000000000001", "guild_id": "111111111111111111" }
```

Errors: `400` (bad channel id, empty or too long text, voice channel), `404`
(channel not found), `415` (not JSON), `502` (Discord refused the message).

### `GET /api/admin/moderation?limit=25`

Recent moderation and AutoMod events, newest first. `limit` is 1-100 (default
25).

```json
{
  "events": [
    {
      "at": "2026-12-18T09:10:00.000Z",
      "source": "automod",
      "action": "timeout",
      "rule": "spam",
      "username": "spammer#1234",
      "userId": "222222222222222222",
      "channelId": "333333333333333333",
      "guildId": "111111111111111111",
      "detail": "Timed out for 10 minutes"
    }
  ]
}
```

`source` is `automod`, `moderation` or `raid`. The list keeps the newest 100
events in memory since the bot started. It resets on restart. Message text is
never stored in an event.

## Errors

Errors are JSON: `{"error":"..."}` with status `400`, `401`, `404`, `413`,
`415`, `500`, `502` or `503` (admin API off).

## Check it

```bash
curl -sS http://127.0.0.1:8081/sentinel/api/admin/status \
  -H "X-Sentinel-Key: <ADMIN_API_TOKEN>"
```
