import { attachmentMessage, mountChatMedia, reactionOptions, voiceMessage } from './chat-media.js?v=larger-files';
import { flowChrome } from './flow-chrome.js';
import { configuration } from './config.js';
import { staffEmail, staffName } from './staff-identity.js';
import { mountHandoffBeam } from './handoff-beam.js?v=mofid-blue';

const $ = (id) => document.getElementById(id);
const isAdminPage = document.body.dataset.page === 'admin';
const siteUrl = new URL('./', import.meta.url);
const adminUrl = new URL('admin/', siteUrl);
const recoveryKey = 'mofid-ai-projects-password-recovery';
const connected = Boolean(configuration.url && configuration.publishableKey);
const demo = !connected;
const formatDate = new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Tehran' });
const number = new Intl.NumberFormat('fa-IR');
const readFields = 'id,title,description,url,author_id,author_name,created_at,guide_path,status_report_path';
const commentFields = 'id,project_id,parent_id,body,author_name,author_id,created_at,reply_role,has_voice,attachment_name,update_id';
const versionFields = 'id,project_id,title,body,url,created_at,announced_at,version,pdf_path';
const projectPdfBucket = 'ai-project-guides';
const projectPdfs = [
  { id: 'guide', column: 'guide_path', title: 'راهنمای PDF' },
  { id: 'report', column: 'status_report_path', title: 'گزارش وضعیت' },
];
const projectLogos = new Map([
  ['7cf93482-53c2-48b5-aced-5fb29a8119c8', 'ai-workflow.webp'],
  ['56471809-ecf7-463c-8b34-ae5be4498720', 'ai-service-center.webp'],
]);
const feedbackSectionId = 'project-feedback';
const lists = { ai_projects: [], ai_updates: [], ai_comments: [] };
const chatMedia = new Map(Array.from(document.querySelectorAll('.chat-composer'), (form) => [form, mountChatMedia(form)]));
const chatBeams = new Map(Array.from(document.querySelectorAll('.chat-composer'), (form) => [form, mountHandoffBeam(form)]));
const demoUser = { id: 'demo', user_metadata: { user_name: 'عضو نمونه' } };
let client;
let githubEnabled = false;
let recoveringAdmin = false;
let user;
let staffAccount;
let member = false;
let admin = false;
let projectAccess = new Map();
let managedProject;
let managedProjectId;
let staffReplyTarget;
let active;
let editorProject;
let editorVersion;
let mode;
let parent;
let routeVersion = 0;
let activeUpdateId = null;

function make(tag, value, className) {
  const node = document.createElement(tag);
  if (value) node.textContent = value;
  if (className) node.className = className;
  return node;
}

function setMessage(id, message) {
  $(id).textContent = message;
  $(id).hidden = !message;
}

function showEmpty(container, label) {
  container.replaceChildren(make('p', label, 'empty'));
}

