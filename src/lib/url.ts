const rawBase = import.meta.env.BASE_URL;
const BASE = rawBase.endsWith('/') ? rawBase : `${rawBase}/`;

export function url(path: string): string {
  if (/^(https?:)?\/\//.test(path) || path.startsWith('blob:') || path.startsWith('data:')) {
    return path;
  }
  return BASE + path.replace(/^\/+/, '');
}
