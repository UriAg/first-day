/** Reloj del panel, con el formato de un escritorio en español: "jue 3 de dic, 16:16". */
export function formatClock(date: Date): string {
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('es-AR', options).format(date).replace('.', '');
  const time = new Intl.DateTimeFormat('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
  return `${part({ weekday: 'short' })} ${date.getDate()} de ${part({ month: 'short' })}, ${time}`;
}

/** Hora de un mensaje: "09:05". */
export function formatTime(date: Date): string {
  return new Intl.DateTimeFormat('es-AR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}
