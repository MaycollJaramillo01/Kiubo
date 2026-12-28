import type { ReactNode } from 'react';
import { InternationalizationProvider } from '@astryxdesign/core/i18n';
import { LayerProvider } from '@astryxdesign/core/Layer';
import { Theme } from '@astryxdesign/core/theme';
import es from '@astryxdesign/core/locales/es-ES.generated.js';
import { clusterTheme } from '../tema/cluster.js';

// Tema e idioma. Aparte del menú, para que el chat de tu página no lo cargue.
export const Entorno = ({ children }: { children: ReactNode }) => (
  <InternationalizationProvider locale="es-ES" messages={{ 'es-ES': es }}>
    <Theme theme={clusterTheme} mode="light">
      <LayerProvider>{children}</LayerProvider>
    </Theme>
  </InternationalizationProvider>
);
