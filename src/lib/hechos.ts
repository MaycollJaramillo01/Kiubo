// Comprueba lo que el agente está a punto de decir. No decide qué contestar ni conoce ningún negocio:
// solo mira si cada cifra y cada enlace sale de lo que tú escribiste, de lo que dijo el cliente o de una cuenta que está a la vista.
import { palabras } from './conocimiento.ts';

const MONEDA = String.raw`(?:pesos|cop|usd|d[oó]lares|euros)`;
const NUMERO = String.raw`\d+(?:[.,]\d+)*`;
// Es dinero si lleva signo, si dice «mil» o la moneda, o si es grande: «$35.000», «35 mil», «35.000», «35000». Ni un año ni el final de un teléfono lo son.
const DINERO = new RegExp(String.raw`([$€]\s*)?(?<![\d.,])(${NUMERO})(?:\s*(mil|k|thousand|mill[oó]n(?:es)?|millions?)\b)?(?:\s*(?:de\s+)?(${MONEDA})\b)?`, 'giu');

function valor(cifra: string, por = '') {
  const decimales = /^mill/i.test(por) ? /[.,](\d{1,2})$/ : /[.,](\d{2})$/;
  const d = decimales.exec(cifra)?.[1] ?? '';
  const entero = Number((d ? cifra.slice(0, -d.length - 1) : cifra).replace(/\D/g, ''));
  return Math.round((entero + Number(`0.${d || 0}`)) * (/^mill/i.test(por) ? 1e6 : por ? 1000 : 1) * 100) / 100;
}
const cifras = (t: string) => [...t.matchAll(DINERO)].map((m) => ({ dice: m[0].trim(), n: valor(m[2], m[3]), dinero: !!(m[1] || m[3] || m[4]) || /^\d{1,3}(?:[.,]\d{3})+$/.test(m[2]) || (/^(?!0|(?:19|20)\d\d$)\d{4,7}$/.test(m[2]) && !/\d[\s-]*$/.test(t.slice(Math.max(0, m.index - 4), m.index))) }));
const montos = (t: string) => cifras(t).filter((c) => c.dinero);
// «Corte 30» también es un precio escrito; «30 minutos» o «30%», no.
const CON_UNIDAD = /\d+(?:[.,]\d+)?\s*(?:%|(?:minutos?|horas?|d[ií]as?|semanas?|mes(?:es)?|años?|minutes?|hours?|days?|weeks?|months?|years?)(?!\p{L}))/giu;

// «entre 3 y 5 días», «24 horas», «30 minutes». Las edades también pasan por aquí: valen si el número lo dijo el cliente.
const UNIDADES: Record<string, string> = { minute: 'minuto', hour: 'hora', day: 'dia', week: 'semana', month: 'mes', year: 'ano' };
const PLAZO = /\b(\d+) (minuto|hora|dia|semana|mes|ano|minute|hour|day|week|month|year)/g;
const plazos = (t: string) => [...palabras(t).join(' ').matchAll(PLAZO)].map((m) => ({ dice: m[0], n: m[1], es: `${m[1]} ${UNIDADES[m[2]] ?? m[2]}` }));
const EN_LETRAS = ['cero', 'un', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince'];
const suyos = (dicho: string) => palabras(dicho).map((p) => (EN_LETRAS.includes(p) ? String(EN_LETRAS.indexOf(p)) : p)); // «tiene seis años»
const porcentajes = (t: string) => [...t.matchAll(/(\d+(?:[.,]\d+)?)\s?%/g)].map((m) => m[1].replace(',', '.'));
const enlaces = (t: string) => (t.match(/https?:\/\/[^\s)»"]+|www\.[^\s)»"]+|[\w.+-]+@[\w-]+\.[\w.-]+/gi) ?? []).map((e) => e.replace(/[.,;]+$/, '').toLowerCase());
const telefonos = (t: string) => (t.match(/\+?\d(?:[\s-]?\d){6,}/g) ?? []).map((x) => x.replace(/\D/g, ''));

