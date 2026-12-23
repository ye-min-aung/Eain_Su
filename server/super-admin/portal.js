const byId = (id) => document.getElementById(id);
const signIn = byId('sign-in');
const search = byId('search');
const moderation = byId('moderation');
const moderationForm = byId('moderation-form');
const audit = byId('audit');
const date = new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Yangon' });
const count = new Intl.NumberFormat('en');
let session;
let directory = 'users';
let query = '';
let pages = [null];
let nextCursor = null;
let busy = false;
let target;
let auditUser;
let auditCursor;

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function request(path, { method = 'GET', body, token } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = 'Bearer ' + token;
  let response;
  try {
    response = await fetch('/api/v1' + path, {
      method, headers, body: JSON.stringify(body), cache: 'no-store', credentials: 'omit',
      redirect: 'error', signal: AbortSignal.timeout(75_000),
    });
  } catch {
    throw new Error('Could not reach Eain Su. Try again.');
  }
  if (!response.ok) {
    const result = await response.json().catch(() => null);
    throw new ApiError(response.status, result?.error?.message ?? 'Request failed.');
  }
  return response.status === 204 ? undefined : response.json();
}

function platform(path, options) {
  return request('/super-admin' + path, { ...options, token: session.accessToken });
}

function message(id, text) {
  const element = byId(id);
  element.textContent = text;
  element.hidden = !text;
}

function endSession() {
  const refreshToken = session?.refreshToken;
  session = undefined;
  byId('identity').hidden = true;
  byId('workspace').hidden = true;
  byId('login').hidden = false;
  byId('rows').replaceChildren();
  byId('audit-entries').replaceChildren();
  byId('account').textContent = '';
  byId('totals').textContent = '';
  target = undefined;
  auditUser = undefined;
  moderation.close();
  audit.close();
  moderationForm.reset();
  signIn.reset();
  search.reset();
  if (refreshToken) void request('/auth/logout', { method: 'POST', body: { refreshToken } }).catch(() => {});
}

async function run(operation, { errorId = 'error', progress = 'Working…' } = {}) {
  if (busy) return;
  busy = true;
  const controls = [byId('workspace'), byId('identity'), signIn, moderationForm, audit];
  for (const element of controls) element.inert = true;
  message(errorId, '');
  message('status', progress);
  try {
    await operation();
  } catch (error) {
    if (session && (error.status === 401 || (error.status === 403 && errorId !== 'moderation-error'))) {
      endSession();
      message('error', error.status === 401 ? 'Your session ended. Sign in again.' : error.message);
    } else {
      message(errorId, error.message);
    }
  } finally {
    message('status', '');
    for (const element of controls) element.inert = false;
    busy = false;
  }
}

function button(label, action) {
  const control = document.createElement('button');
  control.type = 'button';
  control.textContent = label;
  control.addEventListener('click', action);
  return control;
}

function renderRows(items) {
  const users = directory === 'users';
  const columns = users ? ['User', 'Households', 'Joined', 'Status', 'Actions'] : ['Household', 'Members', 'Created'];
  byId('columns').replaceChildren(...columns.map((label) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = label;
    return th;
  }));
  byId('rows').replaceChildren(...items.map((item) => {
    const row = document.createElement('tr');
    const name = row.insertCell();
    name.textContent = users ? item.displayName : item.name;
    const detail = document.createElement('small');
    detail.className = 'record-id';
    detail.textContent = users ? item.email : item.id;
    name.append(detail);
    row.insertCell().textContent = count.format(users ? item._count.memberships : item._count.members);
    row.insertCell().textContent = date.format(new Date(item.createdAt));
    if (users) {
      row.insertCell().textContent = item.protectedAccount ? 'Super admin' : item.suspendedAt ? 'Suspended' : 'Active';
      const actions = document.createElement('div');
      actions.className = 'actions';
      actions.append(button('History', () => openAudit(item)));
      if (!item.protectedAccount) {
        actions.append(button(item.suspendedAt ? 'Restore' : 'Suspend', () => openModeration(item)));
      }
      row.insertCell().append(actions);
    }
    return row;
  }));
  byId('empty').hidden = items.length !== 0;
}

