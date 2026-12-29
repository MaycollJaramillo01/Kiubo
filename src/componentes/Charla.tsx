import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Button } from '@astryxdesign/core/Button';
import { ChatComposer, ChatLayout } from '@astryxdesign/core/Chat';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, Layout, LayoutContent, LayoutHeader, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { Text } from '@astryxdesign/core/Text';
import type { Autor, Evento, Mensaje } from '../lib/tipos.ts';
import { aTexto } from '../lib/fechas.ts';
import { Hilo } from './Hilo.tsx';

// Quien escribe desde tu página puede cerrar y volver: su navegador recuerda la llave de su conversación.
// Hay navegadores que no dejan guardar nada dentro de otra página: ahí dura mientras no la cierre.
const RECUERDO = 'kiubo-ficha';
const recordar = (ficha: string | null) => {
  try {
    if (ficha) localStorage.setItem(RECUERDO, ficha);
    else localStorage.removeItem(RECUERDO);
  } catch { /* sin permiso para guardar */ }
};
const recordada = () => {
  try {
    return localStorage.getItem(RECUERDO);
  } catch {
    return null;
  }
};

// El chat, visto por quien escribe. Es el mismo en Creación («prueba») y en tu página: lo que pruebas es lo que verán tus clientes.
// «aviso»: lo que hay que aceptar antes de escribir. Vacío si no se pide permiso.
export function Charla({ prueba = false, agente, saludo, aviso, hoy, cabecera }: {
  prueba?: boolean;
  agente: string;
  saludo: string;
  aviso: string;
  hoy: string;
  cabecera: (p: { reiniciar: () => void; sinEmpezar: boolean }) => ReactNode;
}) {
  const inicio: Mensaje[] = saludo ? [{ id: -1, autor: 'agente', texto: saludo, creado: hoy }] : [];
  const [mensajes, setMensajes] = useState(inicio);
  const [borrador, setBorrador] = useState('');
  const [vivas, setVivas] = useState(0); // mensajes que esperan respuesta
  const [enPausa, setEnPausa] = useState(false);
  const [error, setError] = useState('');
  const [acepto, setAcepto] = useState(!aviso);
  const [ficha, setFicha] = useState<string | null>(null);
  const actual = useRef({ ficha: null as string | null, vivas: 0, corte: new AbortController(), abriendo: null as Promise<void> | null });
  const siguiente = useRef(-2);
  // Las horas son las del negocio, esté donde esté quien escribe: así no saltan al refrescar.
  const desfase = useRef(new Date(hoy).getTime() - Date.now());

  const refrescar = useCallback(async () => {
    const charla = actual.current;
    if (!charla.ficha) return;
    const r = await fetch('/api/chat', { headers: { 'x-ficha': charla.ficha } }).catch(() => null);
    if (actual.current !== charla || charla.vivas) return;
    if (r?.status === 404) return reiniciar(); // la borraste desde Conversaciones
    const d = r?.ok ? await r.json().catch(() => null) : null;
    if (!d || actual.current !== charla || charla.vivas) return;
    setEnPausa(d.enPausa);
    setMensajes((antes) => {
      const suyos = (l: Mensaje[]) => l.filter((m) => m.autor === 'agente' || m.autor === 'persona').length;
      if (suyos(d.mensajes) > suyos(antes)) parent.postMessage('kiubo:nuevo', '*'); // si el chat está cerrado, sale un punto en el botón
      return d.mensajes;
    });
  }, []);

  function empezar(suya: string | null) {
    actual.current.corte.abort();
    actual.current = { ficha: suya, vivas: 0, corte: new AbortController(), abriendo: null };
    setFicha(suya);
    setVivas(0);
    setMensajes(inicio);
    setEnPausa(false);
    setError('');
    setAcepto(!aviso || !!suya);
    if (!prueba) recordar(suya);
  }
  const reiniciar = () => empezar(null);

  useEffect(() => {
    const suya = prueba ? null : recordada();
    if (!suya) return;
    empezar(suya);
    void refrescar();
  }, []);
  useEffect(() => () => actual.current.corte.abort(), []);
  // Tú puedes contestar desde Conversaciones en cualquier momento. Si la llevas tú, se mira más seguido.
  // ponytail: pregunta cada pocos segundos. Pasar a avisos en vivo (SSE) si hay muchos chats abiertos a la vez.
  useEffect(() => {
    if (!ficha) return;
    const reloj = setInterval(() => !document.hidden && void refrescar(), enPausa ? 5000 : 15_000);
    return () => clearInterval(reloj);
  }, [ficha, enPausa, refrescar]);

  async function enviar(texto: string) {
    if (!texto.trim()) return;
    const charla = actual.current;
    const contar = (n: number) => {
      charla.vivas += n;
      if (actual.current === charla) setVivas(charla.vivas);
    };
    const globo = siguiente.current--; // el de su respuesta
    let recibido = '';
    let abierta = () => {};
    const anadir = (id: number, autor: Autor, t: string, foto?: string) => setMensajes((m) => [...m, { id, autor, texto: t, foto, creado: aTexto(new Date(Date.now() + desfase.current)) }]);
    const mio = siguiente.current--;
    let llego = false; // el servidor ya lo guardó
    setBorrador('');
    setError('');
    anadir(mio, 'cliente', texto.trim());
    contar(1);

    const recibir = (e: Evento) => {
      if (actual.current !== charla) return;
      if (e.tipo === 'conversacion') {
        llego = true;
        charla.ficha = e.ficha;
        setFicha(e.ficha);
        if (!prueba) recordar(e.ficha);
        abierta();
      } else if (e.tipo === 'texto') {
        const nuevo = !recibido;
        const todo = (recibido += e.texto);
        if (nuevo) anadir(globo, 'agente', todo, e.foto);
        else setMensajes((m) => m.map((x) => (x.id === globo ? { ...x, texto: todo } : x)));
        setEnPausa(false);
        parent.postMessage('kiubo:nuevo', '*');
      } else if (e.tipo === 'accion') anadir(siguiente.current--, 'sistema', e.texto);
      else if (e.tipo === 'espera') setEnPausa(true);
      else if (e.tipo === 'error') setError(e.texto);
    };

    try {
      // El primer mensaje abre la conversación. Si llega otro antes de tener la llave, la espera: si no, se abrirían dos.
      if (!charla.ficha && charla.abriendo) await charla.abriendo;
      if (!charla.ficha) charla.abriendo = new Promise((listo) => (abierta = listo));
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ficha: charla.ficha, prueba, texto, permiso: aviso }),
        signal: charla.corte.signal,
      });
      if (r.status === 401) return void (location.href = '/entrar');
      if (!r.ok || !r.body) throw new Error((await r.json().catch(() => null))?.message ?? 'El servidor no respondió. Vuelve a probar.');
      const lector = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let resto = '';
      for (let p = await lector.read(); !p.done; p = await lector.read()) {
        const lineas = (resto + p.value).split('\n');
        resto = lineas.pop()!;
        for (const linea of lineas) if (linea) recibir(JSON.parse(linea));
      }
    } catch (e) {
      if (actual.current !== charla) return;
      setError(e instanceof TypeError ? 'No hay conexión. Revisa tu internet y vuelve a enviarlo.' : (e as Error).message);
      if (llego) return;
      // No se envió: vuelve al campo para no tener que escribirlo otra vez.
      setMensajes((m) => m.filter((x) => x.id !== mio));
      setBorrador((b) => b || texto);
    } finally {
      abierta();
      contar(-1);
      if (actual.current === charla && !charla.vivas) void refrescar();
    }
  }

  // Al aceptar, el botón desaparece: el foco pasa al campo de escribir.
  function aceptar() {
    flushSync(() => setAcepto(true));
    document.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
  }

  return (
    <Layout
      height="fill"
      header={cabecera({ reiniciar, sinEmpezar: !ficha && acepto === !aviso })}
      content={
        <LayoutContent padding={0} isScrollable={false}>
          <ChatLayout
            style={{ height: '100%' }}
            density="compact"
            composer={acepto ? (
              <VStack gap={2}>
                {enPausa && !prueba ? <Text type="supporting" color="secondary">Aquí contesta una persona del equipo.</Text> : null}
                <ChatComposer
                  density="compact"
                  elevation="none"
                  value={borrador}
                  onChange={setBorrador}
                  onSubmit={(t) => void enviar(t)}
                  placeholder={prueba ? 'Escribe como lo haría un cliente' : 'Escribe tu mensaje'}
                  status={error ? { type: 'error', message: error } : enPausa && prueba ? { type: 'warning', message: 'El agente está en pausa. Responde desde Conversaciones.' } : undefined}
                  statusPosition="top"
                />
              </VStack>
            ) : (
              <VStack gap={3} paddingInline={2} paddingBlock={2}>
                <Text type="supporting">{aviso}</Text>
                <HStack gap={3} vAlign="center" wrap="wrap">
                  <Button label="Aceptar y empezar" variant="primary" onClick={aceptar} />
                  <Link href="/privacidad" target="_blank">Leer la política completa</Link>
                </HStack>
              </VStack>
            )}
          >
            <Hilo mensajes={mensajes} yo="cliente" cliente={prueba ? 'Tú, como cliente' : 'Tú'} agente={agente} hoy={hoy} pensando={vivas > 0 && !enPausa} />
          </ChatLayout>
        </LayoutContent>
      }
    />
  );
}

// Aquí escribes como si fueras un cliente. La conversación también aparece en Conversaciones.
export const ChatPrueba = (p: { saludo: string; aviso: string; hoy: string }) => (
  <Charla
    prueba
    agente="Agente"
    {...p}
    cabecera={({ reiniciar, sinEmpezar }) => (
      <LayoutHeader hasDivider>
        <HStack hAlign="between" vAlign="center" gap={2}>
          <Heading level={2}>Chat de prueba</Heading>
          <Button label="Reiniciar" size="sm" onClick={reiniciar} isDisabled={sinEmpezar} />
        </HStack>
      </LayoutHeader>
    )}
  />
);
