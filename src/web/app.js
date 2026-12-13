const $ = (id) => document.getElementById(id);
const TOKEN_KEY = 'cypherx-token';

const readToken = () => {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
};

function fmt(s) {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  return [d && `${d}d`, (d || h) && `${h}h`, `${m}m`].filter(Boolean).join(' ');
}

function li(tag, text, extra) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (extra) {
    const b = document.createElement('b');
    b.textContent = extra;
    el.append(b);
  }
  return el;
}

function render(s) {
  $('name').textContent = s.name;
  $('version').textContent = `v${s.version}`;
  const pill = $('pill');
  pill.textContent = s.status + (s.account ? ` · ${s.account}` : '');
  pill.className = `pill ${s.status === 'open' ? 'open' : ['logged-out', 'stopped'].includes(s.status) ? 'bad' : 'warn'}`;
  $('uptime').textContent = fmt(s.uptime);
  $('commands').textContent = s.commands;
  $('messages').textContent = s.messages.toLocaleString();
  $('run').textContent = s.commandsRun.toLocaleString();

  $('top').replaceChildren(
    ...(s.top.length ? s.top.map((t) => li('li', t.name, t.count)) : [li('li', 'No commands run yet')]),
  );
  $('cats').replaceChildren(...Object.entries(s.categories).map(([k, v]) => li('li', `${k} · ${v}`)));

  const rows = [
    ['Mode', s.mode],
    ['AI', s.ai ? 'enabled' : 'no API key'],
    ['Reconnects', s.reconnects],
    ['Node', s.system.node],
    ['Platform', s.system.platform],
    ['Memory', `${s.system.rssMb} MB`],
  ];
  $('sys').replaceChildren(
    ...rows.flatMap(([k, v]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = k;
      dd.textContent = v;
      return [dt, dd];
    }),
  );
}

async function tick() {
  try {
    const token = readToken();
    const res = await fetch('/api/status', { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (res.status === 401) {
      const entered = window.prompt('Dashboard token');
      if (entered) {
        try {
          sessionStorage.setItem(TOKEN_KEY, entered);
        } catch {
          /* storage unavailable */
        }
        return tick();
      }
      $('pill').textContent = 'token required';
      return;
    }
    render(await res.json());
  } catch {
    $('pill').textContent = 'offline';
    $('pill').className = 'pill bad';
  }
}

tick();
setInterval(tick, 5000);
