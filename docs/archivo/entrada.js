// Entrada de escritorio. El motor se abre en otro documento para que sus mandos y
// memorias no se mezclen con el visor, el micrófono ni las tomas en vivo.
const isMotor = window.frameElement?.hasAttribute('data-archivo-motor');

if (isMotor) {
  import('./camaras.js');
} else {
  const desktop = matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)');
  const touch = matchMedia('(any-pointer: coarse)');
  const desktopOnly = () => desktop.matches && !touch.matches && !navigator.maxTouchPoints;
  const filePicker = document.createElement('input');
  filePicker.type = 'file';
  filePicker.accept = 'image/*,video/*,.mov,.mp4,.m4v,.webm';
  filePicker.hidden = true;
  filePicker.style.display = 'none';
  const fileButton = document.createElement('button');
  fileButton.type = 'button';
  fileButton.className = 'hw hw-keycap';
  fileButton.id = 'abrirArchivoDesktop';
  fileButton.textContent = 'Abrir archivo';
  fileButton.hidden = true;
  let studio, pending, apiSession, opening;

  function legacy(file) {
    if (studio?.isOpen()) studio.close();
    switchTab('up');
    return handleFile(file, { archivoClasico: true });
  }

  function open(file, { interfaz = true } = {}) {
    if (!desktopOnly() || recorder?.state === 'recording' || !isArchiveVideo(file)) return false;
    if (!interfaz) {
      const token = opening = Symbol();
      apiSession?.cancel();
      apiSession = null;
      return import('./motor.js').then(({ archiveSession }) => archiveSession(file)).then(session => {
        if (opening === token) apiSession = session;
        return session;
      });
    }
    const origin = document.activeElement;
    pending = file;
    import('./estudio.js').then(({ mount }) => {
      if (pending !== file) return;
      pending = null;
      studio ||= mount({ legacy, showRoll: () => window.flipShell?.openViewer(true) });
      studio.open(file, origin);
    }).catch(error => {
      if (pending && pending !== file) return;
      pending = null;
      flipToast(`No se abrió Procesar archivo. ${error.message}`);
      legacy(file);
    });
    return true;
  }

  filePicker.addEventListener('change', () => {
    const file = filePicker.files[0];
    filePicker.value = '';
    if (file && !open(file)) legacy(file);
  });
  fileButton.addEventListener('click', () => filePicker.click());
  document.body.append(filePicker);
  const sync = () => {
    const home = window.flipShell?.module();
    fileButton.hidden = !desktopOnly() || !['cam', 'up'].includes(home) || recorder?.state === 'recording' || _flipRecBusy();
    if (fileButton.hidden) fileButton.remove();
    else if (!fileButton.isConnected) document.getElementById('shellTop')?.append(fileButton);
  };
  desktop.addEventListener('change', sync);
  touch.addEventListener('change', sync);
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-tab', 'data-module'] });
  sync();

  function onCamera() { return desktopOnly() && ['cam', 'up'].includes(window.flipShell?.module()) && !studio?.isOpen() && recorder?.state !== 'recording' && !_flipRecBusy(); }
  window.addEventListener('keydown', event => {
    if (!onCamera() || event.defaultPrevented || event.altKey || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'o') return;
    event.preventDefault();
    filePicker.click();
  });
  window.addEventListener('dragover', event => {
    if (onCamera() && event.dataTransfer.types.includes('Files')) event.preventDefault();
  });
  window.addEventListener('drop', event => {
    if (!onCamera() || event.defaultPrevented) return;
    const file = event.dataTransfer.files[0];
    if (!file) return;
    event.preventDefault();
    if (!open(file)) legacy(file);
  });
  function session() {
    if (!apiSession) throw Error('Abre un archivo con interfaz: false');
    return apiSession;
  }
  window.flipRenderArchivo = { open,
    parameters: (...args) => session().parameters(...args),
    preview: (...args) => session().preview(...args),
    render: (...args) => session().render(...args),
    progress: () => apiSession?.progress() ?? null,
    cancel: () => apiSession?.cancel(),
    result: () => apiSession?.result() ?? null,
  };
}

function isArchiveVideo(file) {
  return !!file && (file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(file.name));
}