function safeLink(value) {
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

function externalLink(node, value) {
  const href = safeLink(value);
  node.hidden = !href;
  if (!href) {
    node.removeAttribute('href');
    return;
  }
  node.href = href;
  node.target = '_blank';
  node.rel = 'noopener noreferrer';
}

function projectUrl(id) {
  const url = new URL(siteUrl);
  if (id) url.searchParams.set('project', id);
  return url.href;
}

function updateUrl(projectId, updateId) {
  const url = new URL(projectUrl(projectId));
  if (updateId) url.searchParams.set('update', updateId);
  return url.href;
}

function name() {
  if (staffAccount) return staffAccount.login_name;
  const label = user?.user_metadata?.name || user?.user_metadata?.user_name;
  return label && label.toLowerCase() !== 'mofid-academy-interview' ? label.slice(0, 100) : 'کاربر';
}

function seedDemo() {
  const recent = (days) => new Date(Date.now() - days * 86400000).toISOString();
  lists.ai_projects = [
    ['sample-rag', 'دستیار پرسش و پاسخ اسناد', 'جست‌وجو و پاسخ‌گویی فارسی بر اساس اسناد یک مجموعه.', 'سارا احمدی', 'https://github.com/topics/retrieval-augmented-generation'],
    ['sample-text', 'تحلیل بازخورد فارسی', 'دسته‌بندی نظرهای فارسی با مدل پردازش زبان طبیعی.', 'علی رضایی', 'https://github.com/topics/persian-nlp'],
    ['sample-vision', 'تشخیص تصویر با مدل سبک', 'آزمایش یک مدل سبک برای طبقه‌بندی تصاویر.', 'مریم کریمی', 'https://github.com/topics/image-classification'],
  ].map(([id, title, description, author_name, url], index) => ({
    id, title, description, author_name, url, author_id: demoUser.id, created_at: recent(index + 1),
  }));
  lists.ai_updates = [{
    id: 'sample-update', project_id: 'sample-rag', title: 'نسخهٔ آزمایشی آماده شد',
    body: 'جست‌وجوی اسناد فارسی اضافه شد و مرحلهٔ بعد ارزیابی کیفیت پاسخ‌هاست.',
    author_name: 'سارا احمدی', created_at: recent(16), version: 'v1.0.0',
  }];
  lists.ai_comments = [{
    id: 'sample-comment', project_id: 'sample-rag', body: 'می‌شود چند سؤال نمونه و جوابشان را به گزارش اضافه کنید؟',
    author_name: 'نیما', created_at: recent(1),
  }];
  reloadDemo();
}

function reloadDemo() {
  try {
    Object.assign(lists, JSON.parse(localStorage.getItem('mofid-ai-projects-demo') || '{}'));
  } catch {
    // The preview still works without browser storage.
  }
}

function saveDemo() {
  try {
    localStorage.setItem('mofid-ai-projects-demo', JSON.stringify(lists));
  } catch {
    // Keep the current in-memory preview available.
  }
}

async function read(table, fields, projectId) {
  if (!client) {
    return lists[table].filter((item) => (!projectId || item.project_id === projectId) && !item.deleted_at);
  }
  let query = client.from(table).select(fields).order('created_at', { ascending: table === 'ai_comments' });
  if (projectId) query = query.eq('project_id', projectId);
  const { data, error } = await query;
  if (error) throw error;
  return data;
}

function checkDemoVersion(projectId, release, ignoredId) {
  const duplicate = lists.ai_updates.some((version) => version.id !== ignoredId &&
    version.project_id === projectId && version.version?.toLowerCase() === release.toLowerCase());
  if (duplicate) throw new Error('ai_version_duplicate');
}

function publishDemo(table, entry) {
  reloadDemo();
  if (table === 'ai_updates') {
    const project = lists.ai_projects.find((item) => item.id === entry.project_id);
    if (!project || !canManage(project)) throw new Error('Permission denied');
    checkDemoVersion(project.id, entry.version);
  }

  const id = crypto.randomUUID();
  const item = { ...entry, id, author_id: user.id, author_name: entry.author_name ?? name(), created_at: new Date().toISOString() };
  if (table === 'ai_comments') {
    const project = lists.ai_projects.find((row) => row.id === item.project_id);
    if (item.parent_id && canManage(project)) item.reply_role = admin ? 'admin' : 'project_team';
    lists[table].push(item);
  } else {
    lists[table].unshift(item);
  }
  saveDemo();
  return item;
}

async function publish(table, entry, fields) {
  if (demo) {
    const item = navigator.locks
      ? await navigator.locks.request('mofid-ai-projects-demo', () => publishDemo(table, entry))
      : publishDemo(table, entry);
    return fields ? item : item.id;
  }
  const { data, error } = await client.from(table).insert(entry).select(fields ?? 'id').single();
  if (error) throw error;
  return fields ? data : data.id;
}

function canManage(project) {
  return Boolean(project && user && !staffAccount?.must_change_password &&
    (admin || project.author_id === user.id || projectAccess.has(project.id)));
}

function canEditVersion(project, version) {
  return Boolean(version && canManage(project) && version.project_id === project.id &&
    (admin || version.author_id === user.id));
}

function projectPdfUrl(path) {
  return client && path ? client.storage.from(projectPdfBucket).getPublicUrl(path).data.publicUrl : '';
}

async function saveProjectPdf(projectId, file, saveReference) {
  if (!(await file.slice(0, 1024).text()).includes('%PDF-')) throw new Error('ai_invalid_pdf');
  const bucket = client.storage.from(projectPdfBucket);
  const path = projectId + '/' + crypto.randomUUID() + '.pdf';
  const { error } = await bucket.upload(path, file, { contentType: 'application/pdf', upsert: false });
  if (error) throw new Error('ai_pdf_upload_failed', { cause: error });
  try {
    return await saveReference(path);
  } catch (error) {
    await bucket.remove([path]).catch(() => {});
    throw error;
  }
}

async function saveProject(id, fields, previousPdf) {
  if (demo) {
    reloadDemo();
    const project = lists.ai_projects.find((row) => row.id === id);
    if (!canManage(project)) throw new Error('Permission denied');
    Object.assign(project, fields);
    saveDemo();
    return;
  }
  let update = client.from('ai_projects').update(fields).eq('id', id);
  if (previousPdf) {
    const { column, path } = previousPdf;
    update = path === null ? update.is(column, null) : update.eq(column, path);
  }
  const { data, error } = await update.select('id').maybeSingle();
  if (error || !data) throw error || new Error('ai_project_changed');
}

async function saveVersion(project, version, fields) {
  if (demo) {
    reloadDemo();
    const current = lists.ai_updates.find((row) => row.id === version.id);
    if (!canEditVersion(project, current) || current.updated_at !== version.updated_at) throw new Error('ai_version_changed');
    checkDemoVersion(project.id, fields.version, version.id);
    Object.assign(current, fields, { updated_at: new Date().toISOString() });
    saveDemo();
    return;
  }
  const { data, error } = await client.from('ai_updates').update(fields)
    .eq('id', version.id).eq('updated_at', version.updated_at).select('id').maybeSingle();
  if (error || !data) throw error || new Error('ai_version_changed');
}

function resetStaffReply() {
  staffReplyTarget = null;
  $('staff-reply-form').reset();
  $('staff-reply-form').hidden = true;
}

function openStaffReply(comment) {
  if ($('staff-reply-body').disabled) return;
  staffReplyTarget = comment.id;
  $('staff-reply-label').textContent = 'پاسخ رسمی به ' + commentName(comment);
  setMessage('discussion-status', '');
  $('staff-reply-form').hidden = false;
  $('staff-reply-body').focus();
}

async function readEditors(projectId) {
  if (!client || !admin) return [];
  const { data, error } = await client.from('ai_project_editors').select('user_id,display_name')
    .eq('project_id', projectId).order('display_name');
  if (error) throw error;
  return data;
}

function syncEditorFields() {
  const hasAccount = Boolean($('editor-account').value);
  $('editor-by-email').hidden = hasAccount;
  $('editor-email').disabled = hasAccount;
  $('editor-name').disabled = hasAccount;
}

async function renderStaffDirectory(version) {
  const { data, error } = await client.from('ai_staff_accounts')
    .select('user_id,login_name,must_change_password').order('login_name');
  if (version !== routeVersion) return;
  if (error) {
    showEmpty($('staff-accounts'), 'فهرست همکاران بارگذاری نشد.');
    return;
  }
  data.sort((a, b) => a.login_name.localeCompare(b.login_name, 'fa'));
  $('staff-count').textContent = number.format(data.length);
  const rows = data.map((account) => {
    const row = make('li', '', 'staff-account-row');
    row.append(make('span', account.login_name));
    if (account.must_change_password) row.append(make('span', 'در انتظار تغییر رمز', 'staff-password-state'));
    return row;
  });
  if (!rows.length) rows.push(make('li', 'هنوز حساب همکاری ساخته نشده است.', 'empty'));
  $('staff-accounts').replaceChildren(...rows);

  const select = $('editor-account');
  const selected = select.value;
  const options = data.map((account) => new Option(account.login_name, account.user_id));
  select.replaceChildren(new Option('افزودن با ایمیل', ''), ...options);
  select.value = data.some((account) => account.user_id === selected) ? selected : '';
  syncEditorFields();
}

async function renderManage(projects, version, requestedId) {
  const owned = projects.filter(canManage);
  const passwordPending = Boolean(staffAccount?.must_change_password);
  const allowed = !recoveringAdmin && !passwordPending && (member || owned.length > 0);
  const canAddStaff = Boolean(allowed && admin && client);
  document.body.classList.toggle('has-dashboard', allowed);
  $('dashboard').hidden = !allowed;
  $('new-project').hidden = !member || !allowed;
  $('new-staff').hidden = !canAddStaff;
  $('staff-directory').hidden = !canAddStaff;
  $('staff-first-password').hidden = !passwordPending;
  $('admin-login').hidden = !client || allowed || recoveringAdmin || passwordPending;
  $('recover-admin').hidden = $('admin-login').hidden;
  $('new-admin-password').hidden = !recoveringAdmin || !admin;
  setMessage('manage-note', !allowed && !recoveringAdmin && !passwordPending && user ? 'برای این حساب دسترسی مدیریت پروژه ثبت نشده است.' : '');
  const nextProject = owned.find((project) => project.id === (requestedId || managedProjectId)) || owned[0];
  $('managed-count').textContent = number.format(owned.length);
  const workspace = $('project-workspace');
  workspace.hidden = !allowed || !nextProject;
  if (!allowed) return;
  const directory = canAddStaff ? renderStaffDirectory(version) : null;
  if (!nextProject) {
    showEmpty($('managed-projects'), 'هنوز پروژه‌ای در پنل شما ثبت نشده است.');
    await directory;
    return;
  }
  const switched = managedProject?.id !== nextProject.id;
  managedProject = nextProject;
  managedProjectId = nextProject.id;
  $('managed-projects').replaceChildren(...owned.map((project) => {
    const button = make('button', project.title, 'dashboard-project');
    button.type = 'button';
    if (project.id === managedProjectId) button.setAttribute('aria-current', 'true');
    button.addEventListener('click', () => {
      if (project.id === managedProjectId) return;
      managedProjectId = project.id;
      workspace.hidden = true;
      render().catch(showFailure);
    });
    return button;
  }));
  if (switched) {
    resetStaffReply();
    $('assign-editor').reset();
    syncEditorFields();
    $('project-editors').replaceChildren();
    $('managed-comments').replaceChildren();
    $('managed-versions').replaceChildren();
    $('managed-version-count').hidden = true;
    ['access-status', 'discussion-status'].forEach((id) => setMessage(id, ''));
  }
  $('managed-title').textContent = nextProject.title;
  $('managed-public-link').href = projectUrl(nextProject.id);
  for (const { id, column } of projectPdfs) {
    const form = $(id + '-upload');
    form.hidden = !client;
    if (switched) {
      form.reset();
      setMessage(id + '-status', '');
    }
    externalLink($('managed-' + id), projectPdfUrl(nextProject[column]));
  }
  $('editor-access').hidden = !client || !admin;
  const [comments, editors, updates] = await Promise.all([
    read('ai_comments', commentFields, nextProject.id),
    readEditors(nextProject.id),
    read('ai_updates', versionFields + ',author_id,updated_at', nextProject.id),
    directory,
  ]);
  if (version !== routeVersion) return;
  renderUpdates($('managed-versions'), updates, nextProject);
  $('managed-version-count').textContent = number.format(updates.length);
  $('managed-version-count').hidden = !updates.length;
  renderDiscussion($('managed-comments'), nextProject.id, comments, openStaffReply, admin ? removeComment : null);
  $('project-editors').replaceChildren(...editors.map((editor) => {
    const row = make('li', '', 'editor-row');
    const button = make('button', 'لغو دسترسی', 'button secondary');
    button.type = 'button';
    button.addEventListener('click', () => revokeEditor(nextProject.id, editor.user_id, button));
    row.append(make('span', editor.display_name), button);
    return row;
  }));
}

async function total(table) {
  if (demo) return (await read(table, 'id')).length;
  const { count, error } = await client.from(table).select('id', { count: 'exact', head: true });
  if (error) throw error;
  return count;
}

function normalize(text) {
  return String(text).normalize('NFKC').toLowerCase().replace(/ي/g, 'ی').replace(/ك/g, 'ک').replace(/\u200c/g, ' ');
}

function applyFlowButton(control, tone = 'link') {
  const label = make('span', control.textContent.trim(), 'flow-label');
  control.classList.add('flow-button');
  control.dataset.flowTone = tone;
  control.replaceChildren(label);
  label.insertAdjacentHTML('beforebegin', flowChrome);
  return label;
}

for (const control of document.querySelectorAll('[data-flow-tone]')) {
  applyFlowButton(control, control.dataset.flowTone);
}

function renderBoard(projects) {
  const query = normalize($('search').value.trim());
  const found = projects.filter((project) => normalize([project.title, project.description, project.author_name].join(' ')).includes(query));
  $('count').textContent = number.format(found.length);
  if (!found.length) {
    showEmpty($('projects'), query ? 'پروژه‌ای پیدا نشد.' : 'هنوز پروژه‌ای ثبت نشده است.');
    return;
  }
  const rows = found.map((project) => {
    const card = $('project-card').content.cloneNode(true);
    const title = card.querySelector('.card-link');
    title.textContent = project.title;
    title.href = projectUrl(project.id);
    const icon = card.querySelector('.project-icon');
    const logo = projectLogos.get(project.id);
    if (logo) {
      const image = make('img');
      image.src = new URL('assets/' + logo, siteUrl).href;
      image.alt = '';
      image.width = 128;
      image.height = 128;
      icon.classList.add('project-logo');
      icon.append(image);
    } else {
      const marks = ['chip', 'network', 'layers', 'orbit'];
      const index = Array.from(project.id).reduce((hash, char) => (hash + char.charCodeAt(0)) % marks.length, 0);
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      const mark = document.createElementNS(svg.namespaceURI, 'use');
      mark.setAttribute('href', new URL('assets/project-marks.svg#' + marks[index], siteUrl).href);
      svg.setAttribute('aria-hidden', 'true');
      svg.append(mark);
      icon.append(svg);
    }
    card.querySelector('.description').textContent = project.description;
    card.querySelector('.date').textContent = formatDate.format(new Date(project.created_at));
    const feedbackUrl = new URL(title.href);
    feedbackUrl.hash = feedbackSectionId;
    card.querySelector('.feedback-link').href = feedbackUrl.href;
    externalLink(card.querySelector('.external'), project.url);
    applyFlowButton(card.querySelector('.external'));
    applyFlowButton(card.querySelector('.feedback-link'), 'chat');
    return card;
  });
  $('projects').replaceChildren(...rows);
}

let replyUpdate = null;
function resetReply() {
  replyUpdate = null;
  parent = null;
  $('comment-label').textContent = 'نظر شما';
  $('cancel-reply').hidden = true;
}

function commentName(comment) {
  return comment.author_name === 'mofid-academy-interview' ? 'مدیر' : comment.author_name;
}

function timeLabel(value) {
  const time = make('time', formatDate.format(new Date(value)), 'date muted');
  time.dateTime = value;
  return time;
}

const discussions = new WeakMap();
const pendingComments = new Map();

const reactionCache = new Map();
const reactionRequests = new Set();
let reactionDevice;

function deviceForReactions() {
  if (reactionDevice) return reactionDevice;
  reactionDevice = crypto.randomUUID();
  try {
    reactionDevice = localStorage.getItem('ai-reaction-device') || reactionDevice;
    localStorage.setItem('ai-reaction-device', reactionDevice);
  } catch {}
  return reactionDevice;
}

function paintReactions(container, projectId) {
  if (discussions.get(container)?.projectId !== projectId) return;
  const totals = reactionCache.get(projectId) ?? [];
  for (const display of container.querySelectorAll('.reaction-totals')) {
    const reactions = totals.filter((row) => row.comment_id === display.dataset.commentId);
    display.replaceChildren(...reactions.map((row) => {
      const chip = make('button', row.emoji + ' ' + number.format(row.total), 'reaction-chip');
      chip.type = 'button';
      chip.setAttribute('aria-label', reactionOptions.get(row.emoji) + '، ' + number.format(row.total));
      chip.setAttribute('aria-pressed', String(row.mine));
      chip.addEventListener('click', () => changeReaction(container, projectId, row.comment_id, row.emoji, chip));
      return chip;
    }));
  }
}

async function readReactions(container, projectId) {
  if (!client) return;
  const { data, error } = await client.rpc('ai_get_reactions', { p_project: projectId, p_device: deviceForReactions() });
  if (error || !Array.isArray(data)) return;
  reactionCache.set(projectId, data);
  paintReactions(container, projectId);
}

async function changeReaction(container, projectId, commentId, emoji, button) {
  if (reactionRequests.has(commentId)) return;
  reactionRequests.add(commentId);
  button.disabled = true;
  try {
    const { error } = await client.rpc('ai_set_reaction', { p_comment: commentId, p_device: deviceForReactions(), p_emoji: emoji });
    if (error) throw error;
    await readReactions(container, projectId);
    button.closest('details')?.removeAttribute('open');
  } catch {
    setMessage(container.id === 'comments' ? 'comment-status' : 'discussion-status', 'واکنش ثبت نشد.');
  } finally {
    reactionRequests.delete(commentId);
    button.disabled = false;
  }
}

function reactionControls(container, projectId, commentId) {
  const group = make('div', '', 'reaction-controls');
  const totals = make('span', '', 'reaction-totals');
  totals.dataset.commentId = commentId;
  const picker = make('details', '', 'reaction-picker');
  const summary = make('summary', '☺', 'reaction-toggle');
  summary.setAttribute('aria-label', 'افزودن واکنش');
  const choices = make('div', '', 'reaction-options');
  for (const [emoji, name] of reactionOptions) {
    const choice = make('button', emoji, 'emoji-option');
    choice.type = 'button';
    choice.setAttribute('aria-label', name);
    choice.addEventListener('click', () => changeReaction(container, projectId, commentId, emoji, choice));
    choices.append(choice);
  }
  picker.append(summary, choices);
  group.append(totals, picker);
  return group;
}

async function readAttachment(commentId) {
  const { data, error } = await client.rpc('ai_get_attachment', { p_comment: commentId }).single();
  if (error || !data) throw error ?? new Error('Attachment unavailable');
  return data;
}

async function readVoice(commentId) {
  const { data, error } = await client.rpc('ai_get_voice', { p_comment: commentId }).single();
  if (error || !data) throw error ?? new Error('Voice unavailable');
  return data;
}

const ownCommentSecrets = new Map();
function commentSecret(id) {
  if (ownCommentSecrets.has(id)) return ownCommentSecrets.get(id);
  try { return localStorage.getItem('ai-comment-owner:' + id); } catch { return null; }
}

function openCommentEditor(row, comment, control, save) {
  if (row.querySelector('.comment-editor')) return;
  const form = make('form', '', 'comment-editor');
  const input = make('textarea');
  input.value = comment.body;
  input.maxLength = 2000;
  input.required = true;
  input.rows = 3;
  input.dir = 'auto';
  input.setAttribute('aria-label', 'متن پیام');
  const buttons = make('div', '', 'actions');
  const submit = make('button', 'ذخیره', 'button primary');
  submit.type = 'submit';
  const cancel = make('button', 'لغو', 'button secondary');
  cancel.type = 'button';
  const body = row.querySelector(':scope > p');
  if (body) body.hidden = true;
  control.disabled = true;
  const close = () => {
    form.remove();
    if (body) body.hidden = false;
    control.disabled = false;
    control.focus();
  };
  cancel.addEventListener('click', close);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const text = input.value.trim();
    if (!text) { input.focus(); return; }
    if (text === comment.body) { close(); return; }
    cancel.disabled = true;
    input.readOnly = true;
    await save(text, submit);
    if (form.isConnected) {
      cancel.disabled = false;
      input.readOnly = false;
      input.focus();
    }
  });
  buttons.append(submit, cancel);
  form.append(input, buttons);
  row.insertBefore(form, row.querySelector(':scope > .comment-actions, :scope > .chat-actions'));
  input.focus();
}

