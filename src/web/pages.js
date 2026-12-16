import { config } from '../config.js';
import {
  ACTION_VALUES,
  ACTIONS,
  CHANNEL_TARGETS,
  LIMITS,
  RULE_NAMES,
  TOGGLES,
  getByPath,
} from '../settings-schema.js';
import { formatUptime } from '../format.js';

const ACTION_LABELS = {
  delete: 'Delete the message',
  warn: 'Warn the member',
  timeout: 'Timeout the member',
  kick: 'Kick the member',
  ban: 'Ban the member',
};

const RULE_LABELS = {
  spam: 'Spam',
  duplicates: 'Duplicates',
  mentions: 'Mentions',
  invites: 'Invites',
  links: 'Links',
  words: 'Blocked words',
  caps: 'Caps',
  emojis: 'Emojis',
};

const FONT_URL =
  'https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Inter:wght@400;500;600;700&family=Share+Tech+Mono&display=swap';

const STYLE = `
:root {
  color-scheme: dark;
  --bg: #071017;
  --panel: #0C1922;
  --panel-2: #09141C;
  --panel-3: #10212C;
  --line: #1B2C38;
  --line-2: #294150;
  --text: #E8F0F4;
  --text-2: #B9C9D2;
  --muted: #8298A5;
  --gold: #E1AC33;
  --gold-hi: #F0C254;
  --gold-soft: rgba(225, 172, 51, 0.12);
  --good: #46C98A;
  --good-soft: rgba(70, 201, 138, 0.12);
  --warn: #E8B84A;
  --bad: #F26B6B;
  --bad-soft: rgba(242, 107, 107, 0.1);
  --display: 'Barlow Condensed', 'Arial Narrow', system-ui, sans-serif;
  --body: 'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif;
  --mono: 'Share Tech Mono', ui-monospace, monospace;
  --shadow: 0 12px 32px rgba(0, 0, 0, 0.26);
}
* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  min-height: 100vh;
  overflow-x: hidden;
  background:
    radial-gradient(1000px 520px at 88% -10%, rgba(225, 172, 51, 0.08), transparent 60%),
    radial-gradient(900px 600px at 0% 0%, rgba(49, 193, 227, 0.07), transparent 55%),
    var(--bg);
  color: var(--text);
  font-family: var(--body);
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
button, input, select, textarea { font: inherit; color: inherit; }
button, a { -webkit-tap-highlight-color: transparent; }
a { color: var(--gold); }
img, svg { max-width: 100%; }
h1, h2, h3 { margin: 0; }
code {
  padding: 1px 5px;
  font-family: var(--mono);
  font-size: 12px;
  color: var(--text-2);
  background: #08121A;
  border: 1px solid var(--line);
  border-radius: 5px;
}

/* ---------- top bar ---------- */
.topbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  padding: 12px 24px;
  background: rgba(7, 16, 23, 0.88);
  backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--line);
}
.brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
.brand-mark {
  width: 38px;
  height: 38px;
  flex: none;
  display: grid;
  place-items: center;
  color: var(--gold);
  background: linear-gradient(160deg, rgba(225, 172, 51, 0.2), rgba(225, 172, 51, 0.05));
  border: 1px solid rgba(225, 172, 51, 0.42);
  border-radius: 10px;
}
.brand-mark svg { width: 20px; height: 20px; }
.brand-text { display: flex; flex-direction: column; line-height: 1; }
.brand h1 {
  font-family: var(--display);
  font-size: 21px;
  font-weight: 700;
  letter-spacing: 0.12em;
  color: #fff;
}
.brand-sub {
  margin-top: 4px;
  color: var(--muted);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.16em;
  text-transform: uppercase;
}
.topbar-actions {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  min-width: 0;
}
.who {
  margin-right: 4px;
  color: var(--muted);
  font-family: var(--mono);
  font-size: 12px;
  overflow-wrap: anywhere;
  max-width: 100%;
}
.topbar form { margin: 0; }

/* ---------- buttons ---------- */
button, a.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 40px;
  padding: 0 16px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  border-radius: 9px;
  background: linear-gradient(180deg, var(--gold-hi), var(--gold));
  color: #171106;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.2;
  text-decoration: none;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}
button:hover, a.button:hover { background: var(--gold-hi); color: #171106; }
button.ghost, a.back-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 0 13px;
  border: 1px solid var(--line-2);
  border-radius: 8px;
  background: var(--panel-3);
  color: var(--text);
  font-size: 12.5px;
  font-weight: 600;
  text-decoration: none;
  cursor: pointer;
  transition: background 0.15s, border-color 0.15s, color 0.15s;
}
button.ghost:hover, a.back-link:hover {
  background: #132633;
  border-color: var(--gold);
  color: #fff;
}
button.danger {
  border-color: rgba(242, 107, 107, 0.35);
  background: var(--bad-soft);
  color: #FFB3B3;
}
button.danger:hover {
  border-color: var(--bad);
  background: rgba(242, 107, 107, 0.18);
  color: #fff;
}
button:disabled { opacity: 0.55; cursor: not-allowed; }
:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }

/* ---------- forms ---------- */
input[type=number],
input[type=password],
input[type=text],
input[type=email],
select,
textarea {
  width: 100%;
  padding: 10px 12px;
  background: #08121A;
  color: var(--text);
  border: 1px solid var(--line-2);
  border-radius: 9px;
  font-size: 14px;
  transition: border-color 0.15s, box-shadow 0.15s;
}
select option { background: #0C1922; color: var(--text); }
input:focus, select:focus, textarea:focus {
  outline: none;
  border-color: var(--gold);
  box-shadow: 0 0 0 3px rgba(225, 172, 51, 0.12);
}
textarea {
  min-height: 150px;
  resize: vertical;
  font-family: var(--mono);
  font-size: 13px;
  line-height: 1.6;
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
  color: var(--text-2);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.field input, .field select, .field textarea { letter-spacing: normal; text-transform: none; font-weight: 400; }
.check {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  padding: 11px 12px;
  background: var(--panel-2);
  border: 1px solid var(--line);
  border-radius: 10px;
  color: var(--text-2);
  font-size: 13px;
  cursor: pointer;
  transition: border-color 0.15s, background 0.15s;
}
.check:hover { border-color: var(--line-2); background: #0C1922; }
.check input[type=checkbox] {
  width: 17px;
  height: 17px;
  flex: none;
  margin: 0;
  accent-color: var(--gold);
}
.check span { line-height: 1.35; }
.primary-toggle {
  max-width: 380px;
  margin-bottom: 12px;
  background: linear-gradient(120deg, rgba(225, 172, 51, 0.12), var(--panel-2) 65%);
  border-color: rgba(225, 172, 51, 0.28);
  color: var(--text);
  font-weight: 600;
}
details { margin-top: 16px; }
summary { cursor: pointer; color: var(--muted); font-size: 12.5px; }
summary:hover { color: var(--text-2); }
details form { margin-top: 12px; }

/* ---------- layout ---------- */
main { width: 100%; max-width: 1120px; margin: 0 auto; padding: 28px 24px 64px; }
.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin: 0 0 20px;
}
.eyebrow {
  margin: 0 0 6px;
  color: var(--gold);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.18em;
  text-transform: uppercase;
}
.page-title {
  color: #fff;
  font-family: var(--display);
  font-size: 34px;
  font-weight: 600;
  letter-spacing: 0.01em;
  line-height: 1.05;
}
.page-sub { margin: 6px 0 0; max-width: 640px; color: var(--muted); font-size: 13.5px; }
.card {
  margin-bottom: 18px;
  padding: 20px;
  background: linear-gradient(180deg, rgba(15, 29, 39, 0.92), rgba(10, 21, 29, 0.96));
  border: 1px solid var(--line);
  border-radius: 14px;
  box-shadow: var(--shadow);
}
.card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}
.card-head > div { flex: 1 1 240px; min-width: 0; }
.card h2 {
  color: #fff;
  font-family: var(--display);
  font-size: 21px;
  font-weight: 600;
  letter-spacing: 0.03em;
}
.card-sub { margin: 4px 0 0; max-width: 640px; color: var(--muted); font-size: 12.5px; }
.grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 16px; }
.grid.toggles { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.columns { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18px; align-items: start; margin-bottom: 18px; }
.columns .card { margin-bottom: 0; }
.metric-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.metric-chips span {
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  padding: 6px 10px;
  background: var(--panel-2);
  border: 1px solid var(--line);
  border-radius: 8px;
  color: var(--muted);
  font-size: 11.5px;
}
.metric-chips b { color: var(--text); font-family: var(--mono); font-size: 13px; font-weight: 400; }

/* ---------- health ---------- */
.stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 18px;
}
.stat {
  position: relative;
  overflow: hidden;
  padding: 15px 16px;
  background: linear-gradient(180deg, rgba(16, 31, 42, 0.95), rgba(10, 21, 29, 0.96));
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.18);
}
.stat::before {
  content: '';
  position: absolute;
  inset: 0 0 auto 0;
  height: 2px;
  background: linear-gradient(90deg, var(--gold), transparent 70%);
  opacity: 0.55;
}
.stat > span {
  display: block;
  color: var(--text-2);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}
.stat b {
  display: block;
  margin-top: 7px;
  color: #fff;
  font-family: var(--mono);
  font-size: 26px;
  font-weight: 400;
  line-height: 1.1;
  letter-spacing: -0.02em;
}
.stat b small { color: var(--muted); font-size: 12px; font-family: var(--body); letter-spacing: 0; }
.stat .stat-note { display: block; margin-top: 3px; color: var(--muted); font-size: 11.5px; letter-spacing: 0; text-transform: none; font-weight: 400; }
.bar { height: 6px; margin-top: 10px; overflow: hidden; border-radius: 999px; background: #08121A; border: 1px solid var(--line); }
.bar i { display: block; height: 100%; border-radius: 999px; }

/* ---------- servers and notices ---------- */
.guilds {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 18px;
}
.guilds .guilds-label {
  color: var(--muted);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  margin-right: 2px;
}
.guilds a {
  display: inline-flex;
  align-items: center;
  min-height: 36px;
  padding: 0 13px;
  color: var(--text-2);
  background: var(--panel-2);
  border: 1px solid var(--line);
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 600;
  text-decoration: none;
  transition: border-color 0.15s, background 0.15s, color 0.15s;
}
.guilds a:hover { border-color: var(--line-2); color: #fff; }
.guilds a.active { color: #fff; border-color: rgba(225, 172, 51, 0.55); background: var(--gold-soft); }
.notice {
  margin: 0 0 16px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.notice.ok { color: #A9F0D0; border-color: rgba(70, 201, 138, 0.35); background: var(--good-soft); }
.notice.error { color: #FFB8B8; border-color: rgba(242, 107, 107, 0.35); background: var(--bad-soft); }
.ok { color: var(--good); }
.error { color: var(--bad); }
.muted { color: var(--muted); }
.small { font-size: 12px; }

/* ---------- save and reset ---------- */
.save-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 18px;
  padding: 14px 18px;
  background: linear-gradient(120deg, rgba(225, 172, 51, 0.08), var(--panel-2) 55%);
  border: 1px solid var(--line-2);
  border-radius: 12px;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.18);
}
.save-bar button { min-width: 170px; min-height: 42px; }
.danger-card { border-color: rgba(242, 107, 107, 0.22); }
.danger-card .card-head { align-items: center; margin-bottom: 0; }
.danger-card .card-head > div { flex-basis: 300px; }
footer {
  margin-top: 8px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
  color: var(--muted);
  font-size: 12px;
  overflow-wrap: anywhere;
}

/* ---------- login ---------- */
.login-page {
  min-height: calc(100vh - 140px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px 0;
}
.login-card {
  width: 100%;
  max-width: 430px;
  margin-bottom: 16px;
  padding: 32px;
  background: linear-gradient(180deg, rgba(17, 32, 43, 0.97), rgba(9, 19, 27, 0.98));
  border-color: var(--line-2);
  border-radius: 18px;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.45);
}
.login-mark {
  width: 46px;
  height: 46px;
  margin-bottom: 16px;
  display: grid;
  place-items: center;
  color: var(--gold);
  background: var(--gold-soft);
  border: 1px solid rgba(225, 172, 51, 0.35);
  border-radius: 12px;
}
.login-mark svg { width: 23px; height: 23px; }
.login-card h2 {
  color: #fff;
  font-family: var(--display);
  font-size: 31px;
  font-weight: 600;
  line-height: 1.05;
}
.login-copy { margin: 8px 0 20px; color: var(--muted); font-size: 13.5px; line-height: 1.6; }
.login-card a.button { width: 100%; min-height: 46px; margin-bottom: 4px; font-size: 14px; }
.login-card form > button { width: 100%; margin-top: 4px; }
.login-back { margin: 0; }
.public-url { margin: 16px 0 0; color: var(--muted); font-family: var(--mono); font-size: 11.5px; overflow-wrap: anywhere; }

/* ---------- responsive ---------- */
@media (max-width: 1000px) {
  .stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .grid.toggles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 760px) {
  .columns { grid-template-columns: minmax(0, 1fr); gap: 18px; }
  .columns .card { margin-bottom: 0; }
  .grid, .grid.toggles { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 700px) {
  .topbar { padding: 12px 16px; gap: 10px; }
  .brand h1 { font-size: 19px; }
  .topbar-actions { width: 100%; margin-left: 0; gap: 8px; }
  .who { width: 100%; margin: 0 0 2px; font-size: 11.5px; }
  main { padding: 20px 14px 48px; }
  .page-title { font-size: 28px; }
  .page-head { margin-bottom: 16px; }
  .card { padding: 16px; border-radius: 12px; }
  .login-page { min-height: auto; padding: 28px 0; }
  .login-card { padding: 24px 20px; }
  button, a.button, button.ghost, button.danger, a.back-link, .guilds a {
    min-height: 44px;
    padding-left: 14px;
    padding-right: 14px;
  }
  .check { min-height: 44px; }
  input[type=number], input[type=password], input[type=text], input[type=email], select, textarea { font-size: 16px; }
  .save-bar { padding: 12px 14px; }
  .save-bar button { flex: 1; }
  .danger-card button { width: 100%; }
}
`;

