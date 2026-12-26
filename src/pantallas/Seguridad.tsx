import { useState, type ReactNode } from 'react';
import { actions } from 'astro:actions';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { List, ListItem } from '@astryxdesign/core/List';
import { StatusDot } from '@astryxdesign/core/StatusDot';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useToast } from '@astryxdesign/core/Toast';
import { useEnvio } from '../componentes/Ficha.tsx';
import { Marco, Pantalla } from '../componentes/Marco.tsx';
import { aTexto, cuando } from '../lib/fechas.ts';
import { MINIMO_CLAVE, type Acceso, type Marco as DatosMarco } from '../lib/tipos.ts';

const Parte = ({ titulo, detalle, children }: { titulo: string; detalle: string; children: ReactNode }) => (
  <VStack gap={4}>
    <VStack gap={0.5}>
      <Heading level={2}>{titulo}</Heading>
      <Text color="secondary">{detalle}</Text>
    </VStack>
    {children}
  </VStack>
);
const Estado = ({ bien, children }: { bien: boolean; children: string }) => (
  <HStack gap={2} vAlign="center">
    <StatusDot variant={bien ? 'success' : 'neutral'} label={bien ? 'Encendido' : 'Apagado'} />
    <Text>{children}</Text>
  </HStack>
);
function useCopiar() {
  const avisar = useToast();
  return (texto: string) => navigator.clipboard.writeText(texto).then(() => avisar({ body: 'Copiado.', uniqueID: 'copiado' }), () => avisar({ type: 'error', body: 'No se pudo copiar. Selecciónalo y cópialo a mano.' }));
}

function SegundoPaso({ inicial }: { inicial: boolean }) {
  const [puesto, setPuesto] = useState(inicial);
  const [nuevo, setNuevo] = useState<{ letras: string; qr: string } | null>(null);
  const [quitando, setQuitando] = useState(false);
  const [codigos, setCodigos] = useState<string[] | null>(null);
  const [codigo, setCodigo] = useState('');
  const { enviar, estado, enviando } = useEnvio();
  const copiar = useCopiar();

  const empezar = async () => {
    const r = await enviar(actions.seguridad.preparar, {});
    if (r.bien && r.dato) setNuevo(r.dato);
  };
  const activar = async () => {
    const r = await enviar(actions.seguridad.activar, { codigo }, undefined, 'codigo');
    if (!r.bien) return;
    setCodigos(r.dato.codigos);
    setPuesto(true);
    setNuevo(null);
    setCodigo('');
  };
  const quitar = async () => {
    if (!(await enviar(actions.seguridad.quitar, { codigo }, 'Segundo paso quitado.', 'codigo')).bien) return;
    setPuesto(false);
    setQuitando(false);
    setCodigos(null);
    setCodigo('');
  };
  const pedirCodigo = (label: string, accion: string, alEnviar: () => Promise<void>, cancelar: () => void, detalle?: string) => (
    <form noValidate onSubmit={(e) => { e.preventDefault(); if (!enviando && codigo.trim()) void alEnviar(); }}>
      <VStack gap={4}>
        <TextInput label={label} description={detalle} width={280} hasAutoFocus inputMode="numeric" autoComplete="one-time-code" placeholder="123 456" value={codigo} onChange={setCodigo} status={estado('codigo', codigo)} />
        <HStack gap={2}>
          <Button label={accion} variant="primary" type="submit" isLoading={enviando} />
          <Button label="Cancelar" onClick={() => { cancelar(); setCodigo(''); }} />
        </HStack>
      </VStack>
    </form>
  );

  return (
    <Parte titulo="Segundo paso para entrar" detalle="Además de la contraseña, pide un código que cambia cada 30 segundos en tu celular. Si alguien descubre tu contraseña, no le alcanza.">
      {codigos ? (
        <Banner status="success" title="Listo. Guarda estos códigos en un lugar seguro" description="Si pierdes el celular, cada uno te deja entrar una vez. No se vuelven a mostrar." collapsible={false}>
          <VStack gap={3}>
            <ul className="codigos">{codigos.map((c) => <li key={c}>{c}</li>)}</ul>
            <HStack gap={2}>
              <Button label="Copiar los códigos" onClick={() => void copiar(codigos.join('\n'))} />
              <Button label="Ya los guardé" variant="primary" onClick={() => setCodigos(null)} />
            </HStack>
          </VStack>
        </Banner>
      ) : null}
      {nuevo ? (
        <VStack gap={4}>
          <ol className="pasos">
            <li><Text>Instala en tu celular una aplicación de códigos, como Google Authenticator.</Text></li>
            <li><Text>En la aplicación, pulsa «+» y escanea este código.</Text></li>
            <li><Text>Escribe abajo las seis cifras que te muestra.</Text></li>
          </ol>
          <img className="qr" src={nuevo.qr} alt="Código para escanear con la aplicación" width={200} height={200} />
          <Text type="supporting" color="secondary">Si no puedes escanearlo, escribe esta clave en la aplicación: <span className="numeros">{nuevo.letras}</span></Text>
          {pedirCodigo('Código de seis cifras', 'Activar', activar, () => setNuevo(null))}
        </VStack>
      ) : quitando ? pedirCodigo('Código para quitarlo', 'Quitar', quitar, () => setQuitando(false), 'El de la aplicación, o uno de los que guardaste.') : (
        <HStack gap={3} vAlign="center" wrap="wrap">
          <Estado bien={puesto}>{puesto ? 'Encendido.' : 'Apagado. Solo pide la contraseña.'}</Estado>
          {puesto ? <Button label="Quitar" onClick={() => setQuitando(true)} /> : <Button label="Activar el segundo paso" variant="primary" isLoading={enviando} onClick={() => void empezar()} />}
        </HStack>
      )}
    </Parte>
  );
}