async function manageOwnComment(container, comment, secret, deleting, control, body = null) {
  if (deleting && !confirm('این پیام حذف شود؟')) return;
  control.disabled = true;
  try {
    const { data, error } = await client.rpc('ai_manage_own_comment', {
      p_comment: comment.id, p_secret: secret, p_body: body, p_delete: deleting,
    });
    if (error || !data) throw error ?? new Error('Comment unavailable');
    const discussion = discussions.get(container);
    if (discussion?.projectId !== comment.project_id) return;
    const comments = deleting ? discussion.comments.filter((item) => item.id !== comment.id)
      : discussion.comments.map((item) => item.id === comment.id ? { ...item, body } : item);
    renderDiscussion(container, discussion.projectId, comments, discussion.onReply, discussion.onRemove);
  } catch {
    setMessage(container.id === 'comments' ? 'comment-status' : 'discussion-status', 'تغییر پیام انجام نشد.');
    control.disabled = false;
  }
}

function commentActionIcon(label, deleting) {
  const control = make('button', '', deleting ? 'reply-link remove-comment' : 'reply-link');
  control.type = 'button';
  control.title = label;
  control.setAttribute('aria-label', label);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.cssText = 'width:16px;height:16px;vertical-align:middle';
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', deleting
    ? 'M3 6h18M8 6V4h8v2m3 0-1 14H6L5 6m5 4v6m4-6v6'
    : 'm4 16 12-12a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Zm10-10 3 3');
  svg.append(path);
  control.append(svg);
  return control;
}

