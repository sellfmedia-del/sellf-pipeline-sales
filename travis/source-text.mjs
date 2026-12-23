export const trim = (s, n = 300) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, n) : '');
// Treat RSS entities as text, never HTML. Keep names and quoted evidence consistent.
export function plain(s) {
  return typeof s !== 'string' ? '' : s.replace(/&(?:amp|nbsp|quot|apos|#(?:x[0-9a-f]{1,6}|[0-9]{1,7}));/gi, (entity) => {
    const code = entity.slice(1, -1).toLowerCase();
    if (!code.startsWith('#')) return { amp: '&', nbsp: ' ', quot: '"', apos: "'" }[code];
    const n = code[1] === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return n >= 32 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
  });
}
export const key = (s) =>
  trim(plain(s), 8000)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/[^\p{L}\p{N}]/gu, '');
export const domainOf = (s) =>
  trim(s)
    .toLowerCase()
    .replace(/^www\./, '');
export function canonical(raw) {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return '';
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|gclid|fbclid)/i.test(k)) u.searchParams.delete(k);
    return u.href;
  } catch {
    return '';
  }
}