function Clave({ alCambiar }: { alCambiar: (l: Acceso[]) => void }) {
  const [abierto, setAbierto] = useState(false);
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const { enviar, estado, enviando } = useEnvio();
  const cerrar = () => { setAbierto(false); setActual(''); setNueva(''); };
  const cambiar = async () => {
    const r = await enviar(actions.seguridad.clave, { actual, nueva }, 'Contraseña cambiada. Se cerraron las demás sesiones.', 'actual');
    if (r.bien) { alCambiar(r.dato); cerrar(); }
  };
  return (
    <Parte titulo="Contraseña" detalle="Al cambiarla se cierra Kiubo en todos los demás equipos.">
      {abierto ? (
        <form noValidate onSubmit={(e) => { e.preventDefault(); if (!enviando) void cambiar(); }}>
          <VStack gap={4}>
            <TextInput type="password" label="Contraseña actual" autoComplete="current-password" width={320} hasAutoFocus value={actual} onChange={setActual} status={estado('actual', actual)} />
            <TextInput type="password" label="Contraseña nueva" description={`${MINIMO_CLAVE} letras o más. Una frase corta sirve.`} autoComplete="new-password" width={320} value={nueva} onChange={setNueva} status={estado('nueva', nueva)} />
            <HStack gap={2}>
              <Button label="Cambiar" variant="primary" type="submit" isLoading={enviando} />
              <Button label="Cancelar" onClick={cerrar} />
            </HStack>
          </VStack>
        </form>
      ) : <HStack><Button label="Cambiar la contraseña" onClick={() => setAbierto(true)} /></HStack>}
    </Parte>
  );
}

function Sesiones({ lista, setLista, hoy }: { lista: Acceso[]; setLista: (l: Acceso[]) => void; hoy: string }) {
  const { enviar, enviando } = useEnvio();
  const cerrar = async (id?: number) => {
    const r = await enviar(actions.seguridad.cerrar, { id }, id ? 'Sesión cerrada.' : 'Cerradas todas menos esta.');
    if (r.bien) setLista(r.dato);
  };
  return (
    <Parte titulo="Dónde está abierta tu cuenta" detalle="Si no reconoces alguno, ciérralo y cambia la contraseña.">
      <Card padding={2}>
        <List hasDividers>
          {lista.map((a) => (
            <ListItem
              key={a.id}
              label={a.equipo}
              description={`Entró: ${cuando(a.abierta, hoy)}`}
              endContent={a.esta ? <Text type="supporting" color="secondary">Es este</Text> : <Button size="sm" label="Cerrar" aria-label={`Cerrar ${a.equipo}`} isDisabled={enviando} onClick={() => void cerrar(a.id)} />}
            />
          ))}
        </List>
      </Card>
      {lista.length > 2 ? <HStack><Button label="Cerrar todas las demás" isLoading={enviando} onClick={() => void cerrar()} /></HStack> : null}
    </Parte>
  );
}

