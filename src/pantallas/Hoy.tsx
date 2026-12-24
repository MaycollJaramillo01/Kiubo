import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Grid } from '@astryxdesign/core/Grid';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { List, ListItem } from '@astryxdesign/core/List';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { contar, dinero } from '../componentes/Ficha.tsx';
import { Marco, Pantalla } from '../componentes/Marco.tsx';
import { cuando, dia, fechaLarga, hora } from '../lib/fechas.ts';
import type { Cita, Conversacion, Marco as DatosMarco } from '../lib/tipos.ts';

interface Props {
  marco: DatosMarco;
  esperan: Conversacion[];
  citas: Cita[];
  etapas: { id: string; nombre: string; cuantas: number; valor: number }[];
  pasos: { titulo: string; detalle: string; ruta?: string; hecho: boolean }[];
}

export default function Hoy({ marco, esperan, citas, etapas, pasos }: Props) {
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
                      label={p.titulo}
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
