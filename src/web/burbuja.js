// El botón de chat que se pega en cualquier página. KIUBO lo pone el servidor delante de este texto.
// Vive en su propio rincón (shadow DOM): ni la página le cambia el aspecto, ni él a la página.
(() => {
  if (window.__kiubo) return; // pegado dos veces
  window.__kiubo = true;
  const origen = document.currentScript?.src ? new URL(document.currentScript.src).origin : KIUBO.origen;
  const crear = (etiqueta, atributos = {}) => {
    const e = document.createElement(etiqueta);
    for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, v);
    return e;
  };
  const icono = (d) => {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 22, height: 22, fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) s.setAttribute(k, v);
    p.setAttribute('d', d);
    s.append(p);
    return s;
  };

  function montar() {
    const casa = crear('div', { id: 'kiubo-chat' });
    const raiz = casa.attachShadow({ mode: 'open' });
    const hoja = new CSSStyleSheet();
    hoja.replaceSync(`
      :host { all: initial; }
      * { box-sizing: border-box; }
      .boton { position: fixed; z-index: 2147483001; right: 20px; bottom: calc(20px + env(safe-area-inset-bottom, 0px)); display: flex; align-items: center; gap: 8px; min-height: 52px; padding: 0 20px 0 16px; border: 0; border-radius: 26px; background: ${KIUBO.color}; color: ${KIUBO.tinta}; font: 600 16px/1.2 system-ui, -apple-system, 'Segoe UI', sans-serif; cursor: pointer; box-shadow: 0 6px 20px rgb(0 0 0 / .22); }
      .boton:focus-visible { outline: 3px solid ${KIUBO.color}; outline-offset: 3px; }
      .punto { position: absolute; top: -3px; right: -3px; width: 16px; height: 16px; border-radius: 50%; background: #d92d20; border: 2px solid #fff; }
      .panel { position: fixed; z-index: 2147483000; right: 20px; bottom: calc(84px + env(safe-area-inset-bottom, 0px)); width: 384px; height: min(640px, calc(100dvh - 104px)); border-radius: 16px; overflow: hidden; background: #fff; box-shadow: 0 12px 40px rgb(0 0 0 / .24); transform-origin: bottom right; opacity: 0; transform: scale(.97); visibility: hidden; transition: opacity 150ms cubic-bezier(.22, 1, .36, 1), transform 150ms cubic-bezier(.22, 1, .36, 1), visibility 0s 150ms; }
      .panel[data-abierto] { opacity: 1; transform: none; visibility: visible; transition: opacity 250ms cubic-bezier(.22, 1, .36, 1), transform 250ms cubic-bezier(.22, 1, .36, 1); }
      iframe { display: block; width: 100%; height: 100%; border: 0; }
      [hidden] { display: none !important; }
      @media (max-width: 480px) { .panel { inset: 0; width: auto; height: auto; border-radius: 0; } .panel[data-abierto] + .boton { display: none; } }
      @media (prefers-reduced-motion: reduce) { .panel, .panel[data-abierto] { transition: none; } }
    `);
    raiz.adoptedStyleSheets = [hoja];

    const panel = crear('div', { class: 'panel' });
    const boton = crear('button', { class: 'boton', type: 'button', 'aria-expanded': 'false' });
    const punto = crear('span', { class: 'punto', hidden: '' });
    const texto = crear('span');
    raiz.append(panel, boton);
    let marco;
    const pintar = (abierto) => {
      texto.textContent = abierto ? 'Cerrar' : KIUBO.titulo;
      boton.replaceChildren(icono(abierto ? 'M6 6l12 12M18 6L6 18' : 'M21 12a8 8 0 0 1-8 8H4l1.8-3.2A8 8 0 1 1 21 12z'), texto, punto);
      boton.setAttribute('aria-expanded', String(abierto));
      boton.removeAttribute('aria-label');
    };
    const poner = (abierto) => {
      // El chat no se carga hasta que alguien lo abre: tu página no se hace más lenta.
      if (abierto && !marco) {
        marco = crear('iframe', { title: KIUBO.titulo, src: `${origen}/chat` });
        marco.addEventListener('load', () => marco.focus());
        panel.append(marco);
      }
      panel.toggleAttribute('data-abierto', abierto);
      punto.hidden = true;
      pintar(abierto);
      if (abierto) marco.focus();
      else boton.focus();
    };
    pintar(false);
    boton.addEventListener('click', () => poner(!panel.hasAttribute('data-abierto')));
    addEventListener('keydown', (e) => e.key === 'Escape' && panel.hasAttribute('data-abierto') && poner(false));
    addEventListener('message', (e) => {
      if (e.origin !== origen || e.source !== marco?.contentWindow) return;
      if (e.data === 'kiubo:cerrar') poner(false);
      if (e.data === 'kiubo:nuevo' && !panel.hasAttribute('data-abierto')) {
        punto.hidden = false;
        boton.setAttribute('aria-label', `${KIUBO.titulo}. Tienes un mensaje nuevo`);
      }
    });
    document.body.append(casa);
  }
  if (document.body) montar();
  else addEventListener('DOMContentLoaded', montar);
})();
