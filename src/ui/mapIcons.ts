import type { PlaceIcon } from '../game/navigation';

// 24 × 24 的线稿同时用于地点列表、校园地图和旋转小地图。
const symbols: Record<PlaceIcon | 'pin', [string, string]> = {
  home: ['#ae2034', 'M2.5 11 12 3l9.5 8M5 9v11h5v-6h4v6h5V9'],
  library: ['#485990', 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14'],
  food: ['#b56225', 'M4 3v6a3 3 0 0 0 6 0V3M7 3v18M19 3q-5 2-5 11h5M19 3v18'],
  shop: ['#26736b', 'M4 10v10h16V10M5 4h14l3 5q-2.5 4-5 0-2.5 4-5 0-2.5 4-5 0-2.5 4-5 0zM10 20v-5h4v5'],
  parcel: ['#85603f', 'M3 7 12 2l9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M7.5 4.5l9 5'],
  hospital: ['#bc4058', 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z'],
  school: ['#386898', 'M2 9l10-5 10 5-10 5zM6 11v6q6 5 12 0v-6M22 9v7'],
  track: ['#187567', 'M8 4h8a8 8 0 0 1 0 16H8A8 8 0 0 1 8 4zM8 8h8a4 4 0 0 1 0 8H8a4 4 0 0 1 0-8zM12 4v4M12 16v4'],
  ball: ['#187567', 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3v18M6 5.5q6 6.5 0 13M18 5.5q-6 6.5 0 13'],
  gate: ['#82536d', 'M2 5h20M3 9h18M5 9v11M8 9v11M16 9v11M19 9v11M3 20h6M15 20h6'],
  office: ['#82536d', 'M2 8l10-5 10 5H2M6 11v6M12 11v6M18 11v6M3 20h18'],
  pin: ['#a71a2e', 'M6 21V4h13l-3 4 3 5H6'],
};
const paths = new Map<string, Path2D>();

export function svgIcon(path: string) {
  return `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
}

export function listIcon(icon: PlaceIcon | 'pin') {
  const [color, path] = symbols[icon];
  return `<i style="background:${color}">${svgIcon(path)}</i>`;
}

export function drawIcon(g: CanvasRenderingContext2D, icon: PlaceIcon | 'pin', x: number, y: number, radius: number) {
  const [color, d] = symbols[icon];
  let path = paths.get(icon);
  if (!path) { path = new Path2D(d); paths.set(icon, path); }
  g.save();
  g.translate(x, y);
  g.beginPath(); g.arc(0, 0, radius, 0, 2 * Math.PI);
  g.fillStyle = color; g.fill();
  g.lineWidth = 2; g.strokeStyle = '#fff'; g.stroke();
  g.scale(radius / 15, radius / 15);
  g.translate(-12, -12);
  g.lineCap = g.lineJoin = 'round'; g.lineWidth = 2.35;
  g.stroke(path);
  g.restore();
}
