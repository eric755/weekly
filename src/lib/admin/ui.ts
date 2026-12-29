import { GitHubClient, GitHubError, type FileChange } from './github';
import { buildMarkdown, parseMarkdown, type IssueSection } from './markdown';
import { compressImage } from './image';
import { url } from '../url';

interface AdminConfig {
  owner: string;
  repo: string;
  branch: string;
  issuesPath: string;
  imagesPath: string;
  defaultSections: string[];
}

interface IssueMeta {
  path: string;
  issue: number;
  title: string;
  date: string;
  cover?: string;
}

type CoverMode = 'keep' | 'remove' | 'new';

interface EditorState {
  /** 非空表示正在编辑已有文件，空表示新建 */
  editing: { path: string; existingCover?: string } | null;
  issue: number | '';
  title: string;
  date: string;
  description: string;
  sections: IssueSection[];
  coverMode: CoverMode;
  coverBytes: Uint8Array | null;
  /** 封面预览：已有封面是 /images/... 路径，新选图片是 blob: URL */
  coverPreview: string | null;
}

const TOKEN_KEY = 'weekly-admin-token';
const ESC_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

let cfg: AdminConfig;
let app: HTMLElement;
let client: GitHubClient | null = null;
let issues: IssueMeta[] = [];
let editor: EditorState | null = null;

function esc(value: string | number | undefined): string {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESC_MAP[ch] ?? ch);
}

function todayStr(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function errorMessage(err: unknown): string {
  if (err instanceof GitHubError) {
    if (err.status === 401) return 'Token 无效或已过期';
    if (err.status === 403) return '没有权限：Token 需要该仓库的 Contents 读写权限';
    if (err.status === 404) return '仓库或分支不存在，请检查 site.config.ts 里的 githubUser / repoName';
    if (err.status === 409) return '提交冲突，请重试（刚有另一次提交）';
    return err.message;
  }
  if (err instanceof Error) return err.message;
  return '未知错误';
}

/* ---------- 登录 ---------- */

function renderLogin(message = '') {
  app.innerHTML = `
  <div class="admin-page">
    <header class="admin-header"><h1>管理后台</h1></header>
    <form class="card" id="login-form">
      <p class="hint">粘贴一个有 <b>${esc(cfg.owner)}/${esc(cfg.repo)}</b> 仓库 Contents 读写权限的 GitHub Token。Token 只保存在本机浏览器。</p>
      <label>Personal Access Token
        <input type="password" id="token-input" placeholder="github_pat_..." autocomplete="off" autocapitalize="off" spellcheck="false" required />
      </label>
      <p class="error" id="login-error">${esc(message)}</p>
      <button class="btn primary block" type="submit">登录</button>
    </form>
  </div>`;

  const form = app.querySelector<HTMLFormElement>('#login-form')!;
  const input = app.querySelector<HTMLInputElement>('#token-input')!;
  const errEl = app.querySelector<HTMLElement>('#login-error')!;
  const btn = form.querySelector<HTMLButtonElement>('button')!;

  form.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    const token = input.value.trim();
    if (!token) return;
    btn.disabled = true;
    btn.textContent = '验证中…';
    errEl.textContent = '';
    try {
      const candidate = new GitHubClient(token, cfg);
      await candidate.verifyRepo();
      localStorage.setItem(TOKEN_KEY, token);
      client = candidate;
      await showList();
    } catch (err) {
      errEl.textContent = errorMessage(err);
      btn.disabled = false;
      btn.textContent = '登录';
    }
  });
}

function logout(message = '') {
  localStorage.removeItem(TOKEN_KEY);
  client = null;
  issues = [];
  editor = null;
  renderLogin(message);
}

/* ---------- 列表 ---------- */

