// Comprueba lo que no se ve en pantalla. No gasta solicitudes: usa un NVIDIA simulado.
// Ejecutar con: npm run pruebas
import assert from 'node:assert/strict';
import { createServer } from 'node:http';

const guion = []; // lo que contestará el modelo simulado, una entrada por solicitud
const recibido = [];
const nvidia = createServer(async (req, res) => {
  let cuerpo = '';
  for await (const p of req) cuerpo += p;
  recibido.push(JSON.parse(cuerpo));
  const turno = guion.shift();
  if (turno.estado) return res.writeHead(turno.estado).end('{}');
  res.writeHead(200, { 'Content-Type': 'text/event-stream' });
  const enviar = (delta) => `data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`;
  let salida = '';
  for (const t of turno.texto ?? []) salida += enviar({ content: t });
  for (const [i, [name, args]] of (turno.usa ?? []).entries()) {
    const json = JSON.stringify(args);
    salida += enviar({ tool_calls: [{ index: i, id: `t${i}`, function: { name, arguments: json.slice(0, 9) } }] });
    salida += enviar({ tool_calls: [{ index: i, function: { arguments: json.slice(9) } }] });
  }
  const bytes = Buffer.from(`${salida}data: [DONE]\n\n`);
  // Corta a mitad de línea y de una letra con tilde, como pasa en la red.
  for (let i = 0; i < bytes.length; i += 37) res.write(bytes.subarray(i, i + 37));
  if (!turno.cuelga) res.end();
});
await new Promise((ok) => nvidia.listen(0, '127.0.0.1', ok));

Object.assign(process.env, {
  BASE_DE_DATOS: ':memory:', TURSO_DATABASE_URL: process.env.PRUEBAS_TURSO ?? '', CLAVE_ACCESO: 'clave-de-prueba', NVIDIA_API_KEY: 'prueba', ZONA_HORARIA: 'America/Bogota',
  NVIDIA_BASE_URL: `http://127.0.0.1:${nvidia.address().port}`,
});
const datos = await import('./src/lib/datos.ts');
const { correr, todas } = await import('./src/lib/db.ts');
const { atender, historial, instrucciones } = await import('./src/lib/agente.ts');
const { borrarArticulo, buscarConocimiento, guardarArticulo, trocear } = await import('./src/lib/conocimiento.ts');
const { ahora, lunesDe, normalizar, sumarDias } = await import('./src/lib/fechas.ts');
const { entrar, estrenar, hayClaveDeAcceso, sesionValida, salir } = await import('./src/lib/sesion.ts');
const { abierto, buscarHoras, horarioEnTexto, horasLibres, sinElegir } = await import('./src/lib/horario.ts');
const { conexion, guardarClave, pedirModelo, problemaConLaClave } = await import('./src/lib/nvidia.ts');
const DE_FABRICA = await datos.leerAgente();
// Para que las pruebas no dependan del día en que se ejecutan.
const SIEMPRE = Array(7).fill({ desde: '08:00', hasta: '20:00' });
await datos.guardarAgente({ ...DE_FABRICA, horario: SIEMPRE, anticipacion: 0 });

const hablar = async (id, texto, corte = new AbortController()) => {
  await datos.agregarMensaje(id, 'cliente', texto);
  const eventos = [];
  for await (const e of atender(id, corte.signal)) eventos.push(e);
  return eventos;
};
const nueva = () => datos.crearConversacion();
const manana = sumarDias(ahora(), 1);