export function escapeHtml(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
}

export function link(base, path) {
  return `${base === '/' ? '' : base}${path}`;
}

const BRAND_MARK = `<span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4.5 6v5.4c0 4.3 3.1 7.5 7.5 9.6 4.4-2.1 7.5-5.3 7.5-9.6V6L12 3Z"/><path d="m9 11.5 2.2 2.2 4-4"/></svg></span>`;

function topbar({ base, user = null, logout = false }) {
  return `<header class="topbar">
  <div class="brand">
    ${BRAND_MARK}
    <div class="brand-text">
      <h1>SENTINEL</h1>
      <span class="brand-sub">Discord bot panel</span>
    </div>
  </div>
  <div class="topbar-actions">
    ${user && user.id !== 'token' ? `<span class="who">Signed in as ${escapeHtml(user.name)}</span>` : ''}
    <a class="back-link" href="/admin.html">Admin panel</a>
    <a class="back-link" href="/">Main site</a>
    ${logout ? `<form method="post" action="${link(base, '/logout')}"><button class="ghost" type="submit">Log out</button></form>` : ''}
  </div>
</header>`;
}

function layout({ title, body }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#071017">
<title>Sentinel — ${escapeHtml(title)}</title>
<link rel="stylesheet" href="${FONT_URL}">
<style>${STYLE}</style>
</head>
<body>
${body}
</body>
</html>`;
}

function checkbox(name, checked, label, extra = '') {
  return `<label class="check${extra ? ` ${extra}` : ''}"><input type="checkbox" name="${escapeHtml(name)}"${checked ? ' checked' : ''}> <span>${escapeHtml(label)}</span></label>`;
}

function channelSelect(name, channels, selected) {
  const options = ['<option value="">— none —</option>'];
  const known = Boolean(selected) && !channels.some((channel) => channel.id === selected);
  if (known) {
    options.push(`<option value="${escapeHtml(selected)}" selected>#deleted-channel (${escapeHtml(selected)})</option>`);
  }
  for (const channel of channels) {
    options.push(
      `<option value="${escapeHtml(channel.id)}"${channel.id === selected ? ' selected' : ''}>#${escapeHtml(channel.name)}</option>`,
    );
  }
  return `<select name="${escapeHtml(name)}">${options.join('')}</select>`;
}

