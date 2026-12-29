// Comprueba lo que no se ve en pantalla. No gasta solicitudes: usa un NVIDIA simulado.
// Ejecutar con: npm run pruebas
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

const guion = []; // lo que contestará el modelo simulado, una entrada por solicitud
const recibido = [];
const avisos = []; // lo que llegaría al celular
const nvidia = createServer(async (req, res) => {
  let cuerpo = '';
  for await (const p of req) cuerpo += p;
  if (req.url === '/ntfy') return void (avisos.push(JSON.parse(cuerpo)), res.end('{}'));
  recibido.push({ ...JSON.parse(cuerpo), ruta: req.url, clave: req.headers['x-api-key'] ?? req.headers.authorization });
  const turno = guion.shift() ?? { estado: 500, codigo: 'pidió más de lo que dice el guion' };
  if (turno.tarda) await new Promise((listo) => setTimeout(listo, turno.tarda));
  if (turno.estado) return res.writeHead(turno.estado, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: { type: 'x', code: turno.codigo, message: turno.codigo ?? '' } }));
  if (req.url.startsWith('/v1/messages')) {
    const content = (turno.usa ?? []).map(([name, input], i) => ({ type: 'tool_use', id: `toolu_${recibido.length}_${i}`, name, input }));
    return res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', content, stop_reason: turno.corta ?? 'tool_use', usage: {} }));
  }
  const tool_calls = (turno.usa ?? []).map(([name, args], i) => ({ id: `t${i}`, type: 'function', function: { name, arguments: JSON.stringify(args) } }));
  const salida = JSON.stringify({ choices: [{ message: { content: (turno.texto ?? []).join(''), tool_calls } }] });
  res.writeHead(200, { 'Content-Type': 'application/json' });
  if (turno.cuelga) res.write(salida.slice(0, 20));
  else res.end(salida);
});
await new Promise((ok) => nvidia.listen(0, '127.0.0.1', ok));

Object.assign(process.env, {
  BASE_DE_DATOS: ':memory:', TURSO_DATABASE_URL: process.env.PRUEBAS_TURSO ?? '', CLAVE_ACCESO: 'clave-de-prueba', NVIDIA_API_KEY: 'prueba',
  ZONA_HORARIA: 'America/Lima', // la misma hora que Bogotá, sin sus festivos: así las pruebas no dependen del día
  NTFY_URL: `http://127.0.0.1:${nvidia.address().port}/ntfy`,
  NVIDIA_BASE_URL: `http://127.0.0.1:${nvidia.address().port}`, OPENAI_BASE_URL: `http://127.0.0.1:${nvidia.address().port}/openai`, ANTHROPIC_BASE_URL: `http://127.0.0.1:${nvidia.address().port}`,
});
const datos = await import('./src/lib/datos.ts');
const { correr, todas } = await import('./src/lib/db.ts');
const { deOtraCosa, malCopiado, repite, seDespide, sinInsistir, sinRespaldo, supone } = await import('./src/lib/hechos.ts');
const { atender, historial, instrucciones, pideSilencio } = await import('./src/lib/agente.ts');
const { borrarArticulo, buscarConocimiento, guardarArticulo, trocear } = await import('./src/lib/conocimiento.ts');
const { ahora, fechaLarga, festivos, lunesDe, normalizar, sumarDias } = await import('./src/lib/fechas.ts');
const { activarSegundo, cambiarClave, cerrarAcceso, cerrarLosDemas, codigoDe, entrar, estrenar, hayClaveDeAcceso, listarAccesos, prepararSegundo, quitarSegundo, sesionValida, salir, turnoDe, vaMuyRapido } = await import('./src/lib/sesion.ts');
const { abierto, buscarHoras, horarioEnTexto, horasLibres, cambiaOAnade, proximoCambio, quiereCancelar, sinElegir } = await import('./src/lib/horario.ts');
const { aCsv, copia, ultimaCopia } = await import('./src/lib/copia.ts');
const { activarAvisos, listarFallas, olvidarFallas, probarAviso } = await import('./src/lib/avisos.ts');
const { avisoDeDatos, faltaEnElAviso } = await import('./src/lib/permiso.ts');
const { GET, POST } = await import('./src/pages/api/chat.ts');
const { conexion, elegirModelo, guardarClave, pedirModelo, problemaConLaClave } = await import('./src/lib/modelo.ts');
const DE_FABRICA = await datos.leerAgente();
// Para que las pruebas no dependan del día en que se ejecutan.
const SIEMPRE = Array(7).fill({ desde: '08:00', hasta: '20:00' });
await datos.guardarAgente({ ...DE_FABRICA, horario: SIEMPRE, anticipacion: 0, espera: 0 });

const hablar = async (id, texto, corte = new AbortController()) => {
  const mensaje = await datos.agregarMensaje(id, 'cliente', texto);
  const eventos = [];
  for await (const e of atender(id, corte.signal, mensaje)) eventos.push(e);
  return eventos;
};
const dice = (chat, mas) => ({ usa: [['responder', { ya_dijo: '', quiere: '', idioma: 'español', dato: 'nada', no_esta: 'nada', chat, ...mas }]] });
const leido = (e) => e.filter((x) => x.tipo === 'texto').map((x) => x.texto).join('');
const galletas = (sesion) => ({ get: () => (sesion ? { value: sesion } : undefined) });
const escribir = (cuerpo, { sesion, ip = '10.0.0.1' } = {}) => POST({ request: new Request('http://x', { method: 'POST', body: JSON.stringify(cuerpo) }), cookies: galletas(sesion), clientAddress: ip });
const eventosDe = async (r) => (await r.text()).trim().split('\n').map((l) => JSON.parse(l));
const ver = (ficha, sesion) => GET({ request: new Request('http://x', { headers: { 'x-ficha': ficha } }), cookies: galletas(sesion) });
const nueva = () => datos.crearConversacion();
const manana = sumarDias(ahora(), 1);

