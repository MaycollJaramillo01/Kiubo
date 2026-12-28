import { useState } from 'react';
import { actions } from 'astro:actions';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { List, ListItem } from '@astryxdesign/core/List';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { contar, useAvisoAlSalir, useEnvio } from '../componentes/Ficha.tsx';
import { Marco, Pantalla, Parte } from '../componentes/Marco.tsx';
import { cartaDeCita } from '../lib/aviso-cita.ts';
import { cuando, dia, fechaLarga, hora, sumarDias } from '../lib/fechas.ts';
import { GMAIL, type Agente, type Buzon, type CitaPorRecordar, type Marco as DatosMarco } from '../lib/tipos.ts';

interface Props { inicial: Agente; buzon: Buzon | null; citas: CitaPorRecordar[]; noPaso: boolean; salen: string[] | null }

function Conexion({ buzon, listo, cancelar }: { buzon: Buzon | null; listo: (b: Buzon) => void; cancelar?: () => void }) {
  const [gmail, setGmail] = useState(!buzon || buzon.servidor === GMAIL);
  const [correo, setCorreo] = useState(buzon?.correo ?? '');
  const [servidor, setServidor] = useState(buzon && buzon.servidor !== GMAIL ? buzon.servidor : '');
  const [clave, setClave] = useState('');
  const { enviar, estado, enviando } = useEnvio();
  return (
    <form noValidate onSubmit={async (e) => {
      e.preventDefault();
      if (enviando) return;
      const r = await enviar(actions.recordatorios.conectar, { correo, clave, servidor: gmail ? GMAIL : servidor }, 'Correo conectado.', 'clave');
      if (r.bien) listo(r.dato);
    }}>
      <VStack gap={4}>
        <HStack>
          <SegmentedControl label="Qué correo usas" value={gmail ? 'gmail' : 'otro'} onChange={(v) => { setGmail(v === 'gmail'); setClave(''); }}>
            <SegmentedControlItem value="gmail" label="Gmail" />
            <SegmentedControlItem value="otro" label="Otro correo" />
          </SegmentedControl>
        </HStack>
        {gmail ? (
          <ol className="pasos">
            <li><Text>En tu cuenta de Google, enciende la <Link href="https://myaccount.google.com/signinoptions/twosv" isExternalLink>verificación en dos pasos</Link>, si no la tienes.</Text></li>
            <li><Text>Abre <Link href="https://myaccount.google.com/apppasswords" isExternalLink>Contraseñas de aplicaciones</Link>, escribe «Kiubo» y toca Crear.</Text></li>
            <li><Text>Google te muestra 16 letras. Cópialas y pégalas aquí.</Text></li>
          </ol>
        ) : <Text color="secondary">Para correos con el nombre de tu negocio, como hola@tunegocio.com. Pide estos datos a quien te vende el correo. Outlook y Hotmail no permiten enviar así.</Text>}
        <TextInput type="email" autoComplete="email" label="Tu correo" description="Desde aquí salen los recordatorios, y aquí llegan las respuestas." width="100%" value={correo} onChange={setCorreo} status={estado('correo', correo)} />
        {gmail ? null : <TextInput label="Servidor de salida (SMTP)" placeholder="smtp.tunegocio.com" width="100%" value={servidor} onChange={setServidor} status={estado('servidor', servidor)} />}
        <TextInput type="password" autoComplete="off" label={gmail ? 'Las 16 letras de Google' : 'Contraseña de ese correo'} description={gmail ? 'No es la contraseña con la que entras a tu correo.' : undefined} width="100%" value={clave} onChange={setClave} status={estado('clave', clave)} />
        <Text type="supporting" color="secondary">Se guarda en tu servidor y no se vuelve a mostrar. Da acceso a ese correo, así que mejor usa uno que sea solo del negocio.{gmail ? ' En Google la puedes borrar cuando quieras.' : ''}</Text>
        <HStack gap={2}>
          <Button label="Comprobar y conectar" variant="primary" type="submit" isLoading={enviando} />
          {cancelar ? <Button label="Cancelar" onClick={cancelar} /> : null}
        </HStack>
      </VStack>
    </form>
  );
}

