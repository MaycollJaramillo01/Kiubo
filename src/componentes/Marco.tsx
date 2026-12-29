import { Icono } from './Icono.tsx';
import fadersHorizontal from '@iconify-icons/ph/faders-horizontal';
import signOut from '@iconify-icons/ph/sign-out';
import bellSimpleRinging from '@iconify-icons/ph/bell-simple-ringing';
import books from '@iconify-icons/ph/books';
import calendarDots from '@iconify-icons/ph/calendar-dots';
import chats from '@iconify-icons/ph/chats';
import browser from '@iconify-icons/ph/browser';
import sunHorizon from '@iconify-icons/ph/sun-horizon';
import shieldCheck from '@iconify-icons/ph/shield-check';
import addressBook from '@iconify-icons/ph/address-book';
import funnelSimple from '@iconify-icons/ph/funnel-simple';
import type { ReactNode } from 'react';
import { actions } from 'astro:actions';
import { AppShell } from '@astryxdesign/core/AppShell';
import { Badge } from '@astryxdesign/core/Badge';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, Layout, LayoutContent, LayoutHeader, VStack } from '@astryxdesign/core/Layout';
import { SideNav, SideNavHeading, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { Text } from '@astryxdesign/core/Text';
import { Entorno } from './Entorno.tsx';
import type { Marco as DatosMarco } from '../lib/tipos.ts';

const GESTION = [
  { ruta: '/', nombre: 'Hoy', icono: sunHorizon },
  { ruta: '/conversaciones', nombre: 'Conversaciones', icono: chats },
  { ruta: '/contactos', nombre: 'Contactos', icono: addressBook },
  { ruta: '/embudo', nombre: 'Embudo', icono: funnelSimple },
  { ruta: '/calendario', nombre: 'Calendario', icono: calendarDots },
  { ruta: '/recordatorios', nombre: 'Recordatorios', icono: bellSimpleRinging },
];
const CUENTA = { ruta: '/seguridad', nombre: 'Seguridad y datos', icono: shieldCheck };
const AGENTE = [
  { ruta: '/agente', nombre: 'Creación', icono: fadersHorizontal },
  { ruta: '/conocimiento', nombre: 'Conocimiento', icono: books },
  { ruta: '/web', nombre: 'Chat para tu página', icono: browser },
];

export const Marca = ({ lado = 24 }: { lado?: number }) => (
  <svg className="marca" width={lado} height={lado} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="8" cy="7.5" r="4.5" />
    <circle cx="17.5" cy="9.5" r="3" />
    <circle cx="12.5" cy="17.5" r="4" />
  </svg>
);

export function Marco({ marco, children }: { marco: DatosMarco; children: ReactNode }) {
  const enlace = ({ ruta, nombre, icono }: (typeof GESTION)[number]) => (
    <SideNavItem
      key={ruta}
      href={ruta}
      label={nombre}
      icon={<Icono icon={icono} />}
      isSelected={marco.ruta === ruta}
      endContent={ruta === '/conversaciones' && marco.esperan ? <Badge variant="warning" label={`${marco.esperan} en espera`} /> : undefined}
    />
  );
  return (
    <Entorno>
      <AppShell
        sideNav={
          <SideNav
            header={<SideNavHeading heading="Kiubo" icon={<Marca />} headingHref="/" />}
            footer={
              <>
                {enlace(CUENTA)}
                <SideNavItem
                  label="Salir"
                  icon={<Icono icon={signOut} />}
                  onClick={async () => {
                    await actions.salir({});
                    location.href = '/entrar';
                  }}
                />
              </>
            }
          >
            <SideNavSection title="Gestión" isHeaderHidden>{GESTION.map(enlace)}</SideNavSection>
            <SideNavSection title="Agente">{AGENTE.map(enlace)}</SideNavSection>
          </SideNav>
        }
      >
        {children}
      </AppShell>
    </Entorno>
  );
}

// Título, una línea con el dato importante, acciones a la derecha y el contenido debajo.
export function Pantalla({ titulo, detalle, acciones, relleno = 4, ancho, fin, children }: {
  titulo: string;
  detalle?: ReactNode;
  acciones?: ReactNode;
  relleno?: 0 | 4;
  ancho?: number;
  fin?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Layout
      height="fill"
      contentWidth={ancho}
      header={
        <LayoutHeader hasDivider>
          <HStack hAlign="between" vAlign="center" gap={3} wrap="wrap">
            <VStack gap={0.5}>
              <Heading level={1}>{titulo}</Heading>
              {detalle ? <Text color="secondary">{detalle}</Text> : null}
            </VStack>
            {acciones ? <HStack gap={2} vAlign="center" wrap="wrap">{acciones}</HStack> : null}
          </HStack>
        </LayoutHeader>
      }
      content={<LayoutContent padding={relleno}>{children}</LayoutContent>}
      end={fin}
    />
  );
}

// Un trozo de una pantalla larga: título, para qué sirve y lo demás.
export const Parte = ({ titulo, detalle, children }: { titulo: string; detalle: string; children: ReactNode }) => (
  <VStack gap={4}>
    <VStack gap={0.5}>
      <Heading level={2}>{titulo}</Heading>
      <Text color="secondary">{detalle}</Text>
    </VStack>
    {children}
  </VStack>
);