// Las cifras de dinero del mensaje que no salen de esa fuente, ni las dijo el cliente, ni son una cuenta con sus partes a la vista.
function sueltas(mensaje: string, fuente: string, dicho: string) {
  const sabidas = new Set([...cifras(fuente.replace(CON_UNIDAD, ' ')), ...montos(fuente), ...montos(dicho)].map((m) => m.n));
  for (const n of dicho.match(/\d+(?:[.,]\d+)*/g) ?? []) sabidas.add(valor(n)).add(valor(n) >= 20 ? valor(n) * 1000 : 0); // «tengo 100» también son 100 mil, pero «talla 10» no son 10 mil
  const aqui = montos(mensaje);
  const partes = aqui.filter((m) => sabidas.has(m.n)).map((m) => m.n);
  const descuentos = porcentajes(mensaje).map(Number);
  // Una suma, una resta, varias unidades o un descuento se pueden decir si sus partes van en el mismo mensaje.
  return aqui.toSorted((a, b) => a.n - b.n).filter(({ n }) => {
    if (partes.includes(n)) return false;
    const base = [...partes, ...montos(dicho).map((m) => m.n)];
    const cuadra = base.some((a) => (n % a === 0 && n / a <= 50) || descuentos.some((d) => [d, 100 - d].some((p) => Math.abs((a * p) / 100 - n) < 1)) || base.some((b) => a + b === n || a - b === n || base.some((c) => a + b + c === n)));
    if (cuadra) partes.push(n);
    return !cuadra;
  });
}

// «escrito»: lo que leyó en sus instrucciones y lo que devolvieron sus herramientas. «dicho»: lo que escribió el cliente.
export function sinRespaldo(mensaje: string, escrito: string, dicho: string): string[] {
  const fallos = sueltas(mensaje, escrito, dicho).map((m) => `«${m.dice}» no está escrito en ninguna parte. Usa solo cifras escritas. Si es una cuenta, pon también sus partes.`);
  const plazosEscritos = plazos(escrito).map((p) => p.es);
  const numeros = suyos(dicho);
  for (const p of plazos(mensaje))
    if (!plazosEscritos.includes(p.es) && !numeros.includes(p.n)) fallos.push(`«${p.dice}» no está escrito en ninguna parte. No digas ese plazo.`);
  const porcientos = [...porcentajes(escrito), ...porcentajes(dicho)];
  for (const p of porcentajes(mensaje)) if (!porcientos.includes(p)) fallos.push(`«${p}%» no está escrito en ninguna parte.`);
  const todo = `${escrito}\n${dicho}`.toLowerCase();
  for (const e of enlaces(mensaje)) if (!todo.includes(e)) fallos.push(`«${e}» no existe. No escribas enlaces ni correos que no estén en tus instrucciones.`);
  const seguidas = todo.replace(/[\s-]/g, '');
  for (const t of telefonos(mensaje)) if (!seguidas.includes(t) && !montos(mensaje).some((m) => m.dice.replace(/\D/g, '') === t)) fallos.push(`«${t}» no es un teléfono que esté en tus instrucciones.`);
  return [...new Set(fallos)];
}

