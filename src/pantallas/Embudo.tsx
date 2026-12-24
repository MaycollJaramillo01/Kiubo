import { useState } from 'react';
import { actions } from 'astro:actions';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Grid } from '@astryxdesign/core/Grid';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { MoreMenu } from '@astryxdesign/core/MoreMenu';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { Selector } from '@astryxdesign/core/Selector';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { contar, dinero, Ficha, SelectorContacto, useEnvio } from '../componentes/Ficha.tsx';
import { Marco, Pantalla } from '../componentes/Marco.tsx';
import { ETAPAS, type Contacto, type Etapa, type Marco as DatosMarco, type Oportunidad } from '../lib/tipos.ts';

type Borrador = Omit<Oportunidad, 'id' | 'contacto'> & { id?: number };
const VACIO: Borrador = { titulo: '', contacto_id: null, valor: 0, etapa: 'nuevo' };

function Contenido({ inicial, contactos, moneda }: { inicial: Oportunidad[]; contactos: Contacto[]; moneda: string }) {
  const [oportunidades, setOportunidades] = useState(inicial);
  const [b, setB] = useState<Borrador | null>(null);
  const [arrastra, setArrastra] = useState<number | null>(null);
  const [encima, setEncima] = useState<Etapa | null>(null);
  const { enviar, estado, enviando } = useEnvio();
  const abiertas = oportunidades.filter((o) => o.etapa !== 'ganado');
  const sumar = (l: Oportunidad[]) => l.reduce((s, o) => s + o.valor, 0);

  async function mover(id: number, etapa: Etapa) {
    const antes = oportunidades.find((o) => o.id === id);
    if (!antes || antes.etapa === etapa) return;
    const poner = (e: Etapa) => setOportunidades((l) => l.map((o) => (o.id === id ? { ...o, etapa: e } : o)));
    poner(etapa);
    const nombre = ETAPAS.find((e) => e.id === etapa)!.nombre;
    if (!(await enviar(actions.oportunidades.mover, { id, etapa }, `«${antes.titulo}» pasó a ${nombre}.`)).bien) poner(antes.etapa);
  }
  async function guardar() {
    const r = await enviar(actions.oportunidades.guardar, b!, 'Oportunidad guardada.');
    if (!r.bien) return;
    setOportunidades((l) => (b!.id ? l.map((o) => (o.id === r.dato.id ? r.dato : o)) : [r.dato, ...l]));
    setB(null);
  }
  async function eliminar() {
    if (!(await enviar(actions.oportunidades.borrar, { id: b!.id! }, 'Oportunidad eliminada.')).bien) return;
    setOportunidades((l) => l.filter((o) => o.id !== b!.id));
    setB(null);
  }
  const nueva = <Button label="Nueva oportunidad" variant="primary" onClick={() => setB(VACIO)} />;

  return (
    <Pantalla
      titulo="Embudo"
      detalle={oportunidades.length ? `${contar(abiertas.length, 'oportunidad abierta', 'oportunidades abiertas')} por ${dinero(sumar(abiertas), moneda)}` : 'De la primera pregunta a la venta.'}
      acciones={oportunidades.length ? nueva : undefined}
    >
      {oportunidades.length ? (
        <Grid columns={{ minWidth: 220, max: 4 }} gap={4}>
          {ETAPAS.map((e) => {
            const suyas = oportunidades.filter((o) => o.etapa === e.id);
            return (
              <section
                key={e.id}
                className="columna"
                aria-label={e.nombre}
                data-encima={encima === e.id}
                onDragOver={(ev) => { if (arrastra) { ev.preventDefault(); setEncima(e.id); } }}
                onDragLeave={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node)) setEncima(null); }}
                onDrop={(ev) => { ev.preventDefault(); setEncima(null); setArrastra(null); if (arrastra) void mover(arrastra, e.id); }}
              >
                <VStack gap={3} padding={3}>
                  <HStack hAlign="between" vAlign="center">
                    <Heading level={2}>{e.nombre} <Text color="secondary" hasTabularNumbers>{suyas.length}</Text></Heading>
                    <Text color="secondary" hasTabularNumbers>{dinero(sumar(suyas), moneda)}</Text>
                  </HStack>
                  {suyas.map((o) => (
                    <div
                      key={o.id}
                      className="oportunidad"
                      draggable
                      data-arrastrando={arrastra === o.id}
                      onDragStart={(ev) => { ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', o.titulo); setArrastra(o.id); }}
                      onDragEnd={() => { setArrastra(null); setEncima(null); }}
                    >
                      <Card padding={3}>
                        <HStack gap={1} hAlign="between" vAlign="start">
                          <VStack gap={1}>
                            <Link as="button" onClick={() => setB(o)}>{o.titulo}</Link>
                            {o.contacto ? <Text type="supporting" color="secondary">{o.contacto}</Text> : null}
                            <Text hasTabularNumbers color={o.valor ? 'primary' : 'secondary'}>{o.valor ? dinero(o.valor, moneda) : 'Sin valor'}</Text>
                          </VStack>
                          <MoreMenu
                            size="sm"
                            alignment="end"
                            label={`Mover «${o.titulo}»`}
                            items={ETAPAS.filter((x) => x.id !== o.etapa).map((x) => ({ label: `Mover a ${x.nombre}`, onClick: () => void mover(o.id, x.id) }))}
                          />
                        </HStack>
                      </Card>
                    </div>
                  ))}
                </VStack>
              </section>
            );
          })}
        </Grid>
      ) : (
        <EmptyState headingLevel={2} title="Aún no hay oportunidades" description="El agente abre una cuando alguien le cuenta qué busca. También puedes añadirlas tú." actions={nueva} />
      )}
      {b ? (
        <Ficha titulo={b.id ? 'Editar oportunidad' : 'Nueva oportunidad'} cerrar={() => setB(null)} enviando={enviando} guardar={guardar} eliminar={b.id ? eliminar : undefined}>
          <TextInput label="Qué quiere el cliente" placeholder="Ej.: Blanqueamiento dental" width="100%" value={b.titulo} onChange={(titulo) => setB({ ...b, titulo })} status={estado('titulo', b.titulo)} />
          <SelectorContacto contactos={contactos} value={b.contacto_id} onChange={(contacto_id) => setB({ ...b, contacto_id })} />
          <NumberInput label={`Valor en ${moneda}`} isIntegerOnly min={0} max={1_000_000_000} width="100%" value={b.valor} onChange={(valor) => setB((v) => v && { ...v, valor })} status={estado('valor', b.valor)} />
          <Selector label="Etapa" width="100%" options={ETAPAS.map((e) => ({ value: e.id, label: e.nombre }))} value={b.etapa} onChange={(etapa) => setB({ ...b, etapa: etapa as Etapa })} />
        </Ficha>
      ) : null}
    </Pantalla>
  );
}

export default function Embudo({ marco, inicial, contactos }: { marco: DatosMarco; inicial: Oportunidad[]; contactos: Contacto[] }) {
  return <Marco marco={marco}><Contenido inicial={inicial} contactos={contactos} moneda={marco.moneda} /></Marco>;
}
