type DialogOptions = { title?: string; confirmLabel?: string; mode?: 'confirm' | 'notice' | 'input'; initial?: string };
let queue: Promise<unknown> = Promise.resolve();

function showDialog(message: string, options: DialogOptions): Promise<boolean | string | null> {
  return new Promise(resolve => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = document.createElement('dialog');
    dialog.className = 'mediaguy-action-dialog';
    dialog.setAttribute('aria-labelledby', 'mediaguy-action-title');
    dialog.setAttribute('aria-describedby', 'mediaguy-action-message');
    const body = document.createElement('div');
    body.className = 'mediaguy-action-body';
    const heading = document.createElement('h2');
    heading.id = 'mediaguy-action-title';
    heading.textContent = options.title || (options.mode === 'notice' ? 'MediaGuy' : options.mode === 'input' ? 'Enter details' : 'Confirm action');
    const description = document.createElement('p');
    description.id = 'mediaguy-action-message';
    description.textContent = message;
    body.append(heading, description);
    const input = options.mode === 'input' ? document.createElement('textarea') : null;
    if (input) {
      input.value = options.initial || '';
      input.setAttribute('aria-label', message);
      body.append(input);
    }
    const footer = document.createElement('div');
    footer.className = 'mediaguy-action-footer';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = 'Cancel';
    const accept = document.createElement('button');
    accept.type = 'button';
    accept.className = 'mediaguy-action-accept';
    const action = message.match(/^(Clear|Delete|Remove|Restore|Replace|Discard|Publish|Schedule)\b/i)?.[0];
    accept.textContent = options.confirmLabel || (options.mode === 'notice' ? 'OK' : options.mode === 'input' ? 'Continue' : action || 'Confirm');
    if (options.mode === 'confirm' && /^(Clear|Delete|Remove|Discard)/i.test(accept.textContent)) accept.classList.add('mediaguy-action-danger');
    let settled = false;
    function finish(value: boolean | string | null) {
      if (settled) return;
      settled = true;
      window.removeEventListener('pagehide', onPageHide);
      if (dialog.open) dialog.close();
      dialog.remove();
      previous?.focus({ preventScroll: true });
      resolve(value);
    }
    const onPageHide = () => finish(null);
    cancel.onclick = () => finish(null);
    accept.onclick = () => finish(input ? input.value : true);
    if (options.mode !== 'notice') footer.append(cancel);
    footer.append(accept);
    body.append(footer);
    dialog.append(body);
    dialog.addEventListener('cancel', event => { event.preventDefault(); finish(null); });
    dialog.addEventListener('close', () => finish(null));
    dialog.addEventListener('click', event => { if (event.target === dialog) finish(null); });
    dialog.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Escape') { event.preventDefault(); finish(null); }
    });
    window.addEventListener('pagehide', onPageHide, { once: true });
    document.body.append(dialog);
    try { dialog.showModal(); (input || (options.mode === 'notice' ? accept : cancel)).focus(); }
    catch { finish(null); }
  });
}

function enqueue(message: string, options: DialogOptions) {
  const next = queue.then(() => showDialog(message, options));
  queue = next.catch(() => null);
  return next;
}

export async function confirmAction(message: string, options: Omit<DialogOptions, 'mode'> = {}) {
  return (await enqueue(message, { ...options, mode: 'confirm' })) === true;
}

export async function notifyAction(message: string, title?: string) {
  await enqueue(message, { title, mode: 'notice' });
}

export async function promptAction(message: string) {
  const value = await enqueue(message, { mode: 'input' });
  return typeof value === 'string' ? value : null;
}