// Las palabras que dicen algo. Las cifras se comprueban aparte: «$35.000» y «35 mil pesos» son lo mismo.
const RELLENO = /^(para|desde|hasta|entre|valen?|cuestan?)$/;
const claras = (t: string) => [...new Set(palabras(t.replace(DINERO, ' ')).filter((p) => p.length > 3 && !RELLENO.test(p)))];
// «amarillo» y «amarilla», o «puedo» y «puedes», son la misma: basta con que empiecen igual.
const esta = (p: string, en: string[]) => en.some((x) => x.startsWith(p.slice(0, Math.max(4, Math.min(5, p.length - 1)))));
// Cada cosa que lleva cifras, con el encabezado de su renglón: «Bebés (0 a 24 meses): pijamas desde $40.000 hasta $65.000». Las comas de un paréntesis no separan cosas: «Medellín (Bello, Envigado) $8.000». «que»: las palabras que dicen qué es.
interface Cosa { de: string; t: string; que: string[]; n: number[] }
const cosas = (t: string): Cosa[] => t.split('\n').flatMap((l) => {
  const [, de = '', resto = l] = /^([^:$]{3,60}): (.+)$/.exec(l.trim()) ?? [];
  return resto.split(/[,;.]\s(?![^()]*\))|(?<=\d|\d mil|pesos) y (?=\p{L})/u).map((x) => ({ de, t: `${de && `${de}: `}${x.trim().slice(-160)}`, que: claras(x).length ? claras(x) : claras(de), n: cifras(x).map((c) => c.n) })).filter((x) => x.n.length);
});

// Un precio escrito puede ser de otra cosa: el de los vestidos no es el de las pijamas. Se busca lo escrito que más se parece a lo que está diciendo, y el precio tiene que ser de ahí.
// Vale lo que dice el mensaje o el trozo que copió, que va en el idioma en que está escrito. Si no cuadra, se le enseña dónde está y lo corrige él.
// ponytail: compara palabras, así que «trusa» no le suena a «pijama» y lo pregunta una vez de más. «antes»: lo que ya le escribió al cliente.
export function deOtraCosa(mensaje: string, dato: string, escrito: string, dicho: string, antes = ''): string[] {
  const [da, dio, suyos] = [mensaje, antes, dicho].map((t) => montos(t).map((m) => m.n));
  const escritas = cosas(escrito).filter((x) => x.que.length && (montos(x.t).length || x.n.some((n) => da.includes(n))));
  const parecido = (x: Cosa, en: string[]) => { const k = x.que.filter((p) => esta(p, en)).length; return k + k / x.que.length; }; // «el corte» es «Corte» antes que «Corte y barba»
  const cuadra = (n: number) => [...cosas(mensaje), ...cosas(dato)].filter((f) => f.n.includes(n)).some((f) => {
    const en = [f.t, mensaje].map(claras).find((c) => escritas.some((x) => parecido(x, c)));
    const mejor = en && Math.max(...escritas.map((x) => parecido(x, en)));
    return en && escritas.some((x) => x.n.includes(n) && parecido(x, en) === mejor);
  });
  const citas = montos(mensaje).filter(({ n }) => !suyos.includes(n)).flatMap(({ dice, n }) => {
    const donde = [...new Set(escritas.filter((x) => x.n.includes(n)).map((x) => `«${x.t}»`))].slice(-5); // el conocimiento va al final
    return donde.length && !cuadra(n) ? [`«${dice}» está escrito así: ${donde.join(' ')}. ¿Es de lo que hablas? Si lo es, copia ese trozo en «dato». Si no, corrige el mensaje.`] : []; // si no está, es una cuenta
  });
  // Lo mismo puede tener dos precios, cada uno en su renglón, como las pijamas de bebé y las demás. La primera vez que da uno tiene que quedar claro de cuál es.
  const [habla, nombrado] = [mensaje, `${dato} ${dicho} ${mensaje}`].map(claras);
  const usa = (x: Cosa) => x.n.filter((n) => da.includes(n)).length;
  const dudosas = escritas.filter((x) => x.de && x.n.some((n) => da.includes(n) && !dio.includes(n)) && x.que.every((p) => esta(p, habla)) && !claras(x.de).some((p) => esta(p, nombrado))).flatMap((x) => {
    const otra = escritas.find((y) => y.de !== x.de && y.que.join() === x.que.join() && !y.n.some((n) => x.n.includes(n)) && usa(y) < usa(x));
    return otra ? [`Hay dos precios escritos: «${x.t}» y «${otra.t}». Diste el primero. Compara los dos encabezados con lo que ha dicho la persona: si le toca el primero, deja el mensaje igual; si le toca el segundo, corrígelo. Copia ese renglón en «dato», con su encabezado.`] : [];
  });
  return [...new Set([...citas, ...dudosas])];
}

