const IO = 'https://io.stevehoang.com';

// The last hand-over's listener: a new file takes the place of one not saved yet
let waiting;

export function fileName(text, fallback, ext) {
    const title = /^title:\s*(.+)$/m.exec(text)?.[1] ?? /^#\s+(.+)$/m.exec(text)?.[1] ?? fallback;
    const slug = title.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
    return `${slug || fallback}.${ext}`;
}

export function saveToIo(app, file) {
    const win = window.open(`${IO}/shared/save?from=${app}`, 'io-save');
    if (!win) return false;
    const listen = (event) => {
        if (event.origin !== IO || event.source !== win) return;
        if (event.data?.type === 'io-ready') win.postMessage({ type: 'io-save', ...file }, IO);
        if (event.data?.type === 'io-saved') window.removeEventListener('message', listen);
    };
    if (waiting) window.removeEventListener('message', waiting);
    waiting = listen;
    window.addEventListener('message', listen);
    return true;
}