export function renderLogin({ base, error = '', publicUrl = '', discord = false, tokenLogin = true }) {
  const tokenForm = tokenLogin
    ? `<form method="post" action="${link(base, '/login')}">
      <label class="field">Admin token
        <input type="password" name="token" autocomplete="current-password" required>
      </label>
      <button class="ghost" type="submit">Log in with the token</button>
    </form>
    <p class="muted small">The token is the <code>WEB_ADMIN_TOKEN</code> value in the bot <code>.env</code> file.</p>`
    : '<p class="muted small">Token login is off on this server. Use Discord.</p>';

  const body = discord
    ? `<p class="login-copy">Log in with the Discord account that has Manage Server in a server the bot is in.</p>
    ${error ? `<div class="notice error" role="alert">${escapeHtml(error)}</div>` : ''}
    <p><a class="button" href="${link(base, '/auth/discord')}">Log in with Discord</a></p>
    <details>
      <summary>Use the admin token instead</summary>
      ${tokenForm}
    </details>`
    : `<p class="login-copy">Enter the admin token to change the bot settings.</p>
    ${error ? `<div class="notice error" role="alert">${escapeHtml(error)}</div>` : ''}
    ${tokenForm}`;

  return layout({
    title: 'Log in',
    body: `${topbar({ base })}
<main class="login-page">
  <section class="card login-card">
    <div class="login-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="7" width="16" height="12" rx="3"/><path d="M12 3v4M9 12h.01M15 12h.01M9 16h6"/></svg></div>
    <p class="eyebrow">Discord bot panel</p>
    <h2>Sign in to Sentinel</h2>
    ${body}
    ${publicUrl ? `<p class="public-url">${escapeHtml(publicUrl)}</p>` : ''}
  </section>
  <p class="login-back"><a class="back-link" href="/">← Back to the main site</a></p>
</main>`,
  });
}