async function loadIssues() {
  const paths = (await client!.listDir(cfg.issuesPath)).filter((p) => p.endsWith('.md'));
  const metas = await Promise.all(
    paths.map(async (path) => {
      try {
        const text = await client!.readTextFile(path);
        if (text === null) return null;
        const parsed = parseMarkdown(text);
        const meta: IssueMeta = {
          path,
          issue: parsed.issue,
          title: parsed.title,
          date: parsed.date,
          cover: parsed.cover,
        };
        return meta;
      } catch {
        return null;
      }
    }),
  );
  issues = metas.filter((m): m is IssueMeta => m !== null).sort((a, b) => b.issue - a.issue);
}

async function showList() {
  app.innerHTML = `<div class="admin-page"><p class="hint center">加载中…</p></div>`;
  try {
    await loadIssues();
  } catch (err) {
    if (err instanceof GitHubError && err.status === 401) return logout('登录已失效，请重新输入 Token');
    app.innerHTML = `<div class="admin-page"><p class="error">${esc(errorMessage(err))}</p><button class="btn" id="retry-btn">重试</button></div>`;
    app.querySelector('#retry-btn')!.addEventListener('click', () => void showList());
    return;
  }
  renderList();
}

function renderList() {
  app.innerHTML = `
  <div class="admin-page">
    <header class="admin-header">
      <h1>管理后台</h1>
      <div class="header-actions">
        <button class="btn small" id="logout-btn">退出</button>
      </div>
    </header>
    <button class="btn primary block" id="new-btn">＋ 新建一期</button>
    ${
      issues.length === 0
        ? '<p class="hint center">还没有发布过内容</p>'
        : `<ul class="issue-list">${issues
            .map(
              (i) => `
          <li><button class="issue-row" data-path="${esc(i.path)}">
            <span class="issue-row-main">
              <span class="issue-row-title">第 ${i.issue} 期 · ${esc(i.title)}</span>
              <span class="issue-row-date">${esc(i.date)}</span>
            </span>
            <span class="chevron">›</span>
          </button></li>`,
            )
            .join('')}</ul>`
    }
  </div>`;

  app.querySelector('#logout-btn')!.addEventListener('click', () => logout());
  app.querySelector('#new-btn')!.addEventListener('click', () => openNew());
  app.querySelectorAll<HTMLElement>('.issue-row').forEach((el) => {
    el.addEventListener('click', () => void openExisting(el.dataset.path!));
  });
}

/* ---------- 编辑器 ---------- */

function openNew() {
  const maxIssue = issues.reduce((max, i) => Math.max(max, i.issue), 0);
  const sections = cfg.defaultSections.map((name) => ({ name, content: '' }));
  if (sections.length === 0) sections.push({ name: '', content: '' });
  editor = {
    editing: null,
    issue: maxIssue + 1,
    title: '',
    date: todayStr(),
    description: '',
    sections,
    coverMode: 'keep',
    coverBytes: null,
    coverPreview: null,
  };
  renderEditor();
}

async function openExisting(path: string) {
  app.innerHTML = `<div class="admin-page"><p class="hint center">加载中…</p></div>`;
  try {
    const text = await client!.readTextFile(path);
    if (text === null) throw new Error('文件不存在');
    const parsed = parseMarkdown(text);
    editor = {
      editing: { path, existingCover: parsed.cover },
      issue: parsed.issue,
      title: parsed.title,
      date: parsed.date,
      description: parsed.description ?? '',
      sections: parsed.sections.length ? parsed.sections : [{ name: '', content: '' }],
      coverMode: 'keep',
      coverBytes: null,
      coverPreview: parsed.cover ?? null,
    };
    renderEditor();
  } catch (err) {
    if (err instanceof GitHubError && err.status === 401) return logout('登录已失效，请重新输入 Token');
    app.innerHTML = `<div class="admin-page"><p class="error">${esc(errorMessage(err))}</p><button class="btn" id="back-btn">返回</button></div>`;
    app.querySelector('#back-btn')!.addEventListener('click', () => void showList());
  }
}

