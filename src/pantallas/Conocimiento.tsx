import { useRef, useState } from 'react';
import { actions } from 'astro:actions';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useToast } from '@astryxdesign/core/Toast';
import { useAvisoAlSalir, useEnvio } from '../componentes/Ficha.tsx';
import { Marco, Pantalla } from '../componentes/Marco.tsx';
import type { Articulo, Marco as DatosMarco } from '../lib/tipos.ts';

// Cada respuesta se guarda como un artículo con este título. Si cambias un título, lo ya escrito pasa a «Otros temas».
const PREGUNTAS = [
  { titulo: 'Productos, servicios y precios', pregunta: '¿Qué vendes y cuánto cuesta?', ejemplo: 'Ej.: Limpieza dental, L 900. Blanqueamiento, L 4,500. La primera consulta es gratis.' },
  { titulo: 'Horario', pregunta: '¿Qué días y a qué hora atiendes?', ejemplo: 'Ej.: De lunes a viernes, de 8 de la mañana a 5 de la tarde. Los sábados, hasta el mediodía.' },
  { titulo: 'Ubicación y envíos', pregunta: '¿Dónde estás? ¿Haces envíos?', ejemplo: 'Ej.: Colonia Miraflores, frente al parque. Hay parqueo. No hacemos envíos.' },
  { titulo: 'Formas de pago', pregunta: '¿Cómo te pueden pagar?', ejemplo: 'Ej.: En efectivo, con tarjeta o por transferencia. No aceptamos cheques.' },
  { titulo: 'Cancelaciones, cambios y garantía', pregunta: '¿Qué pasa si alguien cancela o quiere un cambio?', ejemplo: 'Ej.: Puedes mover tu cita sin costo hasta un día antes.' },
];

type Tema = Pick<Articulo, 'titulo' | 'contenido' | 'activo'> & { clave: string; id?: number; pregunta?: string; ejemplo?: string; antes: string };
const firma = (t: Omit<Tema, 'antes' | 'clave'>) => JSON.stringify([t.titulo.trim(), t.contenido.trim(), t.activo]);
const vacio = { titulo: '', contenido: '', activo: true };
const aTema = (a: Articulo): Tema => ({ ...a, clave: `a${a.id}`, antes: firma(a) });

function preparar(articulos: Articulo[]): Tema[] {
  const fijos = PREGUNTAS.map((p) => {
    const a = articulos.find((x) => x.activo && x.titulo === p.titulo);
    const base = a ? aTema(a) : { ...vacio, titulo: p.titulo, clave: p.titulo, antes: firma({ ...vacio, titulo: p.titulo }) };
    return { ...base, ...p };
  });
  return [...fijos, ...articulos.filter((a) => !fijos.some((f) => f.clave === `a${a.id}`)).map(aTema)];
}

function Contenido({ inicial }: { inicial: Articulo[] }) {
  const [temas, setTemas] = useState(() => preparar(inicial));
  const [revisar, setRevisar] = useState(false);
  const [quitar, setQuitar] = useState<Tema | null>(null);
  const { enviar, enviando } = useEnvio();
  const avisar = useToast();
  const archivos = useRef<HTMLInputElement>(null);
  const cuenta = useRef(0);
  const cambios = temas.filter((t) => firma(t) !== t.antes);
  const pendiente = cambios.length > 0;

  useAvisoAlSalir(pendiente);

  const poner = (clave: string, parte: Partial<Tema>) => setTemas((l) => l.map((t) => (t.clave === clave ? { ...t, ...parte } : t)));
  const sacar = (clave: string) => setTemas((l) => l.filter((t) => t.clave !== clave));
  const anadir = (parte: Partial<Tema> = {}) => {
    const clave = `n${cuenta.current++}`;
    setTemas((l) => [...l, { ...vacio, antes: firma(vacio), ...parte, clave }]);
  };
  const falta = (t: Tema, campo: 'titulo' | 'contenido', message: string) =>
    revisar && !t.pregunta && firma(t) !== t.antes && !t[campo].trim() ? { type: 'error' as const, message } : undefined;

  async function guardar() {
    if (cambios.some((t) => !t.pregunta && (!t.titulo.trim() || !t.contenido.trim()))) {
      setRevisar(true);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    for (const t of cambios) {
      const antes = firma(t);
      if (t.contenido.trim()) {
        const r = await enviar(actions.articulos.guardar, { id: t.id, titulo: t.titulo, contenido: t.contenido, activo: t.activo });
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

  async function traer(lista: FileList | null) {
    for (const f of lista ?? []) {
      if (!/\.(txt|md)$/i.test(f.name)) avisar({ type: 'error', body: `No se puede leer ${f.name}. Abre el archivo, copia el texto y pégalo aquí.` });
      else if (f.size > 200_000) avisar({ type: 'error', body: `${f.name} es demasiado largo. Divídelo en partes.` });
      else anadir({ titulo: f.name.replace(/\.[^.]+$/, '').slice(0, 160), contenido: await f.text() });
    }
    if (archivos.current) archivos.current.value = '';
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
          {otros.map((t) => (
            <VStack key={t.clave} gap={3} role="group" aria-label={t.titulo || 'Tema nuevo'}>
              <TextInput label="Tema" placeholder="Ej.: Promociones" width="100%" hasAutoFocus={!t.id && !t.titulo} value={t.titulo} onChange={(titulo) => poner(t.clave, { titulo: titulo.slice(0, 160) })} status={falta(t, 'titulo', 'Escribe de qué trata')} />
              <TextArea label="Qué debe saber el agente" width="100%" rows={3} htmlMaxLength={200_000} value={t.contenido} onChange={(contenido) => poner(t.clave, { contenido })} status={falta(t, 'contenido', 'Escribe qué debe saber')} />
              <HStack hAlign="between" vAlign="center" gap={3}>
                {t.id ? <Switch size="sm" label="El agente lo usa" value={t.activo} onChange={(activo) => poner(t.clave, { activo })} /> : <span />}
                <Button label="Quitar tema" variant="ghost" size="sm" onClick={() => (t.id || t.contenido.trim() ? setQuitar(t) : sacar(t.clave))} />
              </HStack>
            </VStack>
          ))}
          <HStack gap={2} wrap="wrap">
            <Button label={otros.length ? 'Añadir otro tema' : 'Añadir un tema'} onClick={() => anadir()} />
            <Button label="Traer texto de un archivo" variant="ghost" onClick={() => archivos.current?.click()} />
          </HStack>
          <input ref={archivos} type="file" accept=".txt,.md,text/plain,text/markdown" multiple hidden aria-label="Traer texto de un archivo" onChange={(e) => traer(e.target.files)} />
        </VStack>
      </VStack>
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
