import { useState } from 'react';
import { actions } from 'astro:actions';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Grid } from '@astryxdesign/core/Grid';
import { Heading } from '@astryxdesign/core/Heading';
import { useMediaQuery } from '@astryxdesign/core/hooks';
import { HStack, LayoutPanel, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { RadioList, RadioListItem } from '@astryxdesign/core/RadioList';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Switch } from '@astryxdesign/core/Switch';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useToast } from '@astryxdesign/core/Toast';
import { ChatPrueba } from '../componentes/Charla.tsx';
import { useAvisoAlSalir, useEnvio } from '../componentes/Ficha.tsx';
import { Filas } from '../componentes/Filas.tsx';
import { Marco, Pantalla } from '../componentes/Marco.tsx';
import { EJEMPLOS } from '../lib/ejemplos.ts';
import { hora } from '../lib/fechas.ts';
import { avisoDeDatos, faltaEnElAviso } from '../lib/permiso.ts';
import { ATIENDE, ESPERAS, LARGOS, MODELOS, MOMENTOS, OBJETIVOS, PAUSAS, PIDE, TONOS, TRATOS, type Agente, type Conexion, type Franja, type Marco as DatosMarco, type Proveedor } from '../lib/tipos.ts';

const PARTES = [
  { value: 'identidad', label: 'Quién es' },
  { value: 'conversacion', label: 'Conversación' },
  { value: 'datos', label: 'Datos que pide' },
  { value: 'situaciones', label: 'Situaciones' },
  { value: 'equipo', label: 'Citas y equipo' },
  { value: 'permiso', label: 'Permiso y límites' },
  { value: 'conexion', label: 'Conexión' },
] as const;
type Parte = (typeof PARTES)[number]['value'];
// En qué parte está cada campo, para llevar al que tiene un error. El resto está en «Quién es».
const PARTE_DE: Partial<Record<keyof Agente, Parte>> = {
  saludo: 'conversacion', pasos: 'conversacion', ejemplos: 'conversacion', preguntas: 'datos',
  situaciones: 'situaciones', comportamiento: 'situaciones', limites: 'situaciones',
  horario: 'equipo', mensaje_fuera: 'equipo', cuando_pasa: 'equipo', mensaje_pasa: 'equipo',
  responsable: 'permiso', direccion: 'permiso', correo_datos: 'permiso', telefono_datos: 'permiso', tope_persona: 'permiso', tope_dia: 'permiso',
};

const DIAS = [[1, 'Lunes'], [2, 'Martes'], [3, 'Miércoles'], [4, 'Jueves'], [5, 'Viernes'], [6, 'Sábado'], [0, 'Domingo']] as const;
const HORAS = Array.from({ length: 48 }, (_, n) => `${String(Math.floor(n / 2)).padStart(2, '0')}:${n % 2 ? '30' : '00'}`);
const opcionesHora = (desde = '') => HORAS.filter((h) => h > desde).map((h) => ({ value: h, label: hora(`2026-01-01T${h}`) }));
const DURACIONES = [15, 20, 30, 45, 60, 90, 120, 180];
const ANTICIPACION = [[0, 'Sin anticipación'], [1, '1 hora antes'], [2, '2 horas antes'], [4, '4 horas antes'], [12, '12 horas antes'], [24, '1 día antes'], [48, '2 días antes'], [168, '1 semana antes']] as const;
const opciones = (lista: readonly { value: string; label: string; detalle?: string }[]) => lista.map((x) => ({ value: x.value, label: x.label, description: x.detalle }));

// Quita los espacios sobrantes y las filas que se dejaron en blanco.
const limpiar = (a: Agente): Agente => ({
  ...a,
  pasos: a.pasos.map((p) => p.trim()).filter(Boolean),
  preguntas: a.preguntas.map((p) => ({ ...p, texto: p.texto.trim() })).filter((p) => p.texto),
  situaciones: a.situaciones.map((s) => ({ cuando: s.cuando.trim(), haz: s.haz.trim() })).filter((s) => s.cuando || s.haz),
  ejemplos: a.ejemplos.map((e) => ({ cliente: e.cliente.trim(), agente: e.agente.trim() })).filter((e) => e.cliente || e.agente),
});

interface Props { marco: DatosMarco; inicial: Agente; conexion: Conexion; parte: string | null; sabe: boolean }

