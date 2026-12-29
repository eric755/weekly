export interface IssueSection {
  name: string;
  content: string;
}

export interface IssueForm {
  issue: number;
  title: string;
  date: string;
  cover?: string;
  description?: string;
  sections: IssueSection[];
}

/** 把后台表单拼成「frontmatter + 板块 h2」的 Markdown */
export function buildMarkdown(form: IssueForm): string {
  const lines: string[] = [
    '---',
    `issue: ${form.issue}`,
    `title: ${JSON.stringify(form.title)}`,
    `date: ${form.date}`,
  ];
  if (form.cover) lines.push(`cover: ${JSON.stringify(form.cover)}`);
  if (form.description) lines.push(`description: ${JSON.stringify(form.description)}`);
  lines.push('---', '');
  for (const section of form.sections) {
    const name = section.name.trim();
    if (!name) continue;
    lines.push(`## ${name}`, '', section.content.trim(), '');
  }
  return `${lines.join('\n').trimEnd()}\n`;
}

/** 把 Markdown 还原为后台表单（与 buildMarkdown 互为逆操作） */
export function parseMarkdown(md: string): IssueForm {
  const match = md.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) throw new Error('文件缺少 frontmatter');

  const fm: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx > 0) fm[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  const str = (value: string | undefined): string | undefined => {
    if (value === undefined || value === '') return undefined;
    if (value.startsWith('"')) {
      try {
        return JSON.parse(value) as string;
      } catch {
        return value;
      }
    }
    return value;
  };

  const body = md.slice(match[0].length);
  const sections: IssueSection[] = [];
  const parts = body.split(/^## +(.+?)\s*$/m);
  for (let i = 1; i < parts.length; i += 2) {
    sections.push({ name: parts[i].trim(), content: (parts[i + 1] ?? '').trim() });
  }
  if (sections.length === 0 && body.trim()) {
    sections.push({ name: '正文', content: body.trim() });
  }

  return {
    issue: Number(fm.issue) || 0,
    title: str(fm.title) ?? '',
    date: str(fm.date) ?? '',
    cover: str(fm.cover),
    description: str(fm.description),
    sections,
  };
}