function renderEditor() {
  const e = editor!;
  const isEdit = !!e.editing;
  app.innerHTML = `
  <div class="admin-page">
    <header class="admin-header">
      <button class="btn small" id="back-btn">← 返回</button>
      <h1>${isEdit ? '编辑周刊' : '新建周刊'}</h1>
    </header>
    <form class="card" id="editor-form">
      <div class="row2">
        <label>期号<input id="f-issue" type="number" inputmode="numeric" min="1" step="1" value="${esc(e.issue)}" required /></label>
        <label>日期<input id="f-date" type="date" value="${esc(e.date)}" required /></label>
      </div>
      <label>标题<input id="f-title" placeholder="本期标题，如：西溪水杉" value="${esc(e.title)}" required /></label>
      <label>简介（可选）<input id="f-description" placeholder="一句话简介，用于 SEO 和 RSS" value="${esc(e.description)}" /></label>

      <div class="field" id="cover-field"></div>

      <div class="field">
        <span class="field-label">板块</span>
        <div id="sections"></div>
        <button type="button" class="btn small" id="add-section">＋ 添加板块</button>
      </div>

      <p class="error" id="editor-error"></p>
      <p class="ok" id="editor-ok"></p>

      <div class="editor-actions">
        <button type="submit" class="btn primary block" id="save-btn">${isEdit ? '保存修改' : '发布'}</button>
        ${isEdit ? '<button type="button" class="btn danger block" id="delete-btn">删除本期</button>' : ''}
      </div>
    </form>
  </div>`;

  renderCover();
  renderSections();

  app.querySelector('#back-btn')!.addEventListener('click', () => void showList());
  app.querySelector('#add-section')!.addEventListener('click', () => {
    syncSectionsFromDom();
    editor!.sections.push({ name: '', content: '' });
    renderSections();
    const items = app.querySelectorAll<HTMLElement>('.section-item');
    const last = items[items.length - 1];
    last.scrollIntoView({ behavior: 'smooth', block: 'center' });
    last.querySelector<HTMLInputElement>('.section-name')!.focus();
  });
  app.querySelector<HTMLFormElement>('#editor-form')!.addEventListener('submit', (ev) => {
    ev.preventDefault();
    void publish();
  });
  app.querySelector('#delete-btn')?.addEventListener('click', () => void removeIssue());
}

function coverSrc(preview: string): string {
  return preview.startsWith('/') ? url(preview) : preview;
}

function renderCover() {
  const e = editor!;
  const box = app.querySelector('#cover-field')!;
  const hasCover = !!e.coverPreview;
  box.innerHTML = `
    <span class="field-label">封面图（可选）</span>
    ${
      hasCover
        ? `<img class="cover-img" src="${esc(coverSrc(e.coverPreview!))}" alt="封面预览" />`
        : '<div class="cover-empty">未设置封面</div>'
    }
    <div class="cover-actions">
      <label class="btn small">${hasCover ? '更换图片' : '选择图片'}<input type="file" id="f-cover" accept="image/*" hidden /></label>
      ${hasCover ? '<button type="button" class="btn small" id="cover-remove">移除封面</button>' : ''}
    </div>`;

  box.querySelector<HTMLInputElement>('#f-cover')!.addEventListener('change', async (ev) => {
    const input = ev.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    const errEl = app.querySelector<HTMLElement>('#editor-error')!;
    errEl.textContent = '';
    try {
      const blob = await compressImage(file);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (editor!.coverPreview?.startsWith('blob:')) URL.revokeObjectURL(editor!.coverPreview);
      editor!.coverBytes = bytes;
      editor!.coverMode = 'new';
      editor!.coverPreview = URL.createObjectURL(blob);
      renderCover();
    } catch (err) {
      errEl.textContent = err instanceof Error ? err.message : '图片处理失败';
    }
  });
  box.querySelector('#cover-remove')?.addEventListener('click', () => {
    if (editor!.coverPreview?.startsWith('blob:')) URL.revokeObjectURL(editor!.coverPreview);
    editor!.coverBytes = null;
    editor!.coverMode = 'remove';
    editor!.coverPreview = null;
    renderCover();
  });
}