function renderDiscussion(container, projectId, comments, onReply, onRemove) {
  discussions.set(container, { projectId, comments, onReply, onRemove });
  const confirmedIds = new Set(comments.map((comment) => comment.id));
  comments = [...comments, ...Array.from(pendingComments.values()).filter((comment) =>
    comment.project_id === projectId && !confirmedIds.has(comment.id))];
  const count = container.parentElement.querySelector('.chat-count');
  count.hidden = !comments.length;
  count.textContent = number.format(comments.length) + ' پیام';
  if (!comments.length) {
    showEmpty(container, 'هنوز نظری ثبت نشده است.');
    return;
  }
  const previousScroll = container.scrollTop;
  const entries = new Map();
  const thread = make('ol', '', 'comment-thread');
  if (!container.querySelector('.comment-thread')) thread.classList.add('chat-thread-enter');
  for (const comment of comments) {
    const item = make('li', '', 'thread-item');
    item.id = 'comment-' + comment.id;
    const author = commentName(comment);
    const message = make('div', '', 'chat-row');
    message.dataset.speaker = comment.reply_role ? 'team' : 'visitor';
    const avatar = make('span', Array.from(author.trim())[0] || '؟', 'chat-avatar');
    avatar.setAttribute('aria-hidden', 'true');
    const row = make('article', '', 'entry chat-bubble');
    const meta = make('div', '', 'comment-meta');
    const sender = make('strong');
    sender.append(make('bdi', author));
    meta.append(sender, timeLabel(comment.created_at));
    if (comment.reply_role) {
      meta.append(make('span', comment.reply_role === 'admin' ? 'پاسخ مدیر' : 'پاسخ تیم پروژه', 'reply-badge'));
    }
    row.append(meta);
    if (comment.update_id) {
      const updateLink = make('a', 'پاسخ به آپدیت ↗', 'reply-link');
      updateLink.href = isAdminPage
        ? projectUrl(projectId) + '#update-' + comment.update_id
        : '#update-' + comment.update_id;
      row.append(updateLink);
    }

    const messageBody = make('p', comment.body);
    messageBody.dir = 'auto';
    if (!(comment.has_voice && comment.body === 'پیام صوتی') &&
        !(comment.attachment_name && comment.body === 'پیوست فایل')) row.append(messageBody);
    if (comment.has_voice) row.append(voiceMessage(comment, readVoice));
    if (comment.attachment_name) row.append(attachmentMessage(comment, readAttachment));
    const actions = make('div', '', 'comment-actions');
    if (comment.delivery) {
      const status = make('span', comment.delivery === 'sending' ? 'در حال ارسال' : 'ارسال ناموفق', 'comment-delivery');
      status.setAttribute('role', 'status');
      actions.append(status);
      if (comment.delivery === 'failed') {
        const retry = make('button', 'ارسال مجدد', 'reply-link comment-retry');
        retry.type = 'button';
        retry.addEventListener('click', () => {
          void deliverComment(container, comment);
        });
        actions.append(retry);
      }
    } else {
      const reply = make('button', '↩', 'reply-link');
      reply.setAttribute('aria-label', 'پاسخ');
      reply.title = 'پاسخ';
      reply.type = 'button';
      reply.addEventListener('click', () => onReply(comment));
      actions.append(reply);
      const secret = client && commentSecret(comment.id);
      const ownsMessage = client && (secret || (user && comment.author_id === user.id));
      if (ownsMessage) {
        for (const [label, deleting] of [['ویرایش پیام', false], ['حذف پیام', true]]) {
          const action = commentActionIcon(label, deleting);
          action.addEventListener('click', () => {
            if (deleting) void manageOwnComment(container, comment, secret, true, action);
            else openCommentEditor(row, comment, action,
              (body, submit) => manageOwnComment(container, comment, secret, false, submit, body));
          });
          actions.append(action);
        }
      }
      if (onRemove && !ownsMessage) {
        const remove = commentActionIcon('حذف نظر', true);
        remove.addEventListener('click', () => onRemove(comment, remove));
        actions.append(remove);
      }
    }
    if (!comment.delivery && client) actions.append(reactionControls(container, projectId, comment.id));
    row.append(actions);
    message.append(avatar, row);
    item.append(message);
    entries.set(comment.id, { item });
  }
  for (const comment of comments) {
    const entry = entries.get(comment.id);
    const previous = entries.get(comment.parent_id);
    if (!previous) {
      thread.append(entry.item);
      continue;
    }
    if (!previous.replies) {
      previous.replies = make('ol', '', 'comment-children');
      previous.item.append(previous.replies);
    }
    previous.replies.append(entry.item);
  }
  container.replaceChildren(thread);
  container.scrollTop = previousScroll;
  paintReactions(container, projectId);
  if (client && !reactionCache.has(projectId)) void readReactions(container, projectId).catch(() => {});
}

const sendConfirmations = new WeakMap();

function launchCommentPlane(button) {
  const plane = button.querySelector('.send-plane');
  const bounds = plane.getBoundingClientRect();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches && bounds.width && plane.animate) {
    const size = 30;
    const distance = Math.min(136, Math.max(35, window.innerWidth - bounds.right - size));
    const copy = plane.cloneNode(true);
    copy.classList.add('send-flight');
    copy.setAttribute('aria-hidden', 'true');
    Object.assign(copy.style, {
      left: (bounds.left + (bounds.width - size) / 2) + 'px',
      top: (bounds.top + (bounds.height - size) / 2) + 'px',
      width: size + 'px', height: size + 'px',
    });
    document.body.append(copy);
    const frames = Array.from({ length: 17 }, (_, index) => {
      const t = index / 16;
      const x = distance * (.75 * t + .25 * t * t);
      const y = -96 * t * t;
      const heading = Math.atan2(-192 * t, distance * (.75 + .5 * t));
      return {
        transform: `translate(${x}px,${y}px) rotate(${heading}rad) scale(${1 - .25 * t})`,
        opacity: Math.min(1, (1 - t) / .26),
      };
    });
    copy.animate(frames, { duration: 850, easing: 'cubic-bezier(.22,.65,.38,1)' })
      .finished.then(() => copy.remove(), () => copy.remove());
  }
}

function finishCommentSend(button, success) {
  clearTimeout(sendConfirmations.get(button));
  const label = button.querySelector('.send-label');
  if (!success) {
    delete button.dataset.sent;
    label.textContent = button.getAttribute('aria-label');
    return;
  }
  button.dataset.sent = 'true';
  label.textContent = 'ارسال شد';
  sendConfirmations.set(button, setTimeout(() => {
    delete button.dataset.sent;
    label.textContent = button.getAttribute('aria-label');
    sendConfirmations.delete(button);
  }, 1600));
}

function updateDiscussion(container, draft, saved, reveal = false) {
  const discussion = discussions.get(container);
  if (discussion?.projectId !== draft.project_id) return;
  const comments = saved
    ? [...discussion.comments.filter((comment) => comment.id !== saved.id), saved]
    : discussion.comments;
  renderDiscussion(container, discussion.projectId, comments, discussion.onReply, discussion.onRemove);
  if (!reveal) return;
  const message = $('comment-' + (saved?.id ?? draft.id));
  if (!message || !container.contains(message)) return;
  message.classList.add('chat-message-new');
  const row = message.firstElementChild.getBoundingClientRect();
  const viewport = container.getBoundingClientRect();
  const offset = row.bottom > viewport.bottom ? row.bottom - viewport.bottom + 12
    : row.top < viewport.top ? row.top - viewport.top - 12 : 0;
  if (offset) container.scrollBy({ top: offset, behavior: 'instant' });
}

function createCommentDraft(entry, replyRole) {
  return { ...entry, id: crypto.randomUUID(), secret: crypto.randomUUID(), created_at: new Date().toISOString(), reply_role: replyRole };
}

async function deliverComment(container, draft) {
  if (pendingComments.get(draft.id)?.delivery === 'sending') return false;
  const { id, project_id, parent_id, author_name, body } = draft;
  const entry = { project_id, parent_id, author_name, body };
  pendingComments.set(id, { ...draft, delivery: 'sending' });
  updateDiscussion(container, draft, null, true);
  try {
    let saved;
    if (client) {
      const { data, error } = await client.rpc('ai_post_managed_comment', {
        p_project: project_id, p_parent: parent_id, p_update: draft.update_id ?? null,
        p_name: author_name, p_body: body, p_secret: draft.secret,
        p_kind: draft.attachment ? 'attachment' : draft.voice ? 'voice' : 'text',
        p_mime: draft.attachment?.mime ?? draft.voice?.mime ?? null,
        p_data: draft.attachment?.payload ?? draft.voice?.audio ?? null,
        p_filename: draft.attachment?.name ?? null,
      }).single();
      if (error || !data) throw error ?? new Error('Comment unavailable');
      saved = data;
      ownCommentSecrets.set(saved.id, draft.secret);
      try { localStorage.setItem('ai-comment-owner:' + saved.id, draft.secret); } catch {}
    } else {
      saved = await publish('ai_comments', { ...entry, update_id: draft.update_id,
        has_voice: Boolean(draft.voice), voice: draft.voice, attachment_name: draft.attachment?.name,
        attachment: draft.attachment }, commentFields);
    }
    pendingComments.delete(id);
    updateDiscussion(container, draft, saved, true);
    return true;
  } catch {
    pendingComments.set(id, { ...draft, delivery: 'failed' });
    updateDiscussion(container, draft);
    return false;
  }
}

