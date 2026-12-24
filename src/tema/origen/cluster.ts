// Tema de la plataforma. Después de cambiarlo, ejecuta: npm run tema
import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';

export const clusterTheme = defineTheme({
  name: 'cluster',
  extends: neutralTheme,
  typography: {
    body: { family: 'var(--fuente-plex)', fallbacks: 'system-ui, sans-serif' },
    heading: { family: 'var(--fuente-plex)', fallbacks: 'system-ui, sans-serif' },
  },
  tokens: {
    // El marco lleva un paso de verde azulado; la hoja de trabajo es blanca.
    '--color-background-body': ['#edf3f3', '#edf3f3'],
    '--color-background-muted': ['#f3f7f7', '#f3f7f7'],
    '--color-border': ['#e1e8e8', '#e1e8e8'],
    '--color-text-primary': ['#121617', '#121617'],
    '--color-text-secondary': ['#566062', '#566062'],
    // El único color fuerte: lo que hace el agente y los datos del embudo.
    '--color-data-categorical-teal': ['#1b6c80', '#1b6c80'],
    '--color-data-teal-1': ['#dcebee', '#dcebee'],
    '--text-supporting-size': '0.8125rem',
    '--radius-inner': '0.25rem',
    '--radius-element': '0.375rem',
    '--radius-container': '0.5rem',
    '--radius-page': '1rem',
    '--radius-chat': '0.875rem',
  },
});