function healthCards({ score, status, snapshot, ping, protection }) {
  const color = score >= 90 ? 'var(--good)' : score >= 70 ? 'var(--warn)' : 'var(--bad)';
  const protectionColor = protection >= 90 ? 'var(--good)' : protection >= 70 ? 'var(--warn)' : 'var(--bad)';
  return `<div class="stats">
    <div class="stat"><span>Bot health</span><b>${score}<small>/100</small></b><span class="stat-note">${escapeHtml(status)}</span><div class="bar"><i style="width:${score}%;background:${color}"></i></div></div>
    <div class="stat"><span>Gateway ping</span><b>${ping} ms</b></div>
    <div class="stat"><span>Uptime</span><b>${escapeHtml(formatUptime(snapshot.uptimeSeconds))}</b></div>
    <div class="stat"><span>CPU</span><b>${snapshot.cpuPercent}%</b></div>
    <div class="stat"><span>Memory</span><b>${Math.round(snapshot.memory.rss / 1_048_576)} MB</b></div>
    <div class="stat"><span>Messages / min</span><b>${snapshot.messagesPerMinute}</b></div>
    <div class="stat"><span>Errors, 5 min</span><b>${snapshot.recentErrors}</b></div>
    <div class="stat"><span>Protection</span><b>${protection}<small>/100</small></b><div class="bar"><i style="width:${protection}%;background:${protectionColor}"></i></div></div>
  </div>`;
}

