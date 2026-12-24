import { listarEnEspera } from './datos.ts';
import { ahora } from './fechas.ts';
import type { Marco } from './tipos.ts';

export const marco = async (ruta: string): Promise<Marco> => ({
  ruta,
  esperan: (await listarEnEspera()).length,
  hoy: ahora(),
  moneda: process.env.MONEDA || 'USD',
});
