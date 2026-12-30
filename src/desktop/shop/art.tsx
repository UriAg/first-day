/** The products of Lumen's store, drawn by us. Decoration only: their names go next to them. */
import type { ReactNode } from 'react';

const DRAWINGS: Readonly<Record<string, { tint: string; drawing: ReactNode }>> = {
  lampara: {
    tint: '#ffe7c7',
    drawing: (
      <>
        <path d="M34 84h32" stroke="#6b4a2b" strokeWidth="5" strokeLinecap="round" />
        <path d="M50 82V46" stroke="#8a6238" strokeWidth="4" />
        <path d="M30 48 39 20h22l9 28z" fill="#e0803a" />
        <path d="M30 48h40l-3 5H33z" fill="#c2600f" />
        <path d="M36 58c8 6 20 6 28 0l6 14H30z" fill="#fff3d6" opacity=".9" />
      </>
    ),
  },
  taza: {
    tint: '#dcebe6',
    drawing: (
      <>
        <path d="M66 44h8a10 10 0 0 1 0 20h-9" fill="none" stroke="#2f7d6d" strokeWidth="6" />
        <path d="M26 36h42v28a14 14 0 0 1-14 14H40a14 14 0 0 1-14-14z" fill="#3f9a86" />
        <path d="M26 36h42v7H26z" fill="#7cc4b4" />
        <path
          d="M39 28c-3-4 3-6 0-11M51 28c-3-4 3-6 0-11"
          stroke="#9fb8b1"
          strokeWidth="3"
          fill="none"
          strokeLinecap="round"
        />
      </>
    ),
  },
  silla: {
    tint: '#e6e4f3',
    drawing: (
      <>
        <path d="M33 16h34v34H33z" fill="#7a68b8" />
        <path d="M39 23h22M39 31h22M39 39h22" stroke="#a598d6" strokeWidth="3" />
        <path d="M28 50h44v8H28z" fill="#5b4a9a" />
        <path d="M33 58 28 86M67 58l5 28M41 58l-1 22M59 58l1 22" stroke="#46387b" strokeWidth="4" />
      </>
    ),
  },
  manta: {
    tint: '#fbe0dc',
    drawing: (
      <>
        <path d="M20 34c20-8 40 6 60-2v38c-20 8-40-6-60 2z" fill="#d46a5c" />
        <path
          d="M20 46c20-8 40 6 60-2M20 58c20-8 40 6 60-2M36 33v38M62 34v38"
          stroke="#f2b3a8"
          strokeWidth="3"
          fill="none"
        />
        <path
          d="M22 72v7M32 70v7M44 70v7M56 72v7M68 72v7M78 70v7"
          stroke="#b34e41"
          strokeWidth="3"
        />
      </>
    ),
  },
};

const BOX = {
  tint: '#efe6da',
  drawing: (
    <>
      <path d="M22 38 50 26l28 12v32L50 82 22 70z" fill="#d3a878" />
      <path d="M22 38 50 50l28-12M50 50v32" stroke="#a87d4e" strokeWidth="3" fill="none" />
    </>
  ),
};

const keyOf = (name: string) =>
  (name.split(' ')[0] ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export function ProductArt({ name }: { name: string }) {
  const { tint, drawing } = DRAWINGS[keyOf(name)] ?? BOX;
  return (
    <span className="shop-art" style={{ background: tint }} aria-hidden="true">
      <svg viewBox="0 0 100 100">{drawing}</svg>
    </span>
  );
}
