import { Icono } from './Icono.tsx';
import x from '@iconify-icons/ph/x';
import arrowDown from '@iconify-icons/ph/arrow-down';
import arrowUp from '@iconify-icons/ph/arrow-up';
import { useEffect, useRef, type ReactNode } from 'react';
import { Button } from '@astryxdesign/core/Button';
import { Heading } from '@astryxdesign/core/Heading';
import { IconButton } from '@astryxdesign/core/IconButton';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';

// Una lista que se escribe en pantalla: añadir, quitar y, si importa el orden, mover.
export function Filas<T>({ titulo, detalle, nombre, anadir, vacia, tope, ordenable, filas, onChange, children }: {
  titulo: string;
  detalle: string;
  nombre: string; // «Paso», para los nombres accesibles
  anadir: string;
  vacia: T;
  tope: number;
  ordenable?: boolean;
  filas: T[];
  onChange: (filas: T[]) => void;
  children: (fila: T, poner: (fila: T) => void, n: number) => ReactNode;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const nueva = useRef(false);
  // Al añadir, el cursor pasa a la fila nueva.
  useEffect(() => {
    if (!nueva.current) return;
    nueva.current = false;
    [...(caja.current?.querySelectorAll('[data-fila]') ?? [])].at(-1)?.querySelector<HTMLElement>('input, textarea')?.focus();
  }, [filas.length]);
  const mover = (n: number, a: number) => {
    const copia = [...filas];
    [copia[n], copia[a]] = [copia[a], copia[n]];
    onChange(copia);
  };

  return (
    <VStack gap={5} ref={caja} className="filas">
      <VStack gap={0.5}>
        <Heading level={2}>{titulo}</Heading>
        <Text color="secondary">{detalle}</Text>
      </VStack>
      {filas.map((fila, n) => (
        <div key={n} className="fila" data-fila role="group" aria-label={`${nombre} ${n + 1}`}>
          <VStack gap={2}>{children(fila, (f) => onChange(filas.map((x, i) => (i === n ? f : x))), n)}</VStack>
          <HStack gap={0}>
            {ordenable ? (
              <>
                <IconButton size="sm" variant="ghost" label={`Subir ${nombre.toLowerCase()} ${n + 1}`} icon={<Icono icon={arrowUp} />} isDisabled={n === 0} onClick={() => mover(n, n - 1)} />
                <IconButton size="sm" variant="ghost" label={`Bajar ${nombre.toLowerCase()} ${n + 1}`} icon={<Icono icon={arrowDown} />} isDisabled={n === filas.length - 1} onClick={() => mover(n, n + 1)} />
              </>
            ) : null}
            <IconButton size="sm" variant="ghost" label={`Quitar ${nombre.toLowerCase()} ${n + 1}`} icon={<Icono icon={x} />} onClick={() => onChange(filas.filter((_, i) => i !== n))} />
          </HStack>
        </div>
      ))}
      <HStack>
        <Button label={anadir} isDisabled={filas.length >= tope} tooltip={filas.length >= tope ? `El máximo es ${tope}` : undefined} onClick={() => { nueva.current = true; onChange([...filas, vacia]); }} />
      </HStack>
    </VStack>
  );
}
