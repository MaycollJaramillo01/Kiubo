// Comprueba lo que trae textos de fuera: Word, PDF y páginas web. No sale a internet.
// Ejecutar con: npm run pruebas
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { deflateRawSync, gzipSync } from 'node:zlib';
import { DOMParser } from 'linkedom';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { enlacesDe, sinRepetir, textoDeHtml, textoDePdf, textoDeWord, textoSimple } from './src/lib/leer.ts';
import { esPrivada, leerPagina } from './src/lib/pagina.ts';

// Un .docx mínimo: un .zip con otro archivo delante del que importa.
function zip(archivos) {
  let cuerpo = Buffer.alloc(0);
  let indice = Buffer.alloc(0);
  for (const [nombre, texto] of archivos) {
    const [n, d, local, central] = [Buffer.from(nombre), deflateRawSync(texto), Buffer.alloc(30), Buffer.alloc(46)];
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(d.length, 18);
    local.writeUInt16LE(n.length, 26);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(d.length, 20);
    central.writeUInt16LE(n.length, 28);
    central.writeUInt32LE(cuerpo.length, 42);
    cuerpo = Buffer.concat([cuerpo, local, n, d]);
    indice = Buffer.concat([indice, central, n]);
  }
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50);
  fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(cuerpo.length, 16);
  return new Uint8Array(Buffer.concat([cuerpo, indice, fin]));
}