export function renderDashboard({
  base,
  guild = null,
  guilds = [],
  settings = null,
  channels = [],
  health,
  metrics = null,
  protection = 0,
  saved = false,
  error = '',
  notes = '',
  publicUrl = '',
  inviteUrl = '',
  user = null,
}) {
  if (!guild) {
    return layout({
      title: 'Settings',
      body: `${topbar({ base, user, logout: true })}
<main>
  <div class="page-head">
    <div>
      <p class="eyebrow">Discord bot panel</p>
      <h1 class="page-title">No server connected yet</h1>
      <p class="page-sub">Add Sentinel to your Discord server to start.</p>
    </div>
  </div>
  <section class="card">
    <div class="card-head">
      <div>
        <h2>Add the bot to a server</h2>
        <p class="card-sub">The bot is not in a server yet. Open this link, pick your server and allow the permissions:</p>
      </div>
    </div>
    <p><a href="${escapeHtml(inviteUrl)}">${escapeHtml(inviteUrl)}</a></p>
    <p class="muted small">Then reload this page.</p>
  </section>
  <footer>Sentinel v${escapeHtml(config.version)}${publicUrl ? ` · ${escapeHtml(publicUrl)}` : ''}</footer>
</main>`,
    });
  }

  const guildLinks = guilds
    .map(
      (item) =>
        `<a href="${link(base, '/')}?guild=${escapeHtml(item.id)}"${item.id === guild.id ? ' class="active"' : ''}>${escapeHtml(item.name)}</a>`,
    )
    .join('');

  const toggles = Object.entries(TOGGLES)
    .filter(([key]) => key !== 'automod')
    .map(([key, item]) => checkbox(`toggle_${key}`, Boolean(getByPath(settings, item.path)), item.label))
    .join('');

  const limits = Object.entries(LIMITS)
    .map(
      ([key, item]) => `<label class="field">${escapeHtml(item.label)}
        <input type="number" name="limit_${key}" value="${escapeHtml(getByPath(settings, item.path))}" min="${item.min}" max="${item.max}" step="1">
      </label>`,
    )
    .join('');

  const actions = RULE_NAMES.map(
    (rule) => `<label class="field">${escapeHtml(RULE_LABELS[rule])}
      <select name="action_${rule}">${ACTION_VALUES.map(
        (value) =>
          `<option value="${value}"${getByPath(settings, [...ACTIONS[rule], 'action']) === value ? ' selected' : ''}>${escapeHtml(ACTION_LABELS[value])}</option>`,
      ).join('')}</select>
    </label>`,
  ).join('');

  const channelFields = Object.entries(CHANNEL_TARGETS)
    .map(
      ([key, item]) => `<label class="field">${escapeHtml(item.label)}
        ${channelSelect(`channel_${key}`, channels, getByPath(settings, item.path))}
      </label>`,
    )
    .join('');

  const metricChips = metrics
    ? `<div class="metric-chips">
        <span><b>${metrics.total}</b> members</span>
        <span><b>${metrics.humans}</b> human</span>
        <span><b>${metrics.bots}</b> bot</span>
        <span><b>${metrics.channels}</b> channels</span>
      </div>`
    : '';

  return layout({
    title: guild.name,
    body: `${topbar({ base, user, logout: true })}
<main>
  <div class="page-head">
    <div>
      <p class="eyebrow">Discord bot panel</p>
      <h1 class="page-title">${escapeHtml(guild.name)}</h1>
      <p class="page-sub">Automatic moderation, alerts and community settings for this server.</p>
    </div>
  </div>

  ${healthCards({ ...health, protection })}
  ${guilds.length > 1 ? `<nav class="guilds" aria-label="Servers"><span class="guilds-label">Servers</span>${guildLinks}</nav>` : ''}

  ${saved ? '<div class="notice ok" role="status">Saved. The bot uses the new settings at once.</div>' : ''}
  ${error ? `<div class="notice error" role="alert">${escapeHtml(error)}</div>` : ''}
  ${notes ? `<div class="notice error" role="status">${escapeHtml(notes)}</div>` : ''}

  <form method="post" action="${link(base, '/save')}">
    <input type="hidden" name="guild" value="${escapeHtml(guild.id)}">

    <section class="card">
      <div class="card-head">
        <div>
          <h2>General</h2>
          <p class="card-sub">Master switch for automatic moderation.</p>
        </div>
      </div>
      ${checkbox('toggle_automod', Boolean(settings.enabled), 'Automatic moderation is on', 'primary-toggle')}
      ${metricChips}
    </section>

    <section class="card">
      <div class="card-head">
        <div>
          <h2>Modules</h2>
          <p class="card-sub">Pick which checks Sentinel runs on new messages.</p>
        </div>
      </div>
      <div class="grid toggles">${toggles}</div>
    </section>

    <div class="columns">
      <section class="card">
        <div class="card-head">
          <div>
            <h2>Detection limits</h2>
            <p class="card-sub">When a check should act.</p>
          </div>
        </div>
        <div class="grid">${limits}</div>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h2>Actions</h2>
            <p class="card-sub">What Sentinel does when a rule is broken.</p>
          </div>
        </div>
        <div class="grid">${actions}</div>
      </section>
    </div>

    <section class="card">
      <div class="card-head">
        <div>
          <h2>Channels</h2>
          <p class="card-sub">Where Sentinel posts logs, alerts, stats and welcome messages.</p>
        </div>
      </div>
      <div class="grid">${channelFields}</div>
    </section>

    <div class="columns">
      <section class="card">
        <div class="card-head">
          <div>
            <h2>Blocked words</h2>
            <p class="card-sub">One word per line, or separated by commas. Matching ignores letter padding and common leetspeak.</p>
          </div>
        </div>
        <label class="field">
          <textarea name="words" spellcheck="false">${escapeHtml(settings.automod.words.list.join('\n'))}</textarea>
        </label>
        <p class="muted small">${settings.automod.words.list.length} word(s).</p>
      </section>

      <section class="card">
        <div class="card-head">
          <div>
            <h2>Link allowlist</h2>
            <p class="card-sub">Domains that are always allowed when the link filter is on.</p>
          </div>
        </div>
        <label class="field">
          <textarea name="allowlist" spellcheck="false">${escapeHtml(settings.automod.links.allowlist.join('\n'))}</textarea>
        </label>
        <p class="muted small">One domain per line.</p>
      </section>
    </div>

    <div class="save-bar">
      <button type="submit">Save settings</button>
      <span class="muted small">Changes apply at once to this server.</span>
    </div>
  </form>

  <form method="post" action="${link(base, '/reset')}" class="card danger-card">
    <input type="hidden" name="guild" value="${escapeHtml(guild.id)}">
    <div class="card-head">
      <div>
        <h2>Reset</h2>
        <p class="card-sub">Put every setting for this server back to the default. Warnings are kept.</p>
      </div>
      <button class="danger" type="submit">Reset to defaults</button>
    </div>
  </form>

  <footer>Sentinel v${escapeHtml(config.version)} · server ${escapeHtml(guild.id)}${publicUrl ? ` · <a href="${escapeHtml(publicUrl)}">${escapeHtml(publicUrl)}</a>` : ''}</footer>
</main>`,
  });
}
