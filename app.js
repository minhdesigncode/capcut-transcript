// CapCut → SRT. Everything runs locally: no fetch, no upload, no storage.
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  // ---------- Parsing ----------

  class ParseError extends Error {
    constructor(title, body) { super(title); this.title = title; this.body = body; }
  }

  // Find the timeline object: at the root, or inside a shallow object / JSON-string envelope.
  function findDraft(node, depth = 0) {
    if (node == null || depth > 4) return null;
    if (typeof node === 'string') {
      const t = node.trim();
      if (!t.startsWith('{')) return null;
      try { return findDraft(JSON.parse(t), depth + 1); } catch { return null; }
    }
    if (typeof node !== 'object') return null;
    if (Array.isArray(node.tracks) && node.materials && typeof node.materials === 'object') return node;
    for (const key of Object.keys(node)) {
      const found = findDraft(node[key], depth + 1);
      if (found) return found;
    }
    return null;
  }

  // Text lives in a JSON string ({"text": "..."}) on current builds,
  // and in markup like <font ...><color=...>[text]</color></font> on older ones.
  function extractText(material) {
    const raw = material && material.content;
    if (typeof raw !== 'string' || raw === '') return '';
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj.text === 'string') return obj.text;
    } catch { /* legacy markup */ }
    let s = raw.replace(/<[^>]*>/g, '');
    const m = s.match(/^\s*\[([\s\S]*)\]\s*$/);
    if (m) s = m[1];
    return s;
  }

  function parseCaptions(fileText) {
    const trimmed = fileText.replace(/^\uFEFF/, '').trim();
    if (!trimmed.startsWith('{')) {
      throw new ParseError('File đã bị mã hoá',
        'Phiên bản CapCut này lưu project dưới dạng mã hoá nên không đọc trực tiếp được. Hãy thử file draft_info.json hoặc template-2.tmp trong cùng thư mục, hoặc dùng tính năng xuất phụ đề có sẵn của CapCut.');
    }
    let json;
    try { json = JSON.parse(trimmed); } catch {
      throw new ParseError('File bị lỗi hoặc chưa lưu xong',
        'File không phải JSON hợp lệ. Hãy lưu lại project trong CapCut, đóng project rồi chọn lại file.');
    }
    const draft = findDraft(json);
    if (!draft) {
      throw new ParseError('Đây không phải file project CapCut',
        'Hãy chọn draft_info.json (macOS) hoặc draft_content.json (Windows) trong thư mục project, theo 3 bước ở bên trái.');
    }

    const texts = new Map();
    for (const m of (draft.materials.texts || [])) if (m && m.id) texts.set(m.id, m);

    const all = [];
    for (const track of draft.tracks) {
      if (!track || track.type !== 'text' || !Array.isArray(track.segments)) continue;
      for (const seg of track.segments) {
        const mat = texts.get(seg && seg.material_id);
        const tr = seg && seg.target_timerange;
        if (!mat || !tr) continue;
        const text = extractText(mat).replace(/\r\n?/g, '\n').trim();
        const start = Number(tr.start) || 0;
        const dur = Number(tr.duration) || 0;
        if (!text || dur <= 0) continue;
        all.push({ start, end: start + dur, text, isSubtitle: mat.type === 'subtitle' });
      }
    }

    // Prefer auto captions when present; fall back to every text layer.
    const subs = all.filter(c => c.isSubtitle);
    const captions = (subs.length ? subs : all).sort((a, b) => a.start - b.start || a.end - b.end);

    if (!captions.length) {
      throw new ParseError('Không tìm thấy phụ đề',
        'Project chưa có phụ đề, hoặc bạn chưa lưu sau khi tạo. Trong CapCut, tạo Auto captions, bấm lưu (Ctrl/⌘+S) rồi chọn lại file.');
    }
    return { captions, onlySubtitles: subs.length > 0, name: typeof draft.name === 'string' ? draft.name : '' };
  }

  // ---------- Formatting ----------

  const pad = (n, w = 2) => String(n).padStart(w, '0');
  function srtTime(us) {
    const ms = Math.max(0, Math.round(us / 1000));
    return `${pad(Math.floor(ms / 3600000))}:${pad(Math.floor(ms / 60000) % 60)}:${pad(Math.floor(ms / 1000) % 60)},${pad(ms % 1000, 3)}`;
  }
  function clock(us) {
    const s = Math.round(us / 1e6);
    const h = Math.floor(s / 3600);
    return h ? `${h}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}` : `${pad(Math.floor(s / 60))}:${pad(s % 60)}`;
  }
  const up = (s, on) => (on ? s.toLocaleUpperCase('vi') : s);
  const toSRT = (caps, upper) =>
    caps.map((c, i) => `${i + 1}\n${srtTime(c.start)} --> ${srtTime(c.end)}\n${up(c.text, upper)}\n`).join('\n');
  const toTXT = (caps, upper) => caps.map(c => up(c.text, upper)).join('\n') + '\n';

  // ---------- UI ----------

  const state = { data: null, format: 'srt', upper: false, baseName: 'phu-de-capcut' };
  const live = $('#live');
  const announce = msg => { live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30); };

  function show(name) {
    $$('.state').forEach(el => { el.hidden = el.dataset.state !== name; });
  }

  function output() {
    const caps = state.data.captions;
    return state.format === 'srt' ? toSRT(caps, state.upper) : toTXT(caps, state.upper);
  }

  function render() {
    const caps = state.data.captions;
    $('#stats').textContent = `${caps.length} dòng phụ đề · ${clock(caps[caps.length - 1].end)}`;
    $('#preview').textContent = output();
    $$('.seg button').forEach(b => b.setAttribute('aria-checked', String(b.dataset.format === state.format)));
    $('[data-action="download"]').textContent = `Tải file .${state.format}`;
    $('#format-note').textContent = state.format === 'srt'
      ? 'SRT có mốc thời gian, dùng để gắn phụ đề vào video hoặc YouTube.'
      : (state.data.onlySubtitles ? 'TXT chỉ có chữ, mỗi câu một dòng. Tiện để làm caption hoặc lời bài hát.' : 'TXT chỉ có chữ, mỗi lớp chữ một dòng.');
  }

  function slug(s) {
    return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')
      .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 60);
  }

  function handleFile(file) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        state.data = parseCaptions(String(reader.result));
        state.baseName = slug(state.data.name) || 'phu-de-capcut';
        $('#file-name').textContent = file.name;
        render();
        show('ready');
        announce(`Đã đọc ${state.data.captions.length} dòng phụ đề.`);
        $('[data-action="download"]').focus({ preventScroll: true });
      } catch (err) {
        state.data = null;
        $('#error-title').textContent = err.title || 'Không đọc được file';
        $('#error-body').textContent = err.body || 'Hãy thử lại với file project khác.';
        show('error');
        announce(err.title || 'Không đọc được file');
      }
    };
    reader.onerror = () => {
      $('#error-title').textContent = 'Không mở được file';
      $('#error-body').textContent = 'Trình duyệt không đọc được file này. Hãy copy file ra Desktop rồi chọn lại.';
      show('error');
    };
    reader.readAsText(file);
  }

  function reset() {
    state.data = null;
    $('#preview').textContent = '';
    const input = $('#file');
    input.value = '';
    show('empty');
    input.focus({ preventScroll: true });
  }

  async function writeClipboard(text) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch { ok = false; }
      ta.remove();
    }
    return ok;
  }

  async function copyText(text, btn) {
    const ok = await writeClipboard(text);
    const label = btn.textContent;
    btn.textContent = ok ? 'Đã copy ✓' : 'Không copy được';
    announce(ok ? 'Đã copy vào clipboard' : 'Không copy được');
    clearTimeout(btn._t);
    btn._t = setTimeout(() => { btn.textContent = label; }, 1600);
  }

  function download() {
    const blob = new Blob([output()], { type: state.format === 'srt' ? 'application/x-subrip;charset=utf-8' : 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.baseName}${state.upper ? '-in-hoa' : ''}.${state.format}`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce('Đã tải file');
  }

  function init() {
    const input = $('#file');
    const drop = $('#drop');
    input.addEventListener('change', () => handleFile(input.files[0]));
    input.addEventListener('focus', () => drop.classList.add('is-focus'));
    input.addEventListener('blur', () => drop.classList.remove('is-focus'));
    drop.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); input.click(); } });

    ['dragenter', 'dragover'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove('is-over'); }));
    drop.addEventListener('drop', e => handleFile(e.dataTransfer && e.dataTransfer.files[0]));
    // Stop the browser from opening a file dropped outside the zone.
    window.addEventListener('dragover', e => e.preventDefault());
    window.addEventListener('drop', e => e.preventDefault());

    $$('[data-action="reset"]').forEach(b => b.addEventListener('click', reset));
    $('[data-action="download"]').addEventListener('click', download);
    $('[data-action="copy"]').addEventListener('click', e => copyText(output(), e.currentTarget));
    $$('.seg button').forEach(b => b.addEventListener('click', () => { state.format = b.dataset.format; render(); }));
    $('#upper').addEventListener('change', e => { state.upper = e.target.checked; render(); });
    // Copy the project folder path, then open the file picker so the user can paste it there
    // (⌘⇧G on macOS, the file-name box on Windows). Browsers can't open a local folder directly.
    $$('[data-pick]').forEach(b => b.addEventListener('click', async () => {
      const ok = await writeClipboard($('#' + b.dataset.pick).textContent);
      const label = b.textContent;
      b.textContent = ok ? 'Đã copy ✓ Dán vào hộp chọn file' : 'Không copy được, hãy copy tay';
      announce(ok ? 'Đã copy đường dẫn. Dán vào hộp chọn file.' : 'Không copy được đường dẫn');
      clearTimeout(b._t);
      b._t = setTimeout(() => { b.textContent = label; }, 4000);
      if (ok) {
        const input = $('#file');
        input.value = ''; // so picking the same file again still fires "change"
        input.click();
      }
    }));

    // OS tabs
    const tabs = $$('[role="tab"]');
    const select = tab => {
      tabs.forEach(t => {
        const on = t === tab;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        $('#' + t.getAttribute('aria-controls')).hidden = !on;
      });
    };
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t));
      t.addEventListener('keydown', e => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
        select(next); next.focus();
      });
    });
    // macOS is the default; switch to Windows only when the machine says so.
    const plat = [navigator.userAgentData && navigator.userAgentData.platform, navigator.platform, navigator.userAgent].join(' ');
    if (!/mac|iphone|ipad/i.test(plat) && /win/i.test(plat)) select($('#tab-win'));
  }

  // Expose the pure functions for tests only.
  if (typeof window !== 'undefined') window.__capcutSrt = { parseCaptions, toSRT, toTXT, srtTime };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
