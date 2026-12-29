export interface FileChange {
  path: string;
  /** utf-8 文本内容，与 bytes 二选一 */
  text?: string;
  /** 二进制内容（图片等），与 text 二选一 */
  bytes?: Uint8Array;
  /** true 表示删除该文件 */
  delete?: boolean;
}

export class GitHubError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'GitHubError';
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export interface RepoConfig {
  owner: string;
  repo: string;
  branch: string;
}

export class GitHubClient {
  private headers: Record<string, string>;

  constructor(
    token: string,
    private cfg: RepoConfig,
  ) {
    this.headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    };
  }

  private get repoPath(): string {
    return `/repos/${this.cfg.owner}/${this.cfg.repo}`;
  }

  private async request<T = unknown>(
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`https://api.github.com${path}`, {
        method: init.method ?? 'GET',
        headers:
          init.body !== undefined
            ? { ...this.headers, 'Content-Type': 'application/json' }
            : this.headers,
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      });
    } catch {
      throw new GitHubError(0, '网络错误：无法访问 api.github.com，请检查网络或代理');
    }
    if (!res.ok) {
      let message = `GitHub 请求失败（${res.status}）`;
      try {
        const data = (await res.json()) as { message?: string };
        if (data?.message) message = data.message;
      } catch {
        /* 响应不是 JSON 时忽略 */
      }
      throw new GitHubError(res.status, message);
    }
    return (await res.json()) as T;
  }

  /** 校验 token 和仓库是否可访问 */
  async verifyRepo(): Promise<void> {
    await this.request(this.repoPath);
  }

  /** 读取文本文件内容，文件不存在返回 null */
  async readTextFile(path: string): Promise<string | null> {
    try {
      const data = await this.request<{ content?: string; type?: string } | unknown[]>(
        `${this.repoPath}/contents/${encodeURI(path)}?ref=${this.cfg.branch}`,
      );
      if (Array.isArray(data) || !(data as { content?: string }).content) return null;
      return new TextDecoder().decode(base64ToBytes((data as { content: string }).content));
    } catch (err) {
      if (err instanceof GitHubError && err.status === 404) return null;
      throw err;
    }
  }

  /** 列出目录下的文件路径（递归一层），目录不存在返回空数组 */
  async listDir(path: string): Promise<string[]> {
    try {
      const data = await this.request<unknown>(
        `${this.repoPath}/contents/${encodeURI(path)}?ref=${this.cfg.branch}`,
      );
      if (!Array.isArray(data)) return [];
      return data
        .filter((f): f is { type: string; path: string } => (f as { type?: string }).type === 'file')
        .map((f) => f.path);
    } catch (err) {
      if (err instanceof GitHubError && err.status === 404) return [];
      throw err;
    }
  }

  /** 一次提交多个文件的新增/修改/删除（Git Data API，原子提交） */
  async commitFiles(changes: FileChange[], message: string): Promise<void> {
    const ref = await this.request<{ object: { sha: string } }>(
      `${this.repoPath}/git/ref/heads/${this.cfg.branch}`,
    );
    const headSha = ref.object.sha;
    const headCommit = await this.request<{ tree: { sha: string } }>(
      `${this.repoPath}/git/commits/${headSha}`,
    );
    const baseTree = headCommit.tree.sha;

    const tree = await Promise.all(
      changes.map(async (change) => {
        if (change.delete) {
          return { path: change.path, mode: '100644', type: 'blob', sha: null };
        }
        const bytes = change.bytes ?? new TextEncoder().encode(change.text ?? '');
        const blob = await this.request<{ sha: string }>(`${this.repoPath}/git/blobs`, {
          method: 'POST',
          body: { content: bytesToBase64(bytes), encoding: 'base64' },
        });
        return { path: change.path, mode: '100644', type: 'blob', sha: blob.sha };
      }),
    );

    const newTree = await this.request<{ sha: string }>(`${this.repoPath}/git/trees`, {
      method: 'POST',
      body: { base_tree: baseTree, tree },
    });
    const newCommit = await this.request<{ sha: string }>(`${this.repoPath}/git/commits`, {
      method: 'POST',
      body: { message, tree: newTree.sha, parents: [headSha] },
    });
    await this.request(`${this.repoPath}/git/refs/heads/${this.cfg.branch}`, {
      method: 'PATCH',
      body: { sha: newCommit.sha, force: false },
    });
  }
}