async function loadDirectory(nextDirectory, nextQuery, nextPages) {
  const params = new URLSearchParams();
  if (nextQuery) params.set('q', nextQuery);
  if (nextPages.at(-1)) params.set('cursor', nextPages.at(-1));
  const { items, nextCursor: cursor } = await platform('/' + nextDirectory + '?' + params);
  directory = nextDirectory;
  query = nextQuery;
  pages = nextPages;
  nextCursor = cursor;
  const users = directory === 'users';
  byId('users').setAttribute('aria-pressed', String(users));
  byId('households').setAttribute('aria-pressed', String(!users));
  byId('search-label').textContent = users ? 'Search by name, email or ID' : 'Search by name or ID';
  search.elements.q.value = query;
  byId('directory-label').textContent = users ? 'User directory' : 'Household directory';
  byId('previous').disabled = pages.length === 1;
  byId('next').disabled = !nextCursor;
  renderRows(items);
}

function openModeration(user) {
  target = user;
  const restore = Boolean(user.suspendedAt);
  message('moderation-title', (restore ? 'Restore ' : 'Suspend ') + user.displayName + '?');
  message('moderation-description', restore
    ? 'This account will be able to sign in again.'
    : 'This account will be signed out, and access will stay blocked until restored.');
  byId('confirm').textContent = restore ? 'Restore account' : 'Suspend account';
  message('moderation-error', '');
  moderationForm.reset();
  moderation.showModal();
}

async function loadAudit() {
  const params = new URLSearchParams();
  if (auditCursor) params.set('cursor', auditCursor);
  const { items, nextCursor: cursor } = await platform('/users/' + encodeURIComponent(auditUser.id) + '/audit?' + params);
  for (const entry of items) {
    const row = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = (entry.suspended ? 'Suspended' : 'Restored') + ' · ' + date.format(new Date(entry.createdAt));
    const reason = document.createElement('p');
    reason.textContent = entry.reason;
    const actor = document.createElement('small');
    actor.textContent = 'Administrator ID ' + entry.actorId;
    row.append(title, reason, actor);
    byId('audit-entries').append(row);
  }
  auditCursor = cursor;
  byId('older').hidden = !auditCursor;
  message('audit-status', byId('audit-entries').children.length ? '' : 'No moderation history.');
}

function openAudit(user) {
  auditUser = user;
  auditCursor = null;
  message('audit-title', 'History for ' + user.displayName);
  byId('audit-entries').replaceChildren();
  byId('older').hidden = true;
  audit.showModal();
  void run(loadAudit, { errorId: 'audit-status' });
}

signIn.addEventListener('submit', (event) => {
  event.preventDefault();
  const fields = new FormData(signIn);
  void run(async () => {
    session = await request('/auth/login', {
      method: 'POST', body: { email: fields.get('email').trim(), password: fields.get('password') },
    });
    signIn.reset();
    try {
      const overview = await platform('/overview');
      await loadDirectory('users', '', [null]);
      byId('totals').textContent = count.format(overview.users) + ' users · ' + count.format(overview.households) + ' households';
      byId('account').textContent = session.user.email;
      byId('login').hidden = true;
      byId('identity').hidden = false;
      byId('workspace').hidden = false;
    } catch (error) {
      endSession();
      throw error;
    }
  }, { progress: 'Signing in…' });
});

byId('sign-out').addEventListener('click', () => { endSession(); message('error', ''); });
for (const type of ['users', 'households']) {
  byId(type).addEventListener('click', () => void run(() => loadDirectory(type, '', [null])));
}
search.addEventListener('submit', (event) => {
  event.preventDefault();
  void run(() => loadDirectory(directory, search.elements.q.value.trim(), [null]));
});
byId('previous').addEventListener('click', () => void run(() => loadDirectory(directory, query, pages.slice(0, -1))));
byId('next').addEventListener('click', () => void run(() => loadDirectory(directory, query, [...pages, nextCursor])));
byId('older').addEventListener('click', () => void run(loadAudit, { errorId: 'audit-status' }));
byId('cancel').addEventListener('click', () => moderation.close());
for (const dialog of [moderation, audit]) {
  dialog.addEventListener('cancel', (event) => { if (busy) event.preventDefault(); });
}
moderationForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const reason = moderationForm.elements.reason.value.trim();
  if (reason.length < 3) { message('moderation-error', 'Enter a reason of at least three characters.'); return; }
  void run(async () => {
    await platform('/users/' + encodeURIComponent(target.id) + '/status', {
      method: 'PATCH', body: { reason, suspended: !target.suspendedAt },
    });
    await loadDirectory(directory, query, pages);
    moderation.close();
  }, { errorId: 'moderation-error' });
});
signIn.querySelector('button').disabled = false;
