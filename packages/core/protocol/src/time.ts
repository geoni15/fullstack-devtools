export function formatClock(at: number, precision: 'seconds' | 'milliseconds'): string {
  const date = new Date(at);
  const pad = (value: number, length = 2): string => String(value).padStart(length, '0');
  const clock = `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  return precision === 'milliseconds' ? `${clock}.${pad(date.getMilliseconds(), 3)}` : clock;
}
