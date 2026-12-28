import { Heading } from '@astryxdesign/core/Heading';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import type { ReactNode } from 'react';
import { Entorno } from '../componentes/Entorno.tsx';
import { fechaLarga } from '../lib/fechas.ts';
import { contactoDeDatos } from '../lib/permiso.ts';
import type { Agente } from '../lib/tipos.ts';

const Parte = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <VStack gap={2}>
    <Heading level={2}>{titulo}</Heading>
    {children}
  </VStack>
);
const Lista = ({ de }: { de: string[] }) => <ul className="lista">{de.map((x) => <li key={x}><Text>{x}</Text></li>)}</ul>;

// La política que cualquiera puede leer. Lleva lo que pide el artículo 13 del Decreto 1377 de 2013, y los plazos de la Ley 1581 de 2012.
// ponytail: texto base igual para todos los negocios. Hacerlo editable cuando un abogado pida cambiarlo.
export default function Privacidad({ a }: { a: Agente }) {
  const contacto = contactoDeDatos(a);
  return (
    <Entorno>
      <HStack hAlign="center" className="lectura">
        <VStack gap={6} as="main" style={{ maxWidth: 680 }}>
          <VStack gap={1}>
            <Heading level={1}>Cómo cuidamos tus datos</Heading>
            <Text color="secondary">Política de tratamiento de datos personales{a.responsable ? ` de ${a.responsable}` : ''}</Text>
          </VStack>
          <Parte titulo="Quién responde por ellos">
            {a.responsable ? <Lista de={[a.responsable, a.direccion && `Dirección: ${a.direccion}`, a.correo_datos && `Correo: ${a.correo_datos}`, a.telefono_datos && `Teléfono: ${a.telefono_datos}`].filter(Boolean)} /> : <Text>Este negocio todavía no ha completado sus datos.</Text>}
          </Parte>
          <Parte titulo="Qué guardamos y para qué">
            <Text>Guardamos lo que se escribe en el chat y los datos que la persona da: nombre, teléfono, correo, lo que busca y sus citas.</Text>
            <Text>Los usamos para responder las consultas, agendar, confirmar y recordar citas, y dar seguimiento a los pedidos. Si queremos usarlos para otra cosa, pediremos permiso antes.</Text>
          </Parte>
          <Parte titulo="Quién más los trata">
            <Text>El chat lo contesta un asistente con inteligencia artificial. Para funcionar, los mensajes pasan por empresas que contratamos y que pueden estar en otros países: la que redacta las respuestas, la que envía los correos y las que alojan esta página y guardan la información.</Text>
          </Parte>
          <Parte titulo="Tus derechos">
            <Lista de={[
              'Conocer, actualizar y corregir tus datos, gratis.',
              'Pedir prueba del permiso que diste.',
              'Saber para qué los hemos usado.',
              'Retirar el permiso o pedir que los borremos, si ninguna ley ni contrato obliga a conservarlos.',
              'Presentar una queja ante la Superintendencia de Industria y Comercio.',
            ]} />
          </Parte>
          <Parte titulo="Cómo pedirlo">
            <Text>{contacto ? `Escribe ${contacto}` : 'Escribe por este mismo chat'} con tu nombre y lo que necesitas. {a.responsable || 'El negocio'} atiende el pedido.</Text>
            <Text>Las consultas se responden en un máximo de 10 días hábiles, y los reclamos (corregir, borrar o retirar el permiso), en 15. Si hace falta más tiempo, te diremos por qué y cuándo: como mucho, 5 días hábiles más para una consulta y 8 para un reclamo.</Text>
          </Parte>
          <Parte titulo="Datos sensibles y de menores">
            <Text>Nadie está obligado a dar datos sensibles, como los de salud, ni datos de niños, niñas o adolescentes.</Text>
          </Parte>
          <Parte titulo="Desde cuándo vale">
            <Text>{a.politica_desde ? `Desde el ${fechaLarga(a.politica_desde)} de ${a.politica_desde.slice(0, 4)}. ` : ''}Los datos se conservan mientras hagan falta para lo que dice esta página, o hasta que la persona pida borrarlos.</Text>
          </Parte>
        </VStack>
      </HStack>
    </Entorno>
  );
}