function renderUpdates(container, updates, project) {
  if (!updates.length) {
    showEmpty(container, project ? 'هنوز نسخه‌ای ثبت نشده است.' : 'هنوز گزارشی ثبت نشده است.');
    return;
  }
  const timeline = make('ol', '', 'version-timeline');
  const timestamp = (update) => update.announced_at || update.created_at;
  const sorted = [...updates].sort((a, b) => Date.parse(timestamp(b)) - Date.parse(timestamp(a)));
  for (const update of sorted) {
    const row = make('li', '', 'entry version-entry');
    const title = make('h3', update.title);
    if (update.version) {
      const badge = make('bdi', update.version, 'version');
      badge.dir = 'ltr';
      title.append(badge);
    }
    row.append(timeLabel(timestamp(update)), title, make('p', update.body));
    row.id = 'update-' + update.id;
    if (project) {
      const thread = make('a', 'گفت‌وگوی این نسخه ↗', 'version-thread-link');
      thread.href = updateUrl(project.id, update.id);
      row.append(thread);
    }
    const links = make('div', '', 'actions version-links');
    if (!project) {
      const reply = make('button', '↩', 'reply-link');
      reply.type = 'button';
      reply.setAttribute('aria-label', 'پاسخ به آپدیت ' + update.title);
      reply.addEventListener('click', () => {
        if ($('comment-body').disabled) return;
        parent = null;
        replyUpdate = update;
        $('comment-label').textContent = 'پاسخ به آپدیت ' + update.title;
        $('cancel-reply').hidden = false;
        (user || $('comment-name').value.trim() ? $('comment-body') : $('comment-name')).focus();
      });
      links.append(reply);
    }

    const link = make('a', 'لینک گزارش ↗', 'external');
    externalLink(link, update.url);
    if (!link.hidden) links.append(link);
    const pdfs = Array.isArray(update.pdfs) ? update.pdfs : [];
    if (update.pdf_path) pdfs.unshift({ title: 'PDF نسخه', path: update.pdf_path });
    for (const pdf of pdfs) {
      const attachment = make('a', (pdf.title || 'PDF نسخه') + ' ↗', 'external pdf-version-link');
      externalLink(attachment, safeLink(pdf.url) || projectPdfUrl(pdf.path));
      if (!attachment.hidden) links.append(attachment);
    }
    if (project && canEditVersion(project, update)) {
      const edit = make('button', 'ویرایش نسخه', 'button secondary version-edit');
      edit.type = 'button';
      applyFlowButton(edit, 'version');
      edit.setAttribute('aria-label', 'ویرایش نسخه ' + (update.version || update.title));
      edit.addEventListener('click', () => openEditor('edit-version', project, update));
      links.append(edit);
    }
    if (links.childElementCount) row.append(links);
    timeline.append(row);
  }
  container.replaceChildren(timeline);
}

function renderDetail(project, updates, comments) {
  const heading = make('h1', project.title);
  const description = make('p', project.description, 'description');
  
  const actions = make('div', '', 'actions');
  const source = make('a', 'باز کردن لینک پروژه ↗', 'button primary');
  externalLink(source, project.url);
  applyFlowButton(source);
  actions.append(source);
  for (const { column, title } of projectPdfs) {
    const link = make('a', title + ' ↗', 'button secondary');
    externalLink(link, projectPdfUrl(project[column]));
    applyFlowButton(link, column === 'status_report_path' ? 'report' : 'link');
    actions.append(link);
  }
  const share = make('button', 'کپی لینک صفحه', 'button secondary');
  const shareLabel = applyFlowButton(share, 'copy');
  share.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(projectUrl(project.id));
      shareLabel.textContent = 'کپی شد';
    } catch {
      setMessage('alert', 'لینک صفحه را از نوار آدرس کپی کنید.');
    }
  });
  actions.append(share);
  $('project-header').replaceChildren(heading, description, actions);
  const updateLink = $('new-update');
  const updateUrl = new URL(adminUrl);
  updateUrl.searchParams.set('project', project.id);
  updateLink.href = updateUrl.href;
  updateLink.hidden = !canManage(project);

  renderUpdates($('updates'), updates, project);
  const scopedComments = activeUpdateId
    ? comments.filter((comment) => comment.update_id === activeUpdateId)
    : comments.filter((comment) => !comment.update_id);
  renderDiscussion($('comments'), project.id, scopedComments, (comment) => {
    if ($('comment-body').disabled) return;
    replyUpdate = null;
    parent = comment.id;
    $('comment-label').textContent = 'پاسخ به ' + commentName(comment);
    setMessage('comment-status', '');
    $('cancel-reply').hidden = false;
    const nameField = $('comment-name');
    (user || nameField.value.trim() ? $('comment-body') : nameField).focus();
  });
}

async function render() {
  const version = ++routeVersion;
  setMessage('alert', '');
  if (demo) reloadDemo();
  const url = new URL(location.href);
  const id = url.searchParams.get('project');
  activeUpdateId = url.searchParams.get('update');
  $('account-name').textContent = user ? name() : '';
  const commentNameField = $('comment-name');
  if (commentNameField) {
    commentNameField.closest('.chat-name').hidden = Boolean(user);
    commentNameField.disabled = Boolean(user);
    commentNameField.required = !user;
  }
  $('sign-out').hidden = !client || !user;
  if (isAdminPage) {
    const projects = user && !recoveringAdmin && !staffAccount?.must_change_password ? await read('ai_projects', readFields) : [];
    if (version !== routeVersion) return;
    await renderManage(projects, version, id);
    if (version !== routeVersion) return;
    const selected = id && projects.find((project) => project.id === id && canManage(project));
    if (selected) {
      url.searchParams.delete('project');
      history.replaceState(null, '', url.href);
      openEditor('update', selected);
    }
    return;
  }
  $('search-box').hidden = Boolean(id);
  $('back').href = projectUrl();
  $('sign-in').hidden = Boolean(id) || !githubEnabled || Boolean(user);
  const projectChanged = id !== active?.id;
  if (projectChanged) {
    resetReply();
    $('comment-body').value = '';
    $('comments').replaceChildren();
    setMessage('comment-status', '');
  }
  const projects = await read('ai_projects', readFields);
  if (version !== routeVersion) return;
  active = projects.find((project) => project.id === id);
  applyPageTheme(Boolean(active));
  $('board').hidden = Boolean(active);
  $('detail').hidden = !active;
  if (!active) {
    if (id) setMessage('alert', 'این پروژه پیدا نشد.');
    $('search').oninput = () => renderBoard(projects);
    renderBoard(projects);
    const counts = await Promise.all(['ai_projects', 'ai_updates', 'ai_comments'].map(total));
    if (version !== routeVersion) return;
    ['total-projects', 'total-updates', 'total-comments'].forEach((key, index) => {
      $(key).textContent = number.format(counts[index]);
    });
    document.title = 'AI Projects | آکادمی مفید';
    return;
  }
  const project = active;
  const [updates, comments] = await Promise.all([
    read('ai_updates', versionFields, id),
    read('ai_comments', commentFields, id),
  ]);
  let pdfRows = [];
  if (client && updates.length) {
    const result = await client.from('ai_update_pdfs').select('id,update_id,title,url,created_at')
      .in('update_id', updates.map((update) => update.id)).order('created_at');
    if (result.error) throw result.error;
    pdfRows = result.data || [];
  }
  if (version !== routeVersion) return;
  document.title = project.title + ' | آکادمی مفید';
  const pdfsByUpdate = new Map();
  for (const pdf of pdfRows) {
    const rows = pdfsByUpdate.get(pdf.update_id) || [];
    rows.push(pdf);
    pdfsByUpdate.set(pdf.update_id, rows);
  }
  updates.forEach((update) => { update.pdfs = pdfsByUpdate.get(update.id) || []; });
  renderDetail(project, updates, comments);
  if (projectChanged && url.hash === '#' + feedbackSectionId) {
    $(feedbackSectionId).scrollIntoView({ block: 'start' });
  }
}

function showFailure() {
  setMessage('alert', 'ارتباط برقرار نشد. لطفاً دوباره تلاش کنید.');
}

