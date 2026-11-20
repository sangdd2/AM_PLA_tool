// NETUI views for the Publish workspace: network cards, requirements, store links (+ per-network overrides), results table,
// preview phone frame with the studio's CTA spy. Logic lives in publish_net.js; state and actions in publish.jsx.
import { useEffect, useRef, useState } from 'preact/hooks';
import { getLang } from './i18n.js';
import { M } from './store.js';
import { t } from './ui.jsx';
import { Icon } from './icons.jsx';
import { goToIssue } from './panels.jsx';
import { checkStoreUrl, effectiveStore, storeOf, STATUS_LABEL, STATUS_SUB, TIER_LABEL, PLATFORM_LABEL, pctTone, STORE_HOSTS } from './publish_net.js';

const L = (o) => (o ? (getLang() === 'vi' ? o.vi : o.en) : '');
// Decimal MB (the networks measure 5 MB = 5,000,000 bytes); bytes shown with separators.
export const mbDec = (b) => (b == null ? '–' : `${(b / 1e6).toFixed(b >= 1e5 ? 2 : 3)} MB`);
export const nBytes = (b) => (b == null ? '–' : `${Number(b).toLocaleString('en-US')} B`);
const pctTxt = (p) => (p == null ? '–' : `${p.toFixed(1)} %`);

export function ConfBadge({ c }) {
  if (c === 'low') return <span class="badge warn np-flag" data-conf="low"><Icon name="warn" size={12} />{t('np.confLow')}</span>;
  if (c === 'medium') return <span class="badge" data-conf="medium">{t('np.confMed')}</span>;
  return <span class="badge ok" data-conf="high">{t('np.confHigh')}</span>;
}

export function TierBadge({ tier }) {
  const k = TIER_LABEL[tier] ? tier : 'none';
  return <span class={'badge np-tier ' + (k === 'none' ? '' : 'ok')} data-tier={k}>{L(TIER_LABEL[k])}</span>;
}

export function StatusBadge({ status }) {
  const k = STATUS_LABEL[status] ? status : 'notrun';
  const cls = k === 'ok' ? 'ok' : k === 'warn' ? 'warn' : k === 'error' ? 'error' : '';
  const sub = STATUS_SUB[k] ? L(STATUS_SUB[k]) : '';
  return <span class="np-st-w"><span class={'badge np-st ' + cls} data-status={k}>{L(STATUS_LABEL[k])}</span>{sub && <span class="np-st-sub small muted">{sub}</span>}</span>;
}

export const basisText = (b) => t('np.basis.' + (b || 'file'));
// {name} in a network's file pattern is the project's export name (shown as a placeholder on the card)
export const outputText = (m) => `${m.output === 'zip' ? 'ZIP' : 'HTML'} · ${(m.files || []).join(', ').split('{name}').join(t('np.nameTok'))}`;

export function NetCard({ m, on, focus, last, onToggle, onFocus }) {
  return (
    <div class={'np-card' + (on ? ' on' : '') + (focus ? ' focus' : '') + (m.confidence === 'low' ? ' low' : '')} data-net={m.id}>
      <div class="np-card-h">
        <input type="checkbox" checked={on} onChange={() => onToggle(m.id)} aria-label={t('np.pick') + ': ' + m.name} data-net-pick={m.id} />
        <button class="np-card-t" onClick={() => onFocus(m.id)} data-net-focus={m.id}>
          <b>{m.name}</b><span class="muted small">{m.group || ''}</span>
        </button>
      </div>
      <div class="np-card-badges"><ConfBadge c={m.confidence} /></div>
      <dl class="np-kv">
        <dt>{t('np.output')}</dt><dd>{outputText(m)}</dd>
        <dt>{t('np.limit')}</dt><dd>{mbDec(m.maxBytes)} · {basisText(m.limitBasis)}</dd>
        <dt>{t('np.cta')}</dt><dd><code>{m.ctaCall}</code></dd>
        <dt>{t('np.spec')}</dt><dd>{m.specChecked || t('np.specNone')}</dd>
      </dl>
      <div class="np-tool small"><span class="muted">{t('np.tool')}:</span> {m.previewTool}</div>
      {last && <div class="np-last small"><StatusBadge status={last.status} /></div>}
    </div>
  );
}

