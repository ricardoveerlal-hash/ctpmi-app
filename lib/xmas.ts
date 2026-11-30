// Christmas theme, shown from 30 November to 31 December (SAST). Same window as the website.
export function isXmas(now: Date = new Date()): boolean {
  const sast = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const month = sast.getUTCMonth(); // 0 = January
  return month === 11 || (month === 10 && sast.getUTCDate() >= 30);
}
