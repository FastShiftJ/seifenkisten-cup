const PREFIX = 'seifenkisten:';
/** localStorage kann fehlen oder werfen (privater Modus, Einbettung). */
export function load<T>(key: string, fallback: T): T {
  try { const v = localStorage.getItem(PREFIX + key); return v === null ? fallback : (JSON.parse(v) as T); } catch { return fallback; }
}
export function save(key: string, v: unknown) {
  try { localStorage.setItem(PREFIX + key, JSON.stringify(v)); } catch { /* dann eben ohne */ }
}