// Una copia con un número que en lo escrito no va al lado de esas palabras no es una copia: «3 años, talla 3» donde dice «3 a 4 años, talla 4».
// Se le enseña el renglón que más se parece: si solo se le dice que está mal, la mitad de las veces repite lo mismo. Los precios se miran arriba.
export function malCopiado(dato: string, escrito: string): string[] {
  const parejas = (p: string[]) => ['', ...p].map((x, i) => `${x} ${p[i] ?? ''}`);
  const renglones = (t: string) => t.split(/;|[.:]\s|\n/).map((x) => x.trim()).filter((x) => /\d/.test(x));
  const hay = new Set(parejas(suyos(escrito)));
  return renglones(dato).filter((x) => {
    const p = parejas(palabras(x.replace(DINERO, (m) => (montos(m).length ? ' ' : m))));
    return p.slice(1).some((par, i) => /^\d/.test(par) && !hay.has(par) && !hay.has(p[i]));
  }).map((x) => {
    const comunes = (y: string) => new Set(palabras(x)).intersection(new Set(palabras(y))).size;
    const real = renglones(escrito).reduce((a, b) => (comunes(b) > comunes(a) ? b : a), '');
    return `«${x}» no está escrito así. Lo que está escrito es «${real.slice(0, 300)}». Cópialo tal cual en «dato» y corrige el mensaje.`;
  });
}

const frases = (t: string) => t.split(/(?<=[.!?])\s+(?=[¿¡\p{Lu}\p{N}-])|\n+/u);
const AFIRMA = /^\s*(sí|no)[,.]|\bsí (viene|hay|ten|hac|ofrec|acept)/i;
const nada = (t: string) => !t || /^(nada|ningun)/i.test(t);

// El propio modelo apunta en qué se apoya («dato») y qué no sabe («falta»). Devuelve las frases que dan por hecho lo que él mismo dice que no sabe,
// y las que salen de un trozo que dice haber copiado y no existe.
// ponytail: compara palabras sueltas, porque al copiar suele cambiar alguna. Si se le escapan más, pedir a otro modelo que lo revise.
export function supone(mensaje: string, dato: string, falta: string, escrito: string, dicho: string): string[] {
  const suyas = frases(mensaje);
  const habla = (de: string[]) => (f: string) => de.some((p) => esta(p, claras(f)));
  const duda = habla(nada(falta) ? [] : claras(falta));
  const visto = claras(`${escrito} ${dicho}`);
  const copiado = nada(dato) ? [] : claras(dato);
  const inventado = copiado.filter((p) => !esta(p, visto));
  // «Sí, enviamos a Envigado» con ese renglón copiado no supone nada, aunque lo que le falte sea otra cosa.
  return suyas.filter((f) => (!nada(falta) && AFIRMA.test(f) && (duda(f) || (!suyas.some(duda) && !habla(copiado)(f)))) || (inventado.length > copiado.length / 3 && habla(inventado)(f)));
}

// Último recurso: si insiste, en lugar de las frases que no se sostienen va «noLoTengo», y se conserva el resto.
export const soloLoCierto = (mensaje: string, escrito: string, dicho: string, noLoTengo: string, supuestas: string[] = []) =>
  frases(mensaje).reduce((va, frase) => {
    const con = `${va} ${frase}`.trim();
    return !supuestas.includes(frase) && !sinRespaldo(con, escrito, dicho).length ? con : va.includes(noLoTengo) ? va : `${va} ${noLoTengo}`.trim();
  }, '');

