import { useEffect, useState, type ReactNode } from 'react';
import { isInputError, type ActionError } from 'astro:actions';
import { AlertDialog } from '@astryxdesign/core/AlertDialog';
import { Button } from '@astryxdesign/core/Button';
import { Dialog, DialogHeader } from '@astryxdesign/core/Dialog';
import { HStack, Layout, LayoutContent, LayoutFooter, VStack } from '@astryxdesign/core/Layout';
import { Selector } from '@astryxdesign/core/Selector';
import { useToast } from '@astryxdesign/core/Toast';
import type { Contacto } from '../lib/tipos.ts';

export const dinero = (valor: number, moneda: string) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: moneda, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(valor);

export const contar = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function useCopiar() {
  const avisar = useToast();
  return (texto: string) => navigator.clipboard.writeText(texto).then(() => avisar({ body: 'Copiado.', uniqueID: 'copiado' }), () => avisar({ type: 'error', body: 'No se pudo copiar. Selecciónalo y cópialo a mano.' }));
}

// Si cierra o cambia de pantalla sin guardar, el navegador pregunta antes de perder lo escrito.
export function useAvisoAlSalir(pendiente: boolean) {
  useEffect(() => {
    if (!pendiente) return;
    const preguntar = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', preguntar);
    return () => removeEventListener('beforeunload', preguntar);
  }, [pendiente]);
}

// Envía una acción al servidor y reparte los errores: los de un campo van al campo, el resto a un aviso.
// «campo»: junto a cuál se muestra lo que responda el servidor, cuando la acción es de un solo dato.
export function useEnvio() {
  const avisar = useToast();
  const [errores, setErrores] = useState<Record<string, { aviso: string; valor: unknown }>>({});
  const [enviando, setEnviando] = useState(false);

  // Lleva el cursor al primer campo con error.
  useEffect(() => {
    if (Object.keys(errores).length) document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [errores]);

  async function enviar<D extends object, T>(accion: (datos: D) => Promise<{ data: T | undefined; error: ActionError | undefined }>, datos: D, aviso?: string, campo?: string) {
    setEnviando(true);
    setErrores({});
    const { data, error } = await accion(datos).catch(() => ({ data: undefined, error: { code: 'RED', message: 'No hay conexión con el servidor. No se guardó nada.' } as unknown as ActionError }));
    setEnviando(false);
    if (error?.code === 'UNAUTHORIZED') {
      location.href = '/entrar';
      return { bien: false as const, campos: [] };
    }
    if (error) {
      if (isInputError(error))
        setErrores(Object.fromEntries(Object.entries(error.fields).map(([campo, e]) => [campo, { aviso: String((e as string[])?.[0] ?? 'Revisa este dato'), valor: (datos as Record<string, unknown>)[campo] }])));
      else if (campo && error.code === 'BAD_REQUEST') setErrores({ [campo]: { aviso: error.message, valor: (datos as Record<string, unknown>)[campo] } });
      else avisar({ type: 'error', body: error.message });
      return { bien: false as const, campos: isInputError(error) ? Object.keys(error.fields) : [] };
    }
    if (aviso) avisar({ body: aviso, uniqueID: 'guardado' });
    return { bien: true as const, dato: data as T };
  }
  // El error se quita en cuanto cambia el valor que lo causó.
  const estado = (campo: string, valor: unknown) => {
    const e = errores[campo];
    return e && Object.is(e.valor, valor) ? { type: 'error' as const, message: e.aviso } : undefined;
  };
  return { enviar, estado, enviando };
}

export function Ficha({ titulo, cerrar, guardar, enviando, eliminar, avisoEliminar, ancho = 520, accion = 'Guardar', children }: {
  titulo: string;
  cerrar: () => void;
  guardar: () => void;
  enviando: boolean;
  eliminar?: () => void;
  avisoEliminar?: string;
  ancho?: number;
  accion?: string;
  children: ReactNode;
}) {
  const [confirmar, setConfirmar] = useState(false);
  return (
    <>
      <Dialog isOpen onOpenChange={(abierta) => !abierta && cerrar()} purpose="form" width={ancho} maxHeight="90dvh">
        <Layout
          header={<DialogHeader title={titulo} onOpenChange={() => cerrar()} />}
          content={
            <LayoutContent>
              <form id="ficha" noValidate onSubmit={(e) => { e.preventDefault(); if (!enviando) guardar(); }}>
                <VStack gap={4}>{children}</VStack>
              </form>
            </LayoutContent>
          }
          footer={
            <LayoutFooter>
              <HStack gap={2} hAlign="between">
                {eliminar ? <Button label="Eliminar" variant="ghost" onClick={() => setConfirmar(true)} /> : <span />}
                <HStack gap={2}>
                  <Button label="Cancelar" onClick={cerrar} />
                  <Button label={accion} variant="primary" type="submit" form="ficha" isLoading={enviando} />
                </HStack>
              </HStack>
            </LayoutFooter>
          }
        />
      </Dialog>
      {eliminar ? (
        <AlertDialog
          isOpen={confirmar}
          onOpenChange={setConfirmar}
          title="¿Eliminar para siempre?"
          description={avisoEliminar ?? 'No se puede deshacer.'}
          actionLabel="Eliminar"
          cancelLabel="Cancelar"
          onAction={() => { setConfirmar(false); eliminar(); }}
        />
      ) : null}
    </>
  );
}

export const SelectorContacto = ({ contactos, value, onChange }: { contactos: Pick<Contacto, 'id' | 'nombre' | 'telefono'>[]; value: number | null; onChange: (id: number | null) => void }) => (
  <Selector
    label="Contacto"
    isOptional
    hasClear
    hasSearch
    width="100%"
    placeholder="Sin contacto"
    emptyText="Aún no hay contactos"
    options={contactos.map((c) => ({ value: String(c.id), label: c.nombre, description: c.telefono || undefined }))}
    value={value ? String(value) : null}
    onChange={(v) => onChange(v ? Number(v) : null)}
  />
);
