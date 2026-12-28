import { useCallback, useEffect, useRef, useState } from 'react';
import { actions } from 'astro:actions';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { ChatComposer, ChatLayout } from '@astryxdesign/core/Chat';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading } from '@astryxdesign/core/Heading';
import { useMediaQuery } from '@astryxdesign/core/hooks';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { HStack, Layout, LayoutContent, LayoutHeader, LayoutPanel, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { List, ListItem } from '@astryxdesign/core/List';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { MoreMenu } from '@astryxdesign/core/MoreMenu';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { ArrowLeftIcon } from '@heroicons/react/24/outline';
import { useEnvio } from '../componentes/Ficha.tsx';
import { Hilo } from '../componentes/Hilo.tsx';
import { Marco } from '../componentes/Marco.tsx';
import { cuando, dia, hora } from '../lib/fechas.ts';
import { NO_ESCRIBIR, PAUSAS } from '../lib/tipos.ts';
import type { Contacto, Conversacion, Marco as DatosMarco, Mensaje, Modo } from '../lib/tipos.ts';

export interface Abierta { conversacion: Conversacion; mensajes: Mensaje[]; contacto?: Contacto }

const nombre = (v: Conversacion) => v.contacto ?? `Visitante ${v.id}`;
const espera = (v: Conversacion) => v.modo === 'persona' && (v.ultimo_autor === 'cliente' || !!v.motivo);
const idDeLaRuta = () => Number(new URLSearchParams(location.search).get('id')) || null;

function Contenido({ inicial, abiertaInicial, hoy, contar }: { inicial: Conversacion[]; abiertaInicial: Abierta | null; hoy: string; contar: (esperan: number) => void }) {
  const [lista, setLista] = useState(inicial);
  const [abierta, setAbierta] = useState(abiertaInicial);
  const [filtro, setFiltro] = useState('todas');
  const [borrador, setBorrador] = useState('');
  const [borrando, setBorrando] = useState(false);
  const elegida = useRef(abiertaInicial?.conversacion.id ?? null);
  const { enviar, enviando } = useEnvio();
  const estrecho = useMediaQuery('(max-width: 900px)');
  const amplio = useMediaQuery('(min-width: 1280px)');

  const refrescar = useCallback(async () => {
    const id = elegida.current;
    const [l, a] = await Promise.all([actions.conversaciones.listar({}), id ? actions.conversaciones.leer({ id }) : null]).catch(() => [null, null]);
    if (l?.data) setLista(l.data);
    if (a?.data && elegida.current === id) setAbierta(a.data);
  }, []);
  const elegir = useCallback((id: number | null) => {
    elegida.current = id;
    setBorrador('');
    if (id) void refrescar();
    else setAbierta(null);
  }, [refrescar]);
  function abrir(id: number | null) {
    if (id === elegida.current) return;
    history.pushState(null, '', id ? `/conversaciones?id=${id}` : '/conversaciones');
    elegir(id);
  }

  // ponytail: consulta cada 4 segundos. Pasar a avisos en vivo (SSE) si hay muchas conversaciones a la vez.
  useEffect(() => {
    const reloj = setInterval(() => !document.hidden && void refrescar(), 4000);
    const volver = () => elegir(idDeLaRuta());
    addEventListener('popstate', volver);
    return () => { clearInterval(reloj); removeEventListener('popstate', volver); };
  }, [refrescar, elegir]);

  const v = abierta?.conversacion;
  async function cambiar(modo: Modo) {
    if (!v || modo === v.modo) return;
    await enviar(actions.conversaciones.modo, { id: v.id, modo });
    await refrescar();
  }
  async function volver(horas: number) {
    if (!v) return;
    await enviar(actions.conversaciones.modo, { id: v.id, modo: 'persona', horas }, horas ? 'El agente volverá solo.' : 'El agente espera a que lo actives.');
    await refrescar();
  }
  async function responder(texto: string) {
    if (!v || enviando || !texto.trim()) return;
    const r = await enviar(actions.conversaciones.responder, { id: v.id, texto });
    if (r.bien) setBorrador('');
    await refrescar();
  }
  async function borrar() {
    setBorrando(false);
    if (!v || !(await enviar(actions.conversaciones.borrar, { id: v.id }, 'Conversación eliminada.')).bien) return;
    history.replaceState(null, '', '/conversaciones');
    elegir(null);
    await refrescar();
  }

  const enEspera = lista.filter(espera).length;
  useEffect(() => contar(enEspera), [contar, enEspera]);
  const visibles = filtro === 'espera' ? lista.filter(espera) : lista;

  const bandeja = (
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider>
          <VStack gap={3}>
            <Heading level={1}>Conversaciones</Heading>
            <SegmentedControl label="Filtrar conversaciones" layout="fill" size="sm" value={filtro} onChange={setFiltro}>
              <SegmentedControlItem value="todas" label="Todas" />
              <SegmentedControlItem value="espera" label={enEspera ? `Te esperan ${enEspera}` : 'Te esperan'} />
            </SegmentedControl>
          </VStack>
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={2}>
          {visibles.length ? (
            <List>
              {visibles.map((c) => (
                <ListItem
                  key={c.id}
                  isSelected={c.id === v?.id}
                  onClick={() => abrir(c.id)}
                  label={nombre(c)}
                  description={`${c.ultimo_autor === 'agente' ? 'Agente: ' : c.ultimo_autor === 'persona' ? 'Tú: ' : ''}${c.ultimo}`}
                  endContent={
                    <VStack gap={0.5} hAlign="end">
                      <Text type="supporting" color="secondary">{c.canal === 'prueba' ? 'Prueba, ' : ''}{cuando(c.actualizada, hoy)}</Text>
                      {espera(c) ? <Badge variant="warning" label="Te espera" /> : null}
                    </VStack>
                  }
                />
              ))}
            </List>
          ) : lista.length ? (
            <EmptyState isCompact headingLevel={2} title="Nadie te espera" description="El agente está respondiendo a todos." />
          ) : (
            <EmptyState isCompact headingLevel={2} title="Aún no hay conversaciones" description="Escríbele al agente como lo haría un cliente y aparecerá aquí." actions={<Button label="Probar el agente" variant="primary" href="/agente" />} />
          )}
        </LayoutContent>
      }
    />
  );

  const hilo = v ? (
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider>
          <HStack hAlign="between" vAlign="center" gap={2} wrap="wrap">
            <HStack gap={1} vAlign="center">
              {estrecho ? <IconButton label="Volver a la lista" variant="ghost" icon={<Icon icon={ArrowLeftIcon} />} onClick={() => abrir(null)} /> : null}
              <Heading level={estrecho ? 1 : 2}>{nombre(v)}</Heading>
            </HStack>
            <HStack gap={2} vAlign="center">
              <SegmentedControl label="Quién responde" value={v.modo} onChange={(m) => void cambiar(m as Modo)}>
                <SegmentedControlItem value="agente" label="Responde el agente" />
                <SegmentedControlItem value="persona" label="Respondo yo" />
              </SegmentedControl>
              <MoreMenu alignment="end" label="Más acciones" items={[{ label: 'Eliminar conversación', onClick: () => setBorrando(true) }]} />
            </HStack>
          </HStack>
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={0} isScrollable={false}>
          <ChatLayout
            style={{ height: '100%' }}
            key={v.id}
            composer={
              <VStack gap={2}>
                {abierta.contacto?.etiquetas.includes(NO_ESCRIBIR) ? <Banner status="error" title="Pidió que no le escriban más" description="Escríbele solo si vuelve a buscarte. Si cambió de idea, quita la etiqueta «no escribir» en su contacto." /> : null}
                {v.motivo ? <Banner status="warning" title="El agente te pasó esta conversación" description={v.motivo} /> : null}
                {v.modo === 'persona' ? (
                  <HStack gap={2} vAlign="center">
                    <Text type="supporting" color="secondary">El agente vuelve</Text>
                    <Selector
                      label="Cuándo vuelve el agente"
                      isLabelHidden
                      size="sm"
                      options={[
                        ...(v.vuelve ? [{ value: 'puesta', label: !(v.vuelve > hoy) ? 'Con el próximo mensaje' : dia(v.vuelve) === dia(hoy) ? `Hoy, ${hora(v.vuelve)}` : `${cuando(v.vuelve, hoy)}, ${hora(v.vuelve)}` }] : []),
                        ...PAUSAS.map(([h, label]) => ({ value: String(h), label })),
                      ]}
                      value={v.vuelve ? 'puesta' : '0'}
                      onChange={(x) => x && x !== 'puesta' && void volver(Number(x))}
                    />
                  </HStack>
                ) : null}
                <ChatComposer
                  elevation="none"
                  value={borrador}
                  onChange={setBorrador}
                  onSubmit={(t) => void responder(t)}
                  placeholder={v.modo === 'agente' ? 'Si escribes, el agente se pone en pausa' : `Responder a ${nombre(v)}`}
                />
              </VStack>
            }
          >
            <Hilo mensajes={abierta.mensajes} yo="equipo" cliente={nombre(v)} hoy={hoy} />
          </ChatLayout>
        </LayoutContent>
      }
    />
  ) : (
    <EmptyState headingLevel={2} title={lista.length ? 'Elige una conversación' : 'Aquí verás cada mensaje'} description="Puedes leer lo que responde el agente y tomar la conversación cuando quieras." />
  );

  const c = abierta?.contacto;
  const detalles = v ? (
    <LayoutPanel width={280} hasDivider padding={5} label="Datos del contacto">
      {c ? (
        <VStack gap={4}>
          <HStack hAlign="between" vAlign="center">
            <Heading level={2}>Contacto</Heading>
            <Link href={`/contactos?id=${c.id}`}>Editar</Link>
          </HStack>
          <MetadataList label={{ position: 'top' }}>
            <MetadataListItem label="Nombre">{c.nombre}</MetadataListItem>
            <MetadataListItem label="Teléfono">{c.telefono || 'Sin teléfono'}</MetadataListItem>
            <MetadataListItem label="Correo">{c.correo || 'Sin correo'}</MetadataListItem>
            {c.notas ? <MetadataListItem label="Notas">{c.notas}</MetadataListItem> : null}
          </MetadataList>
          {c.etiquetas.length ? <HStack gap={1} wrap="wrap">{c.etiquetas.map((e) => <Token key={e} size="sm" label={e} />)}</HStack> : null}
        </VStack>
      ) : (
        <VStack gap={2}>
          <Heading level={2}>Contacto</Heading>
          <Text color="secondary">Todavía no ha dicho quién es. El agente lo guardará cuando dé su nombre.</Text>
        </VStack>
      )}
    </LayoutPanel>
  ) : undefined;

  return (
    <>
      {estrecho ? (v ? hilo : bandeja) : (
        <Layout
          height="fill"
          start={<LayoutPanel width={320} hasDivider padding={0} isScrollable={false} label="Lista de conversaciones">{bandeja}</LayoutPanel>}
          content={<LayoutContent padding={0} isScrollable={false}>{hilo}</LayoutContent>}
          end={amplio ? detalles : undefined}
        />
      )}
      <AlertDialog isOpen={borrando} onOpenChange={setBorrando} title="¿Eliminar esta conversación?" description="Se borran todos sus mensajes. El contacto se conserva. No se puede deshacer." actionLabel="Eliminar" cancelLabel="Cancelar" onAction={() => void borrar()} />
    </>
  );
}

export default function Conversaciones({ marco, ...datos }: { marco: DatosMarco; inicial: Conversacion[]; abiertaInicial: Abierta | null }) {
  const [esperan, setEsperan] = useState(marco.esperan);
  return <Marco marco={{ ...marco, esperan }}><Contenido {...datos} hoy={marco.hoy} contar={setEsperan} /></Marco>;
}