const POR_QUE: Partial<Record<CitaPorRecordar['estado'], string>> = {
  'por-confirmar': 'Falta confirmar la cita',
  'sin-correo': 'No tenemos su correo',
  'sin-contacto': 'La cita no tiene cliente',
  'no-escribir': 'Pidió que no le escriban',
  'ya-paso': 'No alcanzó a salir',
  enviando: 'Enviándose',
};
const TONO: Partial<Record<CitaPorRecordar['estado'], 'success' | 'error' | 'warning'>> = { enviado: 'success', falla: 'error', 'por-confirmar': 'warning', 'sin-correo': 'warning', 'sin-contacto': 'warning' };

function Contenido({ inicial, buzon: alEntrar, citas: primeras, noPaso, salen, hoy }: Props & { hoy: string }) {
  const suyo = { rec_activo: inicial.rec_activo, rec_antes: inicial.rec_antes, rec_mismo: inicial.rec_mismo, rec_negocio: inicial.rec_negocio, rec_lugar: inicial.rec_lugar, rec_nota: inicial.rec_nota };
  const [w, setW] = useState(suyo);
  const [guardado, setGuardado] = useState(suyo);
  const [buzon, setBuzon] = useState(alEntrar);
  const [citas, setCitas] = useState(primeras);
  const [atrasados, setAtrasados] = useState(noPaso);
  const [cambiando, setCambiando] = useState(false);
  const [quitando, setQuitando] = useState(false);
  const [ocupado, setOcupado] = useState<'guardar' | 'probar' | 'todos' | 'quitar' | number | null>(null);
  const { enviar, estado } = useEnvio();
  const cambio = JSON.stringify(w) !== JSON.stringify(guardado);
  useAvisoAlSalir(cambio);
  const poner = <C extends keyof typeof suyo>(campo: C) => (valor: (typeof suyo)[C]) => setW((v) => ({ ...v, [campo]: valor }));
  const en = async (que: NonNullable<typeof ocupado>, hacer: () => Promise<void>) => { if (ocupado === null) { setOcupado(que); await hacer(); setOcupado(null); } };

  const guardar = () => en('guardar', async () => {
    const r = await enviar(actions.recordatorios.guardar, w, w.rec_activo ? (guardado.rec_activo ? 'Guardado.' : 'Encendidos. Empiezan a salir mañana.') : 'Guardado. Los recordatorios están apagados.');
    if (r.bien) { setGuardado(w); setCitas(r.dato); }
  });
  const probar = () => en('probar', async () => { await enviar(actions.recordatorios.probar, w, `Enviado a ${buzon!.correo}. Revisa tu bandeja, y también el correo no deseado.`); });
  const mandarUno = (c: CitaPorRecordar) => en(c.id, async () => {
    const r = await enviar(actions.recordatorios.enviar, { id: c.id }, `Recordatorio enviado a ${c.contacto}.`);
    if (r.bien) setCitas(r.dato);
  });
  const [resultado, setResultado] = useState('');
  const mandarTodos = () => en('todos', async () => {
    const r = await enviar(actions.recordatorios.pendientes, {});
    if (!r.bien) return;
    const { enviados, fallas, quedan, lista } = r.dato;
    setCitas(lista);
    setAtrasados(quedan > 0);
    setResultado([enviados || !(fallas + quedan) ? (enviados ? `${enviados === 1 ? 'Salió' : 'Salieron'} ${contar(enviados, 'recordatorio', 'recordatorios')}.` : 'No había ninguno por enviar.') : '', fallas && `No ${fallas === 1 ? 'salió' : 'salieron'} ${fallas}: en la lista dice por qué.`, quedan && `Faltan ${quedan}: vuelve a tocar Enviar ahora.`].filter(Boolean).join(' '));
  });
  const quitar = () => en('quitar', async () => {
    if (!(await enviar(actions.recordatorios.desconectar, {}, 'Correo quitado. Los recordatorios están apagados.')).bien) return;
    setQuitando(false);
    setBuzon(null);
    setW((v) => ({ ...v, rec_activo: false }));
    setGuardado((v) => ({ ...v, rec_activo: false }));
  });

  const ejemplo = cartaDeCita({ ...inicial, ...w, rec_negocio: w.rec_negocio || 'tu negocio' }, { titulo: 'Valoración', inicio: `${sumarDias(hoy, 1)}T10:00:00` }, 'Ana', hoy);
  const cuandoEs = (f: string) => (dia(f) === dia(hoy) ? 'Hoy' : dia(f) === sumarDias(hoy, 1) ? 'Mañana' : fechaLarga(f).replace(/^./, (l) => l.toUpperCase()));
  const enviarAhora = <Button size="sm" label="Enviar ahora" isLoading={ocupado === 'todos'} onClick={() => void mandarTodos()} />;

  return (
    <Pantalla
      titulo="Recordatorios"
      detalle="Un correo para que tus clientes no olviden su cita."
      ancho={720}
      acciones={buzon ? <Button label="Guardar" variant="primary" isLoading={ocupado === 'guardar'} isDisabled={!cambio} onClick={() => void guardar()} /> : undefined}
    >
      <VStack gap={8}>
        {buzon && guardado.rec_activo && (atrasados || !salen) ? (
          atrasados ? <Banner status="error" title="Hoy no salieron los recordatorios" description="Puedes enviarlos tú. Solo les llega a quienes todavía no lo recibieron." endContent={enviarAhora} />
            : <Banner status="info" title="Estás en tu computadora" description="Aquí no salen solos. En tu Kiubo publicado en internet salen cada mañana." endContent={enviarAhora} />
        ) : null}
        {resultado ? <Text role="status">{resultado}</Text> : null}

        {buzon && guardado.rec_activo ? (
          <Parte titulo="Próximas citas" detalle="Los siguientes ocho días, y qué pasa con cada recordatorio.">
            {citas.length ? (
              <List hasDividers>
                {citas.map((c) => {
                  const tono = TONO[c.estado];
                  const texto = c.estado === 'sale' ? `Sale ${dia(c.fecha!) === dia(hoy) ? 'hoy' : dia(c.fecha!) === sumarDias(hoy, 1) ? 'mañana' : `el ${fechaLarga(c.fecha!)}`}` : c.estado === 'enviado' ? `Enviado · ${cuando(c.fecha!, hoy)}` : c.estado === 'falla' ? c.detalle! : POR_QUE[c.estado]!;
                  const aMano = c.estado === 'falla' ? 'Enviar de nuevo' : c.estado === 'por-confirmar' ? 'Confirmar y enviar' : c.estado === 'ya-paso' ? 'Enviar ahora' : '';
                  return (
                    <ListItem
                      key={c.id}
                      align="start"
                      label={c.contacto ? <Link href={`/contactos?id=${c.contacto_id}`}>{c.contacto}</Link> : c.titulo}
                      description={(
                        <VStack gap={1}>
                          <Text color="secondary">{`${cuandoEs(c.inicio)}, ${hora(c.inicio)}${c.contacto ? ` · ${c.titulo}` : ''}`}</Text>
                          <HStack gap={2} vAlign="center"><StatusDot variant={tono ?? 'neutral'} label={tono === 'success' ? 'Enviado' : tono ? 'Atención' : 'Información'} /><Text>{texto}</Text></HStack>
                        </VStack>
                      )}
                      endContent={aMano ? <Button size="sm" label={aMano} isLoading={ocupado === c.id} onClick={() => void mandarUno(c)} />
                        : c.estado === 'sin-correo' ? <Button size="sm" label="Agregar correo" href={`/contactos?id=${c.contacto_id}`} />
                        : c.estado === 'sin-contacto' ? <Button size="sm" label="Ver la cita" href={`/calendario?semana=${dia(c.inicio)}`} /> : undefined}
                    />
                  );
                })}
              </List>
            ) : <Text color="secondary">No hay citas en estos días. Cuando agendes una, aquí verás si le llega el recordatorio.</Text>}
          </Parte>
        ) : null}

        <Parte titulo="Desde qué correo salen" detalle="Es el que ven tus clientes. Si responden, te llega ahí.">
          {buzon && !cambiando ? (
            <HStack gap={4} vAlign="center" wrap="wrap" hAlign="between">
              <HStack gap={2} vAlign="center"><StatusDot variant="success" label="Conectado" /><Text>{buzon.correo}</Text></HStack>
              <HStack gap={2}>
                <Button size="sm" label="Cambiar" onClick={() => setCambiando(true)} />
                <Button size="sm" label="Quitar" onClick={() => setQuitando(true)} />
              </HStack>
            </HStack>
          ) : <Conexion buzon={buzon} listo={(b) => { setBuzon(b); setCambiando(false); }} cancelar={buzon ? () => setCambiando(false) : undefined} />}
        </Parte>

        {buzon ? (
          <Parte titulo="Qué se envía y cuándo" detalle={salen ? `Salen solos una vez al día, entre las ${salen[0]} y las ${salen[1]}` : 'Salen solos una vez al día, en la mañana.'}>
            {inicial.pide_correo === 'no' ? <Banner status="warning" title="Tu agente no pide el correo" description="Sin correo no hay a dónde enviar el recordatorio. Puedes hacer que lo pida." endContent={<Button size="sm" label="Que lo pida" href="/agente?parte=datos" />} /> : null}
            <Switch label="Enviar recordatorios" description="Solo de citas confirmadas, y a clientes que dejaron su correo." labelPosition="start" labelSpacing="spread" width="100%" value={w.rec_activo} onChange={poner('rec_activo')} />
            <VStack gap={2}>
              <CheckboxInput label="El día antes" value={w.rec_antes} onChange={poner('rec_antes')} />
              <CheckboxInput label="El mismo día" description="Si a la cita le falta más de una hora." value={w.rec_mismo} onChange={poner('rec_mismo')} />
            </VStack>
            <TextInput label="Nombre de tu negocio" description="Es quien firma el correo." width="100%" value={w.rec_negocio} onChange={poner('rec_negocio')} status={estado('rec_negocio', w.rec_negocio)} />
            <TextInput label="Dónde es la cita" description="La dirección, o el enlace si es por video." isOptional width="100%" value={w.rec_lugar} onChange={poner('rec_lugar')} status={estado('rec_lugar', w.rec_lugar)} />
            <TextArea label="Algo que deba saber" placeholder="Ej.: Llega 10 minutos antes y trae tu documento." isOptional width="100%" rows={2} value={w.rec_nota} onChange={poner('rec_nota')} status={estado('rec_nota', w.rec_nota)} />
            <Card>
              <VStack gap={3}>
                <Text type="supporting" color="secondary">Así le llega al cliente</Text>
                <Text weight="semibold">{ejemplo.asunto}</Text>
                <Text className="mensaje-para-copiar">{ejemplo.texto}</Text>
                <HStack><Button size="sm" label="Enviarme una prueba" isLoading={ocupado === 'probar'} onClick={() => void probar()} /></HStack>
              </VStack>
            </Card>
          </Parte>
        ) : null}
      </VStack>
      {quitando ? (
        <AlertDialog
          isOpen
          onOpenChange={(abierto) => !abierto && setQuitando(false)}
          title="¿Quitar este correo?"
          description="Se borra su contraseña de Kiubo y los recordatorios dejan de salir. Lo que escribiste se queda guardado."
          actionLabel="Quitar"
          cancelLabel="Cancelar"
          isActionLoading={ocupado === 'quitar'}
          onAction={() => void quitar()}
        />
      ) : null}
    </Pantalla>
  );
}

export default function Recordatorios({ marco, ...datos }: Props & { marco: DatosMarco }) {
  return <Marco marco={marco}><Contenido {...datos} hoy={marco.hoy} /></Marco>;
}
