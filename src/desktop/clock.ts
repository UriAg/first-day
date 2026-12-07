/*
 * The world runs on UTC (chapters/docker/script.md, "World details for Act 1"), so every format
 * here uses UTC: the panel, `ls -l` and `docker logs -t` agree.
 */

/** Panel clock, formatted like a Spanish-language desktop: "jue 3 de dic, 16:16". */
export function formatClock(date: Date): string {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('es-AR', { ...options, timeZone: 'UTC' }).format(date).replace('.', '');
  const time = new Intl.DateTimeFormat('es-AR', {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${part({ weekday: 'short' })} ${date.getUTCDate()} de ${part({ month: 'short' })}, ${time}`;
}

/** Message time: "09:05". */
export function formatTime(date: Date): string {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'UTC',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

/** A chat message's stamp, kept per message: "2026-12-08 09:05" (day and time, UTC). */
export function formatStamp(date: Date): string {
  return `${date.toISOString().slice(0, 10)} ${formatTime(date)}`;
}

/** A stamp's parts; an old stamp has only the time. */
export function parseStamp(stamp: string): { day?: string; time: string } {
  const match = /^(\d{4}-\d{2}-\d{2}) (.+)$/.exec(stamp);
  return match?.[1] ? { day: match[1], time: match[2] ?? '' } : { time: stamp };
}

/** The chat's day separator, like messaging apps: "Hoy", "Ayer", "Lunes 7 de diciembre". */
export function dayLabel(day: string, today: Date): string {
  const date = new Date(`${day}T00:00:00Z`);
  const todayKey = today.toISOString().slice(0, 10);
  if (day === todayKey) return 'Hoy';
  if (day === new Date(today.getTime() - 86_400_000).toISOString().slice(0, 10)) return 'Ayer';
  const text = new Intl.DateTimeFormat('es-AR', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
    .format(date)
    .replace(',', '');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Long date on the login screen: "jueves, 3 de diciembre". */
export function formatLongDate(date: Date): string {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'UTC',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(date);
}

/** "diciembre de 2026". */
export function formatMonth(date: Date): string {
  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

/** Weeks of the month, Monday to Sunday; days of other months are null. */
export function monthGrid(year: number, month: number): (number | null)[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const offset = (first.getUTCDay() + 6) % 7; // Monday = 0
  const cells: (number | null)[] = [
    ...Array<null>(offset).fill(null),
    ...Array.from({ length: days }, (_, i) => i + 1),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (number | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}