function Contenido({ marco, inicial, conexion, parte: pedida, sabe }: Props) {
  const [a, setA] = useState(inicial);
  const [guardado, setGuardado] = useState(inicial);
  const [parte, setParte] = useState<Parte>(PARTES.find((p) => p.value === pedida)?.value ?? 'identidad');
  const [vista, setVista] = useState('ajustes');
  const [revisar, setRevisar] = useState(false);
  const [porUsar, setPorUsar] = useState<string | null>(null);
  const estrecho = useMediaQuery('(max-width: 1100px)');
  const { enviar, estado, enviando } = useEnvio();
  const avisar = useToast();
  const cambio = JSON.stringify(limpiar(a)) !== JSON.stringify(guardado);
  useAvisoAlSalir(cambio);
  const poner = <C extends keyof Agente>(campo: C) => (valor: Agente[C]) => setA((v) => ({ ...v, [campo]: valor }));

  function abrir(p: Parte) {
    setParte(p);
    history.replaceState(null, '', p === 'identidad' ? '/agente' : `/agente?parte=${p}`);
  }
  function mostrarError(p: Parte) {
    setVista('ajustes');
    abrir(p);
    setTimeout(() => document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(), 50);
  }
  async function guardar() {
    const limpio = limpiar(a);
    const incompleta = limpio.situaciones.some((s) => !s.cuando || !s.haz) ? 'situaciones' : limpio.ejemplos.some((e) => !e.cliente || !e.agente) ? 'conversacion' : null;
    setRevisar(!!incompleta);
    if (incompleta) return mostrarError(incompleta);
    const r = await enviar(actions.agente.guardar, limpio, 'Guardado. El agente ya responde así.');
    if (r.bien) {
      setA((v) => (v === a ? limpio : v));
      setGuardado(limpio);
    } else if (r.campos.length) mostrarError(PARTE_DE[r.campos[0] as keyof Agente] ?? 'identidad');
  }
  function usarEjemplo(value: string) {
    setA((v) => ({ ...v, ...EJEMPLOS.find((e) => e.value === value)!.datos }));
    setPorUsar(null);
    avisar({ body: 'Guion, preguntas y situaciones rellenados. Revísalos y pulsa Guardar.', uniqueID: 'ejemplo' });
  }
  const falta = (otro: string, este: string, message: string) => (revisar && otro.trim() && !este.trim() ? { type: 'error' as const, message } : undefined);

  const partes: Record<Parte, () => React.ReactNode> = {
    identidad: () => (
      <>
        {sabe ? null : <Banner status="warning" title="Tu agente todavía no conoce tu negocio" description="Sin precios, horarios ni productos escritos, solo puede contestar que no tiene el dato." endContent={<Button size="sm" label="Escribirlos" href="/conocimiento" />} />}
        <Selector
          label="Empieza con un ejemplo"
          description="Elige tu tipo de negocio y se rellenan el objetivo, el guion, las preguntas y las situaciones. Después lo cambias a tu gusto."
          placeholder="Elige tu tipo de negocio"
          width="100%"
          options={EJEMPLOS.map(({ value, label }) => ({ value, label }))}
          hasClear
          value={null}
          onChange={(v) => v && (a.pasos.length || a.preguntas.length || a.situaciones.length ? setPorUsar(v) : usarEjemplo(v))}
        />
        <Switch label="Agente activo" description="Apagado, las conversaciones nuevas te llegan directamente a ti." labelPosition="start" labelSpacing="spread" width="100%" value={a.activo} onChange={poner('activo')} />
        <TextInput label="Nombre del agente" width="100%" value={a.nombre} onChange={poner('nombre')} status={estado('nombre', a.nombre)} />
        <TextArea label="Qué hace tu negocio" description="Nombre, qué vende, a quién y dónde." placeholder="Ej.: Clínica dental en San Pedro Sula. Atendemos a niños y adultos." width="100%" rows={3} value={a.negocio} onChange={poner('negocio')} status={estado('negocio', a.negocio)} />
        <RadioList label="Qué quieres que consiga" value={a.objetivo} onChange={(v: string) => poner('objetivo')(v as Agente['objetivo'])}>
          {OBJETIVOS.map((o) => <RadioListItem key={o.value} value={o.value} label={o.label} description={o.detalle} />)}
        </RadioList>
        <Grid columns={{ minWidth: 180, max: 3 }} gap={4}>
          <Selector label="Tono" width="100%" options={opciones(TONOS)} value={a.tono} onChange={(v) => v && poner('tono')(v as Agente['tono'])} />
          <Selector label="Cómo trata al cliente" width="100%" options={opciones(TRATOS)} value={a.trato} onChange={(v) => v && poner('trato')(v as Agente['trato'])} />
          <Selector label="Respuestas" width="100%" options={opciones(LARGOS)} value={a.largo} onChange={(v) => v && poner('largo')(v as Agente['largo'])} />
        </Grid>
        <Switch label="Usar emojis" description="Uno de vez en cuando." labelPosition="start" labelSpacing="spread" width="100%" value={a.emojis} onChange={poner('emojis')} />
      </>
    ),
    conversacion: () => (
      <VStack gap={8}>
        <VStack gap={5}>
          <TextArea label="Saludo" description="El primer mensaje de cada conversación." width="100%" rows={2} value={a.saludo} onChange={poner('saludo')} status={estado('saludo', a.saludo)} />
          <Selector label="Cuánto espera antes de contestar" description="Mucha gente escribe en varios mensajes cortos. Así los lee todos y contesta una sola vez." width="100%" options={ESPERAS.map(([s, label]) => ({ value: String(s), label }))} value={String(a.espera)} onChange={(v) => v && poner('espera')(Number(v))} />
        </VStack>
        <Filas titulo="Pasos de la conversación" detalle="Qué hace primero, qué hace después. Si el cliente pregunta otra cosa, le responde y retoma." nombre="Paso" anadir="Añadir un paso" vacia="" tope={12} ordenable filas={a.pasos} onChange={poner('pasos')}>
          {(p, cambiar, n) => <TextArea label={`Paso ${n + 1}`} placeholder="Ej.: Pregunta qué busca y para qué ocasión." width="100%" rows={1} value={p} onChange={(v) => cambiar(v.slice(0, 500))} />}
        </Filas>
        <Filas titulo="Respuestas de ejemplo" detalle="Escribe cómo contestarías tú. El agente copia tu forma de hablar." nombre="Ejemplo" anadir="Añadir un ejemplo" vacia={{ cliente: '', agente: '' }} tope={10} filas={a.ejemplos} onChange={poner('ejemplos')}>
          {(e, cambiar) => (
            <>
              <TextInput label="El cliente escribe" placeholder="Ej.: ¿Hacen envíos?" width="100%" value={e.cliente} onChange={(v) => cambiar({ ...e, cliente: v.slice(0, 500) })} status={falta(e.agente, e.cliente, 'Escribe qué dice el cliente')} />
              <TextArea label="Tú contestarías" placeholder="Ej.: ¡Claro! Cuéntame a qué ciudad y te digo cuánto tarda." width="100%" rows={1} value={e.agente} onChange={(v) => cambiar({ ...e, agente: v.slice(0, 1000) })} status={falta(e.cliente, e.agente, 'Escribe la respuesta')} />
            </>
          )}
        </Filas>
      </VStack>
    ),
    datos: () => (
      <VStack gap={8}>
        <VStack gap={4}>
          <Switch label="Guardar contactos" description="Pide el nombre y guarda a la persona en Contactos. Si cuenta qué busca, abre una oportunidad en el embudo." labelPosition="start" labelSpacing="spread" width="100%" value={a.guarda_contactos} onChange={poner('guarda_contactos')} />
          {a.guarda_contactos ? (
            <>
              <Grid columns={{ minWidth: 220, max: 2 }} gap={4}>
                <Selector label="Teléfono" width="100%" options={opciones(PIDE)} value={a.pide_telefono} onChange={(v) => v && poner('pide_telefono')(v as Agente['pide_telefono'])} />
                <Selector label="Correo" width="100%" options={opciones(PIDE)} value={a.pide_correo} onChange={(v) => v && poner('pide_correo')(v as Agente['pide_correo'])} />
              </Grid>
              <Selector label="Cuándo pide los datos" width="100%" options={opciones(MOMENTOS)} value={a.momento} onChange={(v) => v && poner('momento')(v as Agente['momento'])} />
            </>
          ) : null}
        </VStack>
        {a.guarda_contactos ? (
          <Filas titulo="Tus preguntas" detalle="Lo que necesitas saber de cada cliente. Las respuestas quedan en las notas del contacto." nombre="Pregunta" anadir="Añadir una pregunta" vacia={{ texto: '', necesaria: false }} tope={10} ordenable filas={a.preguntas} onChange={poner('preguntas')}>
            {(p, cambiar, n) => (
              <>
                <TextInput label={`Pregunta ${n + 1}`} placeholder="Ej.: ¿Qué talla necesitas?" width="100%" value={p.texto} onChange={(v) => cambiar({ ...p, texto: v.slice(0, 200) })} />
                <Switch size="sm" label={a.agenda_citas ? 'Necesaria para reservar una cita' : 'Necesaria'} value={p.necesaria} onChange={(necesaria) => cambiar({ ...p, necesaria })} />
              </>
            )}
          </Filas>
        ) : null}
      </VStack>
    ),
    situaciones: () => (
      <VStack gap={8}>
        <Filas titulo="Qué hace en cada situación" detalle="Los casos que se repiten y cómo quieres que los resuelva." nombre="Situación" anadir="Añadir una situación" vacia={{ cuando: '', haz: '' }} tope={25} filas={a.situaciones} onChange={poner('situaciones')}>
          {(s, cambiar) => (
            <>
              <TextInput label="Si el cliente…" placeholder="Ej.: pide un descuento" width="100%" value={s.cuando} onChange={(v) => cambiar({ ...s, cuando: v.slice(0, 300) })} status={falta(s.haz, s.cuando, 'Escribe la situación')} />
              <TextArea label="El agente…" placeholder="Ej.: Le explica que no hay descuentos y le cuenta las promociones." width="100%" rows={1} value={s.haz} onChange={(v) => cambiar({ ...s, haz: v.slice(0, 1000) })} status={falta(s.cuando, s.haz, 'Escribe qué debe hacer')} />
            </>
          )}
        </Filas>
        <VStack gap={4}>
          <Heading level={2}>Reglas para todo</Heading>
          <TextArea label="Lo que siempre hace" description="Una regla por línea." width="100%" rows={4} value={a.comportamiento} onChange={poner('comportamiento')} status={estado('comportamiento', a.comportamiento)} />
          <TextArea label="Lo que nunca hace" description="Una regla por línea." width="100%" rows={4} value={a.limites} onChange={poner('limites')} status={estado('limites', a.limites)} />
        </VStack>
      </VStack>
    ),
    equipo: () => (
      <VStack gap={8}>
        <VStack gap={4}>
          <VStack gap={0.5}>
            <Heading level={2}>Horario de tu equipo</Heading>
            <Text color="secondary">Limita las citas y le dice al cliente cuándo le responderá una persona.</Text>
          </VStack>
          <VStack gap={2}>
            {DIAS.map(([n, nombre]) => {
              const f = a.horario[n];
              const cambiar = (nuevo: Franja | null) => poner('horario')(a.horario.map((x, i) => (i === n ? nuevo : x)));
              return (
                <div key={n} className="jornada">
                  <Switch label={nombre} value={!!f} onChange={(si) => cambiar(si ? { desde: '08:00', hasta: n === 6 ? '12:00' : '17:00' } : null)} />
                  {f ? (
                    <HStack gap={2} vAlign="center">
                      <Selector label={`${nombre}, desde`} isLabelHidden width={148} options={opcionesHora().slice(0, -1)} value={f.desde} onChange={(v) => v && cambiar({ desde: v, hasta: f.hasta > v ? f.hasta : HORAS[HORAS.indexOf(v) + 1] })} />
                      <Text color="secondary">a</Text>
                      <Selector label={`${nombre}, hasta`} isLabelHidden width={148} options={opcionesHora(f.desde)} value={f.hasta} onChange={(v) => v && cambiar({ ...f, hasta: v })} />
                    </HStack>
                  ) : <Text color="secondary">Cerrado</Text>}
                </div>
              );
            })}
          </VStack>
        </VStack>
        <VStack gap={4}>
          <Heading level={2}>Cuándo contesta el agente</Heading>
          <RadioList label="Cuándo contesta el agente" isLabelHidden value={a.atiende} onChange={(v: string) => poner('atiende')(v as Agente['atiende'])}>
            {ATIENDE.map((x) => <RadioListItem key={x.value} value={x.value} label={x.label} description={x.detalle} />)}
          </RadioList>
          {a.atiende === 'siempre' ? null : (
            <TextArea label="Qué dice cuando no le toca contestar" description="La conversación queda esperando por ti. Si está cerrado, añade tu horario." width="100%" rows={2} value={a.mensaje_fuera} onChange={poner('mensaje_fuera')} status={estado('mensaje_fuera', a.mensaje_fuera)} />
          )}
        </VStack>
        <VStack gap={4}>
          <Heading level={2}>Citas</Heading>
          <Switch label="Reservar citas" description="Ofrece las horas libres de tu calendario. Quedan por confirmar hasta que las revises." labelPosition="start" labelSpacing="spread" width="100%" value={a.agenda_citas} onChange={poner('agenda_citas')} />
          {a.agenda_citas ? (
            <>
            <Switch label="Dejar que el cliente cambie o cancele su cita" description="Solo la que reservó en esa misma conversación. Si la cambia, vuelve a quedar por confirmar." labelPosition="start" labelSpacing="spread" width="100%" value={a.cambia_citas} onChange={poner('cambia_citas')} />
            <Grid columns={{ minWidth: 220, max: 2 }} gap={4}>
              <Selector label="Cuánto dura cada cita" width="100%" options={DURACIONES.map((m) => ({ value: String(m), label: m < 60 ? `${m} minutos` : m === 60 ? '1 hora' : m === 90 ? 'Hora y media' : `${m / 60} horas` }))} value={String(a.minutos)} onChange={(v) => v && poner('minutos')(Number(v))} />
              <Selector label="Cuánto antes hay que reservar" width="100%" options={ANTICIPACION.map(([h, label]) => ({ value: String(h), label }))} value={String(a.anticipacion)} onChange={(v) => v && poner('anticipacion')(Number(v))} />
            </Grid>
            </>
          ) : null}
        </VStack>
        <VStack gap={4}>
          <Heading level={2}>Cuándo te pasa la conversación</Heading>
          <Switch label="Pasarte la conversación" description="El agente se queda en pausa y tú sigues desde Conversaciones." labelPosition="start" labelSpacing="spread" width="100%" value={a.pasa_a_persona} onChange={poner('pasa_a_persona')} />
          {a.pasa_a_persona ? (
            <>
              <TextArea label="Te la pasa cuando el cliente…" description="Un caso por línea." width="100%" rows={4} value={a.cuando_pasa} onChange={poner('cuando_pasa')} status={estado('cuando_pasa', a.cuando_pasa)} />
              <TextArea label="Qué le dice al despedirse" width="100%" rows={2} value={a.mensaje_pasa} onChange={poner('mensaje_pasa')} status={estado('mensaje_pasa', a.mensaje_pasa)} />
            </>
          ) : null}
          <Selector label="Cuándo vuelve a contestar el agente" description="Después de que tú respondas o de que te pase la conversación. En cada conversación puedes elegir otra cosa." width="100%" options={PAUSAS.map(([h, label]) => ({ value: String(h), label }))} value={String(a.pausa)} onChange={(v) => v && poner('pausa')(Number(v))} />
        </VStack>
      </VStack>
    ),
    permiso: () => (
      <VStack gap={8}>
        <VStack gap={4}>
          <VStack gap={0.5}>
            <Heading level={2}>Permiso para guardar datos</Heading>
            <Text color="secondary">En Colombia hay que avisar y tener permiso antes de guardar los datos de una persona.</Text>
          </VStack>
          <Switch label="Pedir permiso al empezar el chat" description="La persona lee el aviso y lo acepta antes de escribir. Queda guardado lo que aceptó y cuándo." labelPosition="start" labelSpacing="spread" width="100%" value={a.pide_permiso} onChange={poner('pide_permiso')} />
          {a.pide_permiso ? (
            <>
              {faltaEnElAviso(a).length ? <Banner status="warning" title="Al aviso le faltan datos" description={`Escribe ${new Intl.ListFormat('es').format(faltaEnElAviso(a))}. Es lo que pide la ley.`} /> : null}
              <Grid columns={{ minWidth: 220, max: 2 }} gap={4}>
                <TextInput label="Quién responde por los datos" description="Tu nombre completo o el de tu empresa." width="100%" value={a.responsable} onChange={poner('responsable')} status={estado('responsable', a.responsable)} />
                <TextInput label="Dirección" description="Con la ciudad." width="100%" value={a.direccion} onChange={poner('direccion')} status={estado('direccion', a.direccion)} />
                <TextInput label="Correo" description="Para pedidos sobre sus datos." type="email" width="100%" value={a.correo_datos} onChange={poner('correo_datos')} status={estado('correo_datos', a.correo_datos)} />
                <TextInput label="Teléfono" description="Para lo mismo." type="tel" width="100%" value={a.telefono_datos} onChange={poner('telefono_datos')} status={estado('telefono_datos', a.telefono_datos)} />
              </Grid>
              <Card padding={4}>
                <VStack gap={2}>
                  <Text weight="semibold">Así lo lee el cliente</Text>
                  <Text>{avisoDeDatos(a)}</Text>
                  <Link href="/privacidad" target="_blank">Ver la política completa</Link>
                </VStack>
              </Card>
              <Text type="supporting" color="secondary">Es un texto base. Pide a un abogado que lo revise antes de atender a clientes reales.</Text>
            </>
          ) : null}
        </VStack>
        <VStack gap={4}>
          <VStack gap={0.5}>
            <Heading level={2}>Límites de uso</Heading>
            <Text color="secondary">Evitan que alguien te haga gastar de más. Al llegar, el agente se detiene y la conversación pasa a ti.</Text>
          </VStack>
          <Grid columns={{ minWidth: 220, max: 2 }} gap={4}>
            <NumberInput label="Respuestas por persona al día" isIntegerOnly min={1} max={1000} width="100%" value={a.tope_persona} onChange={poner('tope_persona')} status={estado('tope_persona', a.tope_persona)} />
            <NumberInput label="Respuestas en total al día" isIntegerOnly min={1} max={100000} width="100%" value={a.tope_dia} onChange={poner('tope_dia')} status={estado('tope_dia', a.tope_dia)} />
          </Grid>
          <Text type="supporting" color="secondary">Con un modelo de pago, {a.tope_dia.toLocaleString('es-CO')} respuestas cuestan cerca de {(a.tope_dia / 500).toLocaleString('es-CO', { maximumFractionDigits: 1, minimumFractionDigits: a.tope_dia % 500 ? 1 : 0 })} dólares. Pon también un tope de gasto en la página del proveedor.</Text>
        </VStack>
      </VStack>
    ),
    conexion: () => <ConexionModelo inicial={conexion} />,
  };

  const aviso = guardado.pide_permiso ? avisoDeDatos(guardado) : '';
  const chat = <ChatPrueba key={guardado.saludo + aviso} saludo={guardado.activo ? guardado.saludo : ''} aviso={aviso} hoy={marco.hoy} />;
  const probando = estrecho && vista === 'probar';

  return (
    <Pantalla
      titulo="Creación del agente"
      detalle={cambio ? 'Hay cambios sin guardar. El chat de prueba usa la última versión guardada.' : 'Cómo es, cómo conversa y qué puede hacer.'}
      relleno={probando ? 0 : 4}
      acciones={
        <>
          {estrecho ? (
            <SegmentedControl label="Vista" value={vista} onChange={setVista}>
              <SegmentedControlItem value="ajustes" label="Ajustes" />
              <SegmentedControlItem value="probar" label="Probar" />
            </SegmentedControl>
          ) : null}
          <Button label="Guardar" variant="primary" isLoading={enviando} isDisabled={!cambio} tooltip={cambio ? undefined : 'No hay cambios que guardar'} onClick={guardar} />
        </>
      }
      fin={estrecho ? undefined : <LayoutPanel width={400} hasDivider padding={0} isScrollable={false} label="Chat de prueba">{chat}</LayoutPanel>}
    >
      {probando ? chat : (
        <VStack gap={6} style={{ maxWidth: 680 }}>
          <TabList role="tablist" aria-label="Partes del agente" value={parte} onChange={(v) => abrir(v as Parte)} hasDivider>
            {PARTES.map((p) => <Tab key={p.value} value={p.value} label={p.label} panelId="parte" />)}
          </TabList>
          <VStack gap={5} id="parte" role="tabpanel" aria-label={PARTES.find((p) => p.value === parte)!.label}>{partes[parte]()}</VStack>
        </VStack>
      )}
      {porUsar ? (
        <AlertDialog
          isOpen
          onOpenChange={(abierto) => !abierto && setPorUsar(null)}
          title={`¿Usar el ejemplo «${EJEMPLOS.find((e) => e.value === porUsar)!.label}»?`}
          description="Reemplaza el objetivo, los pasos, las preguntas y las situaciones que tienes ahora. El resto se queda igual."
          actionLabel="Usar ejemplo"
          actionVariant="primary"
          cancelLabel="Cancelar"
          onAction={() => usarEjemplo(porUsar)}
        />
      ) : null}
    </Pantalla>
  );
}

