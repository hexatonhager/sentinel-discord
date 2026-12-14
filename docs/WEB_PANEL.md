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