function renderSections() {
  const box = app.querySelector('#sections')!;
  box.innerHTML = editor!.sections
    .map(
      (s, i) => `
    <div class="section-item" data-index="${i}">
      <div class="section-head">
        <input class="section-name" placeholder="板块名，如：技术" value="${esc(s.name)}" />
        <button type="button" class="btn small remove-section" aria-label="删除板块">删</button>
      </div>
      <textarea class="section-content" rows="4" placeholder="内容，支持 Markdown；换行即分段">${esc(s.content)}</textarea>
    </div>`,
    )
    .join('');

  box.querySelectorAll<HTMLTextAreaElement>('.section-content').forEach((ta) => {
    autoGrow(ta);
    ta.addEventListener('input', () => autoGrow(ta));
  });
  box.querySelectorAll<HTMLButtonElement>('.remove-section').forEach((btn) => {
    btn.addEventListener('click', () => {
      syncSectionsFromDom();
      const idx = Number(btn.closest<HTMLElement>('.section-item')!.dataset.index);
      editor!.sections.splice(idx, 1);
      if (editor!.sections.length === 0) editor!.sections.push({ name: '', content: '' });
      renderSections();
    });
  });
}

function autoGrow(ta: HTMLTextAreaElement) {
  ta.style.height = 'auto';
  ta.style.height = `${Math.max(ta.scrollHeight, 96)}px`;
}

function syncSectionsFromDom() {
  const items = app.querySelectorAll<HTMLElement>('.section-item');
  editor!.sections = Array.from(items).map((el) => ({
    name: el.querySelector<HTMLInputElement>('.section-name')!.value,
    content: el.querySelector<HTMLTextAreaElement>('.section-content')!.value,
  }));
}

/* ---------- 提交 ---------- */

