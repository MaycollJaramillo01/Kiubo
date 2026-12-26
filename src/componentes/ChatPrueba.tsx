import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { actions } from 'astro:actions';
import { Button } from '@astryxdesign/core/Button';
import { ChatComposer, ChatLayout } from '@astryxdesign/core/Chat';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, Layout, LayoutContent, LayoutHeader, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { Text } from '@astryxdesign/core/Text';
import type { Autor, Evento, Mensaje } from '../lib/tipos.ts';
import { aTexto } from '../lib/fechas.ts';
import { Hilo } from './Hilo.tsx';

// Aquí escribes como si fueras un cliente. La conversación también aparece en Conversaciones.
// «aviso»: lo que hay que aceptar antes de escribir. Vacío si no se pide permiso.
export function ChatPrueba({ saludo, aviso, hoy }: { saludo: string; aviso: string; hoy: string }) {
  const inicio: Mensaje[] = saludo ? [{ id: -1, autor: 'agente', texto: saludo, creado: hoy }] : [];
  const [id, setId] = useState<number | null>(null);
  const [mensajes, setMensajes] = useState(inicio);
  const [borrador, setBorrador] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [pensando, setPensando] = useState(false);
  const [enPausa, setEnPausa] = useState(false);
  const [error, setError] = useState('');
  const [acepto, setAcepto] = useState(!aviso);
  const corte = useRef<AbortController | null>(null);
  const siguiente = useRef(-2);
  const actual = useRef<number | null>(null); // evita que llegue tarde la respuesta de una conversación anterior

  const refrescar = useCallback(async (conversacion: number) => {
    const { data } = await actions.conversaciones.leer({ id: conversacion });
    if (!data || corte.current || actual.current !== conversacion) return;
    setMensajes(data.mensajes);
    setEnPausa(data.conversacion.modo === 'persona');
  }, []);

  // En pausa responde una persona desde Conversaciones: se consulta cada 4 segundos.
  useEffect(() => {
    if (!enPausa || !id) return;
    const reloj = setInterval(() => !document.hidden && refrescar(id), 4000);
    return () => clearInterval(reloj);
  }, [enPausa, id, refrescar]);
  useEffect(() => () => corte.current?.abort(), []);

  const anadir = (autor: Autor, texto: string) =>
    setMensajes((m) => [...m, { id: siguiente.current--, autor, texto, creado: aTexto(new Date()) }]);

  async function enviar(texto: string) {
    if (enviando || !texto.trim()) return;
    const control = (corte.current = new AbortController());
    let conversacion = id;
    let abierto = false; // ya hay un globo del agente recibiendo texto
    setBorrador('');
    setError('');
    setEnviando(true);
    setPensando(!enPausa);
    anadir('cliente', texto.trim());

    const recibir = (e: Evento) => {
      if (e.tipo === 'conversacion') setId((conversacion = actual.current = e.id));
      else if (e.tipo === 'texto') {
        setPensando(false);
        if (abierto) setMensajes((m) => [...m.slice(0, -1), { ...m.at(-1)!, texto: m.at(-1)!.texto + e.texto }]);
        else anadir('agente', e.texto);
        abierto = true;
      } else if (e.tipo === 'accion') {
        anadir('sistema', e.texto);
        abierto = false;
        setPensando(true);
      } else if (e.tipo === 'espera') setEnPausa(true);
      else if (e.tipo === 'error') setError(e.texto);
    };

    try {
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversacion, texto, permiso: aviso }),
        signal: control.signal,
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
      if (!control.signal.aborted) setError(e instanceof TypeError ? 'No hay conexión con el servidor. Vuelve a probar.' : (e as Error).message);
    } finally {
      corte.current = null;
      setEnviando(false);
      setPensando(false);
      // Al detener, el servidor tarda un instante en guardar lo que ya se había leído.
      if (conversacion) setTimeout(refrescar, control.signal.aborted ? 500 : 0, conversacion);
    }
  }

  // Al aceptar, el botón desaparece: el foco pasa al campo de escribir.
  function aceptar() {
    flushSync(() => setAcepto(true));
    document.querySelector<HTMLElement>('[contenteditable="true"]')?.focus();
  }

  function reiniciar() {
    corte.current?.abort();
    corte.current = null;
    actual.current = null;
    setId(null);
    setMensajes(inicio);
    setEnPausa(false);
    setError('');
    setAcepto(!aviso);
  }

  return (
    <Layout
      height="fill"
      header={
        <LayoutHeader hasDivider>
          <HStack hAlign="between" vAlign="center" gap={2}>
            <Heading level={2}>Chat de prueba</Heading>
            <Button label="Reiniciar" size="sm" onClick={reiniciar} isDisabled={!id && acepto === !aviso} />
          </HStack>
        </LayoutHeader>
      }
      content={
        <LayoutContent padding={0} isScrollable={false}>
          <ChatLayout
            style={{ height: '100%' }}
            density="compact"
            composer={acepto ? (
              <ChatComposer
                density="compact"
                elevation="none"
                value={borrador}
                onChange={setBorrador}
                onSubmit={enviar}
                onStop={() => corte.current?.abort()}
                isStopShown={enviando}
                placeholder="Escribe como lo haría un cliente"
                status={error ? { type: 'error', message: error } : enPausa ? { type: 'warning', message: 'El agente está en pausa. Responde desde Conversaciones.' } : undefined}
                statusPosition="top"
              />
            ) : (
              <VStack gap={3}>
                <Text type="supporting">{aviso}</Text>
                <HStack gap={3} vAlign="center" wrap="wrap">
                  <Button label="Aceptar y empezar" variant="primary" onClick={aceptar} />
                  <Link href="/privacidad" target="_blank">Leer la política completa</Link>
                </HStack>
              </VStack>
            )}
          >
            <Hilo mensajes={mensajes} yo="cliente" cliente="Tú, como cliente" hoy={hoy} pensando={pensando} />
          </ChatLayout>
        </LayoutContent>
      }
    />
  );
}
