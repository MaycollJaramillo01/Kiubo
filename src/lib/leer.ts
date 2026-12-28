// Saca el texto de un PDF, un Word o una página web. Corre en el navegador: el archivo no sale del equipo de quien lo trae.
import type * as PdfJs from 'pdfjs-dist/legacy/build/pdf.mjs';

// Un solo espacio, sin renglones vacíos repetidos ni viñetas sueltas.
export const ordenar = (t: string) => t.replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/^[-•]$/gm, '').replace(/\n{3,}/g, '\n\n').trim();

// Los archivos del Bloc de notas antiguos no vienen en UTF-8 y perderían las tildes.
export function textoSimple(datos: Uint8Array) {
  try {
    return ordenar(new TextDecoder('utf-8', { fatal: true }).decode(datos));
  } catch {
    return ordenar(new TextDecoder('windows-1252').decode(datos));
  }
}

// Conserva los renglones y separa los párrafos: así un servicio queda en la misma línea que su precio.
export async function textoDePdf(pdfjs: typeof PdfJs, datos: Uint8Array) {
  const tarea = pdfjs.getDocument({ data: datos, verbosity: 0 });
  try {
    const pdf = await tarea.promise;
    const hojas: string[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      let hoja = '';
      let antes: number | undefined;
      for (const i of items) {
        if (!('str' in i)) continue;
        const y = i.transform[5];
        if (i.str.trim()) {
          if (antes !== undefined && Math.abs(antes - y) > i.height * 1.9) hoja += '\n\n';
          antes = y;
        }
        hoja += i.str + (i.hasEOL ? '\n' : '');
      }
      hojas.push(hoja);
    }
    return ordenar(hojas.join('\n\n'));
  } finally {
    await tarea.destroy();
  }
}

// Un .docx es un .zip con un XML dentro. El navegador ya sabe descomprimir: solo hay que encontrarlo.
async function deZip(datos: Uint8Array, cual: RegExp) {
  const v = new DataView(datos.buffer, datos.byteOffset, datos.byteLength);
  let fin = datos.length - 22;
  while (fin >= 0 && v.getUint32(fin, true) !== 0x06054b50) fin--;
  if (fin < 0) return;
  let p = v.getUint32(fin + 16, true);
  for (let n = v.getUint16(fin + 10, true); n > 0; n--) {
    const nombre = v.getUint16(p + 28, true);
    if (cual.test(new TextDecoder().decode(datos.subarray(p + 46, p + 46 + nombre)))) {
      const inicio = v.getUint32(p + 42, true);
      const desde = inicio + 30 + v.getUint16(inicio + 26, true) + v.getUint16(inicio + 28, true);
      const parte = new Blob([datos.slice(desde, desde + v.getUint32(p + 20, true))]);
      return v.getUint16(p + 10, true) ? new Response(parte.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text() : parte.text();
    }
    p += 46 + nombre + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
}
const SIGNOS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
export async function textoDeWord(datos: Uint8Array) {
  const xml = await deZip(datos, /^word\/document\d*\.xml$/);
  if (xml === undefined) throw new Error('No es un Word');
  let t = '';
  let celdas = 0; // dentro de una tabla, cada fila queda en un renglón
  // «Fallback» repite los cuadros de texto para versiones viejas de Word.
  for (const [, abre, cierra, texto] of xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, '').matchAll(/<w:(tc|tab|br|cr|numPr|pStyle w:val="(?:Heading|T.{0,8}tulo)[^"]*")(?=[ />])|<\/w:(p|tc|tr)>|<w:t(?: [^>]*)?>([^<]*)/g)) {
    if (texto !== undefined) t += texto;
    else if (abre === 'tc') celdas++;
    else if (abre === 'numPr') t += '- ';
    else if (abre?.startsWith('pStyle')) t += '\n';
    else if (abre) t += abre === 'tab' || celdas ? ' ' : '\n';
    else if (cierra === 'p') t += celdas ? ' ' : '\n';
    else if (cierra === 'tc') { celdas--; t += '| '; }
    else t = `${t.replace(/[| ]+$/, '')}\n`;
  }
  return ordenar(t.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (todo, hex, dec, letra) => (letra ? SIGNOS[letra] ?? todo : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(dec)))));
}