async function publish() {
  const e = editor!;
  const errEl = app.querySelector<HTMLElement>('#editor-error')!;
  const okEl = app.querySelector<HTMLElement>('#editor-ok')!;
  const btn = app.querySelector<HTMLButtonElement>('#save-btn')!;
  errEl.textContent = '';
  okEl.textContent = '';
  const fail = (msg: string) => {
    errEl.textContent = msg;
  };

  const issueVal = Number(app.querySelector<HTMLInputElement>('#f-issue')!.value);
  const title = app.querySelector<HTMLInputElement>('#f-title')!.value.trim();
  const date = app.querySelector<HTMLInputElement>('#f-date')!.value;
  const description = app.querySelector<HTMLInputElement>('#f-description')!.value.trim();
  syncSectionsFromDom();
  e.issue = issueVal;
  e.title = title;
  e.date = date;
  e.description = description;

  if (!Number.isInteger(issueVal) || issueVal < 1) return fail('期号需要是正整数');
  if (!title) return fail('请填写标题');
  if (!date) return fail('请选择日期');
  const sections = e.sections.map((s) => ({ name: s.name.trim(), content: s.content.trim() }));
  if (sections.some((s) => s.content && !s.name)) return fail('有板块填写了内容但没填名称');
  const validSections = sections.filter((s) => s.name && s.content);
  if (validSections.length === 0) return fail('至少填写一个板块的内容');

  const conflict = issues.find((i) => i.issue === issueVal && i.path !== e.editing?.path);
  if (conflict) return fail(`第 ${issueVal} 期已存在，请从列表进入编辑，或换一个期号`);

  const mdPath = e.editing ? e.editing.path : `${cfg.issuesPath}/${issueVal}.md`;
  const changes: FileChange[] = [];

  // 封面：新图写到 public/images/{期号}/cover.jpg，页面里引用 /images/{期号}/cover.jpg
  const newCoverRepoPath = `${cfg.imagesPath}/${issueVal}/cover.jpg`;
  const newCoverUrl = `/images/${issueVal}/cover.jpg`;
  const oldCoverRepoPath = e.editing?.existingCover
    ? `${cfg.imagesPath}${e.editing.existingCover.replace(/^\/images/, '')}`
    : null;
  let coverUrl: string | undefined;

  if (e.coverMode === 'new' && e.coverBytes) {
    coverUrl = newCoverUrl;
    changes.push({ path: newCoverRepoPath, bytes: e.coverBytes });
    if (oldCoverRepoPath && oldCoverRepoPath !== newCoverRepoPath) {
      changes.push({ path: oldCoverRepoPath, delete: true });
    }
  } else if (e.coverMode === 'keep' && e.editing?.existingCover) {
    coverUrl = e.editing.existingCover;
  } else if (e.coverMode === 'remove' && oldCoverRepoPath) {
    changes.push({ path: oldCoverRepoPath, delete: true });
  }

  const md = buildMarkdown({
    issue: issueVal,
    title,
    date,
    cover: coverUrl,
    description: description || undefined,
    sections: validSections,
  });
  changes.push({ path: mdPath, text: md });

  const verb = e.editing ? '更新' : '发布';
  btn.disabled = true;
  btn.textContent = '提交中…';
  try {
    await client!.commitFiles(changes, `${verb}第 ${issueVal} 期：${title}`);

    if (e.coverPreview?.startsWith('blob:')) URL.revokeObjectURL(e.coverPreview);
    e.editing = { path: mdPath, existingCover: coverUrl };
    e.issue = issueVal;
    e.coverBytes = null;
    e.coverMode = 'keep';
    e.coverPreview = coverUrl ?? null;

    renderEditor();
    const okEl2 = app.querySelector<HTMLElement>('#editor-ok')!;
    okEl2.innerHTML = `已${verb}，约 1 分钟后上线。<a href="${esc(url(`/posts/${issueVal}/`))}" target="_blank" rel="noopener">查看页面</a>`;
    void loadIssues().catch(() => {});
  } catch (err) {
    if (err instanceof GitHubError && err.status === 401) return logout('登录已失效，请重新输入 Token');
    fail(errorMessage(err));
    btn.disabled = false;
    btn.textContent = verb === '更新' ? '保存修改' : '发布';
  }
}

async function removeIssue() {
  const e = editor!;
  if (!e.editing) return;
  const issueNo = Number(app.querySelector<HTMLInputElement>('#f-issue')!.value) || e.editing.path;
  if (!window.confirm(`确定删除第 ${issueNo} 期？会直接提交到仓库，构建后页面将下线。`)) return;

  const btn = app.querySelector<HTMLButtonElement>('#delete-btn')!;
  btn.disabled = true;
  btn.textContent = '删除中…';
  const changes: FileChange[] = [{ path: e.editing.path, delete: true }];
  if (e.editing.existingCover) {
    changes.push({
      path: `${cfg.imagesPath}${e.editing.existingCover.replace(/^\/images/, '')}`,
      delete: true,
    });
  }
  try {
    await client!.commitFiles(changes, `删除第 ${issueNo} 期`);
    await showList();
  } catch (err) {
    if (err instanceof GitHubError && err.status === 401) return logout('登录已失效，请重新输入 Token');
    app.querySelector<HTMLElement>('#editor-error')!.textContent = errorMessage(err);
    btn.disabled = false;
    btn.textContent = '删除本期';
  }
}

/* ---------- 入口 ---------- */

export function initAdmin() {
  app = document.getElementById('app')!;
  cfg = JSON.parse(app.dataset.config!) as AdminConfig;
  const saved = localStorage.getItem(TOKEN_KEY);
  if (saved) {
    client = new GitHubClient(saved, cfg);
    void showList();
  } else {
    renderLogin();
  }
}
