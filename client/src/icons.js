// Small line icons for the touch buttons, drawn for this game (24x24, stroke).
const P = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

export const ICONS = {
  jump: P('M12 19V6M6 11l6-6 6 6M5 21h14'),
  drift: P('M4 16c4 0 5-8 10-8h5M15 4l4 4-4 4M4 20h8'),
  run: P('M5 6l6 6-6 6M12 6l6 6-6 6'),
  turbo: P('M13 3L5 14h6l-1 7 8-11h-6z'),
  enter: P('M10 4h8v16h-8M3 12h11M10 8l4 4-4 4'),
  exit: P('M14 4H6v16h8M10 12h11M17 8l4 4-4 4'),
  ride: P('M4 17h16M6 17l2-6h8l2 6M9 11V8h6v3M7 20a1 1 0 100-2 1 1 0 000 2M17 20a1 1 0 100-2 1 1 0 000 2'),
  use: P('M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 110 6 3 3 0 010-6'),
  horn: P('M4 10v4h3l6 4V6l-6 4zM16 9c1 1 1 5 0 6M19 7c2 2 2 8 0 10'),
  fist: P('M7 11V8a1.5 1.5 0 0 1 3 0v2M10 10V7a1.5 1.5 0 0 1 3 0v3M13 10V8a1.5 1.5 0 0 1 3 0v3M16 11v-1a1.5 1.5 0 0 1 3 0v4a6 6 0 0 1-6 6h-1a5 5 0 0 1-5-5v-3a1.5 1.5 0 0 1 3 0'),
  phone: P('M8 3h8a1 1 0 011 1v16a1 1 0 01-1 1H8a1 1 0 01-1-1V4a1 1 0 011-1zM11 18h2'),
  map: P('M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14'),
  chat: P('M4 5h16v11H9l-5 4z'),
  cam: P('M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 110 6 3 3 0 010-6'),
  wave: P('M8 13V6a1.5 1.5 0 013 0v5M11 11V4a1.5 1.5 0 013 0v7M14 11V5.5a1.5 1.5 0 013 0V14c0 4-3 7-6.5 7S5 18 4 15l-1-3a1.5 1.5 0 012.6-1.4L8 13'),
  namaste: P('M12 3c-1 0-2 2-2 5v6l-3 4M12 3c1 0 2 2 2 5v6l3 4M12 3v13M5 21h14'),
  dance: P('M9 18V5l10-2v13M9 18a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0zM19 16a2.5 2.5 0 11-5 0 2.5 2.5 0 015 0z'),
  sit: P('M10 5a2 2 0 104 0 2 2 0 00-4 0M11 9h3l1 6H8M8 15l-3 5M15 15h4l1 5'),
};

// Set a touch button's icon and label, touching the DOM only when it changes.
export function setButton(btn, icon, label) {
  if (!btn || btn.dataset.state === icon + label) return;
  btn.dataset.state = icon + label;
  btn.innerHTML = `${ICONS[icon] || ''}<span>${label}</span>`;
}
