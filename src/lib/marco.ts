import { listarEnEspera } from './datos.ts';
import { ahora } from './fechas.ts';
import type { Marco } from './tipos.ts';

export const marco = (ruta: string): Marco => ({
  ruta,
  esperan: listarEnEspera().length,
  hoy: ahora(),
  moneda: process.env.MONEDA || 'USD',
});