export function ReqPanel({ m }) {
  if (!m) return <p class="muted small">{t('np.pickFocus')}</p>;
  const rules = m.rules || {};
  return (
    <div class="np-req" data-req={m.id}>
      <h4>{m.name}</h4>
      <p class="small"><span class="muted">{t('np.cta')}:</span> <code>{m.ctaCall}</code></p>
      <ul class="np-checks">
        {(m.requirements || []).map((r) => (
          <li key={r.code} class={'np-chk ' + (r.severity || 'info')} data-req-code={r.code}>
            <Icon name={r.severity === 'error' ? 'warn' : r.severity === 'warn' ? 'warn' : 'info'} size={13} />
            <span>{L({ vi: r.text_vi, en: r.text_en })}</span>
            <em>{t('np.sev.' + (r.severity || 'info'))}</em>
          </li>
        ))}
        {!(m.requirements || []).length && <li class="np-chk info"><span class="muted">{t('np.noReq')}</span></li>}
      </ul>
      <dl class="np-kv small">
        <dt>{t('np.autoRedirect')}</dt><dd>{rules.autoRedirect ? t('np.yes') : t('np.no')}</dd>
        <dt>{t('np.noDom')}</dt><dd>{rules.noDomBeforeReady ? t('np.yes') : t('np.no')}</dd>
        <dt>{t('np.spec')}</dt><dd>{m.specChecked || t('np.specNone')}</dd>
        <dt>{t('np.verify')}</dt><dd>{L(TIER_LABEL[(m.verification && m.verification.mockHost) ? 'mock' : 'static'])}</dd>
      </dl>
      <p class="np-note small">{t('np.previewNote', { tool: m.previewTool })}</p>
    </div>
  );
}

// One store link: validates on every change, saves on blur/Enter only when valid (inline error otherwise).
export function LinkInput({ platform, value, onSave, id, hint }) {
  const [val, setVal] = useState(value || '');
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => { setVal(value || ''); setErr(''); }, [value]);
  const commit = () => {
    const c = checkStoreUrl(val, platform);
    if (!c.ok) { setErr(L(c)); setSaved(false); return; }
    setErr('');
    const v = val.trim();
    if (v !== (value || '')) { onSave(v); setSaved(true); }
  };
  return (
    <label class={'np-link' + (err ? ' bad' : '')} data-store={platform}>
      <span class="np-link-l">{t('np.store.' + platform)}{hint && <em class="muted small"> · {hint}</em>}</span>
      <input type="text" id={id} value={val} placeholder={`https://${STORE_HOSTS[platform] ? STORE_HOSTS[platform][0] : 'example.com'}/…`}
        aria-invalid={err ? 'true' : 'false'} data-path={'store.' + platform}
        onInput={(e) => { setVal(e.currentTarget.value); setSaved(false); const c = checkStoreUrl(e.currentTarget.value, platform); setErr(c.ok ? '' : L(c)); }}
        onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } }} />
      {err ? <span class="np-err small" role="alert" data-store-err={platform}>{err}</span>
        : saved ? <span class="np-ok small" data-store-saved={platform}>{t('np.store.saved')}</span>
        : <span class="np-hint small muted">{L(PLATFORM_LABEL[platform])}</span>}
    </label>
  );
}

