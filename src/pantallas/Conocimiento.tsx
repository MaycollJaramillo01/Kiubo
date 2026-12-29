import { useEffect, useRef, useState } from 'react';
import { actions } from 'astro:actions';
import trabajador from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useToast } from '@astryxdesign/core/Toast';
import { useAvisoAlSalir, useEnvio } from '../componentes/Ficha.tsx';
import { Marco, Pantalla } from '../componentes/Marco.tsx';
import { TraerPagina, type Traido } from '../componentes/TraerPagina.tsx';
import { clave as sinHttp, textoDePdf, textoDeWord, textoSimple } from '../lib/leer.ts';
import { FOTOS, leerFoto, type Articulo, type Marco as DatosMarco } from '../lib/tipos.ts';

// Cada respuesta se guarda como un artículo con este título. Si cambias un título, lo ya escrito pasa a «Otros temas».
const PREGUNTAS = [
  { titulo: FOTOS, pregunta: '¿Qué fotos puede enviar el agente? Una por línea: nombre del producto | enlace HTTPS público de la imagen.', ejemplo: 'Blusa de algodón | https://su-tienda.com/fotos/blusa.jpg' },
  { titulo: 'Productos, servicios y precios', pregunta: '¿Qué vendes y cuánto cuesta?', ejemplo: 'Ej.: Limpieza dental, $90.000. Blanqueamiento, $450.000. La primera consulta es gratis.' },
  { titulo: 'Horario', pregunta: '¿Qué días y a qué hora atiendes?', ejemplo: 'Ej.: De lunes a viernes, de 8 de la mañana a 5 de la tarde. Los sábados, hasta el mediodía.' },
  { titulo: 'Ubicación y envíos', pregunta: '¿Dónde estás? ¿Haces envíos?', ejemplo: 'Ej.: Barrio Miraflores, frente al parque. Hay parqueadero. No hacemos envíos.' },
  { titulo: 'Formas de pago', pregunta: '¿Cómo te pueden pagar?', ejemplo: 'Ej.: En efectivo, con tarjeta o por transferencia. No aceptamos cheques.' },
  { titulo: 'Cancelaciones, cambios y garantía', pregunta: '¿Qué pasa si alguien cancela o quiere un cambio?', ejemplo: 'Ej.: Puedes mover tu cita sin costo hasta un día antes.' },
];

type Tema = Pick<Articulo, 'titulo' | 'contenido' | 'activo' | 'origen'> & { clave: string; id?: number; pregunta?: string; ejemplo?: string; antes: string };
const firma = (t: Pick<Tema, 'titulo' | 'contenido' | 'activo'>) => JSON.stringify([t.titulo.trim(), t.contenido.trim(), t.activo]);
const vacio = { titulo: '', contenido: '', activo: true, origen: '' };
const aTema = (a: Articulo): Tema => ({ ...a, clave: `a${a.id}`, antes: firma(a) });

function preparar(articulos: Articulo[]): Tema[] {
  const fijos = PREGUNTAS.map((p) => {
    const a = articulos.find((x) => x.activo && !x.origen && x.titulo === p.titulo);
    const base = a ? aTema(a) : { ...vacio, titulo: p.titulo, clave: p.titulo, antes: firma({ ...vacio, titulo: p.titulo }) };
    return { ...base, ...p };
  });
  return [...fijos, ...articulos.filter((a) => !fijos.some((f) => f.clave === `a${a.id}`)).map(aTema)];
}

const TOPE = 200_000;
async function leerArchivo(f: File): Promise<{ contenido: string } | { error: string }> {
  const tipo = /\.(\w+)$/.exec(f.name)?.[1].toLowerCase();
  if (tipo === 'doc') return { error: `${f.name} es un Word antiguo. Ábrelo, guárdalo como .docx y tráelo otra vez.` };
  if (!tipo || !['pdf', 'docx', 'txt', 'md'].includes(tipo)) return { error: `No se puede leer ${f.name}. Sirven PDF, Word y texto.` };
  if (f.size > 20_000_000) return { error: `${f.name} pesa demasiado. Divídelo en partes de menos de 20 MB.` };
  try {
    const datos = new Uint8Array(await f.arrayBuffer());
    let contenido: string;
    if (tipo === 'pdf') {
      const pdfjs = import.meta.env.SSR ? null! : await import('pdfjs-dist/legacy/build/pdf.mjs'); // solo hace falta en el navegador
      pdfjs.GlobalWorkerOptions.workerSrc = trabajador;
      contenido = await textoDePdf(pdfjs, datos);
    } else contenido = tipo === 'docx' ? await textoDeWord(datos) : textoSimple(datos);
    if (!contenido) return { error: tipo === 'pdf' ? `${f.name} no tiene texto: parece una foto o un escaneo. Escribe lo importante en un tema.` : `${f.name} está vacío.` };
    if (contenido.length > TOPE) return { error: `${f.name} es demasiado largo. Divídelo en partes.` };
    return { contenido };
  } catch (error) {
    if ((error as Error).name === 'PasswordException') return { error: `${f.name} tiene contraseña. Guarda una copia sin contraseña y tráela.` };
    return { error: `No se pudo leer ${f.name}. Puede estar dañado o tener contraseña. Copia su texto y pégalo en un tema.` };
  }
}

