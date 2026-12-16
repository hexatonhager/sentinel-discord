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

const STYLE = `
:root { color-scheme: dark; --bg:#0c0f15; --card:#151a23; --card-2:#1a202b; --line:#252d3b; --line-soft:#1d2430; --text:#e9ecf2; --muted:#98a2b4; --faint:#6c778a; --accent:#5865f2; --accent-soft:rgba(88,101,242,.15); --accent-line:rgba(120,130,255,.55); --good:#57f287; --warn:#fbbf24; --bad:#f87171; }
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { margin:0; min-height:100vh; font:15px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; background: radial-gradient(1100px 480px at 50% -12%, #172036 0%, var(--bg) 62%); color:var(--text); }
main { max-width: 960px; margin: 0 auto; padding: 20px 16px 80px; }
a { color:#98a8ff; text-decoration:none; }
a:hover { text-decoration:underline; }
h1 { font-size:19px; line-height:1.25; margin:0; letter-spacing:-.01em; }
h2 { font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); margin:0 0 12px; }
h3 { font-size:15px; margin:0 0 6px; }
code { font-size:12.5px; background:#0b0e14; border:1px solid var(--line); border-radius:5px; padding:1px 5px; }
.muted { color:var(--muted); }
.small { font-size:12.5px; }
.ok, .error { padding:10px 14px; border-radius:10px; font-size:14px; margin:0 0 14px; border:1px solid transparent; }
.ok { color:#8df0ad; background:rgba(87,242,135,.08); border-color:rgba(87,242,135,.25); }
.error { color:#fda4a4; background:rgba(248,113,113,.08); border-color:rgba(248,113,113,.25); }
header { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:18px; }
.brand { display:flex; align-items:center; gap:12px; min-width:0; }
.brand-mark { width:38px; height:38px; border-radius:11px; flex:none; display:grid; place-items:center; background:linear-gradient(135deg,#5865f2,#7d5cff); color:#fff; font-weight:800; font-size:17px; box-shadow:0 6px 18px rgba(88,101,242,.35); }
.brand p { margin:1px 0 0; font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:60vw; }
.brand .small { font-size:12px; color:var(--faint); }
.card { background:linear-gradient(180deg, var(--card-2), var(--card)); border:1px solid var(--line); border-radius:14px; padding:18px; margin-bottom:14px; box-shadow:0 10px 28px rgba(0,0,0,.18); }
.stats { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:10px; margin-bottom:16px; }
.stat { background:var(--card); border:1px solid var(--line); border-radius:12px; padding:12px 14px; }
.stat span { display:block; color:var(--muted); font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.07em; }
.stat b { display:block; font-size:20px; line-height:1.3; font-weight:700; letter-spacing:-.01em; margin-top:1px; }
.stat .stat-note { text-transform:none; letter-spacing:0; font-weight:500; font-size:12px; color:var(--muted); }
.bar { height:6px; border-radius:999px; background:#0a0d13; overflow:hidden; margin-top:8px; }
.bar i { display:block; height:100%; border-radius:999px; }
.guilds { display:flex; gap:8px; overflow-x:auto; margin:0 0 16px; padding-bottom:2px; }
.guilds a { flex:none; color:var(--muted); border:1px solid var(--line); border-radius:999px; padding:6px 14px; font-size:13px; font-weight:500; }
.guilds a:hover { color:var(--text); border-color:var(--faint); text-decoration:none; }
.guilds a.active { color:#fff; border-color:var(--accent-line); background:var(--accent-soft); }
.grid { display:grid; grid-template-columns:repeat(auto-fit, minmax(230px, 1fr)); gap:0 20px; }
.field { display:flex; flex-direction:column; gap:6px; margin-bottom:12px; font-size:12.5px; font-weight:600; color:var(--muted); }
input[type=number], input[type=password], select, textarea { width:100%; padding:9px 11px; border-radius:9px; border:1px solid var(--line); background:#0d1118; color:var(--text); font:inherit; font-size:14px; font-weight:400; transition:border-color .15s, box-shadow .15s; }
textarea { min-height:120px; resize:vertical; font-family:ui-monospace, SFMono-Regular, Menlo, monospace; font-size:13px; }
input:hover, select:hover, textarea:hover { border-color:#33405a; }
input:focus, select:focus, textarea:focus { outline:none; border-color:var(--accent-line); box-shadow:0 0 0 3px rgba(88,101,242,.22); }
.check { display:flex; align-items:center; gap:10px; padding:10px 12px; margin:0 0 8px; border:1px solid var(--line-soft); border-radius:10px; background:rgba(255,255,255,.02); font-size:14px; cursor:pointer; }
.check:hover { border-color:var(--line); background:rgba(255,255,255,.035); }
.check input { width:17px; height:17px; margin:0; flex:none; accent-color:var(--accent); cursor:pointer; }
button { padding:10px 18px; border-radius:10px; border:1px solid transparent; background:var(--accent); color:#fff; font:inherit; font-weight:600; font-size:14px; cursor:pointer; transition:filter .15s, transform .05s; }
button:hover { filter:brightness(1.1); }
button:active { transform:translateY(1px); }
button:focus-visible, a:focus-visible, summary:focus-visible { outline:2px solid #9aa6ff; outline-offset:2px; }
button.ghost { background:transparent; border-color:var(--line); color:var(--muted); padding:8px 14px; }
button.ghost:hover { color:var(--text); border-color:var(--faint); filter:none; }
button.danger { background:transparent; border-color:#5b2a31; color:#ff9aa0; }
button.danger:hover { background:rgba(248,113,113,.08); filter:none; }
a.button { display:inline-block; padding:10px 18px; border-radius:10px; background:var(--accent); color:#fff; font-weight:600; font-size:14px; }
a.button:hover { text-decoration:none; filter:brightness(1.1); }
details { margin-top:16px; padding-top:14px; border-top:1px solid var(--line-soft); }
summary { cursor:pointer; color:var(--muted); font-size:13px; list-style:none; display:flex; align-items:center; gap:6px; }
summary::-webkit-details-marker { display:none; }
summary::before { content:'▸'; font-size:11px; transition:transform .15s; }
details[open] summary::before { transform:rotate(90deg); }
.savebar { position:sticky; bottom:12px; display:flex; align-items:center; justify-content:space-between; gap:12px; margin-top:4px; padding:10px 12px 10px 16px; border:1px solid var(--line); border-radius:14px; background:rgba(21,26,35,.92); box-shadow:0 12px 30px rgba(0,0,0,.4); backdrop-filter:blur(8px); }
.savebar p { margin:0; }
.login { max-width:400px; margin:0 auto; padding:9vh 16px 32px; }
.login .card { padding:26px 22px; }
.login-head { display:flex; flex-direction:column; align-items:center; gap:10px; margin-bottom:18px; text-align:center; }
.login-head .brand-mark { width:48px; height:48px; border-radius:14px; font-size:21px; }
.login h1 { font-size:22px; }
.login .muted { margin:12px 0 0; }
.login details { text-align:left; }
footer { color:var(--faint); font-size:12px; margin-top:18px; text-align:center; }
footer a { color:var(--faint); text-decoration:underline; }
@media (max-width:720px) {
  .stats { grid-template-columns:repeat(2,minmax(0,1fr)); }
  main { padding:16px 12px 72px; }
  .card { padding:16px 14px; }
  .savebar { padding:10px 10px 10px 14px; }
}
@media (max-width:520px) {
  .savebar { justify-content:flex-end; }
  .savebar p { display:none; }
}
@media (max-width:420px) {
  .grid { grid-template-columns:1fr; }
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

function layout({ title, body }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#0c0f15">
<title>Sentinel — ${escapeHtml(title)}</title>
<style>${STYLE}</style>
</head>
<body>
${body}
</body>
</html>`;
}