export function StoreSection({ p, nets }) {
  const s = storeOf(p);
  const save = (field, v) => {
    const cur = storeOf(M.project);
    const next = { ...cur, [field]: v };
    M.commitProject('pub.store', (d) => {
      d.meta = { ...(d.meta || {}), publish: { ...((d.meta && d.meta.publish) || {}), storeUrls: { ios: next.ios, android: next.android, default: next.default } } };
      d.base.config = { ...d.base.config, ad: { ...((d.base.config && d.base.config.ad) || {}), storeUrlIos: next.ios, storeUrlAndroid: next.android, storeUrlDefault: next.default } };
    }, { key: 'pub.store.' + field });
  };
  const empty = !s.ios && !s.android;
  return (
    <section class="card np-store" id="np-store">
      <h3><Icon name="rocket" />{t('np.storeTitle')}<span class="grow" /><span class={'badge ' + (empty ? 'warn' : 'ok')} data-no-store={empty ? '1' : '0'}>{empty ? t('np.storeEmpty') : t('np.storeSet')}</span></h3>
      <p class="muted small np-where">{t('np.storeWhere', { n: nets.length })}</p>
      <div class="np-links">
        <LinkInput platform="ios" value={s.ios} id="np-ios" onSave={(v) => save('ios', v)} />
        <LinkInput platform="android" value={s.android} id="np-android" onSave={(v) => save('android', v)} />
        <LinkInput platform="default" value={s.default} id="np-default" hint={t('np.fallbackHint')} onSave={(v) => save('default', v)} />
      </div>
    </section>
  );
}

export function OverridesSection({ p, catalog }) {
  const ov = (p.meta && p.meta.publish && p.meta.publish.overrides) || {};
  const setOv = (netId, field, v) => {
    M.commitProject('pub.override', (d) => {
      const pub = (d.meta && d.meta.publish) || {};
      const all = { ...(pub.overrides || {}) };
      const cur = { ...(all[netId] || {}) };
      if (v) cur[field] = v; else delete cur[field];
      if (Object.keys(cur).length) all[netId] = cur; else delete all[netId];
      d.meta = { ...(d.meta || {}), publish: { ...pub, overrides: all } };
    }, { key: 'pub.ov.' + netId + '.' + field });
  };
  const n = Object.keys(ov).length;
  return (
    <details class="np-adv card" data-overrides>
      <summary><Icon name="edit" /> {t('np.overridesTitle')} <span class="muted small">· {n ? t('np.overridesCount', { n }) : t('np.overridesNone')}</span></summary>
      <p class="muted small">{t('np.overridesHint')}</p>
      {catalog.map((m) => {
        const o = ov[m.id] || {};
        const eff = effectiveStore(p, m.id);
        return (
          <details key={m.id} class="np-ov" data-ov={m.id}>
            <summary>{m.name} <span class="muted small">· {eff.hasOverride.length ? t('np.ovActive', { f: eff.hasOverride.join(', ') }) : t('np.ovUsesDefault')}</span></summary>
            <div class="np-links">
              <LinkInput platform="ios" value={o.ios || ''} onSave={(v) => setOv(m.id, 'ios', v)} />
              <LinkInput platform="android" value={o.android || ''} onSave={(v) => setOv(m.id, 'android', v)} />
              <LinkInput platform="default" value={o.default || ''} onSave={(v) => setOv(m.id, 'default', v)} />
            </div>
          </details>
        );
      })}
    </details>
  );
}

function sizeBar(r) {
  const p = r.pctOfLimit;
  return (
    <div class="np-size">
      <div class="np-bar" role="img" aria-label={pctTxt(p)}><i class={'tone-' + pctTone(p)} style={{ width: `${Math.min(100, p || 0)}%` }} /></div>
      <div class="small"><b>{nBytes(r.bytes)}</b> <span class="muted">{mbDec(r.bytes)} / {mbDec(r.limitBytes)} · {basisText(r.limitBasis)} · {pctTxt(p)}</span></div>
    </div>
  );
}

