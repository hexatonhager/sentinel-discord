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
:root { color-scheme: dark; --bg:#0f1117; --card:#171a21; --line:#262b35; --text:#e7e9ee; --muted:#9aa3b2; --accent:#5865f2; --good:#57f287; --warn:#fee75c; --bad:#ed4245; }
* { box-sizing: border-box; }
body { margin:0; font:15px/1.5 system-ui, -apple-system, "Segoe UI", sans-serif; background:var(--bg); color:var(--text); }
main { max-width: 980px; margin: 0 auto; padding: 24px 16px 64px; }
h1 { font-size: 22px; margin: 0; }
h2 { font-size: 13px; text-transform: uppercase; letter-spacing: .07em; color: var(--muted); margin: 0 0 12px; }
h3 { font-size: 15px; margin: 0 0 6px; }
a { color: #8ea1ff; }
code { font-size: 13px; background: #0c0e13; border: 1px solid var(--line); border-radius: 4px; padding: 1px 5px; }
.card { background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 18px; margin-bottom: 16px; }
header { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:16px; margin-bottom:16px; }
.header-actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; }
.header-actions button { min-height:44px; }
a.back-link { display:inline-flex; align-items:center; justify-content:center; min-height:44px; padding:0 14px; border-radius:8px; border:1px solid var(--line); color:var(--text); font-weight:600; text-decoration:none; }
a.back-link:hover { border-color:var(--accent); color:#fff; }
.stats { display:grid; grid-template-columns: repeat(auto-fit, minmax(128px, 1fr)); gap: 10px; margin-bottom: 16px; }
.stat { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px; }
.stat b { display:block; font-size: 18px; }
.stat span { color: var(--muted); font-size: 12px; }
.grid { display:grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 8px 20px; }
.field { display:flex; flex-direction:column; gap:4px; margin-bottom:12px; font-size:13px; color:var(--muted); }
input[type=number], input[type=password], select, textarea { width:100%; padding:8px 10px; border-radius:8px; border:1px solid var(--line); background:#0c0e13; color:var(--text); font:inherit; }
textarea { min-height: 110px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
.check { display:flex; gap:8px; align-items:center; padding:6px 0; }
button { padding:9px 16px; border-radius:8px; border:1px solid transparent; background:var(--accent); color:#fff; font:inherit; font-weight:600; cursor:pointer; }
button.ghost { background:transparent; border-color:var(--line); color:var(--muted); }
button.danger { background:transparent; border-color:#5a2a2e; color:#ff8f93; }
a.button { display:inline-block; padding:9px 16px; border-radius:8px; background:var(--accent); color:#fff; font-weight:600; text-decoration:none; }
details { margin-top:14px; } summary { cursor:pointer; }
.ok { color: var(--good); } .error { color: var(--bad); } .muted { color: var(--muted); } .small { font-size:12px; }
.bar { height:8px; border-radius:999px; background:#0c0e13; overflow:hidden; margin-top:8px; }
.bar i { display:block; height:100%; }
.guilds { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:16px; }
.guilds a { color:var(--muted); text-decoration:none; border:1px solid var(--line); border-radius:999px; padding:6px 12px; font-size:13px; }
.guilds a.active { color:#fff; border-color:var(--accent); background:rgba(88,101,242,.15); }
footer { color: var(--muted); font-size: 12px; margin-top: 8px; }
.login { max-width: 420px; margin: 12vh auto 0; }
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
    <details>
      <summary class="muted small">Use the admin token instead</summary>
      ${tokenForm}
    </details>`
    : `<p class="muted">Enter the admin token to change the bot settings.</p>
    ${error ? `<p class="error">${escapeHtml(error)}</p>` : ''}
    ${tokenForm}`;

  return layout({
    title: 'Log in',
    body: `<main class="login">
  <section class="card">
    <h1>Sentinel</h1>
    ${body}
    ${publicUrl ? `<p class="muted small">${escapeHtml(publicUrl)}</p>` : ''}
  </section>
  <p><a class="back-link" href="/">Back to main site</a></p>
</main>`,
  });
}

function healthCards({ score, status, snapshot, ping, protection }) {
  const color = score >= 90 ? 'var(--good)' : score >= 70 ? 'var(--warn)' : 'var(--bad)';
  return `<div class="stats">
    <div class="stat"><span>Bot health</span><b>${score}/100</b><span>${escapeHtml(status)}</span><div class="bar"><i style="width:${score}%;background:${color}"></i></div></div>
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
    <div>
      <h1>Sentinel</h1>
      <p class="muted">${guild ? escapeHtml(guild.name) : 'No server connected yet'}</p>
      ${user && user.id !== 'token' ? `<p class="muted small">Signed in as ${escapeHtml(user.name)}</p>` : ''}
    </div>
    <div class="header-actions">
      <a class="back-link" href="/">Back to main site</a>
      <form method="post" action="${link(base, '/logout')}"><button class="ghost" type="submit">Log out</button></form>
    </div>
  </header>`;

  if (!guild) {
    return layout({
      title: 'Settings',
      body: `<main>
  ${header}
  <section class="card">
    <h2>Add the bot to a server</h2>
    <p>The bot is not in a server yet. Open this link, pick your server and allow the permissions:</p>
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

    <button type="submit">Save settings</button>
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
