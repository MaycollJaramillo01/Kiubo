import { Icono } from '../componentes/Icono.tsx';
import arrowCounterClockwise from '@iconify-icons/ph/arrow-counter-clockwise';
import x from '@iconify-icons/ph/x';
import { useEffect, useState, type CSSProperties } from 'react';
import { EmptyState } from '@astryxdesign/core/EmptyState';
import { Charla } from '../componentes/Charla.tsx';
import { Entorno } from '../componentes/Entorno.tsx';
import { tinta } from '../lib/web.ts';

// El chat que ve un cliente. Va dentro de tu página, o solo si se abre el enlace.
export default function Visita({ abierto, titulo, agente, color, ...charla }: { abierto: boolean; titulo: string; agente: string; color: string; saludo: string; aviso: string; hoy: string }) {
  const [dentro, setDentro] = useState(false);
  const cerrar = () => parent.postMessage('kiubo:cerrar', '*');
  useEffect(() => {
    if (parent === window) return;
    setDentro(true);
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && cerrar();
    addEventListener('keydown', tecla);
    return () => removeEventListener('keydown', tecla);
  }, []);
  return (
    <Entorno>
      <main className="visita" style={{ '--marca': color, '--marca-tinta': tinta(color) } as CSSProperties}>
        {abierto ? (
          <Charla
            agente={agente}
            {...charla}
            cabecera={({ reiniciar, sinEmpezar }) => (
              <header className="visita-cabecera">
                <h1>{titulo}</h1>
                {sinEmpezar ? null : <button type="button" onClick={reiniciar} aria-label="Empezar una conversación nueva" title="Empezar de nuevo"><Icono icon={arrowCounterClockwise} /></button>}
                {dentro ? <button type="button" onClick={cerrar} aria-label="Cerrar el chat" title="Cerrar"><Icono icon={x} /></button> : null}
              </header>
            )}
          />
        ) : <EmptyState headingLevel={1} title="Este chat está cerrado por ahora" description="Vuelve a intentarlo más tarde." />}
      </main>
    </Entorno>
  );
}