function Findings({ list, onJump }) {
  return (
    <ul class="np-finds" data-findings>
      {list.map((f, k) => (
        <li key={k} class={'np-find ' + f.severity} data-code={f.code}>
          <Icon name={f.severity === 'info' ? 'info' : 'warn'} size={13} />
          <div class="np-find-t">
            <code class="np-code">{f.code}</code>
            <span>{getLang() === 'vi' ? f.message_vi : f.message_en}</span>
            {f.message_vi !== f.message_en && <em class="muted small">{getLang() === 'vi' ? f.message_en : f.message_vi}</em>}
          </div>
          {f.ref && <button class="lnk small" onClick={() => onJump(f)} data-jump={f.code}>{t('np.jump')}</button>}
        </li>
      ))}
    </ul>
  );
}

// rows: [{key, vKey, vName, net, meta, r (fresh result) | null, s (saved summary) | null, blocked:string|null}]
export function ResultsTable({ rows, onDownload, onView, onStoreJump }) {
  const [open, setOpen] = useState({});
  if (!rows.length) return <div class="empty np-empty" data-results-empty><Icon name="rocket" size={22} /><p>{t('np.noResults')}</p></div>;
  return (
    <div class="np-table" data-results>
      <div class="np-row np-head" role="row">
        <span>{t('np.col.net')}</span><span>{t('np.col.status')}</span><span>{t('np.col.artifact')}</span><span>{t('np.col.size')}</span><span>{t('np.col.counts')}</span><span>{t('np.col.verify')}</span><span />
      </div>
      {rows.map((row) => {
        const r = row.r;
        const s = row.s;
        const status = r ? r.status : s ? s.status : 'notrun';
        const counts = r ? r.counts : s ? { errors: s.errors, warnings: s.warnings, info: s.info } : { errors: 0, warnings: 0, info: 0 };
        const tier = r ? r.tier : s ? s.tier : 'none';
        const pct = r ? r.pctOfLimit : s ? s.pct : null;
        const limit = r ? r.limitBytes : s ? s.limitBytes : row.meta.maxBytes;
        const basis = r ? r.limitBasis : s ? s.limitBasis : row.meta.limitBasis;
        const name = r ? (r.artifact && r.artifact.name) : s && s.artifact ? s.artifact.name : '';
        const bytes = r ? r.bytes : s && s.artifact ? s.artifact.bytes : null;
        const canDl = !!(r && (r.html || r.zip) && !row.blocked);
        const isOpen = !!open[row.key];
        const shown = r ? r.findings : [];
        return (
          <div key={row.key} class={'np-rowwrap st-' + status} data-row={row.key} data-status={status}>
            <div class="np-row" role="row">
              <span class="np-net np-c-net"><b>{row.meta.name}</b><span class="small muted">{row.vName}</span>{row.meta.confidence === 'low' && <ConfBadge c="low" />}</span>
              <span class="np-c-status"><StatusBadge status={status} />{row.blocked && <span class="small bad np-blk">{row.blocked}</span>}</span>
              <span class="small np-art np-c-art">{name ? <><b>{row.meta.output === 'zip' ? 'ZIP' : 'HTML'}</b> {name}</> : <span class="muted">–</span>}</span>
              <span class="np-c-size">{r && !(r.html || r.zip) ? <span class="muted small">{t('np.notExported')}</span> : bytes != null && limit ? sizeBar({ bytes, limitBytes: limit, limitBasis: basis, pctOfLimit: pct }) : <span class="muted small">{t('np.notExported')}</span>}</span>
              <span class="np-counts small np-c-counts"><span class="c-err" data-n-err>{counts.errors} {t('np.errs')}</span><span class="c-warn" data-n-warn>{counts.warnings} {t('np.warns')}</span><span class="c-info">{counts.info} {t('np.infos')}</span></span>
              <span class="np-ver np-c-ver"><TierBadge tier={tier} />{!r && s && <em class="muted small">{t('np.fromLast')}</em>}</span>
              <span class="np-acts np-c-acts">
                {canDl && <button class="icb sm" title={t('np.download')} aria-label={t('np.download')} data-dl={row.key} onClick={() => onDownload(r)}><Icon name="download" size={13} /></button>}
                {canDl && <button class="icb sm" title={t('np.preview')} aria-label={t('np.preview')} data-view={row.vKey} onClick={() => onView(row.key)}><Icon name="preview" size={13} /></button>}
                {r && <button class="icb sm" title={t('np.details')} aria-label={t('np.details')} aria-expanded={isOpen} data-toggle={row.key} onClick={() => setOpen({ ...open, [row.key]: !isOpen })}><Icon name={isOpen ? 'x' : 'edit'} size={13} /></button>}
              </span>
            </div>
            {r && shown.length > 0 && (isOpen || r.counts.errors > 0) && (
              <>
                <Findings list={isOpen ? shown : shown.filter((f) => f.severity === 'error').slice(0, 6)} onJump={(f) => (f.ref && f.ref.kind === 'publish' ? onStoreJump() : goToIssue(f))} />
                {!isOpen && r.counts.errors > 6 && <p class="small muted np-more">{t('np.moreFindings', { n: r.counts.errors - 6 })}</p>}
              </>
            )}
            {r && isOpen && <p class="small muted np-spec">{t('np.previewNote', { tool: row.meta.previewTool })}</p>}
          </div>
        );
      })}
    </div>
  );
}

