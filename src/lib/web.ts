// Lo que comparten el botón de tu página, el chat y la pantalla donde se configura.
const canal = (x: number) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4);
// Blanco o casi negro, el que mejor se lea sobre ese color.
export function tinta(color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => canal(parseInt(color.slice(i, i + 2), 16)));
  const luz = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (luz + 0.05) >= (luz + 0.05) / 0.0555 ? '#ffffff' : '#111111';
}
// La dirección de tu Kiubo en internet. En Vercel no cambia aunque se abra desde un enlace de prueba.
export const sitioDe = (url: URL) => (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : url.origin);
