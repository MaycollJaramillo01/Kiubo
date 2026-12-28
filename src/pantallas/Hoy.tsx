import { useState } from 'react';
import { actions } from 'astro:actions';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Grid } from '@astryxdesign/core/Grid';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { List, ListItem } from '@astryxdesign/core/List';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { contar, dinero, useEnvio } from '../componentes/Ficha.tsx';
import { Marco, Pantalla } from '../componentes/Marco.tsx';
import { cuando, dia, fechaLarga, hora } from '../lib/fechas.ts';
import type { Cita, Conversacion, Falla, Marco as DatosMarco } from '../lib/tipos.ts';

interface Props {
  marco: DatosMarco;
  esperan: Conversacion[];
  citas: Cita[];
  etapas: { id: string; nombre: string; cuantas: number; valor: number }[];
  pasos: { titulo: string; detalle: string; ruta?: string; hecho: boolean }[];
  fallas: Falla[]; // la más reciente primero
  recordatorios: { fallas: number; noPaso: boolean }; // los de citas que no salieron
  tope: number | null; // el de respuestas al día, si ya se alcanzó
  pideCopia: boolean;
}

// Lo que necesita que el dueño haga algo ya.
function Urgente({ marco, fallas, recordatorios, tope, pideCopia }: Pick<Props, 'marco' | 'fallas' | 'recordatorios' | 'tope' | 'pideCopia'>) {
  const [vistas, setVistas] = useState(false);
  const { enviar, enviando } = useEnvio();
  const [f] = fallas;
  return (
    <>
      {f && !vistas ? (
        <Banner
          status="error"
          title={fallas.length > 1 ? `El agente no pudo contestar ${fallas.length} veces` : 'El agente no pudo contestar a un cliente'}
          description={`${f.texto} Última vez: ${dia(f.momento) === dia(marco.hoy) ? 'hoy' : cuando(f.momento, marco.hoy)}, ${hora(f.momento)}`}
          endContent={
            <HStack gap={2} wrap="wrap">
              <Button size="sm" label="Ver la conversación" href={`/conversaciones?id=${f.conversacion}`} />
              <Button size="sm" label="Ya lo revisé" isLoading={enviando} onClick={async () => { if ((await enviar(actions.avisos.revisado, {})).bien) setVistas(true); }} />
            </HStack>
          }
        />
      ) : null}
      {recordatorios.fallas || recordatorios.noPaso ? <Banner status="error" title={recordatorios.fallas ? `No ${recordatorios.fallas === 1 ? 'salió 1 recordatorio' : `salieron ${recordatorios.fallas} recordatorios`} de cita` : 'Hoy no salieron los recordatorios de citas'} description="Todavía puedes enviarlos." endContent={<Button size="sm" label="Revisar" href="/recordatorios" />} /> : null}
      {tope ? <Banner status="warning" title={`El agente se detuvo por hoy: llegó a ${tope} respuestas`} description="Las conversaciones nuevas pasan a ti. Mañana vuelve a contestar." endContent={<Button size="sm" label="Cambiar el tope" href="/agente?parte=permiso" />} /> : null}
      {pideCopia ? <Banner status="info" title="Toca guardar una copia de tus datos" description="Hace más de una semana que no descargas una." endContent={<Button size="sm" label="Ir a las copias" href="/seguridad" />} /> : null}
    </>
  );
}