// Phone frame (portrait 9:16 / landscape 16:9) with the exported page in a sandboxed iframe. The studio's CTA spy is added
// to the PREVIEW copy only (never to the exported file): it records window.open / mraid.open calls and posts them up.
const SPY = '<script>(function(){function r(n,a){try{parent.postMessage({lcCta:n,arg:String(a==null?"":a).slice(0,160)},"*")}catch(e){}}' +
  'window.open=function(u){r("window.open",u);return null};' +
  'window.addEventListener("lc:track",function(e){try{parent.postMessage({lcTrack:String(e.detail.name),arg:JSON.stringify(e.detail.data||{}).slice(0,160)},"*")}catch(x){}});' +
  'window.addEventListener("load",function(){var m=window.mraid;if(m&&typeof m.open==="function"){var mo=m.open;m.open=function(u){r("mraid.open",u);return mo.apply(this,arguments)}}});})();</script>';
export const previewDoc = (html) => (/<head[^>]*>/i.test(html) ? html.replace(/<head([^>]*)>/i, (m) => m + SPY) : SPY + html);

// Screen sizes like Unity's Game view dropdown (portrait w x h; landscape swaps them). The iframe runs at the real size, scaled to fit the frame.
export const PV_SIZES = [
  { id: 'std', name: '9:16', w: 360, h: 640 }, { id: 'se', name: 'iPhone SE', w: 375, h: 667 }, { id: 'i14', name: 'iPhone 14', w: 390, h: 844 },
  { id: 'pixel', name: 'Pixel 7', w: 412, h: 915 }, { id: 'pm', name: 'iPhone 14 Pro Max', w: 430, h: 932 }, { id: 'ipad', name: 'iPad', w: 810, h: 1080 },
  { id: 'a1610', name: '16:10', w: 1200, h: 1920 }, { id: 'fhd', name: 'Full HD', w: 1080, h: 1920 },
  { id: 'wxga', name: 'WXGA', w: 768, h: 1366 }, { id: 'qhd', name: 'QHD', w: 1440, h: 2560 }, { id: 'uhd', name: '4K UHD', w: 2160, h: 3840 },
];
const FIT = { w: 250, h: 440 };
const lsGet = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } };
const clampPx = (v) => Math.min(4000, Math.max(100, Math.round(+v) || 100));

