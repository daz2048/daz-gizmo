import type { ProfileStats } from '../stats/stats.ts';

export interface ProgressCardLabels {
  brand: string;
  heading: string;
  streak: string;
  best: string;
  reviews: string;
  retention: string;
  noRetention: string;
  footer: string;
}

const roundedRect = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) => {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
};

const drawStat = (
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  label: string,
  value: string,
  accent: string,
) => {
  roundedRect(context, x, y, 310, 150, 28);
  context.fillStyle = '#ffffff';
  context.fill();
  context.fillStyle = accent;
  context.font = '700 52px system-ui, sans-serif';
  context.fillText(value, x + 28, y + 64);
  context.fillStyle = '#64748b';
  context.font = '500 25px system-ui, sans-serif';
  context.fillText(label, x + 28, y + 112);
};

export function drawProgressCard(
  canvas: HTMLCanvasElement,
  stats: ProfileStats,
  labels: ProgressCardLabels,
): void {
  canvas.width = 1200;
  canvas.height = 630;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas is unavailable');

  const background = context.createLinearGradient(0, 0, 1200, 630);
  background.addColorStop(0, '#f0fdfa');
  background.addColorStop(0.52, '#eef2ff');
  background.addColorStop(1, '#fdf2f8');
  context.fillStyle = background;
  context.fillRect(0, 0, 1200, 630);

  context.fillStyle = '#4338ca';
  context.beginPath();
  context.arc(1080, 70, 130, 0, Math.PI * 2);
  context.fill();
  context.fillStyle = '#14b8a6';
  context.beginPath();
  context.arc(60, 590, 105, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = '#0f172a';
  context.font = '700 30px system-ui, sans-serif';
  context.fillText(labels.brand, 62, 72);
  context.font = '800 58px system-ui, sans-serif';
  context.fillText(labels.heading, 62, 150, 1070);

  drawStat(context, 62, 210, labels.streak, String(stats.streak), '#e11d48');
  drawStat(context, 392, 210, labels.best, String(stats.bestStreak), '#4f46e5');
  drawStat(context, 722, 210, labels.reviews, String(stats.reviews), '#0f766e');
  drawStat(
    context,
    62,
    382,
    labels.retention,
    stats.retention === null ? labels.noRetention : `${Math.round(stats.retention * 100)}%`,
    '#c2410c',
  );

  context.fillStyle = '#334155';
  context.font = '600 28px system-ui, sans-serif';
  context.fillText(labels.footer, 392, 468, 720);
  context.fillStyle = '#64748b';
  context.font = '500 22px system-ui, sans-serif';
  context.fillText(labels.brand, 392, 520, 720);
}

export function progressCardBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('The browser could not encode the progress card.'));
    }, 'image/png');
  });
}