function checkbox(name, checked, label) {
  return `<label class="check"><input type="checkbox" name="${escapeHtml(name)}"${checked ? ' checked' : ''}> <span>${escapeHtml(label)}</span></label>`;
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
    ? `<p class="muted">Log in with the Discord account that has Manage Server in a server the bot is in.</p>
    ${error ? `<p class="error">${escapeHtml(error)}</p>` : ''}
    <p><a class="button" href="${link(base, '/auth/discord')}">Log in with Discord</a></p>
    ${
      tokenLogin
        ? `<details>
      <summary class="muted small">Use the admin token instead</summary>
      ${tokenForm}
    </details>`
        : ''
    }`
    : `<p class="muted">Enter the admin token to change the bot settings.</p>
    ${error ? `<p class="error">${escapeHtml(error)}</p>` : ''}
    ${tokenForm}`;

  return layout({
    title: 'Log in',
    body: `<main class="login">
  <section class="card">
    <div class="login-head">
      <div class="brand-mark" aria-hidden="true">S</div>
      <h1>Sentinel</h1>
    </div>
    ${body}
    ${publicUrl ? `<p class="muted small">${escapeHtml(publicUrl)}</p>` : ''}
  </section>
</main>`,
  });
}

function healthCards({ score, status, snapshot, ping, protection }) {
  const color = score >= 90 ? 'var(--good)' : score >= 70 ? 'var(--warn)' : 'var(--bad)';
  return `<div class="stats">
    <div class="stat"><span>Bot health</span><b>${score}/100</b><span class="stat-note">${escapeHtml(status)}</span><div class="bar"><i style="width:${score}%;background:${color}"></i></div></div>
    <div class="stat"><span>Gateway ping</span><b>${ping} ms</b></div>
    <div class="stat"><span>Uptime</span><b>${escapeHtml(formatUptime(snapshot.uptimeSeconds))}</b></div>
    <div class="stat"><span>CPU</span><b>${snapshot.cpuPercent}%</b></div>
    <div class="stat"><span>Memory</span><b>${Math.round(snapshot.memory.rss / 1_048_576)} MB</b></div>
    <div class="stat"><span>Messages / min</span><b>${snapshot.messagesPerMinute}</b></div>
    <div class="stat"><span>Errors, 5 min</span><b>${snapshot.recentErrors}</b></div>
    <div class="stat"><span>Protection</span><b>${protection}/100</b></div>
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
  const header = `<header>
    <div class="brand">
      <div class="brand-mark" aria-hidden="true">S</div>
      <div>
        <h1>Sentinel</h1>
        <p class="muted">${guild ? escapeHtml(guild.name) : 'No server connected yet'}</p>
        ${user && user.id !== 'token' ? `<p class="muted small">Signed in as ${escapeHtml(user.name)}</p>` : ''}
      </div>
    </div>
    <form method="post" action="${link(base, '/logout')}"><button class="ghost" type="submit">Log out</button></form>
  </header>`;

  if (!guild) {
    return layout({
      title: 'Settings',
      body: `<main>
  ${header}
  <section class="card">
    <h2>Add the bot to a server</h2>
    <p>The bot is not in a server yet. Open this link, pick your server and allow the permissions:</p>
    <p><a class="button" href="${escapeHtml(inviteUrl)}">Add Sentinel to a server</a></p>
    <p class="muted small">Or copy this link: ${escapeHtml(inviteUrl)}</p>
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

  return layout({
    title: guild.name,
    body: `<main>
  ${header}
  ${healthCards({ ...health, protection })}
  <nav class="guilds">${guildLinks}</nav>

  ${saved ? '<p class="ok">Saved. The bot uses the new settings at once.</p>' : ''}
  ${error ? `<p class="error">${escapeHtml(error)}</p>` : ''}
  ${notes ? `<p class="error">${escapeHtml(notes)}</p>` : ''}

  <form method="post" action="${link(base, '/save')}">
    <input type="hidden" name="guild" value="${escapeHtml(guild.id)}">

    <section class="card">
      <h2>General</h2>
      ${checkbox('toggle_automod', Boolean(settings.enabled), 'Automatic moderation is on')}
      <p class="muted small">${metrics ? `${metrics.total} members · ${metrics.humans} human · ${metrics.bots} bot · ${metrics.channels} channels` : ''}</p>
    </section>

    <section class="card">
      <h2>Modules</h2>
      <div class="grid">${toggles}</div>
    </section>

    <section class="card">
      <h2>Detection limits</h2>
      <div class="grid">${limits}</div>
    </section>

    <section class="card">
      <h2>Actions</h2>
      <div class="grid">${actions}</div>
    </section>

    <section class="card">
      <h2>Channels</h2>
      <div class="grid">${channelFields}</div>
    </section>

    <section class="card">
      <h2>Blocked words</h2>
      <label class="field">One word per line, or separated by commas
        <textarea name="words" spellcheck="false">${escapeHtml(settings.automod.words.list.join('\n'))}</textarea>
      </label>
      <p class="muted small">${settings.automod.words.list.length} word(s). Matching ignores letter padding and common leetspeak.</p>
    </section>

    <section class="card">
      <h2>Link allowlist</h2>
      <label class="field">Domains that are always allowed
        <textarea name="allowlist" spellcheck="false">${escapeHtml(settings.automod.links.allowlist.join('\n'))}</textarea>
      </label>
      <p class="muted small">Only used when the link filter is on.</p>
    </section>

    <div class="savebar">
      <p class="muted small">A change takes effect when you save.</p>
      <button type="submit">Save settings</button>
    </div>
  </form>

  <form method="post" action="${link(base, '/reset')}" class="card" style="margin-top:16px">
    <h2>Reset</h2>
    <input type="hidden" name="guild" value="${escapeHtml(guild.id)}">
    <p class="muted small">Put every setting for this server back to the default. Warnings are kept.</p>
    <button class="danger" type="submit">Reset to defaults</button>
  </form>

  <footer>Sentinel v${escapeHtml(config.version)} · server ${escapeHtml(guild.id)}${publicUrl ? ` · <a href="${escapeHtml(publicUrl)}">${escapeHtml(publicUrl)}</a>` : ''}</footer>
</main>`,
  });
}
