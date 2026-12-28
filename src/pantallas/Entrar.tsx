import { useRef, useState } from 'react';
import { actions } from 'astro:actions';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Center } from '@astryxdesign/core/Center';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Entorno } from '../componentes/Entorno.tsx';
import { Marca } from '../componentes/Marco.tsx';
import { MINIMO_CLAVE } from '../lib/tipos.ts';

// `estreno`: todavía no hay contraseña, así que la crea quien abre la página por primera vez.
export default function Entrar({ estreno }: { estreno: boolean }) {
  const [clave, setClave] = useState('');
  const [otraVez, setOtraVez] = useState('');
  const [codigo, setCodigo] = useState('');
  const [pideCodigo, setPideCodigo] = useState(false);
  const [error, setError] = useState<{ aviso: string; repetida?: boolean }>();
  const [enviando, setEnviando] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);

  async function enviar() {
    if (estreno && [...clave].length < MINIMO_CLAVE) return fallar(`Usa ${MINIMO_CLAVE} letras o más. Una frase corta sirve.`);
    if (estreno && clave !== otraVez) return fallar('No es igual a la primera. Escríbela otra vez.', true);
    setEnviando(true);
    const { data, error } = await actions[estreno ? 'estrenar' : 'entrar']({ clave, codigo }).catch(() => ({ data: undefined, error: { message: 'No hay conexión con el servidor.' } }));
    if (!error && !data?.pideCodigo) return void (location.href = '/');
    setEnviando(false);
    setCodigo('');
    if (!error) return setPideCodigo(true);
    fallar(error.message);
  }
  function fallar(aviso: string, repetida = false) {
    setError({ aviso, repetida });
    const campo = formulario.current?.querySelectorAll<HTMLElement>('.t-input')[repetida ? 1 : 0];
    campo?.classList.remove('is-shaking');
    void campo?.offsetWidth; // reinicia la animación
    campo?.classList.add('is-shaking');
    campo?.querySelector('input')?.focus();
  }
  const estado = (repetida: boolean) => (error && !!error.repetida === repetida ? { type: 'error' as const, message: error.aviso } : undefined);

  return (
    <Entorno>
      <Center className="acceso">
        <Card width={360} padding={6}>
          <form ref={formulario} onSubmit={(e) => { e.preventDefault(); if (!enviando) void enviar(); }}>
            <VStack gap={5}>
              <VStack gap={2}>
                <HStack gap={2} vAlign="center">
                  <Marca lado={28} />
                  <Heading level={1}>{estreno ? 'Crea tu contraseña' : pideCodigo ? 'Escribe tu código' : 'Entrar en Kiubo'}</Heading>
                </HStack>
                {estreno ? <Text color="secondary">Con ella vas a entrar siempre a Kiubo. Guárdala bien: solo la sabes tú.</Text> : null}
              </VStack>
              {pideCodigo ? (
                <div className="t-input">
                  <TextInput
                    key="codigo"
                    label="Código de tu celular"
                    description="Las seis cifras de tu aplicación, o uno de los códigos que guardaste."
                    autoComplete="one-time-code"
                    placeholder="123 456"
                    width="100%"
                    hasAutoFocus
                    value={codigo}
                    onChange={(v) => { setCodigo(v); setError(undefined); }}
                    status={estado(false)}
                  />
                </div>
              ) : (
              <div className="t-input">
                <TextInput
                  key="clave"
                  type="password"
                  label="Contraseña"
                  description={estreno ? `${MINIMO_CLAVE} letras o más. Una frase corta sirve.` : undefined}
                  autoComplete={estreno ? 'new-password' : 'current-password'}
                  width="100%"
                  hasAutoFocus
                  value={clave}
                  onChange={(v) => { setClave(v); setError(undefined); }}
                  status={estado(false)}
                />
              </div>
              )}
              {estreno ? (
                <div className="t-input">
                  <TextInput type="password" label="Escríbela otra vez" autoComplete="new-password" width="100%" value={otraVez} onChange={(v) => { setOtraVez(v); setError(undefined); }} status={estado(true)} />
                </div>
              ) : null}
              <Button label={estreno ? 'Crear y entrar' : 'Entrar'} type="submit" variant="primary" width="100%" isLoading={enviando} />
              {pideCodigo ? <Button label="Volver a la contraseña" variant="ghost" width="100%" onClick={() => { setPideCodigo(false); setClave(''); setError(undefined); }} /> : null}
            </VStack>
          </form>
        </Card>
      </Center>
    </Entorno>
  );
}
