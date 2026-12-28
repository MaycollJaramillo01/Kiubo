// Comprueba los recordatorios de citas. No sale ningún correo: los recibe un servidor falso en esta computadora.
// Ejecutar con: npm run pruebas
import assert from 'node:assert/strict';
import { createServer as http } from 'node:http';
import { createServer } from 'node:net';
import { mock } from 'node:test';

const cartas = []; // lo que habría recibido cada cliente
const falla = { clave: '', a: {}, corta: false, tarda: 0 }; // qué contestará mal el servidor falso
let entradas = 0;
const smtp = createServer((s) => {
  let carta = null, resto = '';
  const di = (t) => s.writable && s.write(`${t}\r\n`);
  s.on('error', () => {});
  s.on('data', (d) => {
    resto += d;
    for (let i; (i = resto.indexOf('\r\n')) >= 0; ) {
      const l = resto.slice(0, i);
      resto = resto.slice(i + 2);
      if (carta?.leyendo) {
        if (l !== '.') { carta.crudo += `${l}\n`; continue; }
        cartas.push(carta);
        carta = null;
        if (falla.corta) return s.destroy(); // llegó, pero se cae antes de confirmarlo
        setTimeout(() => di('250 2.0.0 OK'), falla.tarda);
      } else if (/^EHLO/.test(l)) di('250-prueba\r\n250 AUTH PLAIN');
      else if (/^AUTH PLAIN/.test(l)) {
        entradas++;
        const [, usuario, clave] = Buffer.from(l.slice(11), 'base64').toString().split('\0');
        di(clave === falla.clave || !usuario ? '535 5.7.8 Username and Password not accepted' : '235 2.7.0 Accepted');
      } else if (/^MAIL/.test(l)) (carta = { de: /<(.+?)>/.exec(l)[1], crudo: '' }), di('250 OK');
      else if (/^RCPT/.test(l)) (carta.para = /<(.+?)>/.exec(l)[1]), di(falla.a[carta.para] ?? '250 OK');
      else if (l === 'DATA') (carta.leyendo = true), di('354 Go');
      else if (l === 'QUIT') di('221 Bye'), s.end();
      else di('250 OK');
    }
  });
  di('220 prueba');
});
const avisos = [];
const ntfy = http(async (req, res) => { let c = ''; for await (const p of req) c += p; avisos.push(JSON.parse(c)); res.end('{}'); });
await Promise.all([smtp, ntfy].map((s) => new Promise((ok) => s.listen(0, '127.0.0.1', ok))));

Object.assign(process.env, { BASE_DE_DATOS: ':memory:', TURSO_DATABASE_URL: process.env.PRUEBAS_TURSO ?? '', ZONA_HORARIA: 'America/Bogota', NTFY_URL: `http://127.0.0.1:${ntfy.address().port}`, SMTP_PRUEBAS: String(smtp.address().port) });
console.error = () => {}; // las fallas de aquí son a propósito
const datos = await import('./src/lib/datos.ts');
const { correr, todas } = await import('./src/lib/db.ts');
const { cartaDeCita } = await import('./src/lib/aviso-cita.ts');
const { activarAvisos } = await import('./src/lib/avisos.ts');
const { copia } = await import('./src/lib/copia.ts');
const { guardarBuzon, leerBuzon, olvidarBuzon, queFallo } = await import('./src/lib/correo.ts');
const { instrucciones } = await import('./src/lib/agente.ts');
const { enviarPendientes, enviarUno, problemasDeHoy, proximas, rondaDelDia } = await import('./src/lib/recordatorios.ts');
const { GET } = await import('./src/pages/api/recordatorios.ts');

const LETRAS = 'abcd efgh ijkl mnop';
const son = (hora) => { mock.timers.reset(); mock.timers.enable({ apis: ['Date'], now: new Date(hora) }); };
const conecta = () => guardarBuzon({ correo: 'negocio@gmail.test', clave: LETRAS, servidor: 'smtp.gmail.com' });
const ajustar = async (cambios) => datos.guardarAgente({ ...(await datos.leerAgente()), rec_activo: true, rec_antes: true, rec_mismo: true, rec_negocio: 'Clínica Norte', ...cambios });
const persona = (nombre, correo, etiquetas = []) => datos.guardarContacto({ nombre, telefono: '', correo, etiquetas, notas: '' });
const cita = (c, inicio, estado = 'confirmada', titulo = 'Valoración') => datos.guardarCita({ titulo, contacto_id: c?.id ?? null, inicio: `${inicio}:00`, minutos: 30, notas: '', estado });
const llegaron = () => cartas.splice(0).map((c) => c.para).sort();
const estados = async () => Object.fromEntries((await proximas(await datos.leerAgente())).map((c) => [c.contacto ?? c.titulo, c.estado]));
async function limpio(hora) {
  son(hora);
  for (const t of ['recordatorios', 'citas', 'contactos']) await correr(`DELETE FROM ${t}`);
  await correr("DELETE FROM conexiones WHERE nombre = 'recordatorios' OR nombre GLOB 'aviso_*'");
  Object.assign(falla, { clave: '', a: {}, corta: false, tarda: 0 });
  cartas.length = avisos.length = 0;
  await conecta();
  await ajustar({});
}

