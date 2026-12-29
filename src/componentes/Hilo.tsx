import type { ReactNode } from 'react';
import { ChatMessage, ChatMessageBubble, ChatMessageList, ChatMessageMetadata, ChatSystemMessage } from '@astryxdesign/core/Chat';
import { Text } from '@astryxdesign/core/Text';
import { cuando, dia, hora } from '../lib/fechas.ts';
import type { Mensaje } from '../lib/tipos.ts';

// Los mensajes de una conversación. `yo` es el lado que se ve a la derecha.
export function Hilo({ mensajes, yo, cliente, agente = 'Agente', hoy, pensando, vacio }: {
  mensajes: Mensaje[];
  yo: 'cliente' | 'equipo';
  cliente: string;
  agente?: string;
  hoy: string;
  pensando?: boolean;
  vacio?: ReactNode;
}) {
  const nombres = { cliente, agente, persona: yo === 'equipo' ? 'Tú' : 'Equipo' };
  return (
    <ChatMessageList isStreaming={pensando} emptyState={vacio} align="top">
      {mensajes.map((m) =>
        m.autor === 'sistema' ? (
          <ChatSystemMessage key={m.id}>{m.texto}</ChatSystemMessage>
        ) : (
          <ChatMessage key={m.id} aria-label={`Mensaje de ${nombres[m.autor]}`} sender={(m.autor === 'cliente') === (yo === 'cliente') ? 'user' : 'assistant'} name={nombres[m.autor]}>
            <ChatMessageBubble metadata={<ChatMessageMetadata timestamp={dia(m.creado) === dia(hoy) ? hora(m.creado) : `${cuando(m.creado, hoy)}, ${hora(m.creado)}`} />}>
              {m.foto && <a href={m.foto} target="_blank" rel="noreferrer"><img src={m.foto} alt={m.texto} loading="lazy" referrerPolicy="no-referrer" style={{ maxWidth: '100%', maxHeight: '18rem', objectFit: 'contain' }} /></a>}
              <Text style={{ whiteSpace: 'pre-wrap' }}>{m.texto}</Text>
            </ChatMessageBubble>
          </ChatMessage>
        ),
      )}
      {pensando ? (
        <ChatMessage key="pensando" sender="assistant" name={agente}>
          <ChatMessageBubble variant="ghost">
            <span className="t-shimmer" data-text="Escribiendo…">Escribiendo…</span>
          </ChatMessageBubble>
        </ChatMessage>
      ) : null}
    </ChatMessageList>
  );
}