function Avisos({ inicial }: { inicial: string }) {
  const [canal, setCanal] = useState(inicial);
  const [apagar, setApagar] = useState(false);
  const { enviar, enviando } = useEnvio();
  const copiar = useCopiar();
  const activar = async (si: boolean) => {
    setApagar(false);
    const r = await enviar(actions.avisos.activar, { si });
    if (r.bien) setCanal(r.dato);
  };
  return (
    <Parte titulo="Avisos a tu celular" detalle="Te llega un aviso cuando el agente no puede contestar o llega al tope del día. Como mucho uno cada media hora, y sin datos de tus clientes.">
      {canal ? (
        <VStack gap={4}>
          <Estado bien>Encendidos.</Estado>
          <ol className="pasos">
            <li><Text>Instala la aplicación gratuita «ntfy» en tu celular.</Text></li>
            <li><Text>Pulsa «+» y escribe este nombre: <strong className="numeros">{canal}</strong></Text></li>
            <li><Text>Pulsa aquí «Enviar una prueba» y mira si te llega.</Text></li>
          </ol>
          <Text type="supporting" color="secondary">No compartas ese nombre: quien lo tenga puede leer los avisos.</Text>
          <HStack gap={2} wrap="wrap">
            <Button label="Enviar una prueba" variant="primary" isLoading={enviando} onClick={() => void enviar(actions.avisos.probar, {}, 'Enviado. Debería llegarte en unos segundos.')} />
            <Button label="Copiar el nombre" onClick={() => void copiar(canal)} />
            <Button label="Apagar" onClick={() => setApagar(true)} />
          </HStack>
        </VStack>
      ) : (
        <HStack gap={3} vAlign="center" wrap="wrap">
          <Estado bien={false}>Apagados. Las fallas solo se ven en Hoy.</Estado>
          <Button label="Activar los avisos" variant="primary" isLoading={enviando} onClick={() => void activar(true)} />
        </HStack>
      )}
      <AlertDialog isOpen={apagar} onOpenChange={setApagar} title="¿Apagar los avisos?" description="Si los vuelves a encender, el nombre será otro y tendrás que escribirlo de nuevo en tu celular." actionLabel="Apagar" cancelLabel="Cancelar" onAction={() => void activar(false)} />
    </Parte>
  );
}

function Copias({ inicial, hoy }: { inicial: string; hoy: string }) {
  const [ultima, setUltima] = useState(inicial);
  return (
  <Parte titulo="Copia de tus datos" detalle="Descárgala una vez por semana y guárdala fuera de Kiubo. Trae datos personales de tus clientes: no la envíes a cualquiera.">
    <Estado bien={!!ultima}>{ultima ? `Última copia completa: ${cuando(ultima, hoy)}.` : 'Todavía no has descargado ninguna.'}</Estado>
    <HStack gap={2} wrap="wrap">
      <Button label="Descargar todo" variant="primary" href="/api/copia?de=todo" onClick={() => setUltima(aTexto(new Date()))} />
      <Button label="Contactos en Excel" href="/api/copia?de=contactos" />
      <Button label="Conversaciones en Excel" href="/api/copia?de=conversaciones" />
      <Button label="Citas en Excel" href="/api/copia?de=citas" />
    </HStack>
    <Text type="supporting" color="secondary">Si borras a una persona porque te lo pidió, bórrala también de las copias que tengas guardadas.</Text>
  </Parte>
  );
}

export default function Seguridad({ marco, segundo, accesos, canal, copia }: { marco: DatosMarco; segundo: boolean; accesos: Acceso[]; canal: string; copia: string }) {
  const [lista, setLista] = useState(accesos);
  return (
    <Marco marco={marco}>
      <Pantalla titulo="Seguridad y datos" detalle="Quién entra a Kiubo, cuándo te avisa y cómo guardar una copia.">
        <VStack gap={10} style={{ maxWidth: 680 }}>
          <SegundoPaso inicial={segundo} />
          <Clave alCambiar={setLista} />
          <Sesiones lista={lista} setLista={setLista} hoy={marco.hoy} />
          <Avisos inicial={canal} />
          <Copias inicial={copia} hoy={marco.hoy} />
        </VStack>
      </Pantalla>
    </Marco>
  );
}