const pruebas = {
  async 'carta: dice cuándo, dónde y cómo cambiarla, según el trato'() {
    const a = { trato: 'tu', telefono_datos: '300 555 0100', rec_negocio: 'Clínica Norte', rec_lugar: 'Calle 10 # 4-20', rec_nota: 'Trae tu documento.' };
    const c = cartaDeCita(a, { titulo: 'Limpieza', inicio: '2027-03-03T13:00:00' }, 'Ana María Ruiz', '2027-03-02T07:00:00');
    assert.equal(c.asunto, 'Recordatorio: tu cita de mañana a la 1:00 p. m.');
    assert.equal(c.texto, 'Hola, Ana:\n\nTe recordamos tu cita en Clínica Norte.\n\nCuándo: mañana, miércoles 3 de marzo, a la 1:00 p. m.\nMotivo: Limpieza\nDónde: Calle 10 # 4-20\n\nTrae tu documento.\n\n¿No puedes a esa hora? Responde a este correo o escribe al 300 555 0100 y buscamos otra.\n\nClínica Norte');
    const u = cartaDeCita({ ...a, trato: 'usted', telefono_datos: '', rec_lugar: '', rec_nota: '' }, { titulo: 'Limpieza', inicio: '2027-03-02T10:30:00' }, 'Ana', '2027-03-02T07:00:00');
    assert.equal(u.asunto, 'Recordatorio: su cita de hoy a las 10:30 a. m.');
    assert.match(u.texto, /Le recordamos su cita .*\n\nCuándo: hoy, .*\nMotivo: Limpieza\n\n¿No puede a esa hora\? Responda a este correo y buscamos otra\./s);
    assert.match(cartaDeCita({ ...a, trato: 'vos' }, { titulo: 'x', inicio: '2027-03-08T11:00:00' }, 'Ana', '2027-03-02').asunto, /tu cita del lunes 8 de marzo a las 11:00/);
  },
  async 'conectar: comprueba antes de guardar y la contraseña no vuelve a salir'() {
    await olvidarBuzon();
    const prueba = (correo, clave, servidor = 'smtp.gmail.com') => guardarBuzon({ correo, clave, servidor });
    const van = entradas;
    assert.match((await prueba('a@gmail.test', 'MiClave2027')).error, /16 letras/);
    assert.match((await prueba('a@hotmail.com', 'x', 'smtp.live.com')).error, /Outlook/);
    assert.equal(entradas, van, 'la contraseña de siempre ni siquiera se envía');
    falla.clave = 'abcdefghijklmnop';
    assert.match((await prueba('a@gmail.test', LETRAS)).error, /no aceptó la contraseña/);
    assert.equal(await leerBuzon(), null);
    falla.clave = '';
    assert.deepEqual(await conecta(), { correo: 'negocio@gmail.test', servidor: 'smtp.gmail.com' });
    assert.ok(!/abcdefgh/.test(JSON.stringify([await leerBuzon(), await copia('todo')])));
    // De verdad (sin el servidor falso), nunca a un equipo de la red interna.
    const puerto = process.env.SMTP_PRUEBAS;
    delete process.env.SMTP_PRUEBAS;
    for (const s of ['127.0.0.1', '169.254.169.254', '192.168.0.1', 'localhost']) assert.match((await prueba('a@negocio.test', 'x', s)).error, /No encontramos el servidor/, s);
    process.env.SMTP_PRUEBAS = puerto;
    assert.equal((await leerBuzon()).correo, 'negocio@gmail.test', 'un intento fallido no borra el que había');
  },
  async 'cada mañana: le llega a quien toca, una sola vez'() {
    await limpio('2027-03-02T07:10:00');
    const [ana, beto, caro, dani, eva, fede, gina] = [await persona('Ana Ruiz', 'ana@x.test'), await persona('Beto', ''), await persona('Caro', 'caro@x.test', ['no escribir']), await persona('Dani', 'dani@x.test'), await persona('Eva', 'eva@x.test'), await persona('Fede', 'fede@x.test'), await persona('Gina', 'gina@x.test')];
    for (const c of [ana, beto, caro]) await cita(c, '2027-03-03T10:00');
    await cita(dani, '2027-03-03T11:00', 'pendiente');
    await cita(eva, '2027-03-02T07:40'); // en media hora: ya va en camino
    await cita(fede, '2027-03-02T15:00');
    await cita(gina, '2027-03-04T09:00');
    await cita(null, '2027-03-03T16:00', 'confirmada', 'Reunión');
    const tema = await activarAvisos(true);
    assert.equal((await estados()).Ana, undefined);
    assert.deepEqual(await estados(), { Eva: 'sale', Fede: 'sale', 'Ana Ruiz': 'sale', Beto: 'sin-correo', Caro: 'no-escribir', Dani: 'por-confirmar', 'Reunión': 'sin-contacto', Gina: 'sale' });
    // Como la llama Vercel, y varias veces a la vez.
    const r = await Promise.all(Array.from({ length: 5 }, () => GET({})));
    assert.deepEqual([r[0].status, await r[0].json()], [200, { listo: true }]);
    const { de, crudo } = cartas.find((c) => c.para === 'ana@x.test');
    assert.equal(de, 'negocio@gmail.test');
    assert.match(crudo, /Auto-Submitted: auto-generated/i);
    assert.match(crudo, /^To: Ana Ruiz <ana@x\.test>$/m);
    assert.deepEqual(llegaron(), ['ana@x.test', 'fede@x.test']);
    await rondaDelDia();
    await enviarPendientes();
    assert.deepEqual(llegaron(), [], 'no se repite');
    assert.deepEqual(avisos.map((a) => [a.topic === tema, a.message]), [[true, 'Hay 1 cita sin confirmar para hoy o mañana. No les llegará el recordatorio hasta que las confirmes.']]);
    const e = await estados();
    assert.deepEqual([e['Ana Ruiz'], e.Fede, e.Eva, e.Gina], ['enviado', 'enviado', 'ya-paso', 'sale']);
    // Al día siguiente: a Ana el del mismo día, a Gina el del día antes.
    son('2027-03-03T07:30:00');
    await rondaDelDia();
    assert.deepEqual(llegaron(), ['ana@x.test', 'gina@x.test']);
    await activarAvisos(false);
  },
  async 'cuándo no: apagados, de madrugada, o solo el día antes'() {
    await limpio('2027-03-02T03:00:00');
    await cita(await persona('Ana', 'ana@x.test'), '2027-03-02T15:00');
    await cita(await persona('Beto', 'beto@x.test'), '2027-03-03T15:00');
    await rondaDelDia();
    son('2027-03-02T07:00:00');
    await ajustar({ rec_activo: false });
    await rondaDelDia();
    assert.deepEqual(llegaron(), []);
    await ajustar({ rec_mismo: false });
    await rondaDelDia();
    assert.deepEqual(llegaron(), ['beto@x.test'], 'los intentos de antes no gastaron el turno del día');
  },
  async 'si falla: dice por qué, avisa una vez y se puede repetir'() {
    await limpio('2027-03-02T07:10:00');
    await activarAvisos(true);
    const [ana, beto] = [await persona('Ana', 'ana@x.test'), await persona('Beto', 'beto@x.test')];
    const a = await cita(ana, '2027-03-03T10:00');
    await cita(beto, '2027-03-03T11:00');
    falla.a['ana@x.test'] = '550 5.1.1 The email account does not exist';
    await rondaDelDia();
    assert.deepEqual(llegaron(), ['beto@x.test'], 'los demás salen igual');
    const lista = await proximas(await datos.leerAgente());
    assert.deepEqual([lista[0].estado, lista[0].detalle], ['falla', 'La dirección del cliente no existe o está mal escrita.']);
    assert.deepEqual(await problemasDeHoy(await datos.leerAgente()), { fallas: 1, noPaso: false });
    assert.deepEqual([avisos.length, /1 recordatorio/.test(avisos[0].message), /ana/i.test(JSON.stringify(avisos))], [1, true, false]);
    assert.match((await enviarUno(a.id)).error, /No salió\. La dirección/);
    falla.a = {};
    assert.equal(await enviarUno(a.id), undefined);
    await enviarPendientes();
    assert.deepEqual(llegaron(), ['ana@x.test'], 'lo que enviaste a mano no sale otra vez');
    assert.equal((await estados()).Ana, 'enviado');
    await activarAvisos(false);
  },
  async 'si cambiaste la contraseña de Google: no insiste con cada cliente'() {
    await limpio('2027-03-02T07:10:00');
    for (let i = 0; i < 12; i++) await cita(await persona(`P${i}`, `p${i}@x.test`), `2027-03-03T${8 + Math.floor(i / 2)}:${i % 2 ? '30' : '00'}`.replace('T8', 'T08').replace('T9', 'T09'));
    falla.clave = 'abcdefghijklmnop';
    const van = entradas;
    await rondaDelDia();
    assert.ok(entradas - van <= 3, `${entradas - van} intentos`);
    assert.deepEqual([...new Set(Object.values(await estados()))], ['falla']);
    falla.clave = '';
    assert.deepEqual(await enviarPendientes(), { enviados: 12, fallas: 0, quedan: 0 });
    assert.equal(new Set(llegaron()).size, 12);
  },
  async 'si se corta al confirmar: no lo manda dos veces por su cuenta'() {
    await limpio('2027-03-02T07:10:00');
    await cita(await persona('Ana', 'ana@x.test'), '2027-03-03T10:00');
    falla.corta = true;
    await rondaDelDia();
    assert.deepEqual(llegaron(), ['ana@x.test']);
    assert.equal((await estados()).Ana, 'falla');
  },
  async 'mover, confirmar y borrar citas'() {
    await limpio('2027-03-02T07:10:00');
    const ana = await persona('Ana', 'ana@x.test');
    const c = await cita(ana, '2027-03-03T10:00');
    await rondaDelDia();
    await datos.guardarCita({ ...c, inicio: '2027-03-04T10:00:00' });
    assert.equal((await estados()).Ana, 'sale', 'con la hora nueva vuelve a salir');
    son('2027-03-03T07:10:00');
    await rondaDelDia();
    assert.deepEqual(llegaron(), ['ana@x.test', 'ana@x.test']);
    const p = await cita(ana, '2027-03-05T10:00', 'pendiente');
    falla.a['ana@x.test'] = '452 4.2.2 full';
    assert.match((await enviarUno(p.id)).error, /código 452/);
    assert.equal((await todas('SELECT estado FROM citas WHERE id = ?', p.id))[0].estado, 'pendiente', 'si no salió, sigue sin confirmar');
    falla.a = {};
    await enviarUno(p.id);
    assert.equal((await todas('SELECT estado FROM citas WHERE id = ?', p.id))[0].estado, 'confirmada');
    await datos.borrarCita(c.id);
    assert.deepEqual((await todas('SELECT DISTINCT cita_id FROM recordatorios')).map((x) => x.cita_id), [p.id]);
    await datos.borrarPersona(ana.id);
    assert.equal((await todas('SELECT * FROM recordatorios')).length, 0);
    assert.match((await enviarUno(p.id)).error, /no se le puede enviar/);
  },
  async 'el agente: solo promete el recordatorio que de verdad va a salir'() {
    await limpio('2027-03-02T07:30:00');
    const [ana, beto] = [await persona('Ana', 'ana@x.test'), await persona('Beto', '')];
    const dice = async (dia, cambios, quien = ana) => {
      await correr('DELETE FROM citas');
      if (dia) await cita(quien, `${dia}T10:00`, 'pendiente');
      return /recordar la cita, contesta: «(.+?)»/.exec(await instrucciones({ ...(await datos.leerAgente()), agenda_citas: true, trato: 'tu', rec_mismo: false, pide_correo: 'opcional', ...cambios }, 'hola', quien))?.[1];
    };
    const no = 'Tu cita es muy pronto y el recordatorio ya no alcanza a salir.';
    assert.equal(await dice('2027-03-03'), no);
    assert.equal(await dice('2027-03-04'), 'Sí. Cuando el equipo confirme la cita, te llega un recordatorio por correo el día antes.');
    assert.equal(await dice('2027-03-03', { rec_mismo: true, trato: 'usted' }), 'Sí. Cuando el equipo confirme la cita, le llega un recordatorio por correo el día antes y el mismo día.');
    assert.equal(await dice('2027-03-02', { rec_mismo: true }), no);
    assert.match(await dice('2027-03-04', {}, beto), /^Sí, si me dejas tu correo\. Cuando/);
    assert.deepEqual([await dice('2027-03-04', { rec_activo: false }), await dice('2027-03-04', { pide_correo: 'no' })], [undefined, undefined]);
  },
  async 'errores: frases claras, sin la dirección de nadie'() {
    for (const [e, texto, todos] of [
      [{ code: 'EENVELOPE', responseCode: 550, response: '550 5.4.5 Daily user sending limit exceeded' }, /límite/, true],
      [{ code: 'EMESSAGE', responseCode: 554, response: '554 5.7.1 spam ana@x.test' }, /código 554/, false],
      [{ code: 'ETIMEDOUT' }, /No se pudo conectar/, true],
      [undefined, /No se pudo conectar/, true],
    ]) {
      const f = queFallo(e);
      assert.match(f.texto, texto);
      assert.deepEqual([f.todos, f.texto.includes('@')], [todos, false]);
    }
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
mock.timers.reset();
ntfy.closeAllConnections();
ntfy.close();
smtp.close();
console.log(mal ? `\n${mal} con fallos` : '\nTodo bien');
process.exit(mal ? 1 : 0);