export function PreviewPanel({ r, orient, onOrient, log, onClear }) {
  const frame = useRef(null);
  const [sid, setSid] = useState(() => lsGet('lcs.np.size', 'std'));
  const [cu, setCu] = useState(() => { const m = /^(\d+)x(\d+)$/.exec(lsGet('lcs.np.custom', '')); return m ? [+m[1], +m[2]] : [360, 640]; });
  const pick = (v) => { setSid(v); try { localStorage.setItem('lcs.np.size', v); } catch {} };
  const setC = (i, v) => { const n = cu.slice(); n[i] = clampPx(v); setCu(n); try { localStorage.setItem('lcs.np.custom', n.join('x')); } catch {} };
  const sz = sid === 'custom' ? { w: cu[0], h: cu[1] } : PV_SIZES.find((x) => x.id === sid) || PV_SIZES[0];
  const land = orient === 'landscape';
  const dw = land ? Math.max(sz.w, sz.h) : Math.min(sz.w, sz.h), dh = land ? Math.min(sz.w, sz.h) : Math.max(sz.w, sz.h);
  const sc = Math.min(1, FIT.w / dw, FIT.h / dh);
  const doc = r && r.html ? previewDoc(r.html) : '';
  return (
    <div class="np-prev" data-preview={r ? r.network : ''}>
      <div class="np-prev-h">
        <div class="np-seg" role="group" aria-label={t('np.orient')}>
          <button class={orient === 'portrait' ? 'on' : ''} data-orient="portrait" onClick={() => onOrient('portrait')}>{t('np.portrait')}</button>
          <button class={orient === 'landscape' ? 'on' : ''} data-orient="landscape" onClick={() => onOrient('landscape')}>{t('np.landscape')}</button>
        </div>
      </div>
      <div class="np-size">
        <select value={sid} onChange={(e) => pick(e.currentTarget.value)} aria-label={t('np.size')} data-size-select>
          {PV_SIZES.map((x) => <option key={x.id} value={x.id}>{x.name} ({Math.min(x.w, x.h)}×{Math.max(x.w, x.h)})</option>)}
          <option value="custom">{t('np.sizeCustom')}</option>
        </select>
        {sid === 'custom' && <span class="np-size-c"><input type="number" min="100" max="4000" value={cu[0]} onChange={(e) => setC(0, e.currentTarget.value)} />×<input type="number" min="100" max="4000" value={cu[1]} onChange={(e) => setC(1, e.currentTarget.value)} /></span>}
        <em class="muted small" data-size-info>{dw}×{dh} · {Math.round(sc * 100)}%</em>
      </div>
      {!r ? <p class="muted small">{t('np.previewEmpty')}</p> : (
        <div class={'np-phone ' + orient} style={{ width: Math.round(dw * sc) + 'px', height: Math.round(dh * sc) + 'px' }}>
          <iframe ref={frame} class="np-frame" title={t('np.preview') + ' ' + r.name} sandbox="allow-scripts" srcDoc={doc} data-preview-frame style={{ width: dw + 'px', height: dh + 'px', transform: 'scale(' + sc + ')', transformOrigin: '0 0' }} />
        </div>
      )}
      {r && <p class="np-note small" data-preview-note>{t('np.previewRun', { tool: r.meta.previewTool })}{r.zip ? ' ' + t('np.previewZip') : ''}</p>}
      <div class="np-cta">
        <div class="np-cta-h"><b>{t('np.ctaLog')}</b>{log.length > 0 && <button class="lnk small" onClick={onClear}>{t('np.clear')}</button>}</div>
        {log.length ? (
          <ol class="np-log" data-cta-log>{log.map((x, k) => <li key={k}><code>{x.lcCta}</code> <span class="muted small">{x.arg}</span></li>)}</ol>
        ) : <p class="muted small">{t('np.ctaNone')}</p>}
        <p class="muted small">{t('np.ctaNote')}</p>
      </div>
    </div>
  );
}

export function StandingNotice() {
  return <div class="np-standing" role="note" data-standing><Icon name="info" size={14} /><span>{t('np.standing')}</span></div>;
}
