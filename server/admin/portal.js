const byId = (id) => document.getElementById(id);
const signInForm = byId('sign-in');
const signInButton = signInForm.querySelector('button');
const switcher = byId('household');
const memberRows = byId('member-rows');
const search = byId('member-search');
const confirmation = byId('confirmation');
const roles = ['admin', 'member', 'guest'];
const roleLabel = { admin: 'Admin', member: 'Member', guest: 'Guest' };
const date = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeZone: 'Asia/Yangon' });
const money = new Intl.NumberFormat('en');
let session;
let memberships = [];
let selected;
let members = [];
let busy = false;

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function api(path, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  let response;
  try {
    response = await fetch('/api/v1' + path, {
      method, headers, body: JSON.stringify(body), cache: 'no-store',
      credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(75_000),
    });
  } catch {
    throw new Error('Could not reach Eain Su. Check your connection and try again.');
  }
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({}));
    throw new ApiError(response.status, error?.message ?? 'Request failed (HTTP ' + response.status + ').');
  }
  return response.status === 204 ? undefined : response.json();
}

async function request(path, options) {
  const current = session;
  const previous = current.accessToken;
  try {
    return await api(path, { ...options, token: previous });
  } catch (error) {
    if (error.status !== 401) throw error;
  }
  if (current.accessToken === previous) {
    current.refreshing ??= api('/auth/refresh', {
      method: 'POST', body: { refreshToken: current.refreshToken },
    }).then((tokens) => Object.assign(current, tokens)).finally(() => {
      current.refreshing = undefined;
    });
    await current.refreshing;
  }
  return api(path, { ...options, token: current.accessToken });
}

function message(id, value) {
  const element = byId(id);
  element.textContent = value;
  element.hidden = !value;
}

function showSession() {
  byId('login').hidden = Boolean(session);
  byId('workspace').hidden = !session;
  byId('sign-out').parentElement.hidden = !session;
  byId('identity').textContent = session?.user.displayName ?? '';
  if (session) return;
  selected = undefined;
  memberships = [];
  renderHouseholds();
  search.value = '';
  byId('create-form').reset();
  byId('create').open = false;
  message('workspace-error', '');
  message('status', '');
  byId('retry').hidden = true;
  byId('refresh').hidden = true;
}

async function run(operation, { progress = 'Working…', onError } = {}) {
  if (busy) return;
  busy = true;
  byId('workspace').inert = true;
  byId('sign-out').disabled = true;
  signInButton.disabled = true;
  message('login-status', session ? '' : 'Signing in…');
  message('login-error', '');
  message('workspace-error', '');
  if (session) message('status', progress);
  try {
    message('status', (await operation()) ?? '');
  } catch (error) {
    message('status', '');
    if (session && error.status === 401) {
      session = undefined;
      showSession();
      message('login-error', 'Your session ended. Sign in again.');
    } else {
      onError?.();
      message(session ? 'workspace-error' : 'login-error', error.message);
    }
  } finally {
    busy = false;
    byId('workspace').inert = false;
    byId('sign-out').disabled = false;
    signInButton.disabled = false;
    message('login-status', '');
  }
}

function renderHouseholds() {
  switcher.replaceChildren(...memberships.map(({ apartment }) => new Option(apartment.name, apartment.id)));
  if (selected) switcher.value = selected.apartment.id;
  byId('switcher').hidden = memberships.length < 2;
  byId('empty').hidden = !session || Boolean(selected);
  byId('dashboard').hidden = true;
  byId('refresh').hidden = true;
  byId('create').hidden = !session;
  byId('household-name').textContent = selected?.apartment.name ?? 'Household admin';
  message('household-address', selected?.apartment.address ?? '');
  byId('invite-code').textContent = '';
  for (const metric of ['power', 'chores', 'balance']) byId(metric).textContent = '—';
  memberRows.replaceChildren();
  members = [];
}

function apartmentPath() {
  return '/apartments/' + encodeURIComponent(selected.apartment.id);
}

async function loadHouseholds(preferredId = selected?.apartment.id) {
  byId('retry').hidden = true;
  byId('dashboard').hidden = true;
  const { memberships: accountMemberships } = await request('/me');
  memberships = accountMemberships.filter(({ role }) => role === 'admin');
  selected = memberships.find(({ apartment }) => apartment.id === preferredId) ?? memberships[0];
  renderHouseholds();
  if (!selected) return;
  const id = selected.apartment.id;
  const base = apartmentPath();
  const [people, electricity, chores, balances] = await Promise.allSettled([
    request(base + '/members'),
    request(base + '/electricity?limit=1'),
    request(base + '/tasks?status=pending'),
    request(base + '/expenses/balances'),
  ]);
  if (people.status === 'rejected') throw people.reason;
  members = people.value.items;
  if (!members.some(({ user, role }) => user.id === session.user.id && role === 'admin')) {
    selected = undefined;
    memberships = memberships.filter(({ apartment }) => apartment.id !== id);
    renderHouseholds();
    throw new Error('Your admin access to that household changed. Reload households to continue.');
  }
  byId('invite-code').textContent = selected.apartment.inviteCode;
  const power = electricity.value?.current?.status;
  byId('power').textContent = electricity.status === 'rejected' ? 'Unavailable'
    : power === 'online' ? 'Power is on' : power === 'offline' ? 'Power is off' : 'No status recorded';
  byId('chores').textContent = chores.value?.items.length ?? 'Unavailable';
  const total = balances.value?.items.reduce((sum, row) => sum + Math.max(0, -row.balanceMmk), 0);
  byId('balance').textContent = total === undefined ? 'Unavailable' : money.format(total) + ' MMK';
  renderMembers();
  byId('dashboard').hidden = false;
  byId('refresh').hidden = false;
}

