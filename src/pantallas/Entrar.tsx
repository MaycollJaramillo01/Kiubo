import { useRef, useState } from 'react';
import { actions } from 'astro:actions';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Center } from '@astryxdesign/core/Center';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Entorno, Marca } from '../componentes/Marco.tsx';

export default function Entrar({ falta }: { falta: boolean }) {
  const [clave, setClave] = useState('');
  const [error, setError] = useState(falta ? 'Falta CLAVE_ACCESO en la configuración del servidor.' : '');
  const [enviando, setEnviando] = useState(false);
  const campo = useRef<HTMLDivElement>(null);

  async function entrar() {
    setEnviando(true);
    const { error } = await actions.entrar({ clave }).catch(() => ({ error: { message: 'No hay conexión con el servidor.' } }));
    if (!error) return void (location.href = '/');
    setEnviando(false);
    setError(error.message);
    campo.current?.classList.remove('is-shaking');
    void campo.current?.offsetWidth; // reinicia la animación
    campo.current?.classList.add('is-shaking');
  }
  return (
    <Entorno>
      <Center className="acceso">
        <Card width={360} padding={6}>
          <form onSubmit={(e) => { e.preventDefault(); if (!enviando) void entrar(); }}>
            <VStack gap={5}>
              <HStack gap={2} vAlign="center">
                <Marca lado={28} />
                <Heading level={1}>Entrar en Kiubo</Heading>
              </HStack>
              <div ref={campo} className="t-input">
                <TextInput
                  type="password"
                  label="Contraseña"
                  autoComplete="current-password"
                  width="100%"
                  hasAutoFocus
                  value={clave}
                  onChange={(v) => { setClave(v); setError(''); }}
                  status={error ? { type: 'error', message: error } : undefined}
                />
              </div>
              <Button label="Entrar" type="submit" variant="primary" width="100%" isLoading={enviando} />
            </VStack>
          </form>
        </Card>
      </Center>
    </Entorno>
  );
}