function localDateTimeValue(value) {
  if (!value) return '';
  const time = new Date(value);
  return new Date(time.getTime() - time.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function resetVersionPdfRows() {
  const list = $('version-pdf-list');
  if (!list) return;
  list.replaceChildren();
  addVersionPdfRow();
}
function addVersionPdfRow() {
  const list = $('version-pdf-list');
  if (!list) return;
  const row = document.createElement('div');
  row.className = 'version-pdf-row';
  row.innerHTML = '<input class="version-pdf-title" placeholder="عنوان PDF" maxlength="160"><div class="pdf-picker"><input class="version-pdf-file" type="file" accept=".pdf,application/pdf"><div class="pdf-picker-display" aria-hidden="true"><span class="pdf-picker-action">انتخاب PDF</span><span class="pdf-filename">فایلی انتخاب نشده</span></div></div>';
  const input = row.querySelector('.version-pdf-file');
  const label = row.querySelector('.pdf-filename');
  input.addEventListener('change', () => { label.textContent = input.files[0]?.name || 'فایلی انتخاب نشده'; });
  list.append(row);
}

function openEditor(kind, project, version) {
  if (recoveringAdmin || staffAccount?.must_change_password || (kind === 'project' ? !member : !canManage(project))) return;
  if (kind === 'edit-version' && !canEditVersion(project, version)) return;
  const isUpdate = kind === 'update' || kind === 'edit-version';
  mode = kind;
  editorProject = project;
  editorVersion = version;
  $('editor-form').reset();
  resetVersionPdfRows();
  setMessage('editor-error', '');
  $('editor-title').textContent = { project: 'ثبت پروژه', edit: 'ویرایش پروژه', update: 'ثبت نسخه', 'edit-version': 'ویرایش نسخه' }[kind];
  $('editor-submit').querySelector('.flow-label').textContent = kind === 'edit' || version ? 'ذخیرهٔ تغییرات' : 'انتشار';
  $('body-label').textContent = isUpdate ? 'تغییرات نسخه' : 'توضیح پروژه';
  $('url-label').textContent = isUpdate ? 'لینک نسخه (اختیاری)' : 'لینک پروژه (اختیاری)';
  $('version-field').hidden = !isUpdate;
  $('version-pdf-field').hidden = !isUpdate || !client;
  $('version-pdf-label').textContent = version?.pdf_path ? 'PDF جایگزین (اختیاری)' : 'فایل PDF نسخه (اختیاری)';
  externalLink($('version-current-pdf'), projectPdfUrl(version?.pdf_path));
  $('entry-version').required = isUpdate;
  if (kind === 'edit') {
    $('entry-title').value = project.title;
    $('entry-body').value = project.description;
    $('entry-url').value = project.url ?? '';
  }
  if (version) {
    $('entry-title').value = version.title;
    $('entry-body').value = version.body;
    $('entry-url').value = version.url ?? '';
    $('entry-version').value = version.version ?? '';
    $('entry-time').value = localDateTimeValue(version.announced_at);
  }
  $('editor').showModal();
}

$('add-version-pdf')?.addEventListener('click', addVersionPdfRow);
$('new-project')?.addEventListener('click', () => openEditor('project'));
$('edit-project')?.addEventListener('click', () => openEditor('edit', managedProject));
$('publish-version')?.addEventListener('click', () => openEditor('update', managedProject));
$('close-editor')?.addEventListener('click', () => $('editor').close());
$('editor')?.addEventListener('cancel', (event) => {
  if ($('editor-submit').disabled) event.preventDefault();
});
$('cancel-reply')?.addEventListener('click', resetReply);
$('project-header')?.setAttribute('aria-live', 'polite');

for (const picker of document.querySelectorAll('.pdf-picker')) {
  const input = picker.querySelector('input[type=file]');
  const name = picker.querySelector('.pdf-filename');
  const updateName = () => { name.textContent = input.files[0]?.name || 'فایلی انتخاب نشده'; };
  input.addEventListener('change', updateName);
  input.form.addEventListener('reset', () => queueMicrotask(updateName));
}

$('editor-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = event.submitter;
  const kind = mode;
  const project = editorProject;
  const version = editorVersion;
  const isUpdate = kind === 'update' || kind === 'edit-version';
  if (!submit || submit.disabled || (isUpdate && !canManage(project))) return;
  if (kind === 'edit-version' && !canEditVersion(project, version)) return;
  const pdfFiles = isUpdate && client ? [...document.querySelectorAll('.version-pdf-row')].map((row) => ({ title: row.querySelector('.version-pdf-title')?.value.trim(), file: row.querySelector('.version-pdf-file')?.files[0] })).filter((item) => item.file) : [];
  const file = pdfFiles[0]?.file || null;
  const values = new FormData(event.currentTarget);
  const title = values.get('title').trim();
  const body = values.get('body').trim();
  const release = values.get('version').trim();
  const rawUrl = values.get('url').trim();
  const url = safeLink(rawUrl) || null;
  const announcement = values.get('announcement');
  const announcedAt = announcement ? new Date(announcement) : null;
  if (!title || !body || (isUpdate && !release) || (rawUrl && !url)) {
    setMessage('editor-error', 'عنوان، توضیح و لینک را بررسی کنید.');
    return;
  }
  if (announcedAt && Number.isNaN(announcedAt.getTime())) {
    setMessage('editor-error', 'تاریخ و ساعت را بررسی کنید.');
    return;
  }
  const cancel = $('close-editor');
  const submitLabel = submit.querySelector('.flow-label');
  const submitText = submitLabel.textContent;
  submit.disabled = true;
  cancel.disabled = true;
  if (file) submitLabel.textContent = 'در حال بارگذاری…';
  setMessage('editor-error', '');
  try {
    if (kind === 'project') {
      const id = await publish('ai_projects', { title, description: body, url });
      location.assign(projectUrl(id));
      return;
    }
    if (kind === 'edit') {
      await saveProject(project.id, { title, description: body, url });
    } else {
      const timestamp = version && announcement === localDateTimeValue(version.announced_at)
        ? version.announced_at : announcedAt?.toISOString() ?? null;
      const entry = { title, body, url, version: release, announced_at: timestamp };
      const save = (path) => {
        const fields = path ? { ...entry, pdf_path: path } : entry;
        return version ? saveVersion(project, version, fields) : publish('ai_updates', { ...fields, project_id: project.id }, 'id');
      };
      let savedVersionId = version?.id || null;
      if (file) {
        const saved = await saveProjectPdf(project.id, file, save);
        savedVersionId = saved?.id || saved || savedVersionId;
        if (version?.pdf_path) await client.storage.from(projectPdfBucket).remove([version.pdf_path]).catch(() => {});
      } else {
        const saved = await save();
        savedVersionId = saved?.id || saved || savedVersionId;
      }
      if (savedVersionId && pdfFiles.length) {
        for (const item of pdfFiles.slice(file ? 1 : 0)) {
          const path = await saveProjectPdf(project.id, item.file, (uploadedPath) => uploadedPath);
          const result = await client.from('ai_update_pdfs').insert({ update_id: savedVersionId, title: item.title || item.file.name.replace(/\\.pdf$/i, ''), url: projectPdfUrl(path), author_id: user.id });
          if (result.error) throw result.error;
        }
      }
    }
    $('editor').close();
    await render().catch(showFailure);
    setMessage('manage-note', {
      edit: 'تغییرات پروژه ذخیره شد.',
      update: 'نسخه منتشر شد.',
      'edit-version': 'تغییرات نسخه ذخیره شد.',
    }[kind]);
  } catch (error) {
    if (!$('editor').open) showFailure();
    else if (error.message === 'ai_version_duplicate' || error.code === '23505') setMessage('editor-error', 'این شمارهٔ نسخه قبلاً ثبت شده است.');
    else if (error.message === 'ai_version_changed') {
      setMessage('editor-error', 'نسخه تغییر کرده است. پنجره را ببندید و نسخه را دوباره باز کنید.');
      await render().catch(showFailure);
    }
    else if (error.message === 'ai_invalid_pdf') setMessage('editor-error', 'یک فایل PDF معتبر انتخاب کنید.');
    else if (error.message === 'ai_pdf_upload_failed') setMessage('editor-error', 'بارگذاری PDF انجام نشد. دوباره تلاش کنید.');
    else setMessage('editor-error', 'انتشار انجام نشد. دوباره تلاش کنید.');
  } finally {
    submit.disabled = false;
    submitLabel.textContent = submitText;
    cancel.disabled = false;
  }
});

async function uploadProjectPdf(event, { id, column, title }) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = event.submitter;
  const project = managedProject;
  const input = $(id + '-file');
  const file = input.files[0];
  if (!client || !canManage(project) || !file || !button || button.disabled) return;
  const status = id + '-status';
  const previous = project[column] ?? null;
  button.disabled = true;
  setMessage(status, 'در حال بارگذاری…');
  try {
    await saveProjectPdf(project.id, file, (path) => saveProject(project.id, { [column]: path }, { column, path: previous }));
    if (previous) {
      await client.storage.from(projectPdfBucket).remove([previous]).catch(() => {});
    }
    if (managedProjectId === project.id) {
      if (input.files[0] === file) form.reset();
      await render().catch(showFailure);
      if (managedProjectId === project.id) setMessage(status, title + ' منتشر شد.');
    }
  } catch (error) {
    if (managedProjectId === project.id) {
      const messages = {
        ai_invalid_pdf: 'یک فایل PDF معتبر انتخاب کنید.',
        ai_project_changed: 'فایل تغییر کرده است. پروژه را دوباره باز کنید و تلاش کنید.',
      };
      setMessage(status, messages[error.message] || 'بارگذاری فایل انجام نشد. دوباره تلاش کنید.');
    }
  } finally {
    button.disabled = false;
  }
}