function confirmChange(title, description, action, operation) {
  byId('confirm-title').textContent = title;
  byId('confirm-description').textContent = description;
  byId('confirm').textContent = action;
  confirmation.returnValue = 'cancel';
  confirmation.addEventListener('close', () => {
    if (confirmation.returnValue === 'confirm') void run(operation, { onError: showRetry });
  }, { once: true });
  confirmation.showModal();
}

function showRetry() {
  byId('retry').hidden = false;
}

function memberAction(member, options, success) {
  return async () => {
    await request(apartmentPath() + '/members/' + encodeURIComponent(member.user.id), options);
    await loadHouseholds();
    return success;
  };
}

function renderMembers() {
  const query = search.value.trim().toLocaleLowerCase();
  const visible = members.filter(({ user }) => user.displayName.toLocaleLowerCase().includes(query));
  const lastAdmin = members.filter(({ role }) => role === 'admin').length === 1;
  memberRows.replaceChildren(...visible.map((member) => {
    const row = document.createElement('tr');
    const self = member.user.id === session.user.id;
    const name = member.user.displayName;
    row.insertCell().textContent = name + (self ? ' (you)' : '');
    row.insertCell().textContent = date.format(new Date(member.joinedAt));
    const roleCell = row.insertCell();
    const actions = row.insertCell();
    if (self || (member.role === 'admin' && lastAdmin)) {
      roleCell.textContent = roleLabel[member.role];
      actions.textContent = '—';
      return row;
    }
    const select = document.createElement('select');
    select.setAttribute('aria-label', 'Role for ' + name);
    select.replaceChildren(...roles.map((role) => new Option(roleLabel[role], role)));
    select.value = member.role;
    select.addEventListener('change', () => {
      const role = select.value;
      select.value = member.role;
      confirmChange('Change member role?', name + ' will become ' + roleLabel[role].toLowerCase() + '.', 'Change role',
        memberAction(member, { method: 'PATCH', body: { role } }, 'Member role updated.'));
    });
    roleCell.append(select);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', 'Remove ' + name);
    remove.addEventListener('click', () => {
      confirmChange('Remove member?', name + ' will lose access to this household.', 'Remove member',
        memberAction(member, { method: 'DELETE' }, 'Member removed.'));
    });
    actions.append(remove);
    return row;
  }));
  byId('no-results').hidden = visible.length !== 0;
}

signInForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const data = new FormData(signInForm);
  void run(async () => {
    session = await api('/auth/login', {
      method: 'POST', body: { email: data.get('email').trim(), password: data.get('password') },
    });
    signInForm.reset();
    showSession();
    await loadHouseholds();
  }, { onError: () => { if (session) showRetry(); } });
});

byId('sign-out').addEventListener('click', () => {
  const { refreshToken } = session;
  session = undefined;
  showSession();
  signInForm.elements.email.focus();
  void api('/auth/logout', { method: 'POST', body: { refreshToken } }).catch(() => {});
});

function switchHousehold(id) {
  search.value = '';
  byId('dashboard').hidden = true;
  void run(() => loadHouseholds(id), { progress: 'Loading household…', onError: showRetry });
}

switcher.addEventListener('change', () => switchHousehold(switcher.value));
byId('retry').addEventListener('click', () => switchHousehold(switcher.value));
byId('refresh').addEventListener('click', () => switchHousehold(switcher.value));
search.addEventListener('input', renderMembers);
byId('copy').addEventListener('click', () => {
  void run(async () => {
    await navigator.clipboard.writeText(selected.apartment.inviteCode);
    return 'Invite code copied.';
  });
});
byId('rotate').addEventListener('click', () => {
  confirmChange('Replace invite code?', 'The current code will stop working. Existing members will keep access.', 'Replace code', async () => {
    await request(apartmentPath() + '/invite-code/rotate', { method: 'POST' });
    await loadHouseholds();
    return 'Invite code replaced.';
  });
});
byId('create-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = new FormData(form);
  void run(async () => {
    const apartment = await request('/apartments', {
      method: 'POST', body: { name: data.get('name').trim(), address: data.get('address').trim() || null },
    });
    form.reset();
    byId('create').open = false;
    await loadHouseholds(apartment.id);
    return 'Household created.';
  }, { onError: showRetry });
});

signInButton.disabled = false;