function Contenido({ inicial }: { inicial: Articulo[] }) {
  const [temas, setTemas] = useState(() => preparar(inicial));
  const [revisar, setRevisar] = useState(false);
  const [quitar, setQuitar] = useState<Tema | null>(null);
  const [web, setWeb] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [irA, setIrA] = useState('');
  const { enviar, enviando } = useEnvio();
  const avisar = useToast();
  const archivos = useRef<HTMLInputElement>(null);
  const cuenta = useRef(0);
  const cambios = temas.filter((t) => firma(t) !== t.antes);
  const pendiente = cambios.length > 0;

  useAvisoAlSalir(pendiente);
  // Lleva a lo que se acaba de traer, para revisarlo.
  useEffect(() => {
    if (!irA) return;
    document.getElementById(`tema-${temas.find((t) => t.origen === irA)?.clave}`)?.querySelector<HTMLElement>('input')?.focus();
    setIrA('');
  }, [irA, temas]);

  const poner = (clave: string, parte: Partial<Tema>) => setTemas((l) => l.map((t) => (t.clave === clave ? { ...t, ...parte } : t)));
  const sacar = (clave: string) => setTemas((l) => l.filter((t) => t.clave !== clave));
  const anadir = () => {
    const clave = `n${cuenta.current++}`;
    setTemas((l) => [...l, { ...vacio, antes: firma(vacio), clave }]);
  };
  const falta = (t: Tema, campo: 'titulo' | 'contenido', message: string) =>
    revisar && !t.pregunta && firma(t) !== t.antes && !t[campo].trim() ? { type: 'error' as const, message } : undefined;

  async function guardar() {
    if (cambios.some((t) => !t.pregunta && (!t.titulo.trim() || !t.contenido.trim()))) {
      setRevisar(true);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    const fotos = cambios.find((t) => t.titulo === FOTOS);
    const linea = fotos?.contenido.split('\n').findIndex((f) => f.trim() && !leerFoto(f));
    if (linea !== undefined && linea >= 0) {
      avisar({ type: 'error', body: `Revisa la línea ${linea + 1} de las fotos. Escribe el nombre, una barra | y el enlace HTTPS de la imagen.` });
      return;
    }
    for (const t of cambios) {
      const antes = firma(t);
      if (t.contenido.trim()) {
        const r = await enviar(actions.articulos.guardar, { id: t.id, titulo: t.titulo, contenido: t.contenido, activo: t.activo, origen: t.origen });
        if (!r.bien) return;
        poner(t.clave, { id: r.dato.id, antes });
      } else {
        // Una pregunta que se deja en blanco se olvida.
        if (!(await enviar(actions.articulos.borrar, { id: t.id! })).bien) return;
        poner(t.clave, { id: undefined, antes });
      }
    }
    setRevisar(false);
    avisar({ body: 'Guardado. El agente ya lo sabe.', uniqueID: 'guardado' });
  }

  // Si ya se había traído el mismo archivo o la misma página, se pone al día en vez de repetirse.
  function recibir(lista: Traido[]) {
    const nuevos = lista.filter((l) => {
      if (l.contenido.length > TOPE) avisar({ type: 'error', body: `${l.titulo} es demasiado largo. Trae solo la parte que haga falta.` });
      return l.contenido.length <= TOPE;
    }).map((l) => ({ ...vacio, antes: firma(vacio), ...l, titulo: l.titulo.slice(0, 160), clave: `n${cuenta.current++}` }));
    if (!nuevos.length) return;
    const suyo = (l: Tema[], t: Tema) => l.find((x) => x.origen && x.origen === t.origen);
    setTemas((l) => [...l.map((t) => ({ ...t, contenido: suyo(nuevos, t)?.contenido ?? t.contenido })), ...nuevos.filter((n) => !suyo(l, n))]);
    setIrA(nuevos[0].origen);
  }
  async function traer(lista: FileList | null) {
    setLeyendo(true);
    const leidos: Traido[] = [];
    for (const f of lista ?? []) {
      const r = await leerArchivo(f);
      if ('error' in r) avisar({ type: 'error', body: r.error });
      else leidos.push({ titulo: f.name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim() || f.name, contenido: r.contenido, origen: f.name });
    }
    if (archivos.current) archivos.current.value = '';
    setLeyendo(false);
    recibir(leidos);
  }

  const otros = temas.filter((t) => !t.pregunta);
  return (
    <Pantalla
      titulo="Conocimiento"
      detalle={pendiente ? 'Hay cambios sin guardar. El agente todavía no los conoce.' : 'Escribe como le hablarías a un cliente. Lo que dejes vacío, el agente no lo sabe.'}
      ancho={820}
      acciones={<Button label="Guardar" variant="primary" isLoading={enviando} isDisabled={!pendiente} tooltip={pendiente ? undefined : 'No hay cambios que guardar'} onClick={guardar} />}
    >
      <VStack gap={8} className="escribir">
        <VStack gap={3}>
          <VStack gap={0.5}>
            <Heading level={2}>¿Ya lo tienes escrito?</Heading>
            <Text color="secondary">Trae tu PDF, tu Word o tu página web. Lo revisas antes de guardarlo.</Text>
          </VStack>
          <HStack gap={2} wrap="wrap">
            <Button label="Traer un archivo" isLoading={leyendo} onClick={() => archivos.current?.click()} />
            <Button label="Traer mi página web" onClick={() => setWeb(true)} />
          </HStack>
          <input ref={archivos} type="file" accept=".pdf,.docx,.doc,.txt,.md" multiple hidden aria-label="Traer un archivo" onChange={(e) => traer(e.target.files)} />
        </VStack>
        <VStack gap={5}>
          <Heading level={2}>Lo que más preguntan</Heading>
          {temas.filter((t) => t.pregunta).map((t) => (
            <TextArea key={t.clave} label={t.pregunta!} placeholder={t.ejemplo} width="100%" rows={3} htmlMaxLength={200_000} value={t.contenido} onChange={(contenido) => poner(t.clave, { contenido })} />
          ))}
        </VStack>
        <VStack gap={5}>
          <VStack gap={0.5}>
            <Heading level={2}>Otros temas</Heading>
            <Text color="secondary">Cualquier otra cosa que te pregunten: promociones, requisitos, tiempos de entrega.</Text>
          </VStack>
          {otros.some((t) => t.origen && firma(t) !== t.antes) ? <Banner status="info" title="Revisa lo que trajimos" description="Borra lo que no quieras que el agente diga y pulsa Guardar." /> : null}
          {otros.map((t) => (
            <VStack key={t.clave} id={`tema-${t.clave}`} gap={3} role="group" aria-label={t.titulo || 'Tema nuevo'} className={t.origen ? 'traido' : undefined}>
              <TextInput label="Tema" placeholder="Ej.: Promociones" width="100%" hasAutoFocus={!t.id && !t.titulo} value={t.titulo} onChange={(titulo) => poner(t.clave, { titulo: titulo.slice(0, 160) })} status={falta(t, 'titulo', 'Escribe de qué trata')} />
              <TextArea label="Qué debe saber el agente" width="100%" rows={3} htmlMaxLength={200_000} value={t.contenido} onChange={(contenido) => poner(t.clave, { contenido })} status={falta(t, 'contenido', 'Escribe qué debe saber')} />
              {t.origen ? <Text type="supporting" color="secondary">{/^https?:/.test(t.origen) ? <>Viene de <Link href={t.origen} target="_blank" rel="noreferrer">{sinHttp(t.origen)}</Link></> : `Viene de ${t.origen}`}</Text> : null}
              <HStack hAlign="between" vAlign="center" gap={3}>
                {t.id ? <Switch size="sm" label="El agente lo usa" value={t.activo} onChange={(activo) => poner(t.clave, { activo })} /> : <span />}
                <Button label="Quitar tema" variant="ghost" size="sm" onClick={() => (t.id || (t.contenido.trim() && !t.origen) ? setQuitar(t) : sacar(t.clave))} />
              </HStack>
            </VStack>
          ))}
          <HStack><Button label={otros.length ? 'Añadir otro tema' : 'Añadir un tema'} onClick={() => anadir()} /></HStack>
        </VStack>
      </VStack>
      {web ? <TraerPagina cerrar={() => setWeb(false)} traer={(l) => { setWeb(false); recibir(l); }} /> : null}
      {quitar ? <AlertDialog
        isOpen
        onOpenChange={(abierto) => !abierto && setQuitar(null)}
        title={`¿Quitar «${quitar.titulo.trim() || 'Tema nuevo'}»?`}
        description="El agente dejará de saberlo. No se puede deshacer."
        actionLabel="Quitar"
        cancelLabel="Cancelar"
        isActionLoading={enviando}
        onAction={async () => {
          if (quitar.id && !(await enviar(actions.articulos.borrar, { id: quitar.id })).bien) return;
          sacar(quitar.clave);
          setQuitar(null);
        }}
      /> : null}
    </Pantalla>
  );
}

export default function Conocimiento({ marco, inicial }: { marco: DatosMarco; inicial: Articulo[] }) {
  return <Marco marco={marco}><Contenido inicial={inicial} /></Marco>;
}