function ConexionModelo({ inicial }: { inicial: Conexion }) {
  const [c, setC] = useState(inicial);
  const [visto, setVisto] = useState<Proveedor>(inicial.enUso);
  const [clave, setClave] = useState('');
  const [editar, setEditar] = useState(false);
  const { enviar, estado, enviando } = useEnvio();
  const m = MODELOS.find((x) => x.value === visto)!;
  const suya = c.claves[visto];
  const usado = c.enUso === visto;
  return (
    <VStack gap={5}>
      <VStack gap={0.5}>
        <Heading level={2}>Modelo de IA</Heading>
        <Text color="secondary">Es lo que redacta las respuestas. Sin su clave, el agente no puede contestar.</Text>
      </VStack>
      <RadioList label="Cuál quieres usar" value={visto} onChange={(v: string) => { setVisto(v as Proveedor); setClave(''); setEditar(false); }}>
        {MODELOS.map((x) => <RadioListItem key={x.value} value={x.value} label={x.label} description={x.detalle} />)}
      </RadioList>
      <HStack gap={2} vAlign="center">
        <StatusDot variant={suya.origen ? 'success' : 'warning'} label={suya.origen ? 'Con clave' : 'Falta la clave'} />
        <Text>{!suya.origen ? 'Falta la clave.' : `${usado ? 'Es el que contesta ahora.' : 'No está en uso.'} Tu clave termina en ${suya.fin}.`}{suya.origen === 'archivo' ? ' Está en la configuración privada del servidor, no en la base de datos. Para cambiarla, hazlo ahí.' : ''}</Text>
      </HStack>
      {editar || !suya.origen ? (
        <form noValidate onSubmit={async (e) => {
          e.preventDefault();
          if (enviando) return;
          const r = await enviar(actions.conexion.guardar, { proveedor: visto, clave }, 'Clave comprobada. El agente ya contesta con este modelo.');
          if (r.bien) { setC(r.dato); setClave(''); setEditar(false); }
        }}>
          <VStack gap={4}>
            <ol className="pasos">
              <li><Text>Entra en <Link href={m.web} isExternalLink>{m.sitio}</Link> y crea una cuenta.</Text></li>
              {m.pago ? <li><Text>Ponle saldo y un tope de gasto al mes en la parte de pagos («Billing»).</Text></li> : null}
              <li><Text>Crea una clave («API key») y cópiala completa.</Text></li>
              <li><Text>Pégala aquí. Se comprueba antes de guardarla.</Text></li>
            </ol>
            <TextInput type="password" autoComplete="off" label={`Clave de ${m.de}`} description="Se guarda en tu servidor y no se vuelve a mostrar completa." placeholder={m.pista} width="100%" value={clave} onChange={setClave} status={estado('clave', clave)} />
            <HStack gap={2}>
              <Button label="Comprobar y usar" variant="primary" type="submit" isLoading={enviando} />
              {suya.origen ? <Button label="Cancelar" onClick={() => { setEditar(false); setClave(''); }} /> : null}
            </HStack>
          </VStack>
        </form>
      ) : (
        <HStack gap={2}>
          {usado ? null : <Button label="Usar este modelo" variant="primary" isLoading={enviando} onClick={async () => { const r = await enviar(actions.conexion.elegir, { proveedor: visto }, `Ahora contesta ${m.label}.`); if (r.bien) setC(r.dato); }} />}
          {suya.origen === 'archivo' ? null : <Button label="Cambiar la clave" onClick={() => setEditar(true)} />}
        </HStack>
      )}
    </VStack>
  );
}

export default function Creacion(p: Props) {
  return <Marco marco={p.marco}><Contenido {...p} /></Marco>;
}