// Casi las mismas palabras. «Talla 12» y «talla 8» no dicen lo mismo. «dentro»: vale si una es la otra con algo más.
function iguales(uno: string, otro: string, dentro = false) {
  const [a, b] = [uno, otro].map((t) => new Set(palabras(t)));
  const [x, y] = [a, b].map((s) => [...s].filter((p) => /\d/.test(p)).join());
  return Math.min(a.size, b.size) > 2 && a.intersection(b).size >= 0.8 * Math[dentro ? 'min' : 'max'](a.size, b.size) && (x === y || (dentro && !(x && y)));
}
// A veces se despide y se le olvida pasar la conversación: si dice la frase principal de tu despedida, aunque le añada algo, la pasa.
export const seDespide = (mensaje: string, despedida: string) => {
  const principal = new Set(palabras(frases(despedida).toSorted((a, b) => b.length - a.length)[0]));
  return frases(mensaje).some((f) => principal.intersection(new Set(palabras(f))).size >= 0.8 * principal.size);
};
const preguntas = (t: string) => t.match(/¿[^¿?]+\?|[^.!?¿\n]+\?/g) ?? [];
// ¿Se le fue al español con alguien que habla otro idioma? Lo dicen sus propias instrucciones, que van en español: el mensaje está hecho casi todo con palabras de ahí, y lo que escribe el cliente no.
// Medido con mensajes de verdad: en español, de 0,75 para arriba; en inglés, francés o portugués, de 0,50 para abajo.
export function enEspanol(mensaje: string, dicho: string, instrucciones: string): boolean {
  const van = new Set(palabras(instrucciones));
  const [suyo, delCliente] = [mensaje, dicho].map((t) => palabras(t.replace(/\d+/g, ' '))).map((p) => p.filter((x) => van.has(x)).length / (p.length || 1));
  return suyo > 0.6 && delCliente < 0.4;
}
// Un mensaje o una lista larga que ya le escribió, o que solo trae la pregunta que le acaba de hacer.
export function repite(mensaje: string, anteriores: string[], ultimo: string): string[] {
  const dichas = [...anteriores, ...anteriores.flatMap(frases)];
  const otra = [mensaje, ...frases(mensaje).filter((f) => palabras(f).length > 20)].find((x) => dichas.some((d) => iguales(x, d))) ?? (sinPregunta(mensaje, anteriores.at(-1) ?? '') ? '' : mensaje);
  return otra ? [`«${otra}» ya se lo enviaste. Acaba de decir «${ultimo}»: contesta a eso con algo nuevo.`] : [];
}
// El mensaje sin la pregunta que le acaba de hacer. Con ella se va lo que la sigue, que es su porqué: «Así le busco la talla.»
function sinPregunta(mensaje: string, anterior: string): string {
  const recien = preguntas(anterior);
  let quita = false;
  const sobran = frases(mensaje).filter((f) => (quita = preguntas(f).some((p) => recien.some((q) => iguales(p, q, true))) || (quita && !f.includes('?'))));
  return sobran.reduce((t, f) => t.replace(f, ''), mensaje).replace(/ +(?=\n|$)/g, '').replace(/ {2,}/g, ' ').trim();
}
// La pregunta que dejó sin contestar la tiene justo encima: leerla otra vez en el mensaje siguiente parece un bucle. Se quita, y ya volverá a ella.
// Pero solo si lo demás le cuenta algo nuevo de lo que está escrito: «Entendido.» sin nada más lo dejaría sin saber qué hacer.
// Pedirle al modelo que pregunte otra cosa no sirve: devuelve lo mismo y el cliente espera el doble. «hablado»: toda la charla, y al final lo último que le escribió.
export function sinInsistir(mensaje: string, dato: string, hablado: string[]): string {
  const resto = sinPregunta(mensaje, hablado.at(-1) ?? '');
  const [dice, ya] = [resto, hablado.join(' ')].map(claras);
  return claras(dato).some((p) => esta(p, dice) && !esta(p, ya)) ? resto : mensaje;
}