const pruebas = {
  async 'Word: cada precio en el renglón de su servicio, con tildes y sin lo borrado'() {
    const p = (t, antes = '') => `<w:p>${antes && `<w:pPr>${antes}</w:pPr>`}<w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
    const fila = (...c) => `<w:tr>${c.map((x) => `<w:tc><w:tcPr/>${p(x)}</w:tc>`).join('')}</w:tr>`;
    const xml = `<w:document><w:body>${p('Precios', '<w:pStyle w:val="Ttulo1"/>')}<w:tbl><w:tblPr/>${fila('Corte', '$35.000')}${fila('Barba &amp; ni&#241;os', '$20.000')}</w:tbl>${p('Con cita', '<w:numPr><w:ilvl/></w:numPr>')}<w:del><w:r><w:delText>Borrado</w:delText></w:r></w:del></w:body></w:document>`;
    assert.equal(await textoDeWord(zip([['[Content_Types].xml', '<x/>'], ['word/document.xml', xml]])), 'Precios\nCorte | $35.000\nBarba & niños | $20.000\n- Con cita');
    await assert.rejects(textoDeWord(new Uint8Array(100)));
    await assert.rejects(textoDeWord(zip([['otra/cosa.xml', '<x/>']])));
  },
  async 'PDF: respeta los renglones y separa los párrafos'() {
    const hoja = 'BT /F1 12 Tf 50 700 Td (Corte) Tj 100 0 Td ($35.000) Tj -100 -14 Td (Barba) Tj 100 0 Td ($20.000) Tj -100 -60 Td (Horario) Tj ET';
    const pdf = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj 4 0 obj<</Length ${hoja.length}>>stream\n${hoja}\nendstream endobj 5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>`;
    assert.equal(await textoDePdf(pdfjs, new TextEncoder().encode(pdf)), 'Corte $35.000\nBarba $20.000\n\nHorario');
    assert.equal(textoSimple(Buffer.from('Atención\r\nniños', 'latin1')), 'Atención\nniños');
  },
  async 'página: quita menús y código, y encuentra las demás páginas del sitio'() {
    const doc = new DOMParser().parseFromString(`<html><head><title>T</title><style>x</style></head><body>
      <nav><a href="/precios/">Precios</a><a href="/precios#a">Otra vez</a><a href="https://otro.com/x">Fuera</a><a href="/menu.pdf">Menú</a><a href="javascript:alert(1)">Mal</a><a href="/carrito">Carrito</a><a href="/"><img></a><a href="/sobre-mi"><img></a></nav>
      <h1>Barbería <b>Don Beto</b></h1><script>malo()</script><table><tr><td>Corte</td><td>$35.000</td></tr></table><ul><li>Barba</li><li>Tinte</li></ul><div><span>Cejas</span><span>$8.000</span></div><h2><span>H</span><span>o</span><span>y</span></h2><p>Pide <a href="/x">aquí</a>.</p><p hidden>Oculto</p><p>Calle 1<br>Bogotá</p></body></html>`, 'text/html');
    assert.deepEqual(enlacesDe(doc, 'https://www.beto.com/').map((e) => [e.url, e.nombre]), [['https://www.beto.com/precios/', 'Precios'], ['https://www.beto.com/sobre-mi', 'sobre mi'], ['https://www.beto.com/x', 'aquí']]);
    assert.equal(textoDeHtml(doc), 'Barbería Don Beto\n\nCorte | $35.000\n\n- Barba\n- Tinte\n\nCejas $8.000\n\nHoy\n\nPide aquí.\n\nCalle 1\nBogotá');
    // El encabezado y el pie se quedan solo en la primera. Un precio repetido en medio no se toca.
    assert.deepEqual(sinRepetir(['Menú\n\nInicio\n\n$5\n\nPie', 'Menú\n\nCorte\n\n$5\n\nBarba\n\nPie', 'Menú\n\nInicio\n\n$5\n\nPie']), ['Menú\n\nInicio\n\n$5\n\nPie', 'Corte\n\n$5\n\nBarba', '']);
  },
  async 'página: el servidor nunca entra en redes privadas, ni por una redirección'() {
    for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', 'fd00::1', '::ffff:127.0.0.1']) assert.ok(esPrivada(ip), ip);
    for (const ip of ['8.8.8.8', '76.76.21.21', '172.32.0.1']) assert.ok(!esPrivada(ip), ip);
    const sitio = createServer((req, res) => {
      const da = (estado, tipo, cuerpo = '', mas = {}) => res.writeHead(estado, { 'Content-Type': tipo, ...mas }).end(cuerpo);
      if (req.url === '/') return da(200, 'text/html; charset=utf-8', gzipSync('<h1>Año</h1>'), { 'Content-Encoding': 'gzip' });
      if (req.url === '/vieja') return da(200, 'text/html', Buffer.from('<meta charset="iso-8859-1"><h1>Año</h1>', 'latin1'));
      if (req.url === '/salta') return da(302, 'text/html', '', { Location: '/' });
      if (req.url === '/dentro') return da(302, 'text/html', '', { Location: 'http://169.254.169.254/' });
      if (req.url === '/vueltas') return da(302, 'text/html', '', { Location: '/vueltas' });
      if (req.url === '/bomba') return da(200, 'text/html', gzipSync(Buffer.alloc(9_000_000)), { 'Content-Encoding': 'gzip' });
      if (req.url === '/pdf') return da(200, 'application/pdf', '%PDF');
      da(404, 'text/html');
    });
    await new Promise((ok) => sitio.listen(0, '127.0.0.1', ok));
    const base = `http://127.0.0.1:${sitio.address().port}`;
    for (const u of [base, 'http://localhost/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://169.254.169.254/latest', 'http://192.168.0.1', 'http://ana:x@example.com/', 'http://example.com:8080/', 'localhost'])
      assert.match((await leerPagina(u)).error, /pública/, u);
    assert.ok('error' in (await leerPagina('file:///etc/passwd')));
    assert.match((await leerPagina('www.instagram.com/x')).error, /Instagram/);
    const local = (ip) => ip !== '127.0.0.1' && esPrivada(ip); // solo aquí: deja pasar al sitio de prueba
    assert.match((await leerPagina(`${base}/`, local)).html, /Año/);
    assert.match((await leerPagina(`${base}/vieja`, local)).html, /Año/);
    assert.equal((await leerPagina(`${base}/salta`, local)).url, `${base}/`);
    assert.match((await leerPagina(`${base}/dentro`, local)).error, /pública/);
    assert.match((await leerPagina(`${base}/vueltas`, local)).error, /vueltas/);
    assert.match((await leerPagina(`${base}/bomba`, local)).error, /pesada/);
    assert.match((await leerPagina(`${base}/pdf`, local)).error, /PDF/);
    assert.match((await leerPagina(`${base}/nada`, local)).error, /ya no existe/);
    sitio.close();
  },
};

for (const [nombre, prueba] of Object.entries(pruebas)) {
  await prueba();
  console.log('bien', nombre);
}
