import { Icono } from '../componentes/Icono.tsx';
import magnifyingGlass from '@iconify-icons/ph/magnifying-glass';
import { useMemo, useState } from 'react';
import { actions } from 'astro:actions';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Button } from '@astryxdesign/core/Button';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { List, ListItem } from '@astryxdesign/core/List';
import { Selector } from '@astryxdesign/core/Selector';
import { Table } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Token } from '@astryxdesign/core/Token';
import { Tokenizer } from '@astryxdesign/core/Tokenizer';
import { contar, Ficha, useEnvio } from '../componentes/Ficha.tsx';
import { Marco, Pantalla } from '../componentes/Marco.tsx';
import { fechaCorta } from '../lib/fechas.ts';
import type { Contacto, Marco as DatosMarco } from '../lib/tipos.ts';

type Borrador = Omit<Contacto, 'id' | 'creado'> & { id?: number };
const VACIO: Borrador = { nombre: '', telefono: '', correo: '', etiquetas: [], notas: '' };
const llano = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const Etiquetas = ({ de }: { de: string[] }) => (
  <HStack gap={1} wrap="wrap">{de.map((e) => <Token key={e} size="sm" label={e} />)}</HStack>
);

function Contenido({ inicial, abrir }: { inicial: Contacto[]; abrir: number | null }) {
  const [contactos, setContactos] = useState(inicial);
  const [b, setB] = useState<Borrador | null>(() => inicial.find((c) => c.id === abrir) ?? null);
  const [busca, setBusca] = useState('');
  const [etiqueta, setEtiqueta] = useState<string | null>(null);
  const [borrandoTodo, setBorrandoTodo] = useState(false);
  const { enviar, estado, enviando } = useEnvio();

  const etiquetas = useMemo(() => [...new Set(contactos.flatMap((c) => c.etiquetas))].sort((x, y) => x.localeCompare(y, 'es')), [contactos]);
  const visibles = contactos.filter(
    (c) => (!etiqueta || c.etiquetas.includes(etiqueta)) && llano(`${c.nombre} ${c.telefono} ${c.correo} ${c.notas}`).includes(llano(busca.trim())),
  );
  const fuente = {
    search: (q: string) => etiquetas.filter((e) => llano(e).includes(llano(q))).map((e) => ({ id: e, label: e })),
    bootstrap: () => etiquetas.map((e) => ({ id: e, label: e })),
  };

  async function guardar() {
    const r = await enviar(actions.contactos.guardar, b!, 'Contacto guardado.');
    if (!r.bien) return;
    setContactos((l) => [...l.filter((c) => c.id !== r.dato.id), r.dato].sort((x, y) => x.nombre.localeCompare(y.nombre, 'es')));
    setB(null);
  }
  async function eliminar(todo = false) {
    setBorrandoTodo(false);
    if (!(await enviar(todo ? actions.contactos.borrarTodo : actions.contactos.borrar, { id: b!.id! }, todo ? 'Se borró todo lo de esa persona.' : 'Contacto eliminado.')).bien) return;
    setContactos((l) => l.filter((c) => c.id !== b!.id));
    setB(null);
  }

  const nuevo = <Button label="Nuevo contacto" variant="primary" onClick={() => setB(VACIO)} />;
  const sinResultados = (
    <EmptyState
      headingLevel={2}
      isCompact
      title="Nadie coincide con la búsqueda"
      actions={<Button label="Quitar filtros" onClick={() => { setBusca(''); setEtiqueta(null); }} />}
    />
  );

  return (
    <Pantalla
      titulo="Contactos"
      detalle={visibles.length < contactos.length ? `${visibles.length} de ${contar(contactos.length, 'persona', 'personas')}` : contar(contactos.length, 'persona', 'personas')}
      acciones={contactos.length ? nuevo : undefined}
    >
      {contactos.length ? (
        <VStack gap={4}>
          <HStack gap={2} wrap="wrap">
            <TextInput label="Buscar contactos" isLabelHidden type="search" startIcon={<Icono icon={magnifyingGlass} size={16} />} hasClear placeholder="Nombre, teléfono, correo o nota" width={320} value={busca} onChange={setBusca} />
            {etiquetas.length ? (
              <Selector label="Filtrar por etiqueta" isLabelHidden hasClear placeholder="Todas las etiquetas" width={200} options={etiquetas} value={etiqueta} onChange={setEtiqueta} />
            ) : null}
          </HStack>
          {visibles.length ? (
            <>
              <div className="solo-ancho">
                <Table<Contacto & Record<string, unknown>>
                  data={visibles as (Contacto & Record<string, unknown>)[]}
                  idKey="id"
                  hasHover
                  columns={[
                    { key: 'nombre', header: 'Nombre', renderCell: (c) => <Link href={`/contactos?id=${c.id}`} onClick={(e) => { e.preventDefault(); setB(c); }}>{c.nombre}</Link> },
                    { key: 'telefono', header: 'Teléfono', renderCell: (c) => <Text hasTabularNumbers>{c.telefono}</Text> },
                    { key: 'correo', header: 'Correo' },
                    { key: 'etiquetas', header: 'Etiquetas', renderCell: (c) => <Etiquetas de={c.etiquetas} /> },
                    { key: 'creado', header: 'Desde', align: 'end', renderCell: (c) => <Text color="secondary" hasTabularNumbers>{fechaCorta(c.creado)}</Text> },
                  ]}
                />
              </div>
              <div className="solo-estrecho">
                <List hasDividers edge="flush">
                  {visibles.map((c) => (
                    <ListItem key={c.id} label={c.nombre} description={c.telefono || c.correo || undefined} onClick={() => setB(c)} endContent={c.etiquetas.length ? <Etiquetas de={c.etiquetas.slice(0, 1)} /> : undefined} />
                  ))}
                </List>
              </div>
            </>
          ) : sinResultados}
        </VStack>
      ) : (
        <EmptyState headingLevel={2} title="Aún no hay contactos" description="El agente guarda aquí a quien se presenta en el chat. También puedes añadirlos tú." actions={nuevo} />
      )}
      {b ? (
        <Ficha
          titulo={b.id ? 'Editar contacto' : 'Nuevo contacto'}
          cerrar={() => setB(null)}
          enviando={enviando}
          guardar={guardar}
          eliminar={b.id ? () => void eliminar() : undefined}
          avisoEliminar="Sus conversaciones, oportunidades y citas se conservan, pero sin nombre. No se puede deshacer."
        >
          <TextInput label="Nombre" width="100%" value={b.nombre} onChange={(nombre) => setB({ ...b, nombre })} status={estado('nombre', b.nombre)} />
          <TextInput label="Teléfono" type="tel" isOptional width="100%" value={b.telefono} onChange={(telefono) => setB({ ...b, telefono })} status={estado('telefono', b.telefono)} />
          <TextInput label="Correo" type="email" isOptional width="100%" value={b.correo} onChange={(correo) => setB({ ...b, correo })} status={estado('correo', b.correo)} />
          <Tokenizer
            label="Etiquetas"
            isOptional
            hasCreate
            hasEntriesOnFocus={etiquetas.length > 0}
            placeholder="Escribe una y pulsa Entrar"
            width="100%"
            searchSource={fuente}
            value={b.etiquetas.map((e) => ({ id: e, label: e }))}
            onChange={(l) => setB({ ...b, etiquetas: [...new Set(l.map((e) => e.label.trim()).filter(Boolean))] })}
            status={estado('etiquetas', b.etiquetas)}
          />
          <TextArea label="Notas" isOptional rows={4} width="100%" value={b.notas} onChange={(notas) => setB({ ...b, notas })} status={estado('notas', b.notas)} />
          {b.id ? (
            <VStack gap={2}>
              <Heading level={3}>Si te pide borrar sus datos</Heading>
              <Text color="secondary">Borra la ficha y también sus conversaciones, citas y oportunidades.</Text>
              <HStack><Button label="Borrar todo lo de esta persona" onClick={() => setBorrandoTodo(true)} /></HStack>
            </VStack>
          ) : null}
        </Ficha>
      ) : null}
      {b ? (
        <AlertDialog
          isOpen={borrandoTodo}
          onOpenChange={setBorrandoTodo}
          title={`¿Borrar todo lo de ${b.nombre}?`}
          description="Se van su ficha, sus conversaciones, sus citas y sus oportunidades. No se puede deshacer."
          actionLabel="Borrar todo"
          cancelLabel="Cancelar"
          onAction={() => void eliminar(true)}
        />
      ) : null}
    </Pantalla>
  );
}

export default function Contactos({ marco, inicial, abrir }: { marco: DatosMarco; inicial: Contacto[]; abrir: number | null }) {
  return <Marco marco={marco}><Contenido inicial={inicial} abrir={abrir} /></Marco>;
}
