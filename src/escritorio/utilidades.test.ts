import { describe, expect, it } from 'vitest';
import { HOME, normalizeUrl } from './apps/url';
import { formatClock } from './reloj';

describe('reloj del panel', () => {
  it('usa el formato corto en español', () => {
    expect(formatClock(new Date(2026, 11, 3, 16, 16))).toBe('jue 3 de dic, 16:16');
    expect(formatClock(new Date(2026, 0, 5, 9, 5))).toBe('lun 5 de ene, 09:05');
  });
});

describe('barra de direcciones', () => {
  it('agrega https:// y saca la barra final', () => {
    expect(normalizeUrl('lumen.example/')).toBe('https://lumen.example');
    expect(normalizeUrl(' http://wiki.lumen.example/x ')).toBe('http://wiki.lumen.example/x');
    expect(normalizeUrl('')).toBe(HOME);
  });
});
