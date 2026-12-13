export function staffName(value) {
  const name = value.normalize('NFKC').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, '')
    .replace(/\s+/gu, ' ').trim();
  const key = name.replace(/[يى]/gu, 'ی').replace(/ك/gu, 'ک').replace(/[\s\u200c\u200d]/gu, '').toLowerCase();
  return { name, key };
}

export async function staffEmail(key) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  const hex = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return 'staff-' + hex.slice(0, 40) + '@ai-projects.invalid';
}
