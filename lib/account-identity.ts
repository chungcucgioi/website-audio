import {emailError} from './email';

type Fail = (message: string, status?: number) => never;
type DNSResult = {Status: number, Answer?: Array<{type:number, data:string}>};

// Only send the domain to DNS. Never send the address or any account data.
async function canReceiveMail(domain: string, fail: Fail) {
  for (const resolver of ['https://cloudflare-dns.com/dns-query', 'https://dns.google/resolve']) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3200);
    try {
      const response = await fetch(resolver + '?name=' + encodeURIComponent(domain) + '&type=MX', {
        headers: {Accept: 'application/dns-json'}, signal: controller.signal, redirect: 'manual'
      });
      if (!response.ok) continue;
      const result: DNSResult = await response.json();
      if (result.Status === 3) return false;
      if (result.Status !== 0) continue;
      // A null MX ("0 .") explicitly declines mail.
      return (result.Answer || []).some(row => row.type === 15 && /^\d+\s+[^.\s]\S*$/.test(row.data));
    } catch {
      // A timeout or a resolver error does not mean the domain is invalid.
    } finally {
      clearTimeout(timer);
    }
  }
  return fail('Chưa kiểm tra được tên miền email. Vui lòng thử lại sau ít phút.', 503);
}

export async function checkIdentity(db: D1Database, username: string, email: string, fail: Fail,
  current?: {id:string, email:string|null, role:string}) {
  const checkMail = !current || email !== (current.email || '');
  if (checkMail && (email || current?.role !== 'admin')) {
    const error = emailError(email);
    if (error) fail(error);
  }
  // Include archived accounts. They keep their username and email through restore.
  const row = await db.prepare(
    'SELECT username, email FROM users WHERE id<>? AND (username=? OR lower(trim(email))=?) LIMIT 1'
  ).bind(current?.id || '', username, email || null).first<{username:string,email:string|null}>();
  if (row) fail(row.email?.trim().toLowerCase() === email
    ? 'Email này đã được sử dụng. Hãy đăng nhập hoặc dùng email khác.'
    : 'Tên tài khoản đã được sử dụng.', 409);
  if (checkMail && email && !await canReceiveMail(email.split('@')[1], fail)) {
    fail('Tên miền email không tồn tại hoặc không nhận thư. Vui lòng kiểm tra lại email.');
  }
}
