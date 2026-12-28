import { useRef, useState, type KeyboardEvent } from 'react';
import { actions } from 'astro:actions';
import { Button } from '@astryxdesign/core/Button';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { Heading } from '@astryxdesign/core/Heading';
import { VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Entorno } from '../componentes/Entorno.tsx';
import { Marca } from '../componentes/Marco.tsx';
import { MINIMO_CLAVE } from '../lib/tipos.ts';

type Estado = { type: 'error' | 'warning' | 'success'; message: string };

// Sin corrector: si la contraseña se ve, el navegador no debe revisarla ni enviarla.
function Clave({ label, nueva, foco, valor, onChange, visible, onVer, estado, ayuda }: {
  label: string; nueva: boolean; foco?: boolean; valor: string; onChange: (v: string) => void; visible: boolean; onVer?: () => void; estado?: Estado; ayuda?: string;
}) {
  return (
    <div className="t-input">
      <TextInput
        label={label}
        description={ayuda}
        type={visible ? 'text' : 'password'}
        autoComplete={nueva ? 'new-password' : 'current-password'}
        autoCapitalize="none"
        hasAutoCorrect={false}
        hasSpellCheck={false}
        size="lg"
        width="100%"
        hasAutoFocus={foco}
        value={valor}
        onChange={onChange}
        status={estado}
      />
      {onVer ? <Button className="ver-clave" size="sm" variant="ghost" label={visible ? 'Ocultar' : 'Mostrar'} aria-label={visible ? 'Ocultar la contraseña' : 'Mostrar la contraseña'} onClick={onVer} /> : null}
    </div>
  );
}

// «Kiubo» viene de «¿qué hubo?»: al entrar ves lo que pasó mientras no estabas. La conversación es inventada.
const Anoche = () => (
  <aside className="acceso-anoche">
    <p className="acceso-nombre"><Marca lado={28} />Kiubo</p>
    <div>
      <p className="acceso-frase">¿Qué hubo mientras no estabas?</p>
      <p className="acceso-detalle">Kiubo contesta a tus clientes y les reserva la cita, también de noche.</p>
    </div>
    <figure className="acceso-charla">
      <p className="hora">Martes, 10:42 p. m.</p>
      <p className="cliente">Buenas, ¿todavía atienden? Necesito un corte para mañana.</p>
      <p className="agente">Ya cerramos, pero te la reservo ahora mismo. Mañana hay a las 9:00 y a las 11:00. ¿Cuál prefieres?</p>
      <p className="cliente">A las 9. Soy Laura Restrepo.</p>
      <p className="reserva"><strong>Miércoles, 9:00 a. m.</strong>Laura Restrepo, corte. Por confirmar.</p>
      <figcaption>Conversación de ejemplo</figcaption>
    </figure>
  </aside>
);

// `estreno`: todavía no hay contraseña, así que la crea quien abre la página por primera vez.
export default function Entrar({ estreno }: { estreno: boolean }) {
  const [clave, setClave] = useState('');
  const [otraVez, setOtraVez] = useState('');
  const [codigo, setCodigo] = useState('');
  const [pideCodigo, setPideCodigo] = useState(false);
  const [error, setError] = useState<{ aviso: string; repetida?: boolean }>();
  const [enviando, setEnviando] = useState(false);
  const [visible, setVisible] = useState(false);
  const [mayusculas, setMayusculas] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);

  async function enviar() {
    if (estreno && [...clave].length < MINIMO_CLAVE) return fallar(`Usa ${MINIMO_CLAVE} letras o más. Una frase corta sirve.`);
    if (estreno && clave !== otraVez) return fallar('No es igual a la primera. Escríbela otra vez.', true);
    setVisible(false);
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
  const estado = (repetida: boolean): Estado | undefined => (error && !!error.repetida === repetida ? { type: 'error', message: error.aviso } : undefined);
  const largaBien = [...clave].length >= MINIMO_CLAVE;
  const aviso: Estado | undefined = mayusculas ? { type: 'warning', message: 'Tienes las mayúsculas activadas.' } : estreno && largaBien ? { type: 'success', message: 'Buen largo.' } : undefined;

  return (
    <Entorno>
      <div className="acceso">
        <main className="acceso-entrada">
          <form
            ref={formulario}
            onSubmit={(e) => { e.preventDefault(); if (!enviando) void enviar(); }}
            onKeyUp={(e: KeyboardEvent) => setMayusculas(!!e.getModifierState?.('CapsLock'))}
          >
            <VStack gap={6} key={pideCodigo ? 'codigo' : 'clave'} className="t-paso">
              <VStack gap={2}>
                <Heading level={1} type="display-2">{estreno ? 'Crea tu contraseña' : pideCodigo ? 'Escribe tu código' : 'Entra en Kiubo'}</Heading>
                {estreno ? <Text color="secondary">Con ella vas a entrar siempre a Kiubo. Guárdala bien: solo la sabes tú.</Text> : null}
              </VStack>
              {pideCodigo ? (
                <div className="t-input">
                  <TextInput
                    label="Código de tu celular"
                    description="Las seis cifras de tu aplicación, o uno de los códigos que guardaste."
                    autoComplete="one-time-code"
                    placeholder="123 456"
                    size="lg"
                    width="100%"
                    hasAutoFocus
                    value={codigo}
                    onChange={(v) => { setCodigo(v); setError(undefined); }}
                    status={estado(false)}
                  />
                </div>
              ) : (
                <Clave label="Contraseña" ayuda={estreno ? `${MINIMO_CLAVE} letras o más. Una frase corta sirve.` : undefined} nueva={estreno} foco valor={clave} onChange={(v) => { setClave(v); setError(undefined); }} visible={visible} onVer={() => setVisible((v) => !v)} estado={estado(false) ?? aviso} />
              )}
              {estreno ? (
                <Clave label="Escríbela otra vez" nueva valor={otraVez} onChange={(v) => { setOtraVez(v); setError(undefined); }} visible={visible} estado={estado(true) ?? (largaBien && clave === otraVez ? { type: 'success', message: 'Son iguales.' } : undefined)} />
              ) : null}
              <VStack gap={3}>
                <Button label={estreno ? 'Crear y entrar' : 'Entrar'} type="submit" variant="primary" size="lg" width="100%" isLoading={enviando} />
                {pideCodigo
                  ? <Button label="Volver a la contraseña" variant="ghost" size="lg" width="100%" onClick={() => { setPideCodigo(false); setClave(''); setError(undefined); }} />
                  : <Text type="supporting" color="secondary">Tu sesión queda abierta 30 días en este equipo.</Text>}
              </VStack>
              {estreno || pideCodigo ? null : (
                <Collapsible trigger={<span className="olvido">¿Olvidaste la contraseña?</span>} defaultIsOpen={false}>
                  <Text color="secondary">No se puede recuperar, pero sí poner una nueva. Lo hace quien instaló tu Kiubo, con la variable CLAVE_ACCESO.</Text>
                </Collapsible>
              )}
            </VStack>
          </form>
        </main>
        <Anoche />
      </div>
    </Entorno>
  );
}
