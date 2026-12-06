// Prototipo visual de diseño (Entrega 1 · Parte A · ESCÁNER) — NO es código de producto.
// Se inyecta sobre la app en vivo únicamente para capturar maquetas fieles a píxel en 360×640, 395×741 y 412×915
// en las dos pieles (interfaz y objeto) sin modificar ningún archivo en docs/.
(function () {
  'use strict';
  const style = document.createElement('style');
  style.id = 'proto-a-css';
  style.textContent = `
    .proto-seg {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 2px;
      border-radius: 999px;
      background: rgba(128,128,128,.20);
      font-size: 11px;
      font-weight: 800;
      letter-spacing: .04em;
    }
    .proto-seg button {
      border: 0 !important;
      background: transparent !important;
      color: inherit !important;
      padding: 6px 11px !important;
      border-radius: 999px !important;
      font: inherit !important;
      cursor: pointer;
      opacity: .72;
      line-height: 1 !important;
      min-height: 0 !important;
      box-shadow: none !important;
    }
    .proto-seg button.is-on {
      background: var(--si-acento, var(--flip-acento, #008048)) !important;
      color: var(--si-sobre-acento, var(--flip-tinta-acento, #FFF5E4)) !important;
      opacity: 1 !important;
    }
    .proto-clon-modo {
      display: inline-flex;
      align-items: center;
      height: 28px;
      padding: 0 10px;
      border-radius: 999px;
      border: 0;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: .04em;
      background: var(--si-acento, var(--flip-acento, #008048));
      color: var(--si-sobre-acento, var(--flip-tinta-acento, #FFF5E4));
      white-space: nowrap;
      flex: 0 0 auto;
    }
    .tex-carta-entera .tex-mini {
      background-size: contain !important;
      background-repeat: no-repeat !important;
      background-position: center !important;
      background-color: #191c18 !important;
    }
    .tex-carta-entera .tex-sello {
      display: none !important;
    }
    .tex-sello-pagina {
      position: absolute;
      top: 6px;
      left: 6px;
      padding: 3px 7px;
      border-radius: 999px;
      font-size: 9px;
      font-weight: 800;
      letter-spacing: .05em;
      background: #008048;
      color: #FFF5E4;
      pointer-events: none;
      z-index: 2;
    }
    .proto-tex-row {
      display: flex;
      align-items: center;
      justify-content: flex-start;
      gap: 8px;
      margin: 6px 0 4px;
      flex-wrap: wrap;
      width: 100%;
    }
    .proto-var-card {
      display: flex !important;
      flex-direction: column !important;
      align-items: center !important;
      gap: 6px !important;
      padding: 6px !important;
      border-radius: 14px !important;
      border: 2px solid transparent !important;
      background: rgba(128,128,128,.12) !important;
      text-align: center !important;
    }
    .proto-var-card.is-on {
      border-color: var(--si-acento, var(--flip-acento, #008048)) !important;
      background: rgba(0,128,72,.12) !important;
    }
    .proto-var-thumb {
      display: block;
      width: 100%;
      aspect-ratio: 4 / 3;
      border-radius: 10px;
      background-color: #181a17;
      background-position: center;
    }
    .proto-var-lbl {
      font-size: 12px;
      font-weight: 800;
      letter-spacing: .04em;
    }
  `;
  document.head.appendChild(style);

  function makeLetterCanvas(W = 680, H = 880) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#f6f2e8'; x.fillRect(0, 0, W, H);
    x.strokeStyle = '#181a20'; x.lineWidth = 2; x.strokeRect(36, 36, W - 72, H - 72);
    x.fillStyle = '#16181e'; x.font = 'bold 24px sans-serif';
    x.fillText('BOLETÍN DE CAMPO · HOJA CARTA', 58, 82);
    x.beginPath(); x.moveTo(36, 102); x.lineTo(W - 36, 102); x.stroke();
    const fx = 58, fy = 120, fw = W - 116, fh = 290;
    const sky = x.createLinearGradient(fx, fy, fx, fy + fh * 0.62);
    sky.addColorStop(0, '#2a5ca8'); sky.addColorStop(1, '#9fc8ee');
    x.fillStyle = sky; x.fillRect(fx, fy, fw, fh * 0.62);
    x.fillStyle = '#fff5cf'; x.beginPath(); x.arc(fx + fw * 0.8, fy + 58, 26, 0, 7); x.fill();
    x.fillStyle = '#eef4fa'; x.beginPath(); x.ellipse(fx + 140, fy + 54, 52, 16, 0, 0, 7); x.fill();
    x.fillStyle = '#3b5c49'; x.beginPath(); x.moveTo(fx, fy + fh * 0.62); x.lineTo(fx + 140, fy + 95); x.lineTo(fx + 290, fy + fh * 0.62); x.fill();
    x.fillStyle = '#2c463b'; x.beginPath(); x.moveTo(fx + 200, fy + fh * 0.62); x.lineTo(fx + 370, fy + 82); x.lineTo(fx + fw - 20, fy + fh * 0.62); x.fill();
    x.fillStyle = '#5d8d3b'; x.fillRect(fx, fy + fh * 0.62, fw, fh * 0.38);
    x.fillStyle = '#c83e2b'; x.fillRect(fx + 88, fy + 148, 86, 72);
    x.fillStyle = '#482820'; x.beginPath(); x.moveTo(fx + 78, fy + 150); x.lineTo(fx + 131, fy + 112); x.lineTo(fx + 184, fy + 150); x.fill();
    ['#d63228', '#e8a224', '#2c9a4c', '#1f6cc8', '#7d3ca8'].forEach((col, i) => {
      x.fillStyle = col; x.fillRect(fx + 245 + i * 56, fy + 204, 48, 64);
    });
    x.strokeRect(fx, fy, fw, fh);
    x.beginPath(); x.moveTo(36, 430); x.lineTo(W - 36, 430); x.moveTo(W / 2, 430); x.lineTo(W / 2, H - 72); x.stroke();
    x.fillStyle = '#181a20'; x.font = 'bold 13px sans-serif';
    x.fillText('1. ESCANEO DE PÁGINA COMPLETA', 56, 460);
    x.fillText('2. REGISTRO Y CONTINUIDAD', W / 2 + 18, 460);
    x.font = '12px sans-serif';
    const l1 = ['La salida es la hoja entera, de frente y con', 'luz pareja. Nunca se repite como mosaico.', 'Cae al carrete igual que cualquier foto y', 'queda en la biblioteca marcada como entera.', '', 'Se puede cambiar a repetida o volver a entera', 'desde la galería, en CLON o en ESTUDIO sin', 'tener que volver a escanear la hoja.', '', 'Línea de lectura 10 pt · 0123456789 ABCDEF', 'abcdefghijklmnñopqrstuvwxyz · contraste ok.'];
    const l2 = ['CÓDIGO   META          ESTADO', '-----------------------------', 'A-01     COBERTURA 99%   OK', 'A-02     HUECOS 0        OK', 'A-03     NCC >= 0.95     OK', 'A-04     RECTITUD 0.5%   OK', 'A-05     LADO >= 2200px  OK', 'A-06     TEXTO 10pt      OK', '', 'Durante el barrido la mirilla enseña', 'lo ya cubierto en vivo, sin letreros.'];
    l1.forEach((t, i) => x.fillText(t, 56, 488 + i * 24));
    l2.forEach((t, i) => x.fillText(t, W / 2 + 18, 488 + i * 24));
    return c;
  }

  function makeTileCanvas(S = 256) {
    const c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d');
    x.fillStyle = '#c8aa7e'; x.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y += 8) for (let xx = 0; xx < S; xx += 8) {
      const over = (((xx >> 3) + (y >> 3) * 2) % 4) < 2;
      x.fillStyle = over ? '#d8bd94' : '#ab8a5e';
      x.fillRect(xx, y, 7, 7);
    }
    return c;
  }

  const pageC = makeLetterCanvas();
  const tileC = makeTileCanvas();

  function setHeaderVariant(name) {
    // Actualiza solo los nodos de texto sin destruir spans hijos del LCD
    for (const root of [document.getElementById('shellLcd'), document.querySelector('.si-banda-cabeza .si-variante'), document.getElementById('shellTitle')].filter(Boolean)) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        if (/PLANA|CONTINUA/.test(n.nodeValue)) n.nodeValue = n.nodeValue.replace(/PLANA|CONTINUA/g, name);
      }
    }
  }

  window.__protoA = {
    pageDataUrl: pageC.toDataURL('image/jpeg', 0.88),
    tileDataUrl: tileC.toDataURL('image/jpeg', 0.88),

    applyVariants() {
      setHeaderVariant('PÁGINA');
      const dv = document.getElementById('deckVariants');
      if (dv) {
        dv.innerHTML = '';
        for (const [id, lbl, on] of [['PAGINA', 'PÁGINA', true], ['TEXTURA', 'TEXTURA', false], ['MOSAICO', 'MOSAICO', false]]) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'deck-var' + (on ? ' is-on' : '');
          b.dataset.variant = id;
          b.textContent = lbl;
          dv.appendChild(b);
        }
      }
      const picker = document.querySelector('#navPicker[open]');
      if (picker) {
        const grid = picker.querySelector('.nav-grid');
        if (grid) {
          grid.innerHTML = '';
          grid.style.display = 'grid';
          grid.style.gridTemplateColumns = 'repeat(3, minmax(0, 1fr))';
          grid.style.gap = '10px';
          const specs = [
            { id: 'PAGINA', label: 'PÁGINA', img: this.pageDataUrl, on: true, size: 'contain', rep: 'no-repeat' },
            { id: 'TEXTURA', label: 'TEXTURA', img: this.tileDataUrl, on: false, size: 'cover', rep: 'no-repeat' },
            { id: 'MOSAICO', label: 'MOSAICO', img: this.tileDataUrl, on: false, size: '50% 50%', rep: 'repeat' },
          ];
          for (const s of specs) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'proto-var-card' + (s.on ? ' is-on' : '');
            btn.dataset.navVariant = s.id;
            btn.innerHTML = `
              <span class="proto-var-thumb" style="background-image:url(${s.img});background-size:${s.size};background-repeat:${s.rep}"></span>
              <span class="proto-var-lbl">${s.label}</span>
            `;
            grid.appendChild(btn);
          }
        }
      }
      const disp = document.getElementById('display');
      if (disp) {
        const ctx = disp.getContext('2d');
        ctx.fillStyle = '#332922';
        ctx.fillRect(0, 0, disp.width, disp.height);
        const pad = disp.width * 0.08;
        const scale = Math.min((disp.width - pad * 2) / pageC.width, (disp.height - pad * 2) / pageC.height);
        const dw = pageC.width * scale, dh = pageC.height * scale;
        ctx.drawImage(pageC, (disp.width - dw) / 2, (disp.height - dh) / 2, dw, dh);
      }
    },

    drawActiveSweep() {
      setHeaderVariant('PÁGINA');
      const disp = document.getElementById('display');
      if (!disp) return;
      const ctx = disp.getContext('2d');
      const W = disp.width, H = disp.height;
      ctx.fillStyle = '#f6f2e8';
      ctx.fillRect(0, 0, W, H);
      ctx.drawImage(pageC, 120, 390, 380, 285, 0, 0, W, H);

      const side = Math.round(Math.min(W, H) * 0.32);
      const mh = Math.round(side * 1.24);
      const x0 = Math.round(W * 0.04), y0 = Math.round(H * 0.05);
      ctx.save();
      ctx.fillStyle = 'rgba(14, 16, 14, 0.78)';
      ctx.beginPath(); ctx.roundRect(x0, y0, side, mh, 12); ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)'; ctx.lineWidth = 2; ctx.stroke();

      const pad = 10, iw = side - pad * 2, ih = mh - pad * 2;
      ctx.save();
      ctx.beginPath(); ctx.roundRect(x0 + pad, y0 + pad, iw, ih, 6); ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      ctx.fillRect(x0 + pad, y0 + pad, iw, ih);
      const covH = Math.round(ih * 0.66);
      ctx.drawImage(pageC, 0, 0, pageC.width, pageC.height * 0.66, x0 + pad, y0 + pad, iw, covH);
      const rowH = Math.round(ih * 0.2);
      ctx.drawImage(pageC, 0, pageC.height * 0.66, pageC.width * 0.62, pageC.height * 0.2, x0 + pad, y0 + pad + covH, iw * 0.62, rowH);
      ctx.strokeStyle = 'rgba(144, 224, 129, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x0 + pad, y0 + pad);
      ctx.lineTo(x0 + pad + iw, y0 + pad);
      ctx.lineTo(x0 + pad + iw, y0 + pad + covH);
      ctx.lineTo(x0 + pad + iw * 0.62, y0 + pad + covH);
      ctx.lineTo(x0 + pad + iw * 0.62, y0 + pad + covH + rowH);
      ctx.lineTo(x0 + pad, y0 + pad + covH + rowH);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      const curX = x0 + pad + iw * 0.18, curY = y0 + pad + covH - ih * 0.04;
      const curW = iw * 0.56, curH = ih * 0.26;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.strokeRect(curX, curY, curW, curH);
      ctx.restore();

      const sh = document.getElementById('deckShutter');
      if (sh) sh.classList.add('mirando');
    },

    async enhanceGallery() {
      const gal = document.getElementById('texGaleria');
      if (!gal) return;
      const first = gal.querySelector('.clon-carta');
      if (first) first.click();
      await new Promise(r => setTimeout(r, 80));
      const cards = gal.querySelectorAll('.clon-carta');
      if (cards[0]) {
        cards[0].classList.add('tex-carta-entera', 'is-on');
        const mini = cards[0].querySelector('.tex-mini');
        if (mini) mini.style.backgroundImage = `url(${this.pageDataUrl})`;
        if (!cards[0].querySelector('.tex-sello-pagina')) {
          const badge = document.createElement('span');
          badge.className = 'tex-sello-pagina';
          badge.textContent = 'PÁGINA';
          cards[0].style.position = 'relative';
          cards[0].appendChild(badge);
        }
      }
      if (cards[1]) {
        cards[1].classList.remove('tex-carta-entera', 'is-on');
        const mini = cards[1].querySelector('.tex-mini');
        if (mini) mini.style.backgroundImage = `url(${this.tileDataUrl})`;
      }
      const elegido = gal.querySelector('.clon-elegido');
      if (elegido) {
        const inp = elegido.querySelector('input.tex-nombre');
        if (inp) inp.value = 'HOJA 1';
        const dice = elegido.querySelector('.tex-dice');
        if (dice) dice.textContent = '1700 × 2200 · entera · página';
        if (!elegido.querySelector('.proto-seg')) {
          const row = document.createElement('div');
          row.className = 'proto-tex-row';
          row.innerHTML = `
            <div class="proto-seg" role="group" aria-label="Formato de textura">
              <button type="button" class="is-on">ENTERA</button>
              <button type="button">REPETIDA</button>
            </div>
          `;
          if (dice && dice.parentNode) dice.parentNode.insertBefore(row, dice);
        }
      }
    },

    enhanceClonChip() {
      // Ocultar cualquier toast transitorio del prototipo
      for (const t of document.querySelectorAll('.flip-toast, #flipToast, [role="status"]')) {
        if (/No pude leer/.test(t.textContent || '')) t.style.display = 'none';
      }
      for (const chip of document.querySelectorAll('[data-clon="textura"]')) {
        chip.textContent = 'HOJA 1 ✕';
        chip.hidden = false;
        if (!chip.nextElementSibling || !chip.nextElementSibling.classList.contains('proto-clon-modo')) {
          const m = document.createElement('button');
          m.type = 'button';
          m.className = 'proto-clon-modo';
          m.textContent = 'ENTERA';
          chip.insertAdjacentElement('afterend', m);
        }
      }
      const disp = document.getElementById('display');
      if (disp) {
        const ctx = disp.getContext('2d');
        ctx.save();
        ctx.globalAlpha = 0.34;
        ctx.globalCompositeOperation = 'soft-light';
        ctx.drawImage(pageC, 0, 0, disp.width, disp.height);
        ctx.restore();
      }
    },

    enhanceEstudioLayer() {
      const panel = document.querySelector('.tex-capa-panel');
      if (panel) {
        for (const btn of panel.querySelectorAll('button')) {
          if (/^(CHICA|MEDIA|GRANDE)$/i.test(btn.textContent.trim())) btn.style.display = 'none';
        }
        if (!panel.querySelector('.proto-seg')) {
          const wrap = document.createElement('div');
          wrap.className = 'proto-tex-row';
          wrap.innerHTML = `
            <span style="font-size:11px;font-weight:800;opacity:.75;letter-spacing:.04em">ENCUADRE</span>
            <div class="proto-seg" role="group">
              <button type="button" class="is-on">ENTERA</button>
              <button type="button">REPETIDA</button>
            </div>
          `;
          panel.insertBefore(wrap, panel.firstChild);
        }
      }
      // Pintar la foto base + la página entera ajustada al cuadro (sin mosaico repetido)
      const paint = () => {
        const ec = document.getElementById('editCanvas');
        if (!ec) return;
        const ctx = ec.getContext('2d');
        const W = ec.width, H = ec.height;
        if (window.FlipScenes) FlipScenes.draw(ctx, W, H, 'roomLit', 0);
        ctx.save();
        ctx.globalAlpha = 0.62;
        ctx.globalCompositeOperation = 'multiply';
        const k = Math.min(W / pageC.width, H / pageC.height);
        const dw = pageC.width * k, dh = pageC.height * k;
        ctx.drawImage(pageC, (W - dw) / 2, (H - dh) / 2, dw, dh);
        ctx.restore();
      };
      paint();
      requestAnimationFrame(paint);
    },
  };
})();