const SOBRA = 'script,style,noscript,template,svg,iframe,nav,select,button,dialog,[hidden],[aria-hidden="true"]';
const BLOQUE = /^(address|article|aside|blockquote|dd|details|div|dl|dt|figcaption|figure|footer|form|h[1-6]|header|hr|main|ol|p|pre|section|summary|table|ul)$/;
export function textoDeHtml(doc: Document) {
  doc.querySelectorAll(SOBRA).forEach((e) => e.remove());
  const leer = (nodo: Node): string => {
    if (nodo.nodeType === 3) return (nodo.nodeValue ?? '').replace(/\s+/g, ' ');
    if (nodo.nodeType !== 1) return '';
    const e = nodo.nodeName.toLowerCase();
    if (e === 'br') return '\n';
    const dentro = [...nodo.childNodes].map(leer).join('');
    if (e === 'td' || e === 'th') return `${dentro.replace(/\s+/g, ' ').trim()} | `;
    if (e === 'tr') return `\n${dentro.replace(/[| ]+$/, '')}`;
    if (e === 'li') return `\n- ${dentro.trim()}`;
    // «<span>Corte</span><span>$35.000</span>» se ve separado en la página. Letra por letra es un título animado: ese no se separa.
    if (/^(a|span|label|time|small)$/.test(e) && dentro.trim().length > 1) return ` ${dentro} `;
    return BLOQUE.test(e) ? `\n\n${dentro}\n\n` : dentro;
  };
  return ordenar(doc.body ? leer(doc.body) : '').replace(/ ([.,;:!?)])/g, '$1');
}

// Las otras páginas del mismo sitio, con el nombre que tienen en su menú. Se leen antes de «textoDeHtml», que quita el menú.
const NO_SIRVE = /\.(?!html?$|php$|aspx?$)\w{2,5}$|\/(wp-|cart|carrito|checkout|login|signin|account|mi-cuenta|cuenta|tag|author|feed)/i;
export const clave = (u: string | URL) => { const { hostname, pathname } = new URL(u); return hostname.replace(/^www\./, '') + pathname.replace(/\/(index\.\w+)?$/, ''); };
export function enlacesDe(doc: Document, base: string, tope = 30) {
  const vistas = new Map<string, { url: string; nombre: string }>();
  for (const a of doc.querySelectorAll('a[href]')) {
    let u: URL;
    try { u = new URL(a.getAttribute('href')!, base); } catch { continue; }
    if (!/^https?:$/.test(u.protocol) || u.search || NO_SIRVE.test(u.pathname) || clave(u).split('/')[0] !== clave(base).split('/')[0]) continue;
    u.hash = '';
    const nombre = (a.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    const k = clave(u);
    if (k === clave(base)) continue;
    if (!vistas.has(k) && vistas.size < tope) vistas.set(k, { url: u.href, nombre });
    else if (vistas.has(k) && !vistas.get(k)!.nombre) vistas.get(k)!.nombre = nombre; // el primero era una imagen
  }
  return [...vistas.values()].map((p) => ({ ...p, nombre: p.nombre || decodeURI(new URL(p.url).pathname).split('/').filter(Boolean).at(-1)!.replace(/[-_]+/g, ' ') }));
}

// El encabezado y el pie se repiten en todo el sitio: se quedan solo en la primera página.
// Se quitan únicamente al principio y al final, para no dejar sin su precio a un servicio que cuesta lo mismo que otro.
export function sinRepetir(textos: string[]) {
  const [primera = [], ...demas] = textos.map((t) => t.split(/\n\n/));
  return [primera, ...demas.map((b) => {
    let i = 0;
    let f = 0;
    while (i < b.length && b[i] === primera[i]) i++;
    while (f < b.length - i && b.at(-1 - f) === primera.at(-1 - f)) f++;
    return b.slice(i, b.length - f);
  })].map((b) => b.join('\n\n'));
}
