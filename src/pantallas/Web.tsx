import { Icono } from '../componentes/Icono.tsx';
import chatCircleText from '@iconify-icons/ph/chat-circle-text';
import { useState } from 'react';
import { actions } from 'astro:actions';
import { Banner } from '@astryxdesign/core/Banner';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Field } from '@astryxdesign/core/Field';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Link } from '@astryxdesign/core/Link';
import { Switch } from '@astryxdesign/core/Switch';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useAvisoAlSalir, useCopiar, useEnvio } from '../componentes/Ficha.tsx';
import { Marco, Pantalla } from '../componentes/Marco.tsx';
import { faltaEnElAviso } from '../lib/permiso.ts';
import { tinta } from '../lib/web.ts';
import type { Agente, Marco as DatosMarco } from '../lib/tipos.ts';

const enLista = new Intl.ListFormat('es', { type: 'conjunction' });

function Contenido({ inicial, sitio, gratis }: { inicial: Agente; sitio: string; gratis: boolean }) {
  const suyo = { web_activo: inicial.web_activo, web_titulo: inicial.web_titulo, web_color: inicial.web_color };
  const [w, setW] = useState(suyo);
  const [guardado, setGuardado] = useState(suyo);
  const { enviar, estado, enviando } = useEnvio();
  const copiar = useCopiar();
  const cambio = JSON.stringify(w) !== JSON.stringify(guardado);
  useAvisoAlSalir(cambio);
  const poner = <C extends keyof typeof suyo>(campo: C) => (valor: (typeof suyo)[C]) => setW((v) => ({ ...v, [campo]: valor }));
  const guardar = async () => {
    const r = await enviar(actions.agente.web, w, w.web_activo ? 'Guardado. El chat está encendido.' : 'Guardado. El chat está apagado.');
    if (r.bien) setGuardado(w);
  };

  const falta = faltaEnElAviso(inicial);
  const codigo = `<script src="${sitio}/burbuja.js" async></script>`;
  const mensaje = `Hola. ¿Puedes poner este chat en mi página? Pega esta línea justo antes de </body>, en todas las páginas:\n\n${codigo}\n\nSi el sitio tiene una política de seguridad de contenido (CSP), permite ${sitio} en script-src y frame-src. Gracias.`;

  return (
    <Pantalla
      titulo="Chat para tu página"
      detalle="Tus clientes le escriben al agente desde tu página web o desde un enlace."
      ancho={720}
      acciones={<Button label="Guardar" variant="primary" isLoading={enviando} isDisabled={!cambio} onClick={() => void guardar()} />}
    >
      <VStack gap={8}>
        <VStack gap={5}>
          {gratis ? <Banner status="warning" title="Por ahora, solo para probar" description="La clave gratis de NVIDIA no permite atender clientes reales y a veces tarda. Antes de publicarlo, usa Claude u OpenAI." endContent={<Button size="sm" label="Cambiar modelo" href="/agente?parte=conexion" />} /> : null}
          {!inicial.pide_permiso ? <Banner status="warning" title="No estás pidiendo permiso para guardar datos" description="La ley de datos personales lo exige antes de guardar el nombre o el teléfono de alguien." endContent={<Button size="sm" label="Pedirlo" href="/agente?parte=permiso" />} />
            : falta.length ? <Banner status="warning" title="Tu aviso de datos está incompleto" description={`Falta ${enLista.format(falta)}. Es lo que lee el cliente antes de escribir.`} endContent={<Button size="sm" label="Completarlo" href="/agente?parte=permiso" />} /> : null}
          <Switch label="Chat encendido" description="Cualquiera con el enlace o desde tu página puede escribir. Apagado, el botón desaparece." labelPosition="start" labelSpacing="spread" width="100%" value={w.web_activo} onChange={poner('web_activo')} />
          <TextInput label="Texto del botón" description="También es el título del chat." width="100%" value={w.web_titulo} onChange={(v) => poner('web_titulo')(v.slice(0, 30))} status={estado('web_titulo', w.web_titulo)} />
          <HStack gap={6} vAlign="end" wrap="wrap">
            <Field label="Color" inputID="web-color" status={estado('web_color', w.web_color)}>
              <input id="web-color" className="color" type="color" value={w.web_color} onChange={(e) => poner('web_color')(e.target.value)} />
            </Field>
            <VStack gap={1}>
              <Text type="supporting" color="secondary">Así se ve en tu página</Text>
              <span className="boton-web" style={{ background: w.web_color, color: tinta(w.web_color) }}>
                <Icono icon={chatCircleText} size={22} />{w.web_titulo || 'Escríbenos'}
              </span>
            </VStack>
          </HStack>
        </VStack>

        {guardado.web_activo ? (
          <>
            {/^https?:\/\/(localhost|127\.)/.test(sitio) ? <Banner status="info" title="Estás en tu computadora" description="Este código y este enlace solo funcionan aquí. Para tus clientes, cópialos desde tu Kiubo publicado en internet." /> : null}
            <VStack gap={4}>
              <VStack gap={0.5}>
                <Heading level={2}>Ponlo en tu página</Heading>
                <Text color="secondary">Se pega una sola vez. Si después cambias el color o el texto, se actualiza solo en unos minutos.</Text>
              </VStack>
              <CodeBlock code={codigo} hasLanguageLabel={false} isWrapped width="100%" />
              <Card>
                <VStack gap={3}>
                  <Heading level={3}>¿Otra persona maneja tu página?</Heading>
                  <Text className="mensaje-para-copiar">{mensaje}</Text>
                  <HStack><Button label="Copiar el mensaje" onClick={() => void copiar(mensaje)} /></HStack>
                </VStack>
              </Card>
            </VStack>
            <VStack gap={4}>
              <VStack gap={0.5}>
                <Heading level={2}>Compártelo como enlace</Heading>
                <Text color="secondary">Para tu Instagram, tu perfil de Google o un mensaje. No hace falta tener página.</Text>
              </VStack>
              <HStack gap={3} vAlign="center" wrap="wrap">
                <Link href="/chat" isExternalLink>{`${sitio}/chat`}</Link>
                <Button size="sm" label="Copiar el enlace" onClick={() => void copiar(`${sitio}/chat`)} />
              </HStack>
            </VStack>
          </>
        ) : <Text color="secondary">Enciende el chat y guarda. Aquí saldrán el código para tu página y el enlace para compartir.</Text>}
      </VStack>
    </Pantalla>
  );
}

export default function Web({ marco, ...datos }: { marco: DatosMarco; inicial: Agente; sitio: string; gratis: boolean }) {
  return <Marco marco={marco}><Contenido {...datos} /></Marco>;
}