for (const pdf of projectPdfs) $(pdf.id + '-upload')?.addEventListener('submit', (event) => uploadProjectPdf(event, pdf));

$('editor-account')?.addEventListener('change', syncEditorFields);
$('assign-editor')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const project = managedProject;
  if (!admin || !client || !project) return;
  const accountId = $('editor-account').value;
  const editorName = $('editor-name');
  editorName.value = editorName.value.trim();
  if (!event.currentTarget.reportValidity()) return;
  const button = event.submitter;
  button.disabled = true;
  try {
    const { error } = accountId
      ? await client.rpc('ai_assign_staff_editor', { p_project_id: project.id, p_staff_id: accountId })
      : await client.rpc('ai_assign_project_editor', {
        p_project_id: project.id,
        p_email: $('editor-email').value.trim(),
        p_name: editorName.value,
      });
    if (error) throw error;
    if (managedProjectId === project.id) {
      $('assign-editor').reset();
      syncEditorFields();
      await render();
      if (managedProjectId === project.id) setMessage('access-status', 'دسترسی همکار ثبت شد.');
    }
  } catch (error) {
    if (managedProjectId === project.id) {
      const messages = {
        ai_editor_not_found: accountId ? 'حساب همکار پیدا نشد.' : 'همکار باید یک‌بار با این ایمیل وارد سایت شود.',
        ai_editor_ambiguous: 'با این ایمیل چند حساب پیدا شد.',
      };
      setMessage('access-status', messages[error.message] || 'ثبت دسترسی انجام نشد.');
    }
  } finally {
    button.disabled = false;
  }
});

async function revokeEditor(projectId, userId, button) {
  if (!admin || !client) return;
  button.disabled = true;
  try {
    const { error } = await client.from('ai_project_editors').delete().eq('project_id', projectId).eq('user_id', userId);
    if (error) throw error;
    if (managedProjectId === projectId) await render();
  } catch {
    if (managedProjectId === projectId) setMessage('access-status', 'لغو دسترسی انجام نشد.');
  } finally {
    button.disabled = false;
  }
}

$('cancel-staff-reply')?.addEventListener('click', resetStaffReply);
$('staff-reply-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const setBeamPhase = chatBeams.get(event.currentTarget);
  const project = managedProject;
  const target = staffReplyTarget;
  const media = chatMedia.get(event.currentTarget);
  if (!canManage(project) || !target || media.busy) return;
  const field = $('staff-reply-body');
  field.value = field.value.trim();
  if (!event.currentTarget.reportValidity()) return;
  const button = event.submitter;
  if (!button || button.disabled) return;
  const cancel = $('cancel-staff-reply');
  button.disabled = true;
  field.disabled = true;
  cancel.disabled = true;
  setBeamPhase?.('thinking');
  clearTimeout(sendConfirmations.get(button));
  delete button.dataset.sent;
  launchCommentPlane(button);
  button.querySelector('.send-label').textContent = 'در حال ارسال…';
  setMessage('discussion-status', 'در حال ارسال…');
  try {
    const authorName = projectAccess.get(project.id) || (name() === 'کاربر' && admin ? 'مدیر' : name());
    const draft = createCommentDraft({ project_id: project.id, parent_id: target, author_name: authorName, body: field.value || (media.attachment ? 'پیوست فایل' : 'پیام صوتی'),
      attachment: media.attachment, attachment_name: media.attachment?.name,
      has_voice: Boolean(media.voice), voice: media.voice },
      admin ? 'admin' : 'project_team');
    field.value = '';
    media.clear();
    const sent = await deliverComment($('managed-comments'), draft);
    if (!sent) throw new Error('Comment delivery failed');
    setBeamPhase?.('speaking');
    if (managedProjectId === project.id) {
      finishCommentSend(button, true);
      resetStaffReply();
      setMessage('discussion-status', 'پاسخ رسمی ثبت شد.');
    }
  } catch {
    setBeamPhase?.('idle');
    finishCommentSend(button, false);
    if (managedProjectId === project.id) setMessage('discussion-status', '');
  } finally {
    button.disabled = false;
    field.disabled = false;
    cancel.disabled = false;
  }
});

async function removeComment(comment, button) {
  if (!admin || !confirm('این نظر حذف شود؟ پاسخ‌های آن باقی می‌مانند.')) return;
  button.disabled = true;
  try {
    if (client) {
      const { error } = await client.rpc('ai_remove_project_comment', { p_comment_id: comment.id });
      if (error) throw error;
    } else {
      reloadDemo();
      const entry = lists.ai_comments.find((row) => row.id === comment.id);
      if (entry) entry.deleted_at = new Date().toISOString();
      saveDemo();
    }
    if (managedProjectId === comment.project_id) {
      if (staffReplyTarget === comment.id) resetStaffReply();
      await render();
      if (managedProjectId === comment.project_id) setMessage('discussion-status', 'نظر حذف شد.');
    }
  } catch {
    if (managedProjectId === comment.project_id) setMessage('discussion-status', 'حذف نظر انجام نشد.');
  } finally {
    button.disabled = false;
  }
}

$('comment-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const setBeamPhase = chatBeams.get(event.currentTarget);
  const project = active;
  const button = event.submitter;
  const media = chatMedia.get(event.currentTarget);
  if (!project || !button || button.disabled || media.busy) return;
  const nameField = $('comment-name');
  const bodyField = $('comment-body');
  const cancel = $('cancel-reply');
  nameField.value = nameField.value.trim();
  bodyField.value = bodyField.value.trim();
  if (!event.currentTarget.reportValidity()) return;
  button.disabled = true;
  nameField.disabled = true;
  bodyField.disabled = true;
  cancel.disabled = true;
  setBeamPhase?.('thinking');
  clearTimeout(sendConfirmations.get(button));
  delete button.dataset.sent;
  launchCommentPlane(button);
  button.querySelector('.send-label').textContent = 'در حال ارسال…';
  setMessage('comment-status', 'در حال ارسال…');
  try {
    const draft = createCommentDraft({
      project_id: project.id,
      parent_id: parent,
      update_id: replyUpdate?.id ?? null,
      author_name: user ? name() : nameField.value,
      body: bodyField.value || (media.attachment ? 'پیوست فایل' : 'پیام صوتی'),
      attachment: media.attachment, attachment_name: media.attachment?.name,
      has_voice: Boolean(media.voice), voice: media.voice,
    });
    bodyField.value = '';
    media.clear();
    resetReply();
    const sent = await deliverComment($('comments'), draft);
    if (!sent) throw new Error('Comment delivery failed');
    setBeamPhase?.('speaking');
    if (active?.id === project.id) {
      finishCommentSend(button, true);
      bodyField.value = '';
      resetReply();
      setMessage('comment-status', 'نظر ثبت شد.');
    }
  } catch {
    setBeamPhase?.('idle');
    finishCommentSend(button, false);
    if (active?.id === project.id) setMessage('comment-status', '');
  } finally {
    button.disabled = false;
    nameField.disabled = Boolean(user);
    bodyField.disabled = false;
    cancel.disabled = false;
  }
});

async function signIn() {
  if (!client) return;
  const destination = location.search ? location.search + location.hash : '';
  try {
    const { data, error } = await client.auth.signInWithOAuth({
      provider: 'github', options: { redirectTo: projectUrl(), skipBrowserRedirect: true },
    });
    if (error || !data.url) throw error || new Error('Missing sign-in URL');
    if (destination) sessionStorage.setItem('mofid-ai-project-after-login', destination);
    else sessionStorage.removeItem('mofid-ai-project-after-login');
    location.assign(data.url);
  } catch {
    setMessage('alert', 'ورود با گیت‌هاب انجام نشد.');
  }
}

$('sign-in')?.addEventListener('click', signIn);

async function loadAccess(account) {
  user = account;
  staffAccount = null;
  member = false;
  admin = false;
  projectAccess = new Map();
  if (!user) return;
  const [membership, assignments, staff] = await Promise.all([
    client.from('ai_members').select('role').eq('user_id', user.id).maybeSingle(),
    client.from('ai_project_editors').select('project_id,display_name').eq('user_id', user.id),
    client.from('ai_staff_accounts').select('login_name,must_change_password').eq('user_id', user.id).maybeSingle(),
  ]);
  if (membership.error || assignments.error || staff.error) throw membership.error || assignments.error || staff.error;
  staffAccount = staff.data;
  member = Boolean(membership.data);
  admin = membership.data?.role === 'admin';
  projectAccess = new Map(assignments.data.map((assignment) => [assignment.project_id, assignment.display_name]));
}