const pruebas = {
  async 'agente: cada turno lo decide el modelo con toda la conversación delante, y lo que afirma se comprueba aparte'() {
    const catalogo = await guardarArticulo({ titulo: 'Productos', activo: true, contenido: 'Blusas desde $35.000 hasta $65.000.\nPijamas desde $45.000 hasta $75.000.' });
    const url = 'https://example.org/blusa.jpg';
    const fotos = await guardarArticulo({ titulo: 'Fotos de productos', activo: true, contenido: `Blusa básica | ${url}` });
    try {
      const id = await nueva();
      const saludo = (await datos.leerMensajes(id))[0].texto;
      const van = recibido.length;
      const charla = [['Tengo 100 mil para un regalo', 'Con $100.000 le alcanza para una pijama.'], ['una pijama', '¿Qué talla necesita?'], ['10', '¿Qué color le gusta?'], ['amarillo', 'Pijama talla 10, amarilla. ¿A qué ciudad va?']];
      for (const [cliente, agente] of charla) {
        guion.push(dice(agente));
        assert.equal(leido(await hablar(id, cliente)), agente);
      }
      assert.equal(recibido.length, van + charla.length, 'nada se contesta sin preguntarle al modelo');
      const { messages, tools } = recibido.at(-1);
      assert.deepEqual(messages.slice(1).map((m) => m.content), charla.flat().slice(0, -1), 'lee toda la charla, en orden');
      assert.ok(saludo && messages[0].content.includes(`ya le escribiste: «${saludo}»`), 'sabe cómo saludó');

      // La foto la elige por su nombre: el enlace no lo ve, y así no puede inventarse uno.
      const { foto } = tools.find((t) => t.function.name === 'responder').function.parameters.properties;
      assert.deepEqual(foto.enum, ['ninguna', 'Blusa básica']);
      assert.ok(!JSON.stringify(recibido.at(-1)).includes(url));
      guion.push(dice('Esta es.', { foto: 'Blusa básica' }), dice('¿Le gusta?', { foto: 'Otra que no existe' }));
      assert.equal((await hablar(id, 'muéstreme la blusa')).find((e) => e.tipo === 'texto').foto, url);
      assert.equal((await datos.leerMensajes(id)).at(-1).foto, url);
      assert.equal((await hablar(id, 'a ver')).find((e) => e.tipo === 'texto').foto, undefined);
      assert.match(recibido.at(-1).messages[0].content, /Blusa básica \(ya se la enviaste\)/);
      guion.push(dice('Sí, esa misma. ¿La lleva?', { foto: 'Blusa básica' }), dice('Sí, esa misma. ¿La lleva?', { foto: 'ninguna' }));
      assert.equal((await hablar(id, 'es la de algodón?')).find((e) => e.tipo === 'texto').foto, undefined, 'no manda la misma foto en cada mensaje');
      assert.match(recibido.at(-1).messages.at(-1).content, /ya se la enviaste/);

      // El precio de una cosa no vale para otra: si no viene en el trozo que copió, se le enseña de qué es y lo corrige él.
      const rango = (que) => ({ dato: `${que} desde $45.000 hasta $75.000` });
      guion.push(dice('Las pijamas van de $35.000 a $65.000.', { dato: 'precio de las pijamas' }), dice('Las pijamas van de $45.000 a $75.000.', rango('Pijamas')));
      assert.equal(leido(await hablar(id, '¿y las pijamas?')), 'Las pijamas van de $45.000 a $75.000.');
      assert.match(recibido.at(-1).messages.at(-1).content, /\$35\.000» está escrito así: «Blusas desde \$35\.000 hasta \$65\.000/);
      guion.push(dice('Las blusas van de 35 mil a 65 mil pesos.', { dato: 'Blusas desde 35 mil hasta 65 mil pesos' }));
      assert.equal(leido(await hablar(id, '¿y las blusas?')), 'Las blusas van de 35 mil a 65 mil pesos.', 'copiarlo con otra forma de escribir el precio no es inventarlo');
      // Una cuenta con sus partes a la vista vale, y después puede repetir el total solo.
      const partes = { dato: 'Blusas desde $35.000 hasta $65.000. Pijamas desde $45.000 hasta $75.000.' };
      guion.push(dice('Blusa de $35.000 y pijama de $45.000: $80.000.', partes), dice('En total, $80.000.'));
      await hablar(id, '¿cuánto es una de cada?');
      assert.equal(leido(await hablar(id, 'o sea?')), 'En total, $80.000.');
      // Un precio que nadie escribió no llega nunca.
      const mala = dice('La blusa vale $52.000. ¿La quiere en talla 10?');
      guion.push(mala, dice('Las blusas van de $35.000 a $65.000.', { dato: 'Blusas desde $35.000 hasta $65.000.' }));
      assert.equal(leido(await hablar(id, '¿cuánto vale?')), 'Las blusas van de $35.000 a $65.000.');
      assert.match(recibido.at(-1).messages.at(-1).content, /«\$52\.000» no está escrito/);
      guion.push(mala, mala, mala);
      assert.equal(leido(await hablar(id, '¿segura?')), 'Ese dato no lo tengo. El equipo lo puede confirmar. ¿La quiere en talla 10?', 'si insiste, solo se quita lo que no se sostiene');
      // Tampoco se queda dando vueltas con la misma pregunta.
      guion.push(dice('¿Qué talla necesita?'), dice('Entonces la 12.'));
      assert.equal(leido(await hablar(id, 'mejor 12')), 'Entonces la 12.');
      assert.deepEqual(repite('Para 7 años la talla es la 8.', ['Para 12 años la talla es la 12.'], 'para el de 7'), [], 'con otra cifra ya no es lo mismo');
      const talla = 'Listo. ¿Qué talla necesita la niña?';
      assert.equal(sinInsistir('El empaque de regalo es gratis. ¿Qué talla necesita la niña? Así le busco algo. ¿O prefiere un bono?', 'Empaque de regalo gratis', [talla]), 'El empaque de regalo es gratis. ¿O prefiere un bono?', 'la pregunta que acaba de hacer ya la tiene encima');
      assert.equal(sinInsistir('Entendido, es niña. ¿Qué talla necesita la niña?', 'Niñas: blusas', ['es niña', talla]), 'Entendido, es niña. ¿Qué talla necesita la niña?', 'si lo demás no le cuenta nada nuevo, la pregunta se queda');
      assert.equal(sinInsistir('Van de $45.000. ¿Qué talla necesita la niña?', 'Pijamas desde $45.000', [talla, 'El empaque es gratis.']), 'Van de $45.000. ¿Qué talla necesita la niña?', 'pero puede volver a ella');
      assert.equal(repite('¿Qué talla necesita la niña? Así le busco algo.', [talla], 'me gusta la blusa').length, 1, 'si solo trae esa pregunta, no contesta nada');
      assert.equal(sinInsistir('El empaque es gratis. ¿Qué talla necesita el niño?', 'Empaque gratis', [talla]), 'El empaque es gratis. ¿Qué talla necesita el niño?', 'preguntar por otro no es insistir');
      const lista = 'Hay blusas de $35.000 a $65.000, jeans de $45.000 a $95.000 y pijamas de $45.000 a $75.000.';
      assert.equal(repite(`¡Qué lindo! ${lista} El empaque es gratis.`, [`Con eso le alcanza. ${lista} ¿Cuál le gusta?`], 'es un regalo').length, 1, 'ni la misma lista otra vez');
    } finally {
      await borrarArticulo(fotos.id);
      await borrarArticulo(catalogo.id);
    }
  },
  'agente: distingue una cifra escrita, dicha por el cliente o calculada, de una inventada'() {
    const escrito = 'Blusas desde $35.000 hasta $65.000. Pijamas desde $45.000. Envío de 3 a 5 días hábiles. Escribe al +57 300 555 0102. https://tienda.co/catalogo';
    for (const [m, dicho = ''] of [
      ['Van de $35.000 a $65.000.'], ['Desde 35 mil.'], ['Con sus $100.000 le alcanza.', 'tengo 100'], ['Una blusa de $35.000 y una pijama de $45.000 suman $80.000.'], ['Dos blusas de $35.000 son $70.000.'],
      ['Le sobran $55.000 si lleva la de $45.000.', 'tengo 100 mil'], ['Llega de 3 a 5 días.'], ['Para una niña de 6 años.', 'tiene seis años'], ['Hay talla 10.'], ['Llame al +57 300 555 0102.'], ['Mire https://tienda.co/catalogo.'],
    ]) assert.deepEqual(sinRespaldo(m, escrito, dicho), [], m);
    for (const [m, dicho = ''] of [
      ['Vale $52.000.'], ['Vale 52 mil pesos.'], ['El envío vale $10.000.', 'talla 10'], ['Todo queda en $83.000.'], ['Tarda entre 2 y 4 días.'], ['It takes 2 to 4 days.'], ['Hay 20% de descuento.'], ['Llame al 300 999 8877.'], ['Mire www.otra.com.'],
    ]) assert.equal(sinRespaldo(m, escrito, dicho).length, 1, m);
  },
  async 'fechas: rechaza las que no existen y calcula el lunes'() {
    assert.equal(normalizar('2026-02-31T10:00'), null);
    assert.equal(normalizar('mañana a las 3'), null);
    assert.equal(normalizar('2026-12-23 15:00'), '2026-12-23T15:00:00');
    assert.equal(lunesDe('2026-12-27'), '2026-12-21');
    assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  },
  async 'conocimiento: pequeño entra completo, mediano además destaca lo que se parece, grande busca'() {
    const a = await guardarArticulo({ titulo: 'Horario', contenido: 'Abrimos de 8 a 5.', activo: true });
    await guardarArticulo({ titulo: 'Borrador', contenido: 'No publicar', activo: false });
    assert.deepEqual((await buscarConocimiento('hola')).map((t) => t.titulo), ['Horario']);
    const b = await guardarArticulo({ titulo: 'Relleno', contenido: Array(300).fill('Texto sin relación alguna con la consulta.').join('\n\n'), activo: true });
    const c = await guardarArticulo({ titulo: 'Envíos', contenido: 'El envío a La Ceiba tarda dos días.', activo: true });
    assert.deepEqual((await buscarConocimiento('¿cuánto tardan los envios?')).map((t) => t.titulo), ['Horario', 'Relleno', 'Envíos', 'Envíos']); // todo, y lo que se parece otra vez
    const e = await guardarArticulo({ titulo: 'Más relleno', contenido: Array(500).fill('Texto sin relación alguna con la consulta.').join('\n\n'), activo: true });
    assert.equal((await buscarConocimiento('¿cuánto tardan los envios?'))[0].titulo, 'Envíos');
    assert.deepEqual(await buscarConocimiento('") OR * NEAR('), []);
    await borrarArticulo(e.id);
    assert.ok(trocear('x'.repeat(5000)).every((t) => t.length <= 800));
    // Una lista larga nunca separa un servicio de su precio, aunque vayan en renglones distintos.
    const lista = Array.from({ length: 120 }, (_, i) => `Servicio número ${i}\n$${i}.000`).join('\n');
    for (let i = 0; i < 120; i++) assert.ok(trocear(lista).some((t) => t.includes(`Servicio número ${i}\n$${i}.000`)), `servicio ${i}`);
    await borrarArticulo(b.id);
    // Lo escrito a mano va siempre, aunque se haya traído un documento enorme y la pregunta no se le parezca.
    const d = await guardarArticulo({ titulo: 'Manual', contenido: `${'Relleno del documento.\n'.repeat(1500)}El parqueadero cuesta $4.000 la hora.`, activo: true, origen: 'Manual.pdf' });
    assert.equal(d.origen, 'Manual.pdf');
    const halla = await buscarConocimiento('¿tienen parqueadero?');
    assert.deepEqual(halla.slice(0, 2).map((t) => t.titulo), ['Horario', 'Envíos']);
    assert.match(halla[2].texto, /\$4\.000/);
    assert.deepEqual((await buscarConocimiento('??')).map((t) => t.titulo), ['Horario', 'Envíos']);
    await borrarArticulo(d.id);
    await borrarArticulo(c.id);
    assert.match(await instrucciones(await datos.leerAgente(), 'hola'), /Abrimos de 8 a 5/);
    await borrarArticulo(a.id);
  },
  async 'contactos: al borrar uno, lo suyo se queda sin dueño; al borrar una conversación, se van sus mensajes'() {
    const c = await datos.guardarContacto({ nombre: 'Temporal', telefono: '', correo: '', etiquetas: ['x'], notas: '' });
    const o = await datos.guardarOportunidad({ titulo: 'T', contacto_id: c.id, valor: 1, etapa: 'nuevo' });
    const id = await nueva();
    await datos.vincularContacto(id, c.id);
    await datos.borrarContacto(c.id);
    assert.equal((await datos.leerConversacion(id)).contacto_id, null);
    assert.equal((await datos.listarOportunidades()).find((x) => x.id === o.id).contacto_id, null);
    assert.equal(await datos.guardarContacto({ ...c, nombre: 'Fantasma' }), undefined, 'no revive lo borrado');
    await datos.borrarOportunidad(o.id);
    await datos.borrarConversacion(id);
    assert.deepEqual(await datos.leerMensajes(id), []);
  },
  async 'citas: detecta los cruces y permite las seguidas'() {
    const c = await datos.guardarCita({ titulo: 'A', contacto_id: null, inicio: '2030-01-10T10:00:00', minutos: 60, notas: '', estado: 'confirmada' });
    assert.equal((await datos.citaQueChoca('2030-01-10T10:30:00', 30))?.id, c.id);
    assert.equal((await datos.citaQueChoca('2030-01-10T09:30:00', 31))?.id, c.id);
    assert.equal(await datos.citaQueChoca('2030-01-10T11:00:00', 30), undefined);
    assert.equal(await datos.citaQueChoca('2030-01-10T09:30:00', 30), undefined);
    assert.equal(await datos.citaQueChoca('2030-01-10T10:00:00', 60, c.id), undefined);
  },
  async 'horario: horas libres, días cerrados y texto'() {
    const reglas = { horario: [null, ...Array(5).fill({ desde: '08:00', hasta: '10:00' }), { desde: '08:00', hasta: '09:00' }], minutos: 45, anticipacion: 0 };
    assert.equal(horarioEnTexto(reglas), 'lunes a viernes de 8:00 a. m. a 10:00 a. m.; sábado de 8:00 a. m. a 9:00 a. m.');
    assert.deepEqual(horasLibres(reglas, '2031-01-06', []), ['08:00', '08:45'], 'la última cita debe caber entera');
    await datos.guardarCita({ titulo: 'B', contacto_id: null, inicio: '2031-01-06T08:30:00', minutos: 60, notas: '', estado: 'confirmada' });
    const h = await buscarHoras(reglas, '2031-01-05'); // domingo cerrado, lunes lleno
    assert.deepEqual([h.fecha, h.libres], ['2031-01-07', ['08:00', '08:45']]);
    assert.ok(!abierto(reglas, '2031-01-05T09:00:00') && !abierto(reglas, '2031-01-07T10:01:00') && abierto(reglas, '2031-01-07T10:00:00'));
    assert.deepEqual(horasLibres({ ...reglas, anticipacion: 1e6 }, '2031-01-07', []), [], 'respeta la anticipación');
  },
  'horario: solo vale el día y la hora que el cliente dijo o aceptó'() {
    const creado = '2026-12-25T18:00:00'; // viernes
    const falta = (inicio, ...textos) => sinElegir(textos.map((t) => ({ creado, autor: t.startsWith('>') ? 'agente' : 'cliente', texto: t.replace('>', '') })), `${inicio}:00`);
    for (const [inicio, ...textos] of [
      ['2026-12-29T10:00', 'el martes a las 10'],
      ['2026-12-29T15:30', 'el 29 a las 3 y media'],
      ['2026-12-29T10:00', 'la del 29, a las 10'],
      ['2026-12-26T10:00', 'mañana a las diez de la mañana, soy Raúl, 300 12 34 56'],
      ['2026-12-27T12:00', 'pasado mañana al mediodía'],
      ['2026-12-25T19:00', '¿tienen hoy? 7pm'],
      ['2026-12-29T10:00', 'el lunes a las 10', '>El lunes 28 no atendemos. ¿Te sirve el martes 29 de diciembre a las 10:00 a. m.?', 'sí'],
      ['2026-12-26T09:00', 'mañana', '>Mañana sábado 26 hay 9:00 a. m., 11:00 a. m. y 12:00 p. m.', 'la primera', '>¿Me das tu nombre? ¿Te ayudo en algo más hoy?', 'Ana'],
      ['2026-12-29T10:00', 'el martes a las 10', 'quiero el de 35 mil'],
      ['2026-12-29T10:00', 'Monday at 10', '>Does Tuesday, December 29 at 10:00 AM work for you?', 'yes'],
    ]) assert.equal(falta(inicio, ...textos), null, textos.join(' / '));
    for (const [que, inicio, ...textos] of [
      ['día', '2026-12-29T10:00', 'el lunes a las 10'],
      ['día', '2026-12-29T10:00', '¿cuándo abren?', '>De martes a viernes de 9:00 a. m. a 7:00 p. m.', 'el lunes a las 10'],
      ['día', '2026-12-29T10:00', 'el martes a las 10', 'mejor el lunes'],
      ['día', '2027-01-05T10:00', 'el martes a las 10'],
      ['día', '2026-12-26T10:00', 'el lunes por la mañana, a las 10'],
      ['hora', '2026-12-26T09:00', 'mañana por la mañana'],
      ['hora', '2026-12-26T13:00', 'quiero una por la tarde, mañana'],
      ['hora', '2026-12-26T09:00', '¿qué horario tienen?', '>De martes a viernes de 9:00 a. m. a 7:00 p. m.', 'mañana entonces'],
      ['hora', '2026-12-26T08:00', 'mañana a las 8 de la noche'],
    ]) assert.equal(falta(inicio, ...textos), que, textos.join(' / '));
  },
  async 'horario: ofrece las de la parte del día que le sirve, pero ve todas las libres'() {
    const reglas = { horario: Array(7).fill({ desde: '09:00', hasta: '19:00' }), minutos: 60, anticipacion: 0 };
    const tarde = await buscarHoras(reglas, '2031-02-03', 'tarde');
    assert.deepEqual([tarde.libres[0], tarde.libres.at(-1), tarde.ofrece], ['09:00', '18:00', ['12:00 p. m.', '3:00 p. m.', '6:00 p. m.']]);
    const noche = await buscarHoras({ ...reglas, horario: Array(7).fill({ desde: '09:00', hasta: '12:00' }) }, '2031-02-03', 'noche');
    assert.match(noche.aviso, /no queda nada por la noche/);
    assert.equal(noche.ofrece.length, 3, 'ofrece las demás');
    // Había dicho «de la noche». Al pedir después las 10 de otro día, el agente no la veía y contestaba que no había.
    const id = await nueva();
    const otro = sumarDias(manana, 9);
    guion.push(dice('A esa hora ya cerramos.'), { usa: [['ver_horarios', { dia: otro, hora: '10:00', parte: 'cualquiera' }]] }, dice('Sí se puede.'));
    await hablar(id, 'mañana a las 9 de la noche');
    await hablar(id, `no puedo. ¿y el ${Number(otro.slice(8))} a las 10?`);
    const visto = JSON.parse(recibido.at(-1).messages.findLast((m) => m.role === 'tool').content);
    assert.ok(visto.libres.includes('10:00') && /^A las 10:00 a\. m\. se puede/.test(visto.consejo));
  },
  async 'festivos: son los de Colombia, y ese día no reserva'() {
    assert.equal(festivos(2027).join(' '), '2027-01-01 2027-01-11 2027-03-22 2027-03-25 2027-03-26 2027-05-01 2027-05-10 2027-05-31 2027-06-07 2027-07-05 2027-07-12 2027-07-20 2027-08-07 2027-08-16 2027-10-18 2027-11-01 2027-11-15 2027-12-08 2027-12-25');
    for (const [viernesSanto, año] of [['2024-03-29', 2024], ['2025-04-18', 2025], ['2026-04-03', 2026], ['2028-04-14', 2028], ['2049-04-16', 2049], ['2076-04-17', 2076]]) assert.ok(festivos(año).includes(viernesSanto), viernesSanto);
    const zona = process.env.TZ;
    process.env.TZ = 'America/Bogota';
    try {
      const h = await buscarHoras({ horario: SIEMPRE, minutos: 60, anticipacion: 0 }, '2031-01-01');
      assert.equal(h.fecha, '2031-01-02');
      assert.match(h.aviso, /miércoles 1 de enero es festivo/);
      const id = await nueva();
      const fiesta = [0, 1].flatMap((n) => festivos(Number(manana.slice(0, 4)) + n)).find((f) => f > manana);
      guion.push({ usa: [['agendar_cita', { titulo: 'X', inicio: `${fiesta}T10:00`, nombre: 'Eva Paz', telefono: '300 555 0177' }]] }, dice('Ese día es festivo.'));
      await hablar(id, `el ${Number(fiesta.slice(8))} a las 10, soy Eva Paz, 300 555 0177`);
      assert.match(recibido.at(-1).messages.findLast((m) => m.role === 'tool').content, /es festivo: ese día no reservas tú/);
      // Si se equivoca de fecha, primero se le dice eso: por el festivo le contestaba al cliente que su día no se podía.
      const otra = await nueva();
      const suyo = [1, 2, 3, 4].map((n) => sumarDias(fiesta, n)).find((f) => !festivos(Number(f.slice(0, 4))).includes(f));
      const reserva = (f) => ({ usa: [['agendar_cita', { titulo: 'X', inicio: `${f}T15:00`, nombre: 'Eva Paz', telefono: '300 555 0177' }]] });
      guion.push(reserva(fiesta), reserva(suyo), dice('Quedó a las 3:00 p. m.', { sigue: 'la persona' }));
      await hablar(otra, `el ${Number(suyo.slice(8))} a las 3 de la tarde, soy Eva Paz, 300 555 0177`);
      const [mal, bien] = recibido.at(-1).messages.filter((m) => m.role === 'tool').map((m) => m.content);
      assert.match(mal, /pusiste el .*hablaron es el \d+\. Es un error de fecha/);
      assert.match(bien, /"agendada":true/);
      assert.match(await instrucciones(await datos.leerAgente(), 'hola', undefined, '2026-12-29T12:00:00'), /Son festivos: 1 de enero, 11 de enero\..*viernes 1 de enero, festivo = 2027-01-01/s);
    } finally {
      process.env.TZ = zona;
    }
    assert.doesNotMatch(await instrucciones(await datos.leerAgente(), 'hola', undefined, '2026-12-29T12:00:00'), /festivo/, 'en otro país no se sabe');
  },
  async 'agente: lo que se elige en pantalla llega a sus instrucciones'() {
    const a = {
      ...(await datos.leerAgente()), objetivo: 'ventas', trato: 'usted', largo: 'corto', pasos: ['Pregunta la ocasión', 'Pregunta la talla'],
      situaciones: [{ cuando: 'pide fotos', haz: 'Pásalo al equipo.' }], ejemplos: [{ cliente: '¿Hay rojo?', agente: 'Se lo confirmo.' }],
      preguntas: [{ texto: '¿Qué talla usas?', necesaria: true }], pide_correo: 'opcional',
    };
    const t = await instrucciones(a, 'hola');
    for (const x of [/Ayudar a la persona a elegir/, /de usted/, /Una o dos frases/, /1\. Pregunta la ocasión\n2\. Pregunta la talla/, /Si el cliente pide fotos: Pásalo/, /Cliente: ¿Hay rojo\?\nTú: Se lo confirmo/, /¿Qué talla usas\? \(necesario\)/, /Correo \(opcional\)/, /Nunca digas que algo está disponible/]) assert.match(t, x);
    const saludado = await instrucciones({ ...a, saludo: '¡Hola! Bienvenido.', pasos: ['¡Hola! Bienvenido.', '¡Hola! Bienvenido. Pregunta la talla'] }, 'hola');
    assert.match(saludado, /CONVERSACIÓN\n1\. Pregunta la talla\n/, 'el saludo ya salió: no lo repite, y el resto del paso se queda');
    const sin = await instrucciones({ ...a, guarda_contactos: false, agenda_citas: false, pasa_a_persona: false, pasos: [], situaciones: [], ejemplos: [] }, 'hola');
    assert.doesNotMatch(sin, /DATOS QUE PIDES|PASOS DE|EJEMPLOS|guardar_contacto|agendar_cita|«sigue»/);
  },
  async 'agente: el idioma lo reconoce el modelo, no una lista de palabras'() {
    const id = await nueva();
    guion.push(dice('Hola, ¿qué busca la persona?', { idioma: 'en' }), dice('Hi, how can I help you?', { idioma: 'en' }));
    assert.equal(leido(await hablar(id, 'Hello, can you help me?')), 'Hi, how can I help you?', 'si se le va al español, lo escribe otra vez');
    assert.match(recibido.at(-1).messages.at(-1).content, /Escríbelo todo en «en»/);
    const { messages, tools } = recibido.at(-1);
    const campos = Object.keys(tools.find((t) => t.function.name === 'responder').function.parameters.properties);
    assert.deepEqual([campos.indexOf('idioma'), campos.indexOf('escribes_en') + 1], [1, campos.indexOf('chat')], 'primero mira en qué idioma le escriben, y lo recuerda justo antes de contestar');
    for (const x of [`${fechaLarga(ahora())} de`, `Mañana es ${fechaLarga(manana)}.`, `mañana, ${fechaLarga(manana)} = ${manana}`]) assert.ok(messages[0].content.includes(x), 'sabe en qué día está y qué fecha es mañana');
  },
  async 'agente: entrega y guarda el mensaje entero'() {
    const id = await nueva();
    guion.push({ texto: ['Sí, ', 'abrimos ', 'mañana.'] });
    const e = await hablar(id, '¿Abren mañana?');
    assert.deepEqual(e.map((x) => x.tipo), ['texto', 'fin']);
    assert.equal(leido(e), 'Sí, abrimos mañana.');
    assert.equal((await datos.leerMensajes(id)).at(-1).texto, 'Sí, abrimos mañana.');
    const pedido = recibido.at(-1);
    assert.equal(pedido.chat_template_kwargs.enable_thinking, false);
    assert.equal(pedido.messages[1].role, 'user', 'el saludo no debe ir antes del cliente');
  },
  async 'agente: contesta con su herramienta, y no antes de saber cómo salió la acción'() {
    const id = await nueva();
    guion.push({ usa: [['responder', { chat: 'Hola «Ana»:\n¿te \\"sirve\\"? **Sí** 😀' }]] });
    const e = await hablar(id, 'Hola');
    assert.equal(e.filter((x) => x.tipo === 'texto').length, 1);
    assert.equal((await datos.leerMensajes(id)).at(-1).texto, 'Hola «Ana»:\n¿te "sirve"? Sí');
    assert.equal(recibido.at(-1).tool_choice, 'required');
    guion.push({ usa: [['agendar_cita', { titulo: 'X', inicio: `${manana}T03:00` }], ['responder', { chat: 'Reservada.' }]] }, { usa: [['responder', { chat: 'A esa hora no se atiende.' }]] });
    await hablar(id, 'A las 3 de la mañana');
    assert.equal((await datos.leerMensajes(id)).at(-1).texto, 'A esa hora no se atiende.');
  },
  async 'agente: si el dato no está escrito, no llega a decir ni que sí ni que no'() {
    const id = await nueva();
    const inventa = dice('No, no tenemos parqueadero. ¿Le ayudo a elegir?', { no_esta: 'si hay parqueadero' });
    guion.push(inventa, dice('No sé si hay parqueadero.', { no_esta: 'si hay parqueadero' }));
    assert.equal(leido(await hablar(id, '¿Tienen parqueadero?')), 'No sé si hay parqueadero.');
    assert.match(recibido.at(-1).messages.at(-1).content, /No, no tenemos parqueadero\.» no sale de tus instrucciones/);
    guion.push(inventa, inventa, inventa);
    assert.equal(leido(await hablar(id, '¿Seguro?')), 'Ese dato no lo tengo. El equipo lo puede confirmar. ¿Le ayudo a elegir?', 'si insiste, se quita solo esa frase');
    guion.push(dice('Sí, enviamos a Cali. El color rojo lo confirma el equipo.', { no_esta: 'color rojo' }));
    assert.match(leido(await hablar(id, '¿Lo hay en rojo y me lo envían a Cali?')), /^Sí, enviamos/, 'un «sí» a otra cosa no se toca');
    guion.push({ usa: [['ver_horarios', { dia: manana }]] }, dice('Sí, hay hora a las 9.', { dato: 'libres 09:00' }));
    assert.equal(leido(await hablar(id, '¿Hay hora mañana?')), 'Sí, hay hora a las 9.', 'lo que acaba de consultar no es inventado');
    guion.push(dice('No, soy tu asistente virtual.'));
    assert.equal(leido(await hablar(id, '¿Eres una persona?')), 'No, soy tu asistente virtual.', 'preguntar por él no es pedir un dato');
    guion.push(dice('No puedo dar descuentos.', { dato: 'No puedo dar descuentos.' }));
    assert.equal(leido(await hablar(id, '¿Me haces un descuento?')), 'No puedo dar descuentos.', 'seguir una regla no es inventar');
    const cambios = await guardarArticulo({ titulo: 'Cambios', contenido: 'No hacemos devoluciones de dinero.', activo: true });
    guion.push(dice('No, no devolvemos dinero.', { dato: 'No hacemos devoluciones de dinero.' }));
    assert.equal(leido(await hablar(id, '¿Devuelven el dinero?')), 'No, no devolvemos dinero.', 'un «no» que sí está escrito se entrega');
    const falsa = dice('Tienes treinta días.', { dato: 'Aceptamos cambios durante treinta días con la etiqueta puesta.' });
    guion.push(falsa, falsa, falsa);
    assert.match(leido(await hablar(id, '¿Cuántos días tengo?')), /^Ese dato no lo tengo/, 'una cita que no existe no cuenta');
    const plazo = dice('Tarda entre 3 y 5 días hábiles.');
    guion.push(plazo, plazo, plazo);
    assert.match(leido(await hablar(id, '¿Cuánto tarda a Pasto?')), /^Ese dato no lo tengo/, 'un plazo que nadie escribió no se entrega');
    guion.push(dice("I don't have that information, but the team can confirm it.", { no_esta: 'si hay parqueadero' }));
    assert.match(leido(await hablar(id, 'Do you have parking?')), /^I don't have that/, 'reconocerlo en inglés también vale');
    const ingles = dice('It takes 3 to 5 days.');
    guion.push(ingles, ingles, ingles);
    assert.doesNotMatch(leido(await hablar(id, 'How long does it take?')), /3 to 5/, 'un plazo inventado en inglés tampoco se entrega');
    await borrarArticulo(cambios.id);
  },
  async 'hechos: cada precio se compara con lo que escribió el dueño, lo escriba como lo escriba'() {
    const escrito = 'Corte 35000\nCorte y barba: $50.000. Dura 45 minutos.\nBebés: gorros desde $10.000 y pijamas desde $40.000.\nPara todos: pijamas desde 45 mil.';
    const fallos = (mensaje, dato = 'nada', dicho = '') => [sinRespaldo(mensaje, escrito, dicho).length, deOtraCosa(mensaje, dato, escrito, dicho).length];
    assert.deepEqual(fallos('El corte vale $35.000 y dura 45 minutos.'), [0, 0]);
    assert.deepEqual(fallos('El corte vale 42000.'), [1, 0], 'ese no lo escribió nadie');
    assert.deepEqual(fallos('El corte vale $50.000.', 'Corte: $50.000'), [0, 1], 'ese es el de corte y barba, aunque diga que lo copió');
    assert.ok(fallos('Hay gorros desde $45.000 y pijamas desde $10.000.')[1] > 1, 'cruzados');
    assert.deepEqual(fallos('La pijama está desde $40.000.', 'Pijama para niña desde $40.000', 'para una niña'), [0, 1], 'ese es el de bebé');
    assert.deepEqual(fallos('La pijama está desde $40.000.', 'nada', 'tengo un bebé'), [0, 0]);
    assert.deepEqual(fallos('Su teléfono es 300 555 1234 y la cita es en 2026.', 'nada', '3005551234'), [0, 0], 'ni un teléfono ni un año son un precio');
  },
  'hechos: ni duda de lo que está escrito, ni se despide dos veces'() {
    const envios = 'En Medellín y el área metropolitana (Envigado, Itagüí, La Estrella y Caldas) el domicilio vale $8.000 y llega en 24 horas. Al resto de Colombia vale $15.000.';
    assert.deepEqual(deOtraCosa('El envío a Envigado vale $8.000.', 'Envío en Medellín y área metropolitana: $8.000', envios, ''), [], 'las comas del paréntesis no parten el renglón');
    assert.equal(deOtraCosa('El envío a Cali vale $8.000.', 'Envío: $8.000', envios, '').length, 1);
    const color = 'Si hay camiseta azul en talla 8';
    assert.deepEqual(supone('Sí, enviamos a Envigado. El domicilio vale $8.000.', envios, color, envios, ''), [], 'lo que no sabe es otra cosa');
    assert.equal(supone('Sí, tenemos parqueadero.', envios, color, envios, '').length, 1, 'eso no lo copió de ninguna parte');
    assert.equal(supone('Sí, la camiseta azul la tenemos.', 'Camisetas', color, 'Camisetas', '').length, 1);
    const adios = 'Le paso la conversación a una persona del equipo, que le escribirá por aquí en cuanto pueda. ¡Gracias!';
    assert.ok(seDespide('Listo, Ana. Le paso la conversación a una persona del equipo, que le escribirá por aquí para confirmar la pijama en talla 10.', adios), 'aunque le añada algo');
    assert.ok(!seDespide('¿Una persona del equipo? Le escribo yo por aquí.', adios));
  },
  async 'hechos: lo que dice haber copiado tiene los números donde los puso el dueño'() {
    const escrito = 'Abrimos de 9 de la mañana a 7 de la noche.\nGuía de tallas por edad: 2 años, talla 2; 3 a 4 años, talla 4; 9 a 10 años, talla 10. El envío llega en 24 horas.';
    const avisos = (dato, dicho = '') => malCopiado(dato, `${escrito}\n${dicho}`);
    assert.match(avisos('Guía de tallas: 3 años, talla 3')[0], /Lo que está escrito es «3 a 4 años, talla 4»/, 'le enseña el renglón de verdad');
    assert.deepEqual(avisos('Guía de tallas: 9 a 10 años, talla 10. Pijamas desde $45.000 y llega en 24 horas'), [], 'recortar no es cambiar, y los precios se miran aparte');
    assert.deepEqual(avisos('3 camisetas', 'quiero tres camisetas'), [], 'lo dijo el cliente, con letras');
    assert.deepEqual(avisos('nada'), []);
  },
  async 'modelo: si se queda colgado lo pide otra vez, y si solo va lento no pierde lo que llevaba'() {
    const pide = async (...turnos) => {
      guion.push(...turnos);
      const { llamadas } = await pedirModelo([{ role: 'user', content: 'Hola' }], [], new AbortController().signal, Date.now() + 5000, 200);
      return JSON.parse(llamadas[0].function.arguments).chat;
    };
    assert.equal(await pide({ texto: ['A medias'], cuelga: true }, dice('Aquí estoy.')), 'Aquí estoy.', 'colgado: vale la segunda');
    assert.equal(await pide({ ...dice('La primera.'), tarda: 350 }, { ...dice('La segunda.'), tarda: 1500 }), 'La primera.', 'lento: vale la primera');
    assert.equal(await pide({ ...dice('La primera.'), tarda: 350 }, { estado: 429 }), 'La primera.', 'aunque la segunda rebote');
  },
  async 'agente: si NVIDIA está saturada, espera y reintenta sin que se note'() {
    const id = await nueva();
    guion.push({ estado: 429 }, dice('Hola.'));
    assert.deepEqual((await hablar(id, 'Buenas')).map((x) => x.tipo), ['texto', 'fin']);
    guion.push({ estado: 429 });
    await assert.rejects(pedirModelo([{ role: 'user', content: 'x' }], [], new AbortController().signal, Date.now()), /límite de solicitudes/, 'sin tiempo, avisa');
    const corte = new AbortController();
    guion.push({ estado: 429 });
    setTimeout(() => corte.abort(), 300);
    const antes = Date.now();
    await assert.rejects(pedirModelo([{ role: 'user', content: 'x' }], [], corte.signal, antes + 40_000));
    assert.ok(Date.now() - antes < 2000, 'si la persona lo detiene, no sigue esperando');
  },
  async 'agente: no guarda datos que el cliente no escribió'() {
    const id = await nueva();
    guion.push({ usa: [['guardar_contacto', { nombre: 'Lía' }]] }, { texto: ['¿Cómo te llamas?'] });
    await hablar(id, '¿Tienen sandalias?');
    assert.equal((await datos.leerConversacion(id)).contacto, null, '«sandalias» no es «Lía»');
    guion.push({ usa: [['guardar_contacto', { nombre: '10' }]] }, dice('Talla 10, listo.'));
    await hablar(id, '10');
    assert.equal((await datos.leerConversacion(id)).contacto, null, 'una talla no es un nombre');
    guion.push({ usa: [['guardar_contacto', { nombre: 'Luz Paz', telefono: '555-1234567', correo: 'no@dicho.com' }]] }, { texto: ['Gracias.'] });
    await hablar(id, 'me llamo luz');
    const c = await datos.leerContacto((await datos.leerConversacion(id)).contacto_id);
    assert.deepEqual([c.nombre, c.telefono, c.correo], ['Luz Paz', '', '']);
  },
  async 'agente: guarda contacto, abre oportunidad y reserva una cita pendiente'() {
    const id = await nueva();
    guion.push(
      { usa: [['guardar_contacto', { nombre: 'Ana Mejía', telefono: '9999-0000', interes: 'Página web' }], ['agendar_cita', { titulo: 'Reunión', inicio: `${manana}T15:00` }]] },
      { usa: [['responder', { chat: '¿Te aparto una cita?' }]] },
    );
    const e = await hablar(id, 'Soy Ana Mejía, 9999-0000, quiero una página web. Mañana a las 3');
    assert.equal(e.filter((x) => x.tipo === 'accion').length, 2);
    assert.match(e.filter((x) => x.tipo === 'texto').map((x) => x.texto).join(''), /^Listo, la cita quedó para el .* a las 3:00 p\. m\. Falta que el equipo la confirme\.$/, 'tras reservar, el cliente siempre lee su cita');
    const v = await datos.leerConversacion(id);
    assert.equal(v.contacto, 'Ana Mejía');
    const o = (await datos.listarOportunidades()).find((x) => x.contacto_id === v.contacto_id);
    assert.deepEqual([o.titulo, o.etapa], ['Página web', 'nuevo']);
    const [cita] = await datos.listarCitas(manana, sumarDias(manana, 1));
    assert.deepEqual([cita.contacto, cita.estado, cita.minutos], ['Ana Mejía', 'pendiente', 30]);

    // La reserva trae los datos: con una sola acción queda el contacto y la cita.
    const directa = await nueva();
    guion.push({ usa: [['agendar_cita', { titulo: 'Directa', inicio: `${manana}T11:00`, nombre: 'Sara Gil', telefono: '300 555 0144' }]] }, { usa: [['responder', { chat: 'Quedó a las 11:00 a. m.' }]] });
    assert.deepEqual((await hablar(directa, 'Mañana a las 11, soy Sara Gil, 300 555 0144')).map((x) => x.tipo), ['accion', 'accion', 'texto', 'fin']);
    const suya = (await datos.listarCitas(manana, sumarDias(manana, 1))).find((x) => x.titulo === 'Directa');
    assert.equal(suya.contacto, 'Sara Gil');
    await datos.borrarCita(suya.id);

    // Si el modelo falla justo después de reservar, el cliente lee su cita y no un error.
    guion.push({ usa: [['agendar_cita', { titulo: 'Otra', inicio: `${manana}T17:00` }]] }, { estado: 500 });
    const corta = await hablar(id, 'Y otra mañana a las 5');
    assert.deepEqual(corta.map((x) => x.tipo), ['accion', 'texto', 'fin']);
    assert.match(corta[1].texto, /a las 5:00 p\. m\./);
    await datos.borrarCita((await datos.listarCitas(manana, sumarDias(manana, 1))).find((x) => x.titulo === 'Otra').id);

    // Repetir la misma acción no duplica nada, y otro cliente no puede ocupar esa hora.
    guion.push({ usa: [['guardar_contacto', { nombre: 'Ana Mejía' }], ['agendar_cita', { titulo: 'Reunión', inicio: `${manana}T15:00` }]] }, { texto: ['Ya está.'] });
    await hablar(id, 'Confírmame');
    assert.equal((await datos.leerContacto(v.contacto_id)).telefono, '9999-0000');
    const otra = await nueva();
    guion.push({ usa: [['agendar_cita', { titulo: 'X', inicio: `${manana}T15:15` }]] }, { texto: ['Está ocupado.'] });
    await hablar(otra, 'A las 3:15');
    assert.match(recibido.at(-1).messages.at(-1).content, /ocupado/);
    assert.equal((await datos.listarCitas(manana, sumarDias(manana, 1))).length, 1);
  },
  'citas: distingue pedir un cambio, cancelar y solo preguntar'() {
    const m = (...textos) => textos.map((t) => ({ autor: t.startsWith('>') ? 'agente' : t.startsWith('#') ? 'sistema' : 'cliente', texto: t.replace(/^[>#]/, '') }));
    for (const [que, ...textos] of [
      ...['quiero cambiar mi cita', '¿puedes pasarla para el jueves?', 'muévela a las 5', 'necesito reprogramar', 'can I reschedule?', '¿Se puede cambiar para el jueves?', 'cambio al martes', 'quiero cambiarla a otra hora'].map((t) => ['cambia', t]),
      ['cambia', 'cámbiala al martes', '>¿A qué hora?', 'a las 10'],
      ...['quiero otra cita para mi hijo', 'también una para el lunes', 'y otra', 'another one on Monday'].map((t) => ['añade', t]),
      ['añade', 'cámbiala', '#El agente movió la cita del lunes', 'y otra para mi hermano el martes'],
      ...['¿cambian productos?', 'paso por la tienda', 'mejor a otra hora', 'mejor el jueves a las 3'].map((t) => [null, t]),
    ]) assert.equal(cambiaOAnade(m(...textos)), que, textos.join(' / '));
    for (const [si, ...textos] of [
      [true, 'cancela mi cita'], [true, 'quiero anularla por favor'], [true, 'ya no puedo ir', '>¿Quieres que cancele tu cita del lunes?', 'sí por favor'], [true, 'cancel my appointment please'],
      [false, '¿puedo cancelar después?'], [false, 'no la canceles'], [false, 'ya no puedo ir'], [false, '>¿Quieres cancelar la cita?', 'no, mejor el martes'], [false, 'cancélala', '>Listo, quedó cancelada. ¿Algo más?', 'gracias'],
      [false, '>¿Quieres cambiarla o cancelarla? Dime cuál.', 'sí, muévela al martes'],
    ]) assert.equal(quiereCancelar(m(...textos)), si, textos.join(' / '));
  },
  async 'citas: el cliente cambia o cancela la suya, y nunca la de otro'() {
    const a = await datos.leerAgente();
    const id = await nueva();
    const d = sumarDias(manana, 5);
    const lista = async () => (await datos.listarCitas(d, sumarDias(d, 2))).map((c) => [c.contacto, c.inicio.slice(0, 16), c.estado]);
    const herramientas = () => recibido.at(-1).tools.map((t) => t.function.name);
    const respuesta = () => JSON.parse(recibido.at(-1).messages.findLast((m) => m.role === 'tool').content);
    const el = `el ${Number(d.slice(8))}`;

    guion.push({ usa: [['agendar_cita', { titulo: 'Corte', inicio: `${d}T10:00`, nombre: 'Iris Paz', telefono: '300 555 0177' }]] }, dice('Quedó a las 10:00 a. m.'));
    await hablar(id, `${el} a las 10, soy Iris Paz, 300 555 0177`);
    assert.deepEqual(await lista(), [['Iris Paz', `${d}T10:00`, 'pendiente']]);
    await datos.guardarCita({ ...(await datos.listarCitas(d, sumarDias(d, 1)))[0], estado: 'confirmada' });

    // Un desconocido que dice ser ella no ve ni toca su cita.
    const otro = await nueva();
    guion.push({ usa: [['cancelar_cita', { cita: `${d}T10:00` }]] }, dice('No la veo desde aquí.'));
    await hablar(otro, 'Soy Iris Paz, 300 555 0177. Cancela mi cita');
    assert.ok(!herramientas().includes('cancelar_cita'), 'ni siquiera se le ofrece al modelo');
    assert.match(respuesta().error, /no hay ninguna cita suya/);
    assert.match(recibido.at(-1).messages[0].content, /desde esta conversación no la puedes ver/);

    // El modelo pide reservar otra, pero lo que quiere es mover la suya: queda una sola.
    guion.push({ usa: [['agendar_cita', { titulo: 'Corte', inicio: `${d}T16:00` }]] }, dice('¿Algo más?'));
    const movida = await hablar(id, `¿Puedes cambiar mi cita para ${el} a las 4 de la tarde?`);
    assert.ok(herramientas().includes('cambiar_cita'));
    assert.match(leido(movida), /^Listo, la cita pasó al .* a las 4:00 p\. m\./);
    assert.deepEqual(await lista(), [['Iris Paz', `${d}T16:00`, 'pendiente']], 'hay que volver a confirmarla');

    // Si no está claro que quiere otra además, se le pregunta. Y si la hora que dijo está libre, no se le ofrecen otras.
    guion.push({ usa: [['ver_horarios', { dia: d, hora: '17:00' }]] }, { usa: [['agendar_cita', { titulo: 'Corte', inicio: `${d}T17:00` }]] }, dice('¿La cambio o te aparto otra?'));
    await hablar(id, 'A las 5 de la tarde');
    assert.match(respuesta().error, /ya tiene cita el .* si quiere cambiarla o reservar otra/);
    assert.match(recibido.at(-1).messages.find((m) => m.role === 'tool').content, /A las 5:00 p\. m\. se puede/);
    assert.equal((await lista()).length, 1);

    // Tampoco se mueve a una hora que no eligió, ni encima de otra cita. Media hora más tarde no choca consigo misma.
    guion.push({ usa: [['cambiar_cita', { cita: `${d}T16:00`, inicio: `${d}T12:00` }]] }, dice('¿A qué hora?'));
    await hablar(id, 'Mejor muévela a otra hora');
    assert.match(respuesta().error, /no ha elegido esa hora/);
    const ajena = await datos.guardarCita({ titulo: 'Ajena', contacto_id: null, inicio: `${d}T18:00:00`, minutos: 30, notas: '', estado: 'confirmada' });
    guion.push({ usa: [['cambiar_cita', { cita: `${d}T16:00`, inicio: `${d}T18:00` }]] }, dice('Está ocupado.'));
    await hablar(id, 'A las 6 de la tarde');
    assert.match(respuesta().error, /ocupado/);
    await datos.borrarCita(ajena.id);
    guion.push({ usa: [['cambiar_cita', { cita: `${d}T16:00`, inicio: `${d}T16:15` }]] }, { estado: 500 });
    assert.match(leido(await hablar(id, 'Entonces a las 4:15')), /a las 4:15 p\. m\./, 'aunque el modelo falle, lo sabe');

    // Con dos citas, primero hay que saber cuál.
    const segunda = await datos.guardarCita({ titulo: 'Barba', contacto_id: (await datos.leerConversacion(id)).contacto_id, inicio: `${sumarDias(d, 1)}T09:00:00`, minutos: 30, notas: '', estado: 'confirmada' });
    guion.push({ usa: [['cancelar_cita', { cita: `${sumarDias(d, 1)}T09:00` }]] }, dice('¿Cuál de las dos?'));
    await hablar(id, 'Cancela mi cita');
    assert.match(respuesta().error, /Tiene varias citas/);
    guion.push({ usa: [['cancelar_cita', { cita: `${sumarDias(d, 1)}T09:00` }]] }, dice('Quedó cancelada.'));
    await hablar(id, `Cancela la del ${Number(segunda.inicio.slice(8, 10))}`);
    assert.deepEqual((await lista()).map((c) => c[1]), [`${d}T16:15`]);

    // Moverla a la hora que ya tiene no cambia nada: ni pierde la confirmación.
    const [quieta] = await datos.listarCitas(d, sumarDias(d, 1));
    await datos.guardarCita({ ...quieta, estado: 'confirmada' });
    guion.push({ usa: [['cambiar_cita', { cita: `${d}T16:15`, inicio: `${d}T16:15` }]] }, dice('Sigue a las 4:15 p. m.'));
    await hablar(id, 'A la misma hora');
    assert.deepEqual(await lista(), [['Iris Paz', `${d}T16:15`, 'confirmada']]);

    // Preguntar no es cancelar.
    guion.push({ usa: [['cancelar_cita', { cita: `${d}T16:15` }]] }, dice('¿Quieres que cancele tu cita?'));
    await hablar(id, '¿Se puede cancelar?');
    assert.match(respuesta().error, /preguntarle si quiere cancelar/);
    assert.equal((await lista()).length, 1);
    await activarAvisos(true);
    avisos.length = 0;
    guion.push({ usa: [['cancelar_cita', { cita: `${d}T16:15` }]] }, dice('Que tengas buen día.'));
    assert.match(leido(await hablar(id, 'Sí')), /quedó cancelada/);
    assert.deepEqual([await lista(), avisos.map((x) => x.message)], [[], ['Un cliente canceló su cita.']]);
    assert.ok((await datos.leerMensajes(id)).some((m) => m.autor === 'sistema' && /canceló la cita/.test(m.texto)));
    await activarAvisos(false);

    await datos.guardarAgente({ ...a, cambia_citas: false });
    assert.match(await instrucciones({ ...a, cambia_citas: false }, 'hola'), /Tú no puedes cambiar ni cancelar/);
    await datos.guardarAgente(a);
  },
  async 'mensajes seguidos: los junta y contesta una sola vez'() {
    const a = await datos.leerAgente();
    await datos.guardarAgente({ ...a, espera: 0.15 });
    const id = await nueva();
    const van = recibido.length;
    guion.push({ texto: ['Hola, Marta.'] });
    const [uno, dos] = await Promise.all([hablar(id, 'hola'), new Promise((r) => setTimeout(r, 60)).then(() => hablar(id, 'soy marta'))]);
    assert.deepEqual([uno, leido(dos), recibido.length - van], [[{ tipo: 'sigue' }], 'Hola, Marta.', 1]);
    assert.equal(recibido.at(-1).messages.at(-1).content, 'hola\nsoy marta');

    // Si escribe mientras el modelo piensa, lo que iba a decir se descarta: contesta la solicitud nueva.
    guion.push({ tarda: 4000, texto: ['Respuesta vieja.'] }, { texto: ['Respuesta nueva.'] });
    const lento = hablar(id, '¿Cuánto cuesta?');
    await new Promise((r) => setTimeout(r, 400));
    const nuevo = await hablar(id, 'el corte');
    assert.deepEqual([await lento, leido(nuevo)], [[{ tipo: 'sigue' }], 'Respuesta nueva.']);
    assert.ok(!(await datos.leerMensajes(id)).some((m) => m.texto === 'Respuesta vieja.'));
    // Y si contestas tú, el agente se calla.
    guion.push({ tarda: 4000, texto: ['Tarde.'] });
    const callado = hablar(id, '¿Hay turno?');
    await new Promise((r) => setTimeout(r, 400));
    await datos.responderComoPersona(id, 'Yo te atiendo.');
    assert.deepEqual([await callado, (await datos.leerMensajes(id)).at(-1).texto], [[{ tipo: 'sigue' }], 'Yo te atiendo.']);
    await datos.guardarAgente(a);
  },
  async 'horario del agente: fuera de hora deja el mensaje, avisa y vuelve solo'() {
    const a = await datos.leerAgente();
    const nunca = Array(7).fill(null);
    const semana = [null, ...Array(5).fill({ desde: '08:00', hasta: '17:00' }), null];
    for (const [desde, llega] of [['2026-12-25T07:00:00', '2026-12-25T08:00:00'], ['2026-12-25T09:00:00', '2026-12-25T17:00:00'], ['2026-12-25T17:00:00', '2026-12-28T08:00:00'], ['2026-12-27T10:00:00', '2026-12-28T08:00:00']]) assert.equal(proximoCambio({ horario: semana }, desde), llega);
    assert.equal(proximoCambio({ horario: nunca }), '');
    // Hoy no abre. Mañana sí.
    const hoyCierra = nunca.map((_, i) => (i === new Date(`${ahora()}`).getDay() ? null : { desde: '08:00', hasta: '17:00' }));
    await datos.guardarAgente({ ...a, atiende: 'abierto', horario: hoyCierra, mensaje_fuera: 'Ya cerramos.' });
    const id = await nueva();
    const van = recibido.length;
    const e = await hablar(id, 'Hola');
    assert.deepEqual([e.map((x) => x.tipo), recibido.length], [['texto', 'espera'], van]);
    assert.match(e[0].texto, /^Ya cerramos\. Atendemos /);
    const v = await datos.leerConversacion(id);
    assert.deepEqual([v.modo, v.motivo, v.vuelve], ['persona', 'Escribió fuera de tu horario.', `${manana}T08:00:00`]);
    // Al revés: el agente cubre cuando tu equipo no está.
    await datos.guardarAgente({ ...a, atiende: 'cerrado', horario: hoyCierra });
    guion.push({ texto: ['Yo te ayudo.'] });
    assert.equal(leido(await hablar(await nueva(), 'Hola')), 'Yo te ayudo.');
    await datos.guardarAgente(a);
  },
  async 'pausa: el agente vuelve solo cuando toca, y no antes'() {
    const a = await datos.leerAgente();
    const id = await nueva();
    const vuelve = async () => (await datos.leerConversacion(id)).vuelve;
    await datos.responderComoPersona(id, 'Hola, soy Leo.');
    assert.equal(await vuelve(), '', 'de fábrica, hasta que tú lo actives');
    await datos.guardarAgente({ ...a, pausa: 4 });
    await datos.cambiarModo(id, 'persona', '', '');
    await datos.responderComoPersona(id, 'Sigo aquí.');
    assert.equal(await vuelve(), '', 'respeta lo que elegiste para esta conversación');
    await datos.cambiarModo(id, 'persona', '', datos.dentroDe(1));
    const antes = await vuelve();
    await datos.responderComoPersona(id, 'Un momento.');
    assert.ok((await vuelve()) > antes, 'cada respuesta tuya alarga la pausa');
    assert.deepEqual(await hablar(id, '¿Hola?'), [{ tipo: 'espera' }]);
    await correr("UPDATE conversaciones SET vuelve = '2020-01-01T00:00:00' WHERE id = ?", id);
    assert.ok((await datos.listarEnEspera()).some((v) => v.id === id), 'mientras nadie conteste, te sigue esperando');
    guion.push({ texto: ['Sigo yo.'] });
    assert.equal(leido(await hablar(id, '¿Hay alguien?')), 'Sigo yo.');
    assert.deepEqual([(await datos.leerConversacion(id)).modo, await vuelve()], ['agente', '']);
    await datos.guardarAgente(a);
  },
  async 'no me escriban más: se calla, lo confirma y queda marcado'() {
    for (const t of ['STOP', 'Baja', 'no me escriban más', 'Por favor no me escriban más', 'dejen de escribirme', 'no me manden más mensajes', "don't text me", 'stop messaging me', 'quiero darme de baja']) assert.ok(pideSilencio(t), t);
    for (const t of ['no me escribas al correo, mejor aquí', 'no me escribieron ayer', '¿la talla más baja?', 'nadie me escribe', 'basta con uno', 'no me mandes la factura todavía', 'one stop shop']) assert.ok(!pideSilencio(t), t);
    const id = await nueva();
    const c = await datos.guardarContacto({ nombre: 'Nora', telefono: '', correo: '', etiquetas: ['vip'], notas: '' });
    await datos.vincularContacto(id, c.id);
    const van = recibido.length;
    assert.match(leido(await hablar(id, 'No me escriban más')), /^Entendido, no te escribimos más\.$/);
    assert.equal(recibido.length, van, 'no llama al modelo');
    assert.deepEqual((await datos.leerContacto(c.id)).etiquetas, ['vip', 'no escribir']);
    assert.ok(!(await datos.listarEnEspera()).some((v) => v.id === id), 'no te pide que le contestes');
  },
  async 'chat para tu página: lo usa cualquiera, y nadie ve lo que no le toca'() {
    const a = await datos.leerAgente();
    const { ficha: sesion } = await entrar('clave-de-prueba');
    await datos.guardarAgente({ ...a, pide_permiso: false });
    assert.equal((await escribir({ texto: 'Hola' })).status, 403, 'apagado, no entra nadie');
    assert.equal((await escribir({ texto: 'Hola', prueba: true })).status, 401, 'el de prueba pide tu sesión');
    await datos.guardarAgente({ ...a, pide_permiso: false, web_activo: true });
    guion.push(dice('Te paso.', { quiere: 'Cliente difícil', sigue: 'el equipo' }));
    const e = await eventosDe(await escribir({ texto: 'Quiero hablar con alguien' }));
    assert.deepEqual([e[0].tipo, e.some((x) => x.tipo === 'accion'), leido(e)], ['conversacion', false, 'Te paso.']);
    const { ficha } = e[0];
    const { id, canal } = await datos.leerPorFicha(ficha);
    assert.equal(canal, 'web');
    assert.ok(!JSON.stringify(await todas('SELECT * FROM conversaciones')).includes(ficha), 'la llave no se guarda');
    const suyo = await (await ver(ficha)).json();
    assert.deepEqual([suyo.enPausa, /difícil/.test(JSON.stringify(suyo))], [true, false]);
    assert.deepEqual(Object.keys(suyo.mensajes[0]).sort(), ['autor', 'creado', 'id', 'texto']);
    for (const mala of ['', 'x', String(id)]) assert.equal((await ver(mala)).status, 404);
    assert.equal((await escribir({ texto: 'Hola', ficha: 'inventada' })).status, 404);
    // Los fallos técnicos te los cuenta a ti, no al cliente.
    const error = console.error;
    console.error = () => {};
    guion.push({ estado: 401 }, { estado: 401 });
    assert.doesNotMatch(JSON.stringify(await eventosDe(await escribir({ texto: 'Hola' }))), /clave|NVIDIA|Conexión/i);
    const mia = await eventosDe(await escribir({ texto: 'Hola', prueba: true }, { sesion }));
    assert.match(mia.at(-1).texto, /clave/);
    console.error = error;
    assert.equal((await datos.leerPorFicha(mia[0].ficha)).canal, 'prueba');
    // Si cierra la página, la respuesta queda esperándolo.
    guion.push({ tarda: 200, texto: ['Aquí sigo.'] });
    const r = await escribir({ texto: 'Hola' });
    const lector = r.body.getReader();
    const { ficha: vuelve } = JSON.parse(new TextDecoder().decode((await lector.read()).value));
    await lector.cancel();
    await new Promise((listo) => setTimeout(listo, 700));
    assert.equal((await (await ver(vuelve)).json()).mensajes.at(-1).texto, 'Aquí sigo.');
    assert.equal((await escribir({ texto: 'x'.repeat(2001) })).status, 400);
    await datos.guardarAgente(a);
  },
  async 'chat para tu página: frena a quien abusa, sin guardar su dirección'() {
    let pasan = 0;
    for (let i = 0; i < 30; i++) if (!(await vaMuyRapido('203.0.113.9', true))) pasan++;
    assert.equal(pasan, 20);
    assert.equal(await vaMuyRapido('203.0.113.10', true), false, 'a los demás no');
    assert.ok(!JSON.stringify(await todas('SELECT * FROM visitas')).includes('203.0.113'));
    await correr('UPDATE visitas SET momento = 0');
    assert.equal(await vaMuyRapido('203.0.113.9', true), false, 'pasado el rato, vuelve a entrar');
    assert.equal((await todas('SELECT * FROM visitas')).length, 1);
  },
  async 'citas: el agente respeta horario, anticipación y datos necesarios'() {
    const a = await datos.leerAgente();
    await datos.guardarAgente({ ...a, minutos: 60, preguntas: [{ texto: '¿Es tu primera vez?', necesaria: true }] });
    const id = await nueva();
    const pasado = sumarDias(manana, 1);
    let dice = 'Quiero una cita por la mañana. Soy Eva, 300 111. Sí, no';
    const pedir = async (...usa) => {
      guion.push({ usa }, { texto: [`Ok ${'x'.repeat(recibido.length % 50)}.`] });
      await hablar(id, dice);
      return recibido.at(-1).messages.filter((m) => m.role === 'tool').map((m) => JSON.parse(m.content));
    };
    const [cerrado] = await pedir(['agendar_cita', { titulo: 'X', inicio: `${pasado}T03:00` }]);
    assert.match(cerrado.error, /no se atiende/);
    assert.ok(cerrado.libres.length, 'ofrece otras horas');
    const [sinDia] = await pedir(['agendar_cita', { titulo: 'X', inicio: `${pasado}T10:00` }]);
    assert.match(sinDia.error, /no ha elegido ese día.*a las 10:00 a\. m\./);
    dice = 'Pasado mañana. Soy Eva, 300 111. Sí, no';
    const [sinHora] = await pedir(['agendar_cita', { titulo: 'X', inicio: `${pasado}T10:00` }]);
    assert.match(sinHora.error, /no ha elegido esa hora/);
    assert.ok(sinHora.libres.length);
    dice = 'Pasado mañana a las 10. Soy Eva, 300 111. Sí, no';
    const [sinDatos] = await pedir(['agendar_cita', { titulo: 'X', inicio: `${pasado}T10:00` }]);
    assert.match(sinDatos.error, /nombre, teléfono, ¿Es tu primera vez\?/);
    const [guardado, reservada] = await pedir(
      ['guardar_contacto', { nombre: 'Eva', telefono: '300 111', respuestas: [{ pregunta: '¿Es tu primera vez?', respuesta: 'Sí' }, { pregunta: 'Inventada', respuesta: 'x' }] }],
      ['agendar_cita', { titulo: 'Valoración', inicio: `${pasado}T10:00` }],
    );
    assert.deepEqual([guardado, reservada.agendada], [{ guardado: true }, true]);
    const contacto = await datos.leerContacto((await datos.leerConversacion(id)).contacto_id);
    assert.equal(contacto.notas, '¿Es tu primera vez? → Sí');
    const [horas, sinPedir] = await pedir(['ver_horarios', { dia: pasado, hora: '10:00' }], ['ver_horarios', { dia: pasado, hora: 'ninguna' }]);
    assert.ok(!horas.libres.includes('10:00') && horas.libres.includes('11:00'));
    assert.match(horas.consejo, /^A las 10:00 a\. m\. no se puede\. Ese horario está ocupado/, 'si la hora que quiere está ocupada, se lo dice: con solo la lista, a veces contestaba que estaba libre');
    assert.match(sinPedir.consejo, /^Al proponer/);
    await pedir(['guardar_contacto', { nombre: 'Eva', respuestas: [{ pregunta: '¿Es tu primera vez?', respuesta: 'No' }] }]);
    assert.equal((await datos.leerContacto(contacto.id)).notas, '¿Es tu primera vez? → No', 'corrige sin duplicar');
    assert.match(recibido.at(-1).messages[0].content, /no lo vuelvas a pedir: nombre: Eva; teléfono/);
    await datos.guardarAgente({ ...a, anticipacion: 300 });
    assert.match((await pedir(['agendar_cita', { titulo: 'X', inicio: `${pasado}T15:00` }]))[0].error, /anticipación/);
    await datos.guardarAgente(a);
  },
  async 'agente: lo que el cliente ya dijo, dicho está, aunque la respuesta lleve otras palabras'() {
    const antes = await datos.leerAgente();
    const [edad, quien, pago] = ['¿Qué edad o talla tiene?', '¿Es para niño o niña?', '¿Cómo prefiere pagar?'];
    await datos.guardarAgente({ ...antes, preguntas: [edad, quien, pago].map((texto) => ({ texto, necesaria: true })) });
    const id = await nueva();
    guion.push(dice('¿Qué edad tiene?'));
    await hablar(id, 'un regalo para mi sobrina');
    guion.push(dice('¿Cómo se llama usted?'));
    await hablar(id, '10');
    const guarda = { usa: [['guardar_contacto', { nombre: 'Orlando', respuestas: [
      { pregunta: edad, dijo: '10', respuesta: 'talla 10' }, { pregunta: quien, dijo: 'mi sobrina', respuesta: 'niña' }, { pregunta: pago, dijo: 'con tarjeta', respuesta: 'tarjeta' },
    ] }]] };
    guion.push(guarda, dice('¿Cómo se llama usted?'), dice('Gracias, Orlando. ¿Recoge en la tienda?'));
    assert.equal(leido(await hablar(id, 'Orlando')), 'Gracias, Orlando. ¿Recoge en la tienda?', 'aunque guarde algo, no repite la pregunta');
    const { notas } = await datos.leerContacto((await datos.leerConversacion(id)).contacto_id);
    assert.equal(notas, `${edad} → talla 10\n${quien} → niña`, 'lo que no dijo no se guarda');
    assert.ok(!recibido.at(-1).messages.some((m) => /todavia_falta/.test(m.content)), 'ni le dice que lo vuelva a preguntar');
    await datos.guardarAgente(antes);
  },
  async 'agente: no ejecuta lo que no está permitido'() {
    const a = await datos.leerAgente();
    await datos.guardarAgente({ ...a, agenda_citas: false });
    const id = await nueva();
    guion.push({ usa: [['agendar_cita', { titulo: 'X', inicio: `${manana}T09:00` }]] }, { texto: ['No puedo.'] });
    await hablar(id, 'Resérvame');
    assert.ok(!recibido.at(-2).tools.some((t) => t.function.name === 'agendar_cita'));
    assert.match(recibido.at(-1).messages.at(-1).content, /no está permitida/);
    await datos.guardarAgente(a);
  },
  async 'relevo: pasa a persona, espera, y vuelve al agente'() {
    const id = await nueva();
    guion.push(dice('Te paso con el equipo.', { quiere: 'Quiere un descuento', ya_dijo: 'Busca una pijama talla 10.', no_esta: 'color amarillo', sigue: 'el equipo' }));
    assert.deepEqual((await hablar(id, 'Quiero un descuento')).map((e) => e.tipo), ['accion', 'texto', 'espera'], 'si dice que la pasa, la pasa');
    assert.equal((await datos.leerConversacion(id)).motivo, 'Quiere un descuento. Busca una pijama talla 10. Falta confirmar: color amarillo.');
    const { mensaje_pasa } = await datos.leerAgente();
    const olvida = await nueva();
    guion.push(dice(`Claro. ${mensaje_pasa || 'Una persona del equipo continúa por aquí.'}`, { sigue: 'la persona' }));
    assert.equal((await hablar(olvida, 'Quiero hablar con alguien')).at(-1).tipo, 'espera', 'si se despide, la pasa aunque se le olvide marcarlo');
    assert.ok((await datos.listarEnEspera()).some((v) => v.id === id));
    assert.deepEqual(await hablar(id, '¿Hola?'), [{ tipo: 'espera' }]);
    await datos.responderComoPersona(id, 'Hola, soy del equipo.');
    assert.ok(!(await datos.listarEnEspera()).some((v) => v.id === id));
    await datos.cambiarModo(id, 'agente');
    guion.push({ texto: ['Sigo yo.'] });
    assert.equal((await hablar(id, 'Gracias')).at(-1).tipo, 'fin');
    // Reserva y además la pasa: aunque el modelo se olvide de la cita, el cliente lee las dos cosas.
    const dos = await nueva();
    const dia = sumarDias(manana, 8);
    guion.push({ usa: [['agendar_cita', { titulo: 'X', inicio: `${dia}T09:00`, nombre: 'Gael Ruiz', telefono: '300 555 0188' }]] }, ...Array(2).fill(dice('Con gusto.', { quiere: 'Quiere factura', sigue: 'el equipo' })));
    assert.match(leido(await hablar(dos, `el ${Number(dia.slice(8))} a las 9, soy Gael Ruiz, 300 555 0188, y necesito factura`)), /a las 9:00 a\. m\..*Te paso con alguien/);
    // Si solo reservó, no hace falta pasarla: quedaba en pausa y nadie contestaba lo que el cliente escribía después. Se le avisa una vez, y decide él.
    const tres = await nueva();
    guion.push({ usa: [['agendar_cita', { titulo: 'X', inicio: `${dia}T11:00`, nombre: 'Gael Ruiz', telefono: '300 555 0188' }]] }, dice('Quedó a las 11:00 a. m. Le escriben por aquí.', { sigue: 'el equipo' }), dice('Quedó a las 11:00 a. m.', { sigue: 'la persona' }));
    assert.equal((await hablar(tres, `el ${Number(dia.slice(8))} a las 11, soy Gael Ruiz, 300 555 0188`)).at(-1).tipo, 'fin');
    guion.push(dice('Le paso con el equipo para confirmarla.', { sigue: 'el equipo' }), dice('Con gusto, le esperamos.', { sigue: 'la persona' }));
    assert.equal(leido(await hablar(tres, 'sí, confirmo')), 'Con gusto, le esperamos.', 'tampoco después');
    const roles = historial(await datos.leerMensajes(id)).map((m) => m.role);
    assert.ok(roles.every((r, i) => r !== roles[i - 1]), 'los turnos deben alternarse');
  },
  async 'respuesta vacía: se la vuelve a pedir y, si no hay forma, avisa'() {
    const id = await nueva();
    guion.push({}, { texto: ['¿En qué puedo ayudarle?'] });
    assert.equal(leido(await hablar(id, 'Hola')), '¿En qué puedo ayudarle?');
    assert.match(recibido.at(-1).messages.at(-1).content, /llegó vacío/);
    guion.push({}, {}, {});
    const eventos = await hablar(id, 'Cuénteme más');
    assert.match(eventos.at(-1).texto, /respondió vacío/);
    assert.equal((await datos.leerMensajes(id)).at(-1).autor, 'cliente', 'no se inventa una respuesta');
  },
  async 'errores de NVIDIA: aviso claro y sin mensaje vacío guardado'() {
    const id = await nueva();
    const antes = console.error;
    console.error = () => {};
    guion.push({ estado: 401 });
    const e = await hablar(id, 'Hola');
    console.error = antes;
    assert.match(e[0].texto, /Conexión/);
    assert.equal((await datos.leerMensajes(id)).at(-1).autor, 'cliente');
  },
  async 'conexión: comprueba la clave, la del servidor manda y nunca sale completa'() {
    guion.push({ estado: 403 });
    assert.match(await problemaConLaClave('nvidia', 'mala'), /no reconoce/);
    guion.push({ texto: ['H'] });
    assert.equal(await problemaConLaClave('nvidia', 'buena'), undefined);
    assert.deepEqual((await conexion()).claves.nvidia, { origen: 'archivo', fin: 'ueba' });
    await guardarClave('nvidia', 'nvapi-secreta-9876');
    assert.deepEqual((await conexion()).claves.nvidia, { origen: 'archivo', fin: 'ueba' }, 'la de pantalla no la tapa');
    await guardarClave('claude', 'sk-secreta-1234');
    assert.deepEqual((await conexion()).claves.claude, { origen: 'pantalla', fin: '1234' }, 'sin una en el servidor, vale la de pantalla');
    await correr("DELETE FROM conexiones WHERE nombre = 'modelo'");
    process.env.ANTHROPIC_API_KEY = 'sk-del-servidor';
    const { enUso, claves } = await conexion();
    delete process.env.ANTHROPIC_API_KEY;
    assert.deepEqual([enUso, claves.claude], ['claude', { origen: 'archivo', fin: 'idor' }]);
    assert.ok(!JSON.stringify(await conexion()).includes('secreta'));
    await correr("DELETE FROM conexiones WHERE nombre IN ('nvidia', 'claude')");
  },
  async 'modelos: OpenAI y Claude hacen lo mismo que NVIDIA, y avisan si no hay saldo'() {
    const antes = console.error;
    console.error = () => {};
    for (const [p, mala] of [['openai', { estado: 429, codigo: 'insufficient_quota' }], ['claude', { estado: 400, codigo: 'Your credit balance is too low' }]]) {
      guion.push({ estado: 401 }, mala, { usa: [['responder', { chat: 'x' }]] });
      assert.match(await problemaConLaClave(p, 'mala'), /no reconoce/);
      assert.match(await problemaConLaClave(p, 'pobre'), /no tiene saldo/);
      assert.equal(await problemaConLaClave(p, 'buena'), undefined);
      await guardarClave(p, `clave-de-${p}`);
      assert.equal((await conexion()).enUso, p);
      const id = await nueva();
      const dia = sumarDias(manana, p === 'claude' ? 3 : 4);
      guion.push({ usa: [['ver_horarios', { dia }]] }, dice('¿Te sirve a las 9?'));
      assert.equal((await hablar(id, '¿Qué horas hay?')).find((e) => e.tipo === 'texto').texto, '¿Te sirve a las 9?');
      const [uno, dos] = recibido.slice(-2);
      assert.ok(dos.clave.endsWith(`clave-de-${p}`));
      if (p === 'openai') assert.deepEqual([uno.ruta, uno.model, uno.reasoning_effort, uno.max_tokens, uno.temperature], ['/openai/chat/completions', 'gpt-6-luna', 'none', undefined, undefined]);
      else {
        assert.deepEqual([uno.model, uno.tool_choice.type, uno.temperature], ['claude-haiku-5-5', 'any', undefined]);
        assert.match(uno.system, /^IDENTIDAD/);
        assert.deepEqual(dos.messages.map((m) => [m.role, m.content[0].type]), [['user', 'text'], ['assistant', 'tool_use'], ['user', 'tool_result']]);
        assert.equal(dos.messages[1].content[0].id, dos.messages[2].content[0].tool_use_id);
        assert.ok(uno.tools.every((t) => t.name && t.input_schema.type === 'object'));
        guion.push({ corta: 'refusal' });
        assert.match((await hablar(id, 'x')).at(-1).texto, /no quiso contestar/);
      }
      guion.push(mala);
      assert.match((await hablar(id, 'Hola')).at(-1).texto, /no tiene saldo/);
    }
    await elegirModelo('nvidia');
    console.error = antes;
  },
  async 'permiso de datos: sin aceptarlo no se guarda nada, y queda constancia de lo aceptado'() {
    const antes = await datos.leerAgente();
    assert.ok(antes.pide_permiso, 'viene encendido');
    await datos.guardarAgente({ ...antes, web_activo: true, responsable: 'Barbería Uno', direccion: 'Calle 1, Bogotá', correo_datos: 'datos@uno.test', telefono_datos: '' });
    const a = await datos.leerAgente();
    assert.deepEqual(faltaEnElAviso(a), ['el teléfono']);
    const cuantas = async () => (await todas('SELECT id FROM conversaciones')).length;
    const habia = await cuantas();
    for (const permiso of [undefined, '', 'otro texto']) assert.equal((await escribir({ texto: 'Hola', permiso })).status, 403);
    assert.equal(await cuantas(), habia);
    const aviso = avisoDeDatos(a);
    assert.match(aviso, /inteligencia artificial.*Barbería Uno.*escribe a datos@uno\.test \(Calle 1, Bogotá\).*sensibles/s);
    guion.push({ texto: ['¡Hola!'] });
    const r = await escribir({ texto: 'Hola', permiso: aviso });
    assert.equal(r.status, 200);
    const { id } = await datos.leerPorFicha((await eventosDe(r))[0].ficha);
    const m = await datos.leerMensajes(id);
    assert.deepEqual([m[0].autor, m[0].texto.includes(aviso), !!m[0].creado], ['sistema', true, true]);
    assert.match(recibido.at(-1).messages[0].content, /SUS DATOS PERSONALES[^#]*datos@uno\.test/);
    const desde = a.politica_desde;
    await datos.guardarAgente({ ...a, saludo: 'Otro saludo' });
    assert.equal((await datos.leerAgente()).politica_desde, desde, 'la fecha solo cambia si cambia la política');
    await datos.guardarAgente({ ...a, pide_permiso: false });
    guion.push({ texto: ['Hola'] });
    assert.equal((await escribir({ texto: 'Hola' }).then(async (x) => (await x.text(), x))).status, 200, 'se puede apagar');
    await datos.guardarAgente(antes);
  },
  async 'borrar a una persona: se va todo lo suyo y nada de los demás'() {
    const [ana, beto] = await Promise.all(['Ana B', 'Beto B'].map((nombre) => datos.guardarContacto({ nombre, telefono: '', correo: '', etiquetas: [], notas: '' })));
    for (const c of [ana, beto]) {
      const v = await nueva();
      await datos.agregarMensaje(v, 'cliente', 'Hola');
      await datos.vincularContacto(v, c.id);
      await datos.guardarOportunidad({ titulo: 'Algo', contacto_id: c.id, valor: 0, etapa: 'nuevo' });
      await datos.guardarCita({ titulo: 'Cita', contacto_id: c.id, inicio: `2032-01-0${c.id === ana.id ? 1 : 2}T09:00:00`, minutos: 30, notas: '', estado: 'pendiente' });
    }
    const suyo = async (c) => (await Promise.all(['conversaciones', 'oportunidades', 'citas'].map((t) => todas(`SELECT id FROM ${t} WHERE contacto_id = ?`, c.id)))).map((x) => x.length);
    const total = (await todas('SELECT id FROM mensajes')).length;
    const deAna = (await todas('SELECT m.id FROM mensajes m JOIN conversaciones v ON v.id = m.conversacion_id WHERE v.contacto_id = ?', ana.id)).length;
    await datos.borrarPersona(ana.id);
    assert.deepEqual([await suyo(ana), await suyo(beto), await datos.leerContacto(ana.id)], [[0, 0, 0], [1, 1, 1], undefined]);
    assert.equal((await todas('SELECT id FROM mensajes')).length, total - deAna);
    await datos.borrarPersona(beto.id);
  },
  async 'topes: al llegar deja de gastar, pasa la conversación y avisa'() {
    const antes = await datos.leerAgente();
    const { dia } = await datos.respuestasDeHoy(0);
    await datos.guardarAgente({ ...antes, saludo: '', tope_persona: 1, tope_dia: dia + 100 });
    const id = await nueva();
    guion.push({ texto: ['Uno'] });
    await hablar(id, 'Hola');
    const van = recibido.length;
    assert.deepEqual((await hablar(id, 'Otra')).map((e) => e.tipo), ['texto', 'espera']);
    assert.equal(recibido.length, van, 'no llama al modelo');
    const v = await datos.leerConversacion(id);
    assert.deepEqual([v.modo, /tope de 1 respuestas/.test(v.motivo)], ['persona', true]);
    const otra = await nueva();
    guion.push({ texto: ['Hola'] });
    assert.equal((await hablar(otra, 'Hola')).at(-1).tipo, 'fin', 'a los demás les sigue contestando');
    avisos.length = 0;
    const tema = await activarAvisos(true);
    assert.match(tema, /^kiubo-[0-9a-f]{18}$/);
    await datos.guardarAgente({ ...antes, saludo: '', tope_dia: dia + 1 });
    assert.equal((await hablar(await nueva(), 'Hola')).at(-1).tipo, 'espera');
    assert.deepEqual([avisos.length, avisos[0].topic, avisos.map((x) => /tope|espera/.exec(x.message)[0])], [2, tema, ['tope', 'espera']]);
    await activarAvisos(false);
    await datos.guardarAgente(antes);
  },
  async 'fallas: quedan anotadas y avisan al celular una sola vez, sin datos del cliente'() {
    const error = console.error;
    console.error = () => {};
    await olvidarFallas();
    avisos.length = 0;
    const id = await nueva();
    const cae = async () => (guion.push({ estado: 401 }), hablar(id, 'Soy Marta y mi número es 300 555 0199'));
    await cae();
    assert.equal(avisos.length, 0, 'apagado no sale nada');
    await activarAvisos(true);
    await cae();
    await cae();
    assert.equal(avisos.length, 1);
    assert.ok(!/Marta|0199/.test(JSON.stringify(avisos)));
    const f = await listarFallas();
    assert.deepEqual([f.length, f[0].conversacion, /rechazó la clave/.test(f[0].texto)], [3, id, true]);
    await probarAviso();
    assert.equal(avisos.length, 2);
    await olvidarFallas();
    assert.equal((await listarFallas()).length, 0);
    await activarAvisos(false);
    console.error = error;
  },
  async 'copia: sale completa, sin claves, y Excel no ejecuta lo que escribió un desconocido'() {
    const c = await datos.guardarContacto({ nombre: '=HYPERLINK("http://malo.test")', telefono: '+57 300 555 0102', correo: '', etiquetas: ['vip', 'nuevo'], notas: 'dijo "hola"; y\nadiós' });
    const { archivo, texto } = await copia('contactos');
    assert.match(archivo, /^kiubo-contactos-\d{4}-\d\d-\d\d\.csv$/);
    assert.ok(texto.startsWith('\u{FEFF}"Nombre";"Teléfono"'));
    assert.ok(texto.includes('"\'=HYPERLINK(""http://malo.test"")";"+57 300 555 0102";"";"vip, nuevo";"dijo ""hola""; y\nadiós"'), texto.slice(0, 400));
    assert.equal(aCsv([]), '\u{FEFF}\r\n');
    for (const de of ['conversaciones', 'citas']) assert.ok((await copia(de)).texto.length > 50, de);
    assert.equal(await copia('conexiones'), undefined);
    assert.equal(await copia('toString'), undefined);
    assert.equal(await ultimaCopia(), '');
    await guardarClave('claude', 'sk-supersecreta');
    const todo = (await copia('todo')).texto;
    const j = JSON.parse(todo);
    assert.ok(j.mensajes.length && j.contactos.some((x) => x.id === c.id) && j.agente.length === 1);
    assert.ok(!/supersecreta|huella|segundo|"clave"/.test(todo));
    assert.ok(await ultimaCopia());
    await correr("DELETE FROM conexiones WHERE nombre IN ('claude', 'modelo')");
    await datos.borrarContacto(c.id);
  },
  async 'segundo paso: pide el código, cada uno sirve una vez y los de recuperación también'() {
    // Ejemplos del RFC 6238 (clave «12345678901234567890»).
    const deEjemplo = Buffer.from('12345678901234567890').toString('hex');
    for (const [s, codigo] of [[59, '287082'], [1111111109, '081804'], [20000000000, '353130']]) assert.equal(codigoDe(deEjemplo, turnoDe(s * 1000)), codigo);
    const clave = process.env.CLAVE_ACCESO;
    const { letras, qr } = await prepararSegundo();
    assert.match(letras, /^([A-Z2-7]{4} ?){8}$/);
    assert.match(decodeURIComponent(qr), /^data:image\/svg\+xml,<svg/);
    const [{ clave: secreto }] = await todas("SELECT clave FROM conexiones WHERE nombre = 'segundo_pendiente'");
    const de = (mas) => codigoDe(secreto, turnoDe(Date.now()) + mas);
    assert.ok('ficha' in (await entrar(clave)), 'hasta comprobarlo no se pide');
    assert.match((await activarSegundo('000000')).error, /no es/);
    const { codigos } = await activarSegundo(` ${de(0).slice(0, 3)} ${de(0).slice(3)}`);
    assert.equal(new Set(codigos).size, 8);
    assert.equal(await prepararSegundo(), undefined, 'encendido, no se puede cambiar por otro sin quitarlo');
    assert.deepEqual(await entrar(clave), { pideCodigo: true });
    assert.match((await entrar('otra', de(1))).error, /contraseña/, 'con la contraseña mal no se llega al código');
    assert.match((await entrar(clave, de(0))).error, /ya se usó/, 'el que se usó para activarlo');
    const dos = await Promise.all([entrar(clave, de(1)), entrar(clave, de(1))]);
    assert.equal(dos.filter((r) => 'ficha' in r).length, 1);
    assert.ok('ficha' in (await entrar(clave, codigos[0].toLowerCase())));
    assert.match((await entrar(clave, codigos[0])).error, /ya se usó/);
    for (let i = 0; i < 12; i++) await entrar(clave, '111111');
    assert.match((await entrar(clave, codigos[1])).error, /Demasiados/);
    await correr('DELETE FROM intentos');
    process.env.SIN_SEGUNDO_PASO = '1';
    assert.ok('ficha' in (await entrar(clave)), 'salida de emergencia desde el servidor');
    delete process.env.SIN_SEGUNDO_PASO;
    assert.match((await quitarSegundo('000000')).error, /no es correcto/);
    assert.equal(await quitarSegundo(codigos[2]), undefined);
    assert.ok('ficha' in (await entrar(clave)));
  },
  async 'sesiones: se ven todas y se cierran de verdad'() {
    await cerrarLosDemas();
    const fichas = [];
    for (const n of ['Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537', 'Mozilla/5.0 (iPhone) CriOS/140 Safari/604', '']) fichas.push((await entrar(process.env.CLAVE_ACCESO, '', n)).ficha);
    const l = await listarAccesos(fichas[0]);
    assert.deepEqual(l.map((a) => [a.equipo, a.esta]), [['Chrome en Windows', true], ['Navegador en otro equipo', false], ['Chrome en iPhone', false]]);
    assert.ok(!JSON.stringify(l).includes('huella'));
    await cerrarAcceso(l[2].id);
    assert.deepEqual(await Promise.all(fichas.map(sesionValida)), [true, false, true]);
    await cerrarLosDemas(fichas[0]);
    assert.deepEqual(await Promise.all(fichas.map(sesionValida)), [true, false, false]);
  },
  async 'detener: queda guardado lo que ya se leyó, y nada más'() {
    const id = await nueva();
    const corte = new AbortController();
    guion.push({ texto: ['Ya lo leyó.'] });
    await datos.agregarMensaje(id, 'cliente', 'Cuéntame');
    for await (const e of atender(id, corte.signal)) if (e.tipo === 'texto') corte.abort();
    assert.equal((await datos.leerMensajes(id)).at(-1).texto, 'Ya lo leyó.');
    const antes = new AbortController();
    guion.push({ texto: ['A medias'], cuelga: true });
    setTimeout(() => antes.abort(), 200);
    assert.deepEqual(await hablar(id, 'Sigue', antes), []);
    assert.equal((await datos.leerMensajes(id)).at(-1).texto, 'Sigue');
  },
  async 'contraseña: se crea una sola vez, se guarda cifrada y la de la configuración manda'() {
    assert.ok('error' in (await estrenar('otra-contraseña')), 'con CLAVE_ACCESO no se puede crear');
    delete process.env.CLAVE_ACCESO;
    assert.equal(await hayClaveDeAcceso(), false);
    assert.match((await entrar('')).error, /Todavía no hay/);
    const r = await Promise.all(['la primera frase', 'la segunda frase'].map(estrenar)); // dos a la vez
    assert.deepEqual(r.map((x) => 'ficha' in x), [true, false]);
    assert.ok(await sesionValida(r[0].ficha));
    assert.ok(!('ficha' in (await entrar('la segunda frase'))) && 'ficha' in (await entrar('la primera frase')));
    const [{ clave }] = await todas("SELECT clave FROM conexiones WHERE nombre = 'acceso'");
    assert.ok(!clave.includes('frase'));
    const otra = (await entrar('la primera frase')).ficha;
    assert.match((await cambiarClave('mala', 'la tercera frase', otra)).error, /actual no es correcta/);
    assert.equal(await cambiarClave('la primera frase', 'la tercera frase', otra), undefined);
    assert.deepEqual([await sesionValida(otra), await sesionValida(r[0].ficha)], [true, false], 'se cierran las demás');
    assert.ok('error' in (await entrar('la primera frase')) && 'ficha' in (await entrar('la tercera frase')));
    process.env.CLAVE_ACCESO = 'clave-de-prueba';
    assert.ok('ficha' in (await entrar('clave-de-prueba')) && 'error' in (await entrar('la tercera frase')));
    assert.match((await cambiarClave('clave-de-prueba', 'la cuarta frase')).error, /configuración del servidor/);
    await correr('DELETE FROM intentos');
  },
  async 'sesión: solo entra con la contraseña y se cierra de verdad'() {
    assert.ok('error' in await entrar('otra'));
    const { ficha } = await entrar('clave-de-prueba');
    assert.ok(await sesionValida(ficha));
    assert.ok(!await sesionValida('inventada'));
    await salir(ficha);
    assert.ok(!await sesionValida(ficha));
    await Promise.all(Array.from({ length: 30 }, () => entrar('mal'))); // todas a la vez
    assert.match((await entrar('clave-de-prueba')).error, /15 minutos/);
  },
};

let mal = 0;
for (const [nombre, prueba] of Object.entries(pruebas)) {
  try {
    await prueba();
    console.log('bien ', nombre);
  } catch (error) {
    mal++;
    console.log('MAL  ', nombre, '\n', error);
  }
}
nvidia.closeAllConnections();
nvidia.close();
console.log(mal ? `\n${mal} con fallos` : '\nTodo bien');
process.exitCode = mal ? 1 : 0;
