(() => {
  const $ = s => document.querySelector(s);
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

  // ---------- State ----------
  let users = load('users', [
    { id: 1, name: 'Admin', email: 'admin@hearth.com', role: 'Admin' },
    { id: 2, name: 'Asha Rao', email: 'asha@home.com', role: 'Homeowner' }]);
  let devices = load('devices', [
    { id: 1, name: 'Living room light', type: 'Light', compat: 'Zigbee', status: 'Approved', on: false, level: 70 },
    { id: 2, name: 'Bedroom fan', type: 'Fan', compat: 'Wi-Fi', status: 'Approved', on: false, level: 3 },
    { id: 3, name: 'Front door lock', type: 'Lock', compat: 'Z-Wave', status: 'Pending', on: false, level: 0 }]);
  let rules = load('rules', []);
  let settings = load('settings', { name: 'Hearth', unit: 'C', timeout: 30, notify: true });
  let env = { temp: 26, hum: 55, sec: 'Secure' };
  let logs = [];
  let session = null, tick = null;

  const persist = () => { save('users', users); save('devices', devices); save('rules', rules); save('settings', settings); };
  const nextId = a => a.reduce((m, x) => Math.max(m, x.id), 0) + 1;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 2200); };
  const log = m => { logs.unshift(new Date().toLocaleTimeString() + ' – ' + m); logs = logs.slice(0, 20); renderLog(); };
  const temp = c => settings.unit === 'F' ? Math.round(c * 9 / 5 + 32) + '°F' : c + '°C';

  // ---------- Auth & navigation ----------
  const tabs = {
    Admin: [['admin-users', 'Users'], ['admin-devices', 'Devices'], ['admin-settings', 'Settings']],
    Homeowner: [['home-control', 'Control'], ['home-rules', 'Rules'], ['home-monitor', 'Monitor']]
  };
  function show(id) {
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === id));
    document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === id));
    render();
  }
  $('#loginForm').addEventListener('submit', e => {
    e.preventDefault();
    const email = $('#loginEmail').value.trim(), role = $('#loginRole').value;
    const u = users.find(x => x.email.toLowerCase() === email.toLowerCase() && x.role === role);
    if (!u) return toast('No ' + role + ' account found for that email.');
    session = u;
    $('#login').hidden = true; $('#app').hidden = false;
    $('#who').textContent = u.name + ' (' + u.role + ')';
    $('#nav').innerHTML = tabs[role].map(([id, l]) => `<button data-v="${id}">${l}</button>`).join('');
    $('#nav').onclick = e => e.target.dataset.v && show(e.target.dataset.v);
    show(tabs[role][0][0]);
    if (role === 'Homeowner') tick = setInterval(simulate, 4000);
  });
  $('#loginRole').addEventListener('change', e => $('#loginEmail').value = e.target.value === 'Admin' ? 'admin@hearth.com' : 'asha@home.com');
  $('#logout').onclick = () => { clearInterval(tick); session = null; $('#app').hidden = true; $('#login').hidden = false; };

  // ---------- Admin: users ----------
  $('#userForm').addEventListener('submit', e => {
    e.preventDefault();
    const id = +$('#userId').value, d = { name: $('#uName').value.trim(), email: $('#uEmail').value.trim(), role: $('#uRole').value };
    if (id) { Object.assign(users.find(u => u.id === id), d); toast('User updated successfully.'); }
    else { users.push({ id: nextId(users), ...d }); toast('User created successfully.'); }
    resetUserForm(); persist(); render();
  });
  function resetUserForm() { $('#userForm').reset(); $('#userId').value = ''; $('#userSave').textContent = 'Create user'; $('#userCancel').hidden = true; }
  $('#userCancel').onclick = resetUserForm;
  $('#userRows').addEventListener('click', e => {
    const id = +e.target.dataset.id, a = e.target.dataset.a;
    if (a === 'edit') {
      const u = users.find(x => x.id === id);
      $('#userId').value = id; $('#uName').value = u.name; $('#uEmail').value = u.email; $('#uRole').value = u.role;
      $('#userSave').textContent = 'Update user'; $('#userCancel').hidden = false;
    }
    if (a === 'del') {
      if (users.find(u => u.id === id).id === session.id) return toast("You can't delete your own account.");
      users = users.filter(u => u.id !== id); persist(); render(); toast('User deleted successfully.');
    }
  });

  // ---------- Admin: devices ----------
  $('#devForm').addEventListener('submit', e => {
    e.preventDefault();
    devices.push({ id: nextId(devices), name: $('#dName').value.trim(), type: $('#dType').value, compat: $('#dCompat').value, status: 'Pending', on: false, level: 50 });
    e.target.reset(); persist(); render(); toast('Device submitted for review.');
  });
  $('#devRows').addEventListener('click', e => {
    const d = devices.find(x => x.id === +e.target.dataset.id); if (!d) return;
    d.status = e.target.dataset.a === 'ok' ? 'Approved' : 'Rejected'; if (d.status !== 'Approved') d.on = false;
    persist(); render(); toast('Device ' + d.status.toLowerCase() + '.');
  });

  // ---------- Admin: settings ----------
  $('#setForm').addEventListener('submit', e => {
    e.preventDefault();
    settings = { name: $('#sName').value.trim() || 'Hearth', unit: $('#sUnit').value, timeout: +$('#sTimeout').value || 30, notify: $('#sNotify').checked };
    persist(); document.querySelector('.brand').textContent = settings.name; toast('Settings updated successfully.');
  });

  // ---------- Homeowner: device control ----------
  const approved = () => devices.filter(d => d.status === 'Approved');
  function runCommand(id, cmd, val) {
    const d = devices.find(x => x.id === id);
    if (cmd === 'toggle') d.on = !d.on; else d.level = +val;
    persist(); log(`${d.name} ${cmd === 'toggle' ? (d.on ? 'turned on' : 'turned off') : 'set to ' + d.level}`);
    if (cmd === 'toggle') toast(`${d.name} is now ${d.on ? 'on' : 'off'}.`);
    renderCards();
  }
  $('#devCards').addEventListener('click', e => e.target.dataset.id && runCommand(+e.target.dataset.id, 'toggle'));
  $('#devCards').addEventListener('change', e => e.target.type === 'range' && runCommand(+e.target.dataset.id, 'level', e.target.value));

  // ---------- Homeowner: rules ----------
  $('#ruleForm').addEventListener('submit', e => {
    e.preventDefault();
    if (!$('#rDev').value) return toast('Add an approved device first.');
    const c = $('#rCond').value;
    rules.push({ id: nextId(rules), cond: c, val: +$('#rVal').value, dev: +$('#rDev').value, act: $('#rAct').value });
    persist(); renderRules(); toast('Automation rule set up successfully.');
  });
  $('#ruleList').addEventListener('click', e => { if (e.target.dataset.id) { rules = rules.filter(r => r.id !== +e.target.dataset.id); persist(); renderRules(); } });
  const ruleText = r => {
    const c = r.cond.startsWith('security') ? 'security status is Alert' : `temperature is ${r.cond === 'temp>' ? 'above' : 'below'} ${r.val}°C`;
    const d = devices.find(x => x.id === r.dev);
    return `If ${c}, turn ${r.act} ${d ? d.name : '(removed device)'}`;
  };
  function applyRules() {
    rules.forEach(r => {
      const hit = r.cond === 'temp>' ? env.temp > r.val : r.cond === 'temp<' ? env.temp < r.val : env.sec === 'Alert';
      const d = devices.find(x => x.id === r.dev);
      if (hit && d && d.status === 'Approved' && d.on !== (r.act === 'on')) { d.on = r.act === 'on'; log('Rule ran: ' + ruleText(r)); persist(); }
    });
  }

  // ---------- Homeowner: monitor ----------
  function simulate() {
    env.temp = Math.max(16, Math.min(40, env.temp + Math.round(Math.random() * 4 - 2)));
    env.hum = Math.max(30, Math.min(80, env.hum + Math.round(Math.random() * 6 - 3)));
    applyRules(); renderMonitor(); renderCards();
  }
  $('#simAlert').onclick = () => { env.sec = 'Alert'; if (settings.notify) toast('Security alert detected!'); log('Security alert'); applyRules(); renderMonitor(); renderCards(); };
  $('#simClear').onclick = () => { env.sec = 'Secure'; log('Security cleared'); renderMonitor(); };

  // ---------- Rendering ----------
  function renderUsers() {
    $('#userRows').innerHTML = users.map(u => `<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${u.role}</td>
      <td><button class="btn ghost" data-a="edit" data-id="${u.id}">Edit</button><button class="btn danger" data-a="del" data-id="${u.id}">Delete</button></td></tr>`).join('');
  }
  function renderDevices() {
    $('#devRows').innerHTML = devices.map(d => `<tr><td>${esc(d.name)}</td><td>${d.type}</td><td>${d.compat}</td>
      <td><span class="badge ${d.status}">${d.status}</span></td>
      <td><button class="btn primary" data-a="ok" data-id="${d.id}">Approve</button><button class="btn danger" data-a="no" data-id="${d.id}">Reject</button></td></tr>`).join('');
  }
  function renderCards() {
    const list = approved();
    $('#noDev').hidden = list.length > 0;
    $('#devCards').innerHTML = list.map(d => {
      const adj = d.type === 'Light' ? 'Brightness' : d.type === 'Fan' ? 'Speed' : d.type === 'Thermostat' ? 'Target' : null;
      const max = d.type === 'Fan' ? 5 : d.type === 'Thermostat' ? 30 : 100, min = d.type === 'Thermostat' ? 16 : d.type === 'Fan' ? 1 : 0;
      return `<div class="card ${d.on ? 'is-on' : ''}"><div class="switch"><b>${esc(d.name)}</b>
        <button class="btn ${d.on ? 'primary' : 'ghost'}" data-id="${d.id}">${d.on ? 'On' : 'Off'}</button></div>
        <span class="muted">${d.type} · ${d.compat}</span>
        ${adj ? `<label>${adj}: ${d.level}<input type="range" min="${min}" max="${max}" value="${d.level}" data-id="${d.id}"></label>` : ''}</div>`;
    }).join('');
  }
  function renderRules() {
    $('#rDev').innerHTML = approved().map(d => `<option value="${d.id}">${esc(d.name)}</option>`).join('');
    $('#ruleList').innerHTML = rules.length ? rules.map(r => `<li>${esc(ruleText(r))}<button class="btn danger" data-id="${r.id}">Remove</button></li>`).join('')
      : '<li class="muted">No rules yet. Add one above to automate a device.</li>';
  }
  function renderMonitor() {
    $('#mTemp').textContent = temp(env.temp); $('#mHum').textContent = env.hum + '%';
    $('#mSec').textContent = env.sec; $('#mSec').style.color = env.sec === 'Alert' ? 'var(--red)' : 'var(--pine)';
  }
  function renderLog() { $('#log').innerHTML = logs.map(l => `<li>${esc(l)}</li>`).join('') || '<li class="muted">Nothing yet.</li>'; }
  function render() {
    renderUsers(); renderDevices(); renderCards(); renderRules(); renderMonitor(); renderLog();
    $('#sName').value = settings.name; $('#sUnit').value = settings.unit; $('#sTimeout').value = settings.timeout; $('#sNotify').checked = settings.notify;
  }
})();