export default function Hoy({ marco, esperan, citas, etapas, pasos, ...urgente }: Props) {
  const { hoy, moneda } = marco;
  const porConfirmar = citas.filter((c) => c.estado === 'pendiente').length;
  const hechos = pasos.filter((p) => p.hecho).length;
  const mayor = Math.max(1, ...etapas.map((e) => e.cuantas));
  const fecha = fechaLarga(hoy);
  const resumen = [
    esperan.length ? `${contar(esperan.length, 'persona espera', 'personas esperan')} tu respuesta` : 'Nadie espera tu respuesta',
    porConfirmar ? `${contar(porConfirmar, 'cita', 'citas')} por confirmar` : '',
  ].filter(Boolean).join(' y ');

  return (
    <Marco marco={marco}>
      <Pantalla
        titulo={fecha[0].toUpperCase() + fecha.slice(1)}
        detalle={resumen}
        ancho={1120}
        acciones={
          esperan.length
            ? <Button label="Responder a quien más espera" variant="primary" href={`/conversaciones?id=${esperan[0].id}`} />
            : <Button label="Probar el agente" variant="primary" href="/agente" />
        }
      >
        <VStack gap={6}>
          <Urgente marco={marco} {...urgente} />
          {hechos < pasos.length ? (
            <Card padding={5}>
              <VStack gap={3}>
                <HStack hAlign="between" vAlign="center">
                  <Heading level={2}>Pon en marcha el agente</Heading>
                  <Text color="secondary" hasTabularNumbers>{hechos} de {pasos.length} listos</Text>
                </HStack>
                <List hasDividers edge="flush">
                  {pasos.map((p) => (
                    <ListItem
                      key={p.titulo}
                      startContent={<StatusDot variant={p.hecho ? 'success' : 'neutral'} label={p.hecho ? 'Listo' : 'Pendiente'} />}
                      label={<Text>{p.titulo}</Text>}
                      description={<Text type="supporting" color="secondary">{p.detalle}</Text>}
                      endContent={p.hecho ? <Text type="supporting" color="secondary">Listo</Text> : p.ruta ? <Button size="sm" label="Completar" href={p.ruta} /> : undefined}
                    />
                  ))}
                </List>
              </VStack>
            </Card>
          ) : null}

          <Grid columns={{ minWidth: 340, max: 2 }} gap={6}>
            <Card padding={5}>
              <VStack gap={3}>
                <Heading level={2}>Esperan tu respuesta</Heading>
                {esperan.length ? (
                  <List hasDividers edge="flush">
                    {esperan.slice(0, 6).map((v) => (
                      <ListItem
                        key={v.id}
                        href={`/conversaciones?id=${v.id}`}
                        label={v.contacto ?? `Visitante ${v.id}`}
                        description={v.motivo || v.ultimo}
                        endContent={<Text type="supporting" color="secondary">{cuando(v.actualizada, hoy)}</Text>}
                      />
                    ))}
                  </List>
                ) : (
                  <Text color="secondary">Cuando el agente te pase una conversación, aparecerá aquí.</Text>
                )}
              </VStack>
            </Card>
            <Card padding={5}>
              <VStack gap={3}>
                <HStack hAlign="between" vAlign="center">
                  <Heading level={2}>Próximas citas</Heading>
                  <Link href="/calendario">Ver calendario</Link>
                </HStack>
                {citas.length ? (
                  <List hasDividers edge="flush">
                    {citas.slice(0, 6).map((c) => (
                      <ListItem
                        key={c.id}
                        href={`/calendario?semana=${dia(c.inicio)}`}
                        label={c.titulo}
                        description={`${dia(c.inicio) === dia(hoy) ? 'Hoy' : cuando(c.inicio, hoy)}, ${hora(c.inicio)}${c.contacto ? ` · ${c.contacto}` : ''}`}
                        endContent={c.estado === 'pendiente' ? <Badge variant="warning" label="Por confirmar" /> : undefined}
                      />
                    ))}
                  </List>
                ) : (
                  <Text color="secondary">No hay citas en los próximos 7 días.</Text>
                )}
              </VStack>
            </Card>
          </Grid>

          <Card padding={5}>
            <VStack gap={4}>
              <HStack hAlign="between" vAlign="center">
                <Heading level={2}>Embudo</Heading>
                <Link href="/embudo">Ver tablero</Link>
              </HStack>
              <Grid columns={{ minWidth: 180, max: 4 }} gap={5}>
                {etapas.map((e) => (
                  <VStack key={e.id} gap={1.5}>
                    <HStack hAlign="between">
                      <Text>{e.nombre}</Text>
                      <Text hasTabularNumbers>{e.cuantas}</Text>
                    </HStack>
                    <div className="barra"><span style={{ width: `${(e.cuantas / mayor) * 100}%` }} /></div>
                    <Text type="supporting" color="secondary" hasTabularNumbers>{dinero(e.valor, moneda)}</Text>
                  </VStack>
                ))}
              </Grid>
            </VStack>
          </Card>
        </VStack>
      </Pantalla>
    </Marco>
  );
}
