import { useEffect, useRef, useState } from 'react';
import { actions } from 'astro:actions';
import { CheckboxList, CheckboxListItem } from '@astryxdesign/core/CheckboxList';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { TextInput } from '@astryxdesign/core/TextInput';
import { useToast } from '@astryxdesign/core/Toast';
import { clave, enlacesDe, sinRepetir, textoDeHtml } from '../lib/leer.ts';
import { contar, Ficha, useEnvio } from './Ficha.tsx';

export interface Traido { titulo: string; contenido: string; origen: string }

// «DOMParser» crea un documento muerto: no ejecuta nada de la página ni descarga sus imágenes.
const abrir = (html: string) => new DOMParser().parseFromString(html, 'text/html');
const POCO = 'Esa página casi no tiene texto que podamos leer. Cópialo y pégalo en un tema.';

export function TraerPagina({ cerrar, traer }: { cerrar: () => void; traer: (paginas: Traido[]) => void }) {
  const [url, setUrl] = useState('');
  const [paginas, setPaginas] = useState<{ url: string; nombre: string }[]>([]);
  const [elegidas, setElegidas] = useState<string[]>([]);
  const [leidas, setLeidas] = useState(-1);
  const [aviso, setAviso] = useState('');
  const { enviar, estado, enviando } = useEnvio();
  const avisar = useToast();
  const textos = useRef(new Map<string, string>());
  const abierta = useRef(true);
  useEffect(() => { abierta.current = true; return () => { abierta.current = false; }; }, []);

  async function buscar() {
    if (!url.trim()) return setAviso('Escribe la dirección de tu página');
    const r = await enviar(actions.articulos.leerPagina, { url }, undefined, 'url');
    if (!r.bien) return;
    const doc = abrir(r.dato.html);
    const otras = enlacesDe(doc, r.dato.url);
    const nombre = doc.title.replace(/\s+/g, ' ').trim().slice(0, 160) || clave(r.dato.url);
    const texto = textoDeHtml(doc);
    if (texto.length < 60 && !otras.length) return setAviso(POCO);
    textos.current = new Map([[r.dato.url, texto]]);
    setPaginas([{ url: r.dato.url, nombre }, ...otras]);
    setElegidas([r.dato.url, ...otras.slice(0, 9).map((p) => p.url)]);
  }

  async function leer() {
    if (!elegidas.length) return setAviso('Elige al menos una página');
    const cola = elegidas.filter((u) => !textos.current.has(u));
    setLeidas(elegidas.length - cola.length);
    // De tres en tres, para no cargar tu página.
    await Promise.all([1, 2, 3].map(async () => {
      for (let u = cola.shift(); u && abierta.current; u = cola.shift()) {
        const { data } = await actions.articulos.leerPagina({ url: u }).catch(() => ({ data: undefined }));
        if (data) textos.current.set(u, textoDeHtml(abrir(data.html)));
        setLeidas((n) => n + 1);
      }
    }));
    if (!abierta.current) return;
    const suyas = paginas.filter((p) => elegidas.includes(p.url));
    const limpios = sinRepetir(suyas.map((p) => textos.current.get(p.url) ?? ''));
    const buenas = suyas.map((p, i) => ({ titulo: p.nombre, contenido: limpios[i], origen: p.url })).filter((p) => p.contenido);
    setLeidas(-1);
    if (!buenas.length) return setAviso(POCO);
    if (buenas.length < suyas.length) avisar({ type: 'error', body: `Sin texto que leer: ${suyas.filter((p) => !buenas.some((b) => b.origen === p.url)).map((p) => p.nombre).join(', ')}.` });
    traer(buenas);
  }

  const leyendo = leidas >= 0;
  const error = (texto: string) => (texto ? { type: 'error' as const, message: texto } : undefined);
  return (
    <Ficha titulo="Traer mi página web" cerrar={cerrar} enviando={enviando || leyendo} guardar={paginas.length ? leer : buscar} accion={paginas.length ? `Traer ${contar(elegidas.length, 'página', 'páginas')}` : 'Buscar'}>
      <TextInput
        label="Dirección de tu página"
        placeholder="Ej.: www.tunegocio.com"
        width="100%"
        hasAutoFocus
        hasSpellCheck={false}
        isDisabled={leyendo}
        value={url}
        onChange={(v) => { setUrl(v.slice(0, 2000)); setPaginas([]); setAviso(''); }}
        status={estado('url', url) ?? error(paginas.length ? '' : aviso)}
      />
      {paginas.length ? (
        <CheckboxList
          label="Páginas que encontramos"
          description="Elige las que hablan de precios, horarios y servicios."
          width="100%"
          density="compact"
          isDisabled={leyendo}
          value={elegidas}
          onChange={(v) => { setElegidas(v); setAviso(''); }}
          status={error(aviso)}
        >
          {paginas.map((p) => <CheckboxListItem key={p.url} value={p.url} label={p.nombre} description={clave(p.url)} />)}
        </CheckboxList>
      ) : null}
      {leyendo ? <ProgressBar label={`Leyendo ${contar(elegidas.length, 'página', 'páginas')}`} value={leidas} max={elegidas.length} /> : null}
    </Ficha>
  );
}
