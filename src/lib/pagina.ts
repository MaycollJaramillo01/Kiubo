// Pide una página web pública. La dirección la escribe una persona: el servidor nunca debe servir de puente hacia redes privadas
// (la tuya, o la de Vercel). Por eso se revisa a qué equipo se conecta de verdad, también en cada redirección.
import { lookup } from 'node:dns';
import * as http from 'node:http';
import * as https from 'node:https';
import { BlockList, isIP } from 'node:net';
import { promisify } from 'node:util';
import { brotliDecompress, unzip } from 'node:zlib';

const privadas = new BlockList();
for (const red of ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.0.0.0/24', '192.0.2.0/24', '192.88.99.0/24', '192.168.0.0/16', '198.18.0.0/15', '198.51.100.0/24', '203.0.113.0/24', '224.0.0.0/3'])
  privadas.addSubnet(red.split('/')[0], Number(red.split('/')[1]));
export const esPrivada = (ip: string) => isIP(ip) !== 4 || privadas.check(ip); // ponytail: solo IPv4; casi ninguna página vive solo en IPv6

const TOPE = 3_000_000; // Vercel no deja responder más de 4,5 MB
const NO_PUBLICA = { error: 'Esa dirección no es de una página pública.' };
type Leida = { url: string; html: string } | { error: string };

function pedir(u: URL, prohibida: (ip: string) => boolean, signal: AbortSignal) {
  return new Promise<http.IncomingMessage>((bien, mal) => {
    (u.protocol === 'https:' ? https : http).get(u, {
      signal,
      family: 4,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Kiubo)', Accept: 'text/html', 'Accept-Encoding': 'gzip, br', 'Accept-Language': 'es' },
      // Se comprueba aquí, y no antes, para que la dirección no pueda cambiar entre la revisión y la conexión.
      lookup: (nombre, o, listo) => lookup(nombre, { family: 4 }, (error, ip) => listo(error ?? (prohibida(ip) ? Object.assign(new Error('privada'), { code: 'PRIVADA' }) : null), o.all ? [{ address: ip, family: 4 }] : ip, 4)),
    }, bien).on('error', mal);
  });
}

export async function leerPagina(escrita: string, prohibida = esPrivada): Promise<Leida> {
  const signal = AbortSignal.timeout(15_000);
  const intentos = /^https?:\/\//i.test(escrita) ? [escrita] : [`https://${escrita}`, `http://${escrita}`];
  let problema = 'No encontramos esa página. Revisa que la dirección esté bien escrita.';
  for (const intento of intentos) {
    try {
      let u = new URL(intento);
      for (let saltos = 0; saltos < 6; saltos++) {
        // Con otro puerto o con usuario y clave no es una página para clientes.
        if (!/^https?:$/.test(u.protocol) || u.username || (prohibida === esPrivada && u.port) || u.hostname.startsWith('[') || (isIP(u.hostname) && prohibida(u.hostname))) return NO_PUBLICA;
        if (/(^|\.)(instagram|facebook|fb|tiktok)\.com$/.test(u.hostname)) return { error: 'Instagram, Facebook y TikTok no dejan leer sus páginas. Copia el texto y pégalo en un tema.' };
        const r = await pedir(u, prohibida, signal);
        const estado = r.statusCode ?? 0;
        if (estado >= 300 && estado < 400 && r.headers.location) {
          r.destroy();
          u = new URL(r.headers.location, u);
          continue;
        }
        const tipo = r.headers['content-type'] ?? '';
        const error = estado === 404 || estado === 410 ? 'Esa página ya no existe.'
          : estado >= 500 ? 'Esa página está fallando ahora mismo. Prueba más tarde.'
          : estado >= 400 ? 'Esa página no nos deja leerla. Copia su texto y pégalo en un tema.'
          : /pdf/i.test(tipo) ? 'Ese enlace es un PDF. Descárgalo y tráelo con «Traer un archivo».'
          : !/html/i.test(tipo) ? 'Ese enlace no es una página con texto.' : '';
        if (error) return r.destroy(), { error };
        const partes: Buffer[] = [];
        let largo = 0;
        for await (const parte of r) {
          if ((largo += parte.length) > TOPE) return r.destroy(), { error: 'Esa página es demasiado pesada. Copia su texto y pégalo en un tema.' };
          partes.push(parte);
        }
        const forma = r.headers['content-encoding'];
        const abrir = forma === 'br' ? promisify(brotliDecompress) : forma ? promisify(unzip) : undefined;
        const datos = abrir ? await abrir(Buffer.concat(partes), { maxOutputLength: TOPE }) : Buffer.concat(partes);
        const letras = /charset=["']?([\w-]+)/i.exec(tipo)?.[1] ?? /<meta[^>]+charset=["']?([\w-]+)/i.exec(datos.toString('latin1', 0, 2048))?.[1] ?? 'utf-8';
        let lector: TextDecoder;
        try { lector = new TextDecoder(letras); } catch { lector = new TextDecoder(); }
        return { url: u.href, html: lector.decode(datos) };
      }
      return { error: 'Esa página da demasiadas vueltas antes de abrir. Copia su texto y pégalo en un tema.' };
    } catch (error) {
      const codigo = (error as { code?: string }).code;
      if (codigo === 'PRIVADA') return NO_PUBLICA;
      if (codigo === 'ERR_BUFFER_TOO_LARGE') return { error: 'Esa página es demasiado pesada. Copia su texto y pégalo en un tema.' };
      if (signal.aborted) return { error: 'Esa página tardó demasiado en responder. Prueba otra vez.' };
      if (/CERT|SSL|TLS|SELF_SIGNED|ALTNAME/.test(codigo ?? '')) problema = 'El candado de seguridad de esa página está vencido o mal puesto, y por eso no la leemos.';
    }
  }
  return { error: problema };
}
