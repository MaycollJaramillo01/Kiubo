import type { ReactNode } from 'react';
import { actions } from 'astro:actions';
import { AppShell } from '@astryxdesign/core/AppShell';
import { Badge } from '@astryxdesign/core/Badge';
import { Heading } from '@astryxdesign/core/Heading';
import { HStack, Layout, LayoutContent, LayoutHeader, VStack } from '@astryxdesign/core/Layout';
import { SideNav, SideNavHeading, SideNavItem, SideNavSection } from '@astryxdesign/core/SideNav';
import { Text } from '@astryxdesign/core/Text';
import {
  AdjustmentsHorizontalIcon, ArrowRightStartOnRectangleIcon, BellIcon, BookOpenIcon, CalendarDaysIcon,
  ChatBubbleLeftRightIcon, CodeBracketIcon, HomeIcon, ShieldCheckIcon, UsersIcon, ViewColumnsIcon,
} from '@heroicons/react/24/outline';
import { Entorno } from './Entorno.tsx';
import type { Marco as DatosMarco } from '../lib/tipos.ts';

const GESTION = [
  { ruta: '/', nombre: 'Hoy', icono: HomeIcon },
  { ruta: '/conversaciones', nombre: 'Conversaciones', icono: ChatBubbleLeftRightIcon },
  { ruta: '/contactos', nombre: 'Contactos', icono: UsersIcon },
  { ruta: '/embudo', nombre: 'Embudo', icono: ViewColumnsIcon },
  { ruta: '/calendario', nombre: 'Calendario', icono: CalendarDaysIcon },
  { ruta: '/recordatorios', nombre: 'Recordatorios', icono: BellIcon },
];
const CUENTA = { ruta: '/seguridad', nombre: 'Seguridad y datos', icono: ShieldCheckIcon };
const AGENTE = [
  { ruta: '/agente', nombre: 'Creación', icono: AdjustmentsHorizontalIcon },
  { ruta: '/conocimiento', nombre: 'Conocimiento', icono: BookOpenIcon },
  { ruta: '/web', nombre: 'Chat para tu página', icono: CodeBracketIcon },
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
      icon={icono}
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
                  icon={ArrowRightStartOnRectangleIcon}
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
