/** Line icons of the project's buttons, drawn on a 16 px grid. */
const PATHS = {
  save: 'M3 8.5l3.2 3.2L13 5',
  changes: 'M8 2v7M4.5 5.5h7M4.5 13h7',
  back: 'M6 3L2.5 6.5 6 10M3 6.5h6a4 4 0 0 1 0 8H7',
  add: 'M9 1.5H3.5v13h9V5L9 1.5zM8 6v5M5.5 8.5h5',
  rename: 'M10.5 2.5l3 3L6 13l-3.5.5L3 10z',
  remove: 'M3 4h10M6.5 4V2.5h3V4M4.5 4l.5 9.5h6l.5-9.5',
  close: 'M4 4l8 8M12 4l-8 8',
  down: 'M4 6l4 4 4-4',
  up: 'M4 10l4-4 4 4',
  branch: 'M5 3.5v9M5 9.5c4 0 6-1 6-4M5 3.5h.01M11 4.5h.01M5 12.5h.01',
  lock: 'M4.5 7.5h7v6h-7zM6 7.5V5.2a2 2 0 0 1 4 0v2.3',
} as const;

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="project-icon" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
