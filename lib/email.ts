export const normalizeEmail = (value: string) => value.trim().toLowerCase();

export function emailError(value: string): string {
  const email = normalizeEmail(value);
  const [local, domain, extra] = email.split('@');
  if (!email) return 'Vui lòng nhập email.';
  if (email.length > 254 || extra !== undefined || !local || local.length > 64 ||
      !/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+$/.test(local) ||
      local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return 'Email chưa đúng định dạng. Vui lòng kiểm tra lại địa chỉ.';
  }
  if (!domain || !/\.(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/.test(domain) ||
      !domain.split('.').every(part => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))) {
    return 'Tên miền email không hợp lệ. Ví dụ đúng là ban@gmail.com.';
  }
  return '';
}