$('admin-login')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const identity = $('admin-email').value.trim();
  const key = staffName(identity).key;
  if (!key) {
    setMessage('manage-note', 'نام فارسی یا ایمیل ورود را بنویسید.');
    return;
  }
  const field = $('admin-password');
  const password = field.value;
  field.value = '';
  event.submitter.disabled = true;
  try {
    const { data, error } = await client.auth.signInWithPassword({
      email: identity.includes('@') ? identity : await staffEmail(key), password,
    });
    if (error || !data.user) throw error || new Error('Missing user');
    await loadAccess(data.user);
    await render().catch(showFailure);
  } catch {
    setMessage('manage-note', 'ورود انجام نشد. نام یا ایمیل و رمز ورود را بررسی کنید.');
  } finally {
    event.submitter.disabled = false;
  }
});

$('recover-admin')?.addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const field = $('admin-email');
  const email = field.value.trim();
  if (!email.includes('@')) {
    setMessage('manage-note', 'ایمیل ورود مدیر را بنویسید.');
    field.focus();
    return;
  }
  button.disabled = true;
  try {
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: projectUrl() });
    setMessage('manage-note', error ? 'ارسال ایمیل انجام نشد. کمی بعد دوباره تلاش کنید.' : 'لینک تغییر رمز به ایمیل مدیر ارسال شد. لینک را در همین مرورگر باز کنید.');
  } catch {
    setMessage('manage-note', 'ارتباط با سامانه برقرار نشد.');
  } finally {
    button.disabled = false;
  }
});

$('staff-first-password')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!staffAccount?.must_change_password) return;
  const form = event.currentTarget;
  const button = event.submitter;
  const password = $('staff-new-password').value;
  if (password !== $('staff-repeat-password').value) {
    setMessage('staff-password-status', 'دو رمز واردشده یکسان نیستند.');
    $('staff-repeat-password').focus();
    return;
  }
  if (new TextEncoder().encode(password).length > 72) {
    setMessage('staff-password-status', 'رمز کوتاه‌تری انتخاب کنید.');
    return;
  }
  button.disabled = true;
  setMessage('staff-password-status', '');
  try {
    const { error } = await client.auth.updateUser({ password });
    if (error && error.code !== 'same_password') throw error;
    const { data: finished, error: setupError } = await client.rpc('ai_finish_staff_password');
    if (setupError) throw setupError;
    if (!finished) {
      setMessage('staff-password-status', 'رمز تازه باید با رمز اولیه فرق داشته باشد.');
      return;
    }
    form.reset();
    await loadAccess(user);
    await render();
    setMessage('manage-note', 'رمز جدید ذخیره شد.');
  } catch (error) {
    setMessage('staff-password-status', error.code === 'weak_password'
      ? 'رمز قوی‌تری انتخاب کنید.'
      : 'تغییر رمز کامل نشد. دوباره تلاش کنید.');
  } finally {
    button.disabled = false;
  }
});

$('new-staff')?.addEventListener('click', () => {
  $('staff-account-form').reset();
  setMessage('staff-account-status', '');
  $('staff-account-dialog').showModal();
});
$('close-staff-account')?.addEventListener('click', () => $('staff-account-dialog').close());
$('staff-account-form')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!client || !admin || recoveringAdmin || staffAccount?.must_change_password) return;
  const dialog = $('staff-account-dialog');
  const form = event.currentTarget;
  const button = event.submitter;
  const { name: fullName, key } = staffName($('staff-login-name').value);
  const password = $('staff-initial-password').value;
  if (!/\p{L}/u.test(key) || fullName.includes('@')) {
    setMessage('staff-account-status', 'نام کامل همکار را بنویسید.');
    return;
  }
  if (new TextEncoder().encode(password).length > 72) {
    setMessage('staff-account-status', 'رمز اولیهٔ کوتاه‌تری انتخاب کنید.');
    return;
  }
  button.disabled = true;
  setMessage('staff-account-status', '');
  try {
    const { data, error } = await client.functions.invoke('ai-project-staff', {
      body: { action: 'create', name: fullName, password },
    });
    if (error) {
      const problem = await error.context?.json().catch(() => null);
      const messages = {
        invalid_staff_name: 'نام کامل همکار را بررسی کنید.',
        invalid_staff_password: 'رمز اولیهٔ دیگری با دست‌کم ۸ نویسه انتخاب کنید.',
        staff_alias_unavailable: 'این نام ورود در دسترس نیست.',
      };
      setMessage('staff-account-status', messages[problem?.error] || 'ساخت حساب انجام نشد. دوباره تلاش کنید.');
      return;
    }
    if (data?.state === 'exists') {
      setMessage('staff-account-status', 'برای این نام از قبل حساب ساخته شده است.');
      return;
    }
    if (data?.state !== 'created') throw new Error('Staff account was not created');
    form.reset();
    dialog.close();
    $('staff-directory').open = true;
    await render();
    setMessage('manage-note', 'حساب ' + fullName + ' ساخته شد.');
  } catch {
    if (dialog.open) setMessage('staff-account-status', 'ساخت حساب انجام نشد. دوباره تلاش کنید.');
    else showFailure();
  } finally {
    button.disabled = false;
  }
});

$('new-admin-password')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const field = $('replacement-password');
  event.submitter.disabled = true;
  try {
    const { error } = await client.auth.updateUser({ password: field.value });
    if (error) throw error;
    field.value = '';
    sessionStorage.removeItem(recoveryKey);
    recoveringAdmin = false;
    await render();
    setMessage('manage-note', 'رمز جدید ذخیره شد.');
  } catch {
    setMessage('manage-note', 'رمز ذخیره نشد. یک رمز تازه امتحان کنید.');
  } finally {
    event.submitter.disabled = false;
  }
});

$('sign-out').addEventListener('click', async () => {
  try {
    const { error } = await client.auth.signOut({ scope: 'local' });
    if (error) throw error;
    sessionStorage.removeItem(recoveryKey);
    location.replace(isAdminPage ? adminUrl.href : projectUrl(active?.id));
  } catch {
    showFailure();
  }
});

async function start() {
  if (connected) {
    const { createClient } = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm');
    client = createClient(configuration.url, configuration.publishableKey, {
      auth: { flowType: 'pkce', storageKey: 'mofid-ai-projects-auth' },
    });
    client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY' && session?.user) {
        sessionStorage.setItem(recoveryKey, session.user.id);
        if (!isAdminPage) {
          location.replace(adminUrl.href);
        } else if (admin && user?.id === session.user.id) {
          recoveringAdmin = true;
          render().catch(showFailure);
        }
      }
    });
    const [session, settings] = await Promise.all([
      client.auth.getSession(),
      isAdminPage || query.has('project') ? null : fetch(configuration.url + '/auth/v1/settings', { headers: { apikey: configuration.publishableKey } })
        .then((response) => response.ok ? response.json() : null)
        .catch(() => null),
    ]);
    githubEnabled = settings?.external?.github === true;
    const { data, error } = session;
    if (error) throw error;
    await loadAccess(data.session?.user);
    if (user) {
      recoveringAdmin = isAdminPage && admin && sessionStorage.getItem(recoveryKey) === user.id;
      const destination = !isAdminPage && sessionStorage.getItem('mofid-ai-project-after-login');
      if (destination) {
        sessionStorage.removeItem('mofid-ai-project-after-login');
        const url = new URL(destination.startsWith('?') ? destination : projectUrl(destination), siteUrl);
        if (destination === 'manage' || url.searchParams.get('view') === 'manage') {
          location.replace(adminUrl.href);
          return;
        }
        history.replaceState(null, '', url.href);
      }
    }
  } else {
    seedDemo();
    user = demoUser;
    member = true;
    admin = true;
    setMessage('mode', 'نسخهٔ آزمایشی · تغییرات فقط در همین مرورگر ذخیره می‌شوند.');
  }
  await render();
}

const theme = $('theme');
let themeKey;
function applyTheme(dark) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  theme.setAttribute('aria-pressed', String(dark));
}

function applyPageTheme(projectPage) {
  document.body.classList.toggle('project-page', projectPage);
  themeKey = isAdminPage ? 'mofid-ai-theme' : projectPage ? 'mofid-ai-project-theme' : 'mofid-ai-home-theme';
  applyTheme((localStorage.getItem(themeKey) || 'light') === 'dark');
}

const query = new URLSearchParams(location.search);
applyPageTheme(!isAdminPage && Boolean(query.get('project')));
theme.addEventListener('click', () => {
  const dark = theme.getAttribute('aria-pressed') !== 'true';
  applyTheme(dark);
  localStorage.setItem(themeKey, dark ? 'dark' : 'light');
});
if (demo) addEventListener('storage', (event) => {
  if (event.key === 'mofid-ai-projects-demo') render().catch(showFailure);
});

if (!isAdminPage && query.get('view') === 'manage') {
  const destination = new URL(adminUrl);
  query.delete('view');
  query.delete('project');
  destination.search = query.toString();
  destination.hash = location.hash;
  location.replace(destination.href);
} else {
  start().catch(showFailure);
}
