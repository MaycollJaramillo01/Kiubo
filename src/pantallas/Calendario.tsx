import { Icono } from '../componentes/Icono.tsx';
import caretLeft from '@iconify-icons/ph/caret-left';
import caretRight from '@iconify-icons/ph/caret-right';
import plus from '@iconify-icons/ph/plus';
import { useState } from 'react';
import { actions } from 'astro:actions';
import { Button } from '@astryxdesign/core/Button';
import { ButtonGroup } from '@astryxdesign/core/ButtonGroup';
import { DateTimeInput, type ISODateTimeString } from '@astryxdesign/core/DateTimeInput';
import { Heading } from '@astryxdesign/core/Heading';
import { IconButton } from '@astryxdesign/core/IconButton';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Selector } from '@astryxdesign/core/Selector';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { contar, Ficha, SelectorContacto, useEnvio } from '../componentes/Ficha.tsx';
import { Marco, Pantalla } from '../componentes/Marco.tsx';
import { dia, fechaCorta, fechaLarga, hora, nombreDia, sumarDias } from '../lib/fechas.ts';
import type { Cita, Contacto, Marco as DatosMarco } from '../lib/tipos.ts';

type Borrador = Omit<Cita, 'id' | 'contacto'> & { id?: number };
const duracion = (m: number) => (m < 60 ? `${m} minutos` : m === 60 ? '1 hora' : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} horas`);

function Contenido({ lunes, inicial, contactos, hoy }: { lunes: string; inicial: Cita[]; contactos: Contacto[]; hoy: string }) {
  const [citas, setCitas] = useState(inicial);
  const [b, setB] = useState<Borrador | null>(null);
  const { enviar, estado, enviando } = useEnvio();
  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
  const pendientes = citas.filter((c) => c.estado === 'pendiente').length;
  const nueva = (d: string) => setB({ titulo: '', contacto_id: null, inicio: `${dia(d)}T09:00:00`, minutos: 30, notas: '', estado: 'confirmada' });

  async function guardar() {
    const r = await enviar(actions.citas.guardar, b!, `Cita guardada para el ${fechaLarga(b!.inicio || hoy)}.`);
    if (!r.bien) return;
    // Si la cita cambió de semana, deja de verse en esta.
    setCitas((l) => [...l.filter((c) => c.id !== r.dato.id), r.dato].filter((c) => dias.includes(dia(c.inicio))).sort((x, y) => x.inicio.localeCompare(y.inicio)));
    setB(null);
  }
  async function eliminar() {
    if (!(await enviar(actions.citas.borrar, { id: b!.id! }, 'Cita eliminada.')).bien) return;
    setCitas((l) => l.filter((c) => c.id !== b!.id));
    setB(null);
  }

  return (
    <Pantalla
      titulo={`Semana del ${fechaCorta(lunes)} al ${fechaCorta(dias[6])}`}
      detalle={[contar(citas.length, 'cita', 'citas'), pendientes ? `${pendientes} por confirmar` : ''].filter(Boolean).join(', ')}
      relleno={0}
      acciones={
        <>
          <ButtonGroup label="Cambiar de semana">
            <IconButton label="Semana anterior" icon={<Icono icon={caretLeft} />} href={`/calendario?semana=${sumarDias(lunes, -7)}`} />
            <Button label="Hoy" href="/calendario" />
            <IconButton label="Semana siguiente" icon={<Icono icon={caretRight} />} href={`/calendario?semana=${sumarDias(lunes, 7)}`} />
          </ButtonGroup>
          <Button label="Nueva cita" variant="primary" onClick={() => nueva(dias.includes(dia(hoy)) ? hoy : lunes)} />
        </>
      }
    >
      <div className="semana">
        {dias.map((d) => (
          <section key={d} className="dia" data-hoy={d === dia(hoy)} aria-label={fechaLarga(d)}>
            <VStack gap={2}>
              <HStack hAlign="between" vAlign="center">
                <Heading level={2}>
                  {nombreDia(d).slice(0, 3)} {Number(d.slice(8))}{d === dia(hoy) ? <Text color="secondary"> hoy</Text> : null}
                </Heading>
                <IconButton size="sm" variant="ghost" label={`Añadir cita el ${fechaLarga(d)}`} icon={<Icono icon={plus} />} onClick={() => nueva(d)} />
              </HStack>
              {citas.filter((c) => dia(c.inicio) === d).map((c) => (
                <button key={c.id} type="button" className="cita" data-estado={c.estado} onClick={() => setB(c)}>
                  <VStack gap={0.5}>
                    <Text type="supporting" color="secondary" hasTabularNumbers>{hora(c.inicio)}</Text>
                    <Text weight="medium">{c.titulo}</Text>
                    {c.contacto ? <Text type="supporting" color="secondary">{c.contacto}</Text> : null}
                    {c.estado === 'pendiente' ? <Text type="supporting">Por confirmar</Text> : null}
                  </VStack>
                </button>
              ))}
            </VStack>
          </section>
        ))}
      </div>
      {b ? (
        <Ficha titulo={b.id ? 'Editar cita' : 'Nueva cita'} cerrar={() => setB(null)} enviando={enviando} guardar={guardar} eliminar={b.id ? eliminar : undefined}>
          <TextInput label="Motivo" placeholder="Ej.: Primera consulta" width="100%" value={b.titulo} onChange={(titulo) => setB({ ...b, titulo })} status={estado('titulo', b.titulo)} />
          <SelectorContacto contactos={contactos} value={b.contacto_id} onChange={(contacto_id) => setB({ ...b, contacto_id })} />
          <DateTimeInput label="Día" timeLabel="Hora" hourFormat="12h" timeIncrement={5} width="100%" value={(b.inicio.slice(0, 16) || undefined) as ISODateTimeString | undefined} onChange={(v) => setB((x) => x && { ...x, inicio: v ?? '' })} status={estado('inicio', b.inicio)} />
          <Selector
            label="Duración"
            width="100%"
            options={[...new Set([15, 30, 45, 60, 90, 120, b.minutos])].sort((x, y) => x - y).map((m) => ({ value: String(m), label: duracion(m) }))}
            value={String(b.minutos)}
            onChange={(m) => setB({ ...b, minutos: Number(m) })}
          />
          <TextArea label="Notas" isOptional rows={3} width="100%" value={b.notas} onChange={(notas) => setB({ ...b, notas })} status={estado('notas', b.notas)} />
          <Switch label="Confirmada" description="Las que reserva el agente llegan sin confirmar." labelPosition="start" labelSpacing="spread" width="100%" value={b.estado === 'confirmada'} onChange={(si) => setB({ ...b, estado: si ? 'confirmada' : 'pendiente' })} />
        </Ficha>
      ) : null}
    </Pantalla>
  );
}

export default function Calendario({ marco, ...datos }: { marco: DatosMarco; lunes: string; inicial: Cita[]; contactos: Contacto[] }) {
  return <Marco marco={marco}><Contenido {...datos} hoy={marco.hoy} /></Marco>;
}