const pruebas = {
  async 'fechas: rechaza las que no existen y calcula el lunes'() {
    assert.equal(normalizar('2026-02-31T10:00'), null);
    assert.equal(normalizar('mañana a las 3'), null);
    assert.equal(normalizar('2026-12-23 15:00'), '2026-12-23T15:00:00');
    assert.equal(lunesDe('2026-12-27'), '2026-12-21');
    assert.equal(sumarDias('2026-12-31', 1), '2027-01-01');
  },
  async 'conocimiento: pequeño entra completo, grande busca lo relevante'() {
    const a = await guardarArticulo({ titulo: 'Horario', contenido: 'Abrimos de 8 a 5.', activo: true });
    await guardarArticulo({ titulo: 'Borrador', contenido: 'No publicar', activo: false });
    assert.deepEqual((await buscarConocimiento('hola')).map((t) => t.titulo), ['Horario']);
    const b = await guardarArticulo({ titulo: 'Relleno', contenido: Array(400).fill('Texto sin relación alguna con la consulta.').join('\n\n'), activo: true });
    const c = await guardarArticulo({ titulo: 'Envíos', contenido: 'El envío a La Ceiba tarda dos días.', activo: true });
    assert.equal((await buscarConocimiento('¿cuánto tardan los envios?'))[0].titulo, 'Envíos');
    assert.deepEqual(await buscarConocimiento('") OR * NEAR('), []);
    assert.ok(trocear('x'.repeat(5000)).every((t) => t.length <= 800));
    await borrarArticulo(b.id);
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
      ['2026-12-26T10:00', 'mañana a las diez de la mañana, soy Raúl, 300 12 34 56'],
      ['2026-12-27T12:00', 'pasado mañana al mediodía'],
      ['2026-12-25T19:00', '¿tienen hoy? 7pm'],
      ['2026-12-29T10:00', 'el lunes a las 10', '>El lunes 28 no atendemos. ¿Te sirve el martes 29 de diciembre a las 10:00 a. m.?', 'sí'],
      ['2026-12-26T09:00', 'mañana', '>Mañana sábado 26 hay 9:00 a. m., 11:00 a. m. y 12:00 p. m.', 'la primera', '>¿Me das tu nombre? ¿Te ayudo en algo más hoy?', 'Ana'],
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
  async 'agente: lo que se elige en pantalla llega a sus instrucciones'() {
    const a = {
      ...(await datos.leerAgente()), objetivo: 'ventas', trato: 'usted', largo: 'corto', pasos: ['Pregunta la ocasión', 'Pregunta la talla'],
      situaciones: [{ cuando: 'pide fotos', haz: 'Pásalo al equipo.' }], ejemplos: [{ cliente: '¿Hay rojo?', agente: 'Se lo confirmo.' }],
      preguntas: [{ texto: '¿Qué talla usas?', necesaria: true }], pide_correo: 'opcional',
    };
    const t = await instrucciones(a, 'hola');
    for (const x of [/Ayudar a la persona a elegir/, /de usted/, /Una o dos frases/, /1\. Pregunta la ocasión\n2\. Pregunta la talla/, /Si el cliente pide fotos: Pásalo/, /Cliente: ¿Hay rojo\?\nTú: Se lo confirmo/, /¿Qué talla usas\? \(necesario\)/, /Correo \(opcional\)/, /Nunca digas que algo está disponible/]) assert.match(t, x);
    const sin = await instrucciones({ ...a, guarda_contactos: false, agenda_citas: false, pasa_a_persona: false, pasos: [], situaciones: [], ejemplos: [] }, 'hola');
    assert.doesNotMatch(sin, /DATOS QUE PIDES|PASOS DE|EJEMPLOS|guardar_contacto|agendar_cita|pasar_a_persona/);
  },
  async 'agente: responde por partes y guarda el mensaje completo'() {
    const id = await nueva();
    guion.push({ texto: ['Sí, ', 'abrimos ', 'mañana.'] });
    const e = await hablar(id, '¿Abren mañana?');
    assert.deepEqual(e.map((x) => x.tipo), ['texto', 'texto', 'texto', 'fin']);
    assert.equal((await datos.leerMensajes(id)).at(-1).texto, 'Sí, abrimos mañana.');
    const pedido = recibido.at(-1);
    assert.equal(pedido.chat_template_kwargs.enable_thinking, false);
    assert.equal(pedido.messages[1].role, 'user', 'el saludo no debe ir antes del cliente');
  },
  async 'agente: contesta con su herramienta, y no antes de saber cómo salió la acción'() {
    const id = await nueva();
    guion.push({ usa: [['responder', { mensaje: 'Hola «Ana»:\n¿te "sirve"? **Sí** 😀' }]] });
    const e = await hablar(id, 'Hola');
    assert.ok(e.filter((x) => x.tipo === 'texto').length >= 1);
    assert.equal((await datos.leerMensajes(id)).at(-1).texto, 'Hola «Ana»:\n¿te "sirve"? Sí');
    assert.equal(recibido.at(-1).tool_choice, 'required');
    guion.push({ usa: [['agendar_cita', { titulo: 'X', inicio: `${manana}T03:00` }], ['responder', { mensaje: 'Reservada.' }]] }, { usa: [['responder', { mensaje: 'A esa hora no se atiende.' }]] });
    await hablar(id, 'A las 3 de la mañana');
    assert.equal((await datos.leerMensajes(id)).at(-1).texto, 'A esa hora no se atiende.');
  },
  async 'agente: si el dato no está escrito, no llega a decir ni que sí ni que no'() {
    const id = await nueva();
    const inventa = { usa: [['responder', { dato: 'ninguna', revision: 'dato no lo contesta', mensaje: 'No, no tenemos parqueadero.' }]] };
    guion.push(inventa, { usa: [['responder', { dato: 'ninguna', revision: 'dato no lo contesta', mensaje: 'No sé si hay parqueadero.' }]] });
    const leido = (e) => e.filter((x) => x.tipo === 'texto').map((x) => x.texto).join('');
    assert.equal(leido(await hablar(id, '¿Tienen parqueadero?')), 'No sé si hay parqueadero.');
    assert.match(recibido.at(-1).messages[0].content, /AVISO\nLo que acaba de preguntar no está en/);
    guion.push(inventa, inventa);
    assert.equal(leido(await hablar(id, '¿Seguro?')), 'Ese dato no lo tengo. El equipo lo puede confirmar.', 'si insiste, se contesta por él');
    guion.push({ usa: [['ver_horarios', { dia: manana }]] }, { usa: [['responder', { dato: 'ninguna', revision: 'dato no lo contesta', mensaje: 'Sí, hay hora a las 9.' }]] });
    assert.equal(leido(await hablar(id, '¿Hay hora mañana?')), 'Sí, hay hora a las 9.', 'lo que acaba de consultar no es inventado');
    guion.push({ usa: [['responder', { pregunta: 'nada', dato: 'ninguna', revision: 'dato no lo contesta', mensaje: 'No, soy tu asistente virtual.' }]] });
    assert.equal(leido(await hablar(id, '¿Eres una persona?')), 'No, soy tu asistente virtual.', 'preguntar por él no es pedir un dato');
    guion.push({ usa: [['responder', { pregunta: 'si hay descuento', dato: 'Los descuentos no están permitidos.', revision: 'dato lo contesta', mensaje: 'No puedo dar descuentos.' }]] });
    assert.equal(leido(await hablar(id, '¿Me haces un descuento?')), 'No puedo dar descuentos.', 'seguir una regla no es inventar');
    const cambios = await guardarArticulo({ titulo: 'Cambios', contenido: 'No hacemos devoluciones de dinero.', activo: true });
    guion.push({ usa: [['responder', { dato: 'No hacemos devoluciones de dinero.', revision: 'dato lo contesta', mensaje: 'No, no devolvemos dinero.' }]] });
    assert.equal(leido(await hablar(id, '¿Devuelven el dinero?')), 'No, no devolvemos dinero.', 'un «no» que sí está escrito se entrega');
    const falsa = { usa: [['responder', { dato: 'Aceptamos cambios durante treinta días con la etiqueta puesta.', revision: 'dato lo contesta', mensaje: 'Tienes treinta días.' }]] };
    guion.push(falsa, falsa);
    assert.match(leido(await hablar(id, '¿Cuántos días tengo?')), /^Ese dato no lo tengo/, 'una cita que no existe no cuenta');
    const plazo = { usa: [['responder', { pregunta: 'si llega a Pasto', dato: 'No hacemos devoluciones de dinero.', revision: 'no preguntó', mensaje: 'Tarda entre 3 y 5 días hábiles.' }]] };
    guion.push(plazo, plazo);
    assert.match(leido(await hablar(id, '¿Cuánto tarda a Pasto?')), /^Ese dato no lo tengo/, 'un plazo que nadie escribió no se entrega');
    await borrarArticulo(cambios.id);
  },
  async 'agente: si NVIDIA está saturada, espera y reintenta sin que se note'() {
    const id = await nueva();
    guion.push({ estado: 429 }, { usa: [['responder', { pregunta: 'nada', dato: 'ninguna', revision: 'no preguntó', mensaje: 'Hola.' }]] });
    assert.deepEqual((await hablar(id, 'Buenas')).map((x) => x.tipo), ['texto', 'fin']);
    guion.push({ estado: 429 });
    await assert.rejects(pedirModelo([{ role: 'user', content: 'x' }], [], new AbortController().signal, Date.now()).next(), /límite de solicitudes/, 'sin tiempo, avisa');
    const corte = new AbortController();
    guion.push({ estado: 429 });
    setTimeout(() => corte.abort(), 300);
    const antes = Date.now();
    await assert.rejects(pedirModelo([{ role: 'user', content: 'x' }], [], corte.signal, antes + 40_000).next());
    assert.ok(Date.now() - antes < 2000, 'si la persona lo detiene, no sigue esperando');
  },
  async 'agente: no guarda datos que el cliente no escribió'() {
    const id = await nueva();
    guion.push({ usa: [['guardar_contacto', { nombre: 'Lía' }]] }, { texto: ['¿Cómo te llamas?'] });
    await hablar(id, '¿Tienen sandalias?');
    assert.equal((await datos.leerConversacion(id)).contacto, null, '«sandalias» no es «Lía»');
    guion.push({ usa: [['guardar_contacto', { nombre: 'Luz Paz', telefono: '555-1234567', correo: 'no@dicho.com' }]] }, { texto: ['Gracias.'] });
    await hablar(id, 'me llamo luz');
    const c = await datos.leerContacto((await datos.leerConversacion(id)).contacto_id);
    assert.deepEqual([c.nombre, c.telefono, c.correo], ['Luz Paz', '', '']);
  },
  async 'agente: guarda contacto, abre oportunidad y reserva una cita pendiente'() {
    const id = await nueva();
    guion.push(
      { usa: [['guardar_contacto', { nombre: 'Ana Mejía', telefono: '9999-0000', interes: 'Página web' }], ['agendar_cita', { titulo: 'Reunión', inicio: `${manana}T15:00` }]] },
      { usa: [['responder', { mensaje: '¿Te aparto una cita?' }]] },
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
    guion.push({ usa: [['agendar_cita', { titulo: 'Directa', inicio: `${manana}T11:00`, nombre: 'Sara Gil', telefono: '300 555 0144' }]] }, { usa: [['responder', { mensaje: 'Quedó a las 11:00 a. m.' }]] });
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
  async 'citas: el agente respeta horario, anticipación y datos necesarios'() {
    const a = await datos.leerAgente();
    await datos.guardarAgente({ ...a, minutos: 60, preguntas: [{ texto: '¿Es tu primera vez?', necesaria: true }] });
    const id = await nueva();
    const pasado = sumarDias(manana, 1);
    let dice = 'Quiero una cita por la mañana. Soy Eva, 300 111. Sí, no';
    const pedir = async (...usa) => {
      guion.push({ usa }, { texto: ['Ok.'] });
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
    assert.deepEqual([guardado.guardado, guardado.todavia_falta, reservada.agendada], [true, undefined, true]);
    const contacto = await datos.leerContacto((await datos.leerConversacion(id)).contacto_id);
    assert.equal(contacto.notas, '¿Es tu primera vez? → Sí');
    const [horas] = await pedir(['ver_horarios', { dia: pasado }]);
    assert.ok(!horas.libres.includes('10:00') && horas.libres.includes('11:00'));
    await pedir(['guardar_contacto', { nombre: 'Eva', respuestas: [{ pregunta: '¿Es tu primera vez?', respuesta: 'No' }] }]);
    assert.equal((await datos.leerContacto(contacto.id)).notas, '¿Es tu primera vez? → No', 'corrige sin duplicar');
    assert.match(recibido.at(-1).messages[0].content, /no lo vuelvas a pedir: nombre: Eva; teléfono/);
    await datos.guardarAgente({ ...a, anticipacion: 300 });
    assert.match((await pedir(['agendar_cita', { titulo: 'X', inicio: `${pasado}T15:00` }]))[0].error, /anticipación/);
    await datos.guardarAgente(a);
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
    guion.push({ usa: [['pasar_a_persona', { motivo: 'Quiere un descuento' }]] }, { texto: ['Te paso con el equipo.'] });
    await hablar(id, 'Quiero un descuento');
    assert.ok((await datos.listarEnEspera()).some((v) => v.id === id));
    assert.deepEqual(await hablar(id, '¿Hola?'), [{ tipo: 'espera' }]);
    await datos.responderComoPersona(id, 'Hola, soy del equipo.');
    assert.ok(!(await datos.listarEnEspera()).some((v) => v.id === id));
    await datos.cambiarModo(id, 'agente');
    guion.push({ texto: ['Sigo yo.'] });
    assert.equal((await hablar(id, 'Gracias')).at(-1).tipo, 'fin');
    const roles = (await historial(id)).map((m) => m.role);
    assert.ok(roles.every((r, i) => r !== roles[i - 1]), 'los turnos deben alternarse');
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
  async 'conexión: comprueba la clave, la de pantalla manda y nunca sale completa'() {
    guion.push({ estado: 403 });
    assert.match(await problemaConLaClave('mala'), /no reconoce/);
    guion.push({ texto: ['H'] });
    assert.equal(await problemaConLaClave('buena'), undefined);
    assert.deepEqual([(await conexion()).origen, (await conexion()).fin], ['archivo', 'ueba']);
    await guardarClave('nvapi-secreta-9876');
    assert.deepEqual([(await conexion()).origen, (await conexion()).fin], ['pantalla', '9876']);
    assert.ok(!JSON.stringify(await conexion()).includes('secreta'));
  },
  async 'detener: conserva lo que ya se leyó'() {
    const id = await nueva();
    const corte = new AbortController();
    guion.push({ texto: ['Primera parte. '], cuelga: true });
    await datos.agregarMensaje(id, 'cliente', 'Cuéntame');
    for await (const e of atender(id, corte.signal)) if (e.tipo === 'texto') corte.abort();
    assert.equal((await datos.leerMensajes(id)).at(-1).texto, 'Primera parte.');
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
    process.env.CLAVE_ACCESO = 'clave-de-prueba';
    assert.ok('ficha' in (await entrar('clave-de-prueba')) && 'error' in (await entrar('la primera frase')));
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
