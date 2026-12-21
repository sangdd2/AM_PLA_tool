// Publish workspace (NETUI, docs/NETWORKS_UI.md): network picker, store links, run (check / export / zip) for the selected
// networks x variants, results table with honest tiers, preview with CTA spy. Studio checks (src/export/preflight.js through
// M.services.preflight) are listed per variant; network checks come from the run. Errors block a network's export unless the
// user ticks "xuất dù có lỗi". Export input is always the PROJECT (+ variant), so project themes and variant patches ship.
import { EndCardSection, TrackingSection } from './endcard.jsx'; // EDITOR
import { useEffect, useState } from 'preact/hooks';
import { Fragment } from 'preact';
import { getLang } from './i18n.js';
import { M } from './store.js';
import { useStore, t, TextField, CheckField, NumField, VariantChip } from './ui.jsx';
import { Icon } from './icons.jsx';
import { exportPlayable } from '../export/index.js';
import { NETWORK_IDS } from '../playable/network.js';
import { goToIssue } from './panels.jsx';
import { downloadBlob, safeName } from './commands.js';
import { fmtMB } from './fmt.js';
import './publish.css';
import { catalog, runNetwork, bundle } from './publish_api.js';
import { effectiveStore, publishState, summarize, hasFile } from './publish_net.js';

// One result to disk: a zip artifact as zip, an html artifact as html (the file name comes from the profile).
const downloadResult = (r) => {
  if (r.zip) downloadBlob(r.artifact.name, new Blob([r.zip], { type: 'application/zip' }));
  else downloadBlob(r.artifact.name, r.html, 'text/html');
};
import { NetCard, ReqPanel, StoreSection, OverridesSection, ResultsTable, PreviewPanel, StandingNotice } from './publish_views.jsx';

const EST_MS = 700;
const BUDGET = 5 * 1048576;
const codeTitle = (c) => { const v = t('code.' + c); return v === 'code.' + c ? c : v; };
const msgOf = (i) => (getLang() === 'vi' ? i.message_vi || i.message || i.message_en : i.message_en || i.message || i.message_vi) || '';
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
// Studio profile for the size estimate and M.ui.net: the network's own profile when it is one we can export, else generic.
const profileOf = (m) => (m && NETWORK_IDS.includes(m.profile || m.id) ? (m.profile || m.id) : 'generic');

const SHOW = 4;
function PreflightCard({ c, name, v, size, onExport, busy, force }) {
  const [all, setAll] = useState(false);
  const order = ['error', 'warn', 'info'];
  const list = [...c.issues].sort((a, b) => order.indexOf(a.severity) - order.indexOf(b.severity));
  const errs = list.filter((i) => i.severity === 'error').length;
  const shown = all ? list : list.slice(0, Math.max(SHOW, errs));
  const jump = (i) => {
    if (c.id !== (M.activeVariant || '')) M.setVariant(c.id || null);
    goToIssue(i);
  };
  return (
    <section class="card" data-preflight={c.id || 'base'}>
      <h3><VariantChip v={v} />{name}<span class="grow" />
        <span class="muted small">{list.filter((i) => i.severity === 'warn').length} {t('val.warnings')}</span>
        <span class={'badge ' + (errs ? (force ? 'warn' : 'error') : 'ok')} data-studio-state={errs ? (force ? 'forced' : 'blocked') : 'ok'}>{errs ? (force ? t('np.forced') : t('pub.blockedShort')) : t('pub.ready')}</span>
      </h3>
      <div class="pf-bar">
        <span class="small muted">{t('pub.sizeEst')}: <b data-est-variant={c.id || 'base'}>{size == null ? t('pub.computing') : size.error ? '–' : fmtMB(size.bytes)}</b></span>
        <span class="grow" />
        <button class="btn" disabled={busy || (errs > 0 && !force)} data-export-one={c.id || 'base'} onClick={onExport}><Icon name="download" /><span>{t('pub.exportOne')}</span></button>
      </div>
      {!list.length && <p class="okline"><Icon name="check" size={14} />{t('val.ok')}</p>}
      {shown.map((i, k) => (
        <button key={k} class={'pf ' + i.severity} data-code={i.code} onClick={() => jump(i)}>
          <Icon name={i.severity === 'info' ? 'info' : 'warn'} size={14} />
          <span class="pf-t"><b>{codeTitle(i.code)}</b><span>{msgOf(i)}</span>{i.fix && <em>{t('val.fix')}: {i.fix}</em>}</span>
        </button>
      ))}
      {list.length > shown.length && <button class="lnk more" onClick={() => setAll(true)}>{t('pub.showMore', { n: list.length - shown.length })}</button>}
      {all && list.length > SHOW && <button class="lnk more" onClick={() => setAll(false)}>{t('pub.showLess')}</button>}
    </section>
  );
}

// Export input is always the PROJECT + variantId (BUILD V2). Size estimates are cached per (project, variant, profile).
const estCache = new WeakMap();
function estimate(project, variantId, network) {
  let m = estCache.get(project);
  if (!m) estCache.set(project, (m = new Map()));
  const k = (variantId || '') + '|' + network;
  if (!m.has(k)) {
    try { const r = exportPlayable(project, { variantId: variantId || null, network, force: true }); m.set(k, { bytes: r.bytes, parts: r.report.sizeBreakdown }); }
    catch (e) { m.set(k, { error: String((e && e.message) || e) }); }
  }
  return m.get(k);
}

const BAR_COLORS = { runtime: 'var(--acc)', models: 'var(--warm)', textures: 'var(--ok)', audio: '#ff8ad8', level: 'var(--acc-2)', other: 'var(--tx-3)' };

export function PublishWorkspace({ active }) {
  useStore();
  const p = M.project;
  const cat = catalog();
  const pub = publishState(p);
  const nets = (pub.nets || (cat[0] ? [cat[0].id] : [])).filter((id) => cat.some((m) => m.id === id));
  const ids = ['', ...p.variants.map((v) => v.id)];
  const [pick, setPick] = useState(() => new Set([M.activeVariant || '']));
  const [sizes, setSizes] = useState({});
  const [res, setRes] = useState({});
  const [prog, setProg] = useState(null);
  const [force, setForce] = useState(false);
  const [focus, setFocus] = useState(nets[0] || null);
  const [orient, setOrient] = useState('portrait');
  const [view, setView] = useState(null);
  const [modal, setModal] = useState(null); // plain export in a larger frame (no studio spy)
  const [log, setLog] = useState([]);
  const [trk, setTrk] = useState([]); // EDITOR: tracking events of the preview frame
  const [showSizes, setShowSizes] = useState(false);
  const chosen = ids.filter((id) => pick.has(id));
  const vKey = (id) => id || 'base';
  const vName = (id) => (id ? p.variants.find((v) => v.id === id).name : t('var.base'));
  const vOf = (id) => (id ? p.variants.find((v) => v.id === id) : null);
  const checks = chosen.map((id) => ({ id, issues: M.services.preflight(id || null) }));
  const errs = checks.reduce((a, c) => a + c.issues.filter((i) => i.severity === 'error').length, 0);
  const warns = checks.reduce((a, c) => a + c.issues.filter((i) => i.severity === 'warn').length, 0);
  const studioErr = Object.fromEntries(checks.map((c) => [vKey(c.id), c.issues.filter((i) => i.severity === 'error').length]));
  const metaOfNet = (id) => cat.find((m) => m.id === id);
  const pairs = [];
  for (const id of chosen) for (const n of nets) pairs.push({ vid: id, vKey: vKey(id), vName: vName(id), net: n, meta: metaOfNet(n), key: vKey(id) + '|' + n });
  // per-network blocking: the network's own errors, or studio errors of the variant (unless "xuất dù có lỗi")
  const blockOf = (vk, r) => (r && r.status === 'error' ? t('np.blockedNet') : studioErr[vk] > 0 && !force ? t('np.blockedStudio') : null);
  const proj = M.project;
  const key = chosen.join(',');
  const estNet = profileOf(metaOfNet(nets[0]));

  useEffect(() => {
    if (!active) return undefined;
    setSizes({});
    let alive = true;
    let i = 0;
    let timer = 0;
    // one variant per tick so the UI stays responsive
    const next = () => {
      if (!alive || i >= chosen.length) return;
      const id = chosen[i++];
      const r = estimate(proj, id || null, estNet);
      setSizes((s) => ({ ...s, [id]: r }));
      timer = setTimeout(next, 30);
    };
    timer = setTimeout(next, EST_MS);
    return () => { alive = false; clearTimeout(timer); };
  }, [proj, estNet, active, key]);
  const est = chosen.length ? sizes[chosen[0]] || null : null;

  // CTA spy messages from the preview frame (sandboxed, so only postMessage reaches us)
  useEffect(() => {
    const h = (e) => {
      if (e.data && typeof e.data === 'object' && e.data.lcTrack) { setTrk((l) => [...l.slice(-79), { name: e.data.lcTrack, arg: e.data.arg || '' }]); return; }
      if (!e.data || typeof e.data !== 'object' || !e.data.lcCta) return;
      setLog((l) => [...l.slice(-49), { lcCta: e.data.lcCta, arg: e.data.arg || '' }]);
    };
    window.addEventListener('message', h);
    return () => window.removeEventListener('message', h);
  }, []);
  useEffect(() => { setLog([]); setTrk([]); }, [view]);
  useEffect(() => {
    if (!modal) return undefined;
    const k = (e) => { if (e.key === 'Escape') setModal(null); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [modal]);

  const toggle = (id) => {
    const s = new Set(pick);
    if (s.has(id)) s.delete(id); else s.add(id);
    setPick(s);
  };
  const setNets = (list) => {
    M.commitProject('pub.nets', (d) => { d.meta = { ...(d.meta || {}), publish: { ...((d.meta && d.meta.publish) || {}), nets: list } }; }, { key: 'pub.nets' });
    const first = metaOfNet(list[0]);
    if (first) M.setUi({ net: profileOf(first) });
  };
  const toggleNet = (id) => setNets(nets.includes(id) ? nets.filter((x) => x !== id) : [...nets, id]);

  // Runs the pairs one by one (yields between them so progress paints). Keeps summaries in the project, never the html.
  const runPairs = async (list) => {
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const pr = list[i];
      setProg({ done: i, total: list.length, label: `${pr.meta ? pr.meta.name : pr.net} · ${pr.vName}` });
      await tick();
      const r = await runNetwork(M.project, pr.vid || null, pr.net, effectiveStore(M.project, pr.net));
      out.push({ pr, r });
      setRes((prev) => ({ ...prev, [pr.key]: r }));
    }
    const at = new Date().toISOString();
    M.setMetaQuiet((d) => {
      const pb = (d.meta && d.meta.publish) || {};
      const last = { ...(pb.last || {}) };
      for (const { pr, r } of out) last[pr.vKey] = { ...(last[pr.vKey] || {}), [pr.net]: summarize(r) };
      d.meta = { ...(d.meta || {}), publish: { ...pb, last, lastAt: at } };
    });
    setProg({ done: out.length, total: list.length, label: '' });
    await tick(150);
    setProg(null);
    return out;
  };

  const doCheck = () => { if (pairs.length) runPairs(pairs); };
  const doExport = async (list) => {
    if (!list.length) return;
    const out = await runPairs(list);
    const ok = out.filter(({ pr, r }) => hasFile(r) && !blockOf(pr.vKey, r));
    if (!ok.length) { M.toast('err', 'np.allBlocked'); return; }
    if (ok.length === 1) {
      window.__lastExport = { html: ok[0].r.html, bytes: ok[0].r.bytes, network: ok[0].r.network };
      downloadResult(ok[0].r);
      M.toast('ok', 'pub.exported');
    } else {
      downloadBlob(`${safeName(M.project.name)}_networks.zip`, new Blob([bundle(ok.map((x) => x.r))], { type: 'application/zip' }));
      M.toast('ok', 'np.zipDone', { n: ok.length });
    }
  };
  const downloadOne = (r) => { if (hasFile(r)) downloadResult(r); };
  const doZip = () => {
    const rs = pairs.map((pr) => res[pr.key]).filter((r) => hasFile(r) && !blockOf(vKey(r.variantId), r));
    if (!rs.length) { M.toast('err', 'np.noZip'); return; }
    downloadBlob(`${safeName(M.project.name)}_networks.zip`, new Blob([bundle(rs)], { type: 'application/zip' }));
    M.toast('ok', 'np.zipDone', { n: rs.length });
  };

  const rows = pairs.map((pr) => {
    const r = res[pr.key] || null;
    const s = (pub.last[pr.vKey] || {})[pr.net] || null;
    return { ...pr, r, s, blocked: blockOf(pr.vKey, r) };
  });
  const curRow = (view && rows.find((x) => x.key === view && x.r && (x.r.html || x.r.zip))) || rows.find((x) => hasFile(x.r) && !x.blocked) || rows.find((x) => hasFile(x.r)) || null;
  const cur = curRow ? curRow.r : null;
  const exportable = rows.filter((x) => hasFile(x.r) && !x.blocked).length;
  const parts = est && est.parts;
  const bar = parts ? [['runtime', parts.runtime], ['models', parts.packModels], ['textures', parts.packTextures], ['audio', parts.audio || 0],
    ['level', (parts.level || 0) + (parts.env || 0)], ['other', Math.max(0, (parts.packIndexAndMaterials || 0) + (parts.shell || 0) + (parts.ui || 0) + (parts.boot || 0))]] : [];
  const sizesTxt = rows.filter((x) => x.r).map((x) => [x.net, x.vKey, x.r.bytes, x.r.limitBytes, x.r.status].join('\t')).join('\n');
  const busy = !!prog;
  const progressPct = prog ? (prog.done / prog.total) * 100 : 0;
  const focusMeta = focus ? metaOfNet(focus) : null;
  return (
    <div class="ws-3 pub np">
      <nav class="side-nav wide">
        <h4 class="nav-h">{t('pub.variants')}</h4>
        {ids.map((id) => (
          <label key={id || 'base'} class={'pick' + (pick.has(id) ? ' on' : '')} data-pick={id || 'base'}>
            <input type="checkbox" checked={pick.has(id)} onChange={() => toggle(id)} />
            <VariantChip v={vOf(id)} /><span>{vName(id)}</span>
          </label>
        ))}
        <div class="nav-row sm">
          <button class="lnk" onClick={() => setPick(new Set(ids))}>{t('pub.all')}</button>
          <button class="lnk" onClick={() => setPick(new Set())}>{t('pub.none')}</button>
        </div>
        <h4 class="nav-h">{t('np.selNets')}</h4>
        {nets.length ? nets.map((n) => <div key={n} class="np-selchip small"><Icon name="check" size={12} /> {metaOfNet(n) ? metaOfNet(n).name : n}</div>) : <p class="muted small">{t('np.noNets')}</p>}
        <p class="muted small np-catalog-src">{t('np.catalogSrc')}</p>
      </nav>
      <div class="ws-center scroll">
        <div class="ws-head">
          <div><h2>{t('pub.title')}</h2><p class="muted">{t('np.sub')}</p></div>
          <span class="grow" />
          <span class={'badge ' + (errs ? 'error' : warns ? 'warn' : 'ok')}>{errs} {t('val.errors')} · {warns} {t('val.warnings')}</span>
        </div>

        <section class="card np-picker" data-picker>
          <h3><Icon name="publish" />{t('np.pickerTitle')}<span class="grow" />
            <button class="lnk small" data-net-all onClick={() => setNets(cat.map((m) => m.id))}>{t('np.selectAll')}</button>
            <button class="lnk small" data-net-none onClick={() => setNets([])}>{t('np.clearAll')}</button>
          </h3>
          <p class="muted small">{t('np.pickerHint', { n: nets.length, total: cat.length })}</p>
          <div class="np-grid">
            {cat.map((m) => (
              <NetCard key={m.id} m={m} on={nets.includes(m.id)} focus={focus === m.id} last={(pub.last[vKey(chosen[0])] || {})[m.id] || null}
                onToggle={toggleNet} onFocus={setFocus} />
            ))}
          </div>
          <div class="np-req-wrap"><ReqPanel m={focusMeta} /></div>
        </section>

        <StoreSection p={p} nets={nets} />
        <EndCardSection />
        <OverridesSection p={p} catalog={cat} />

        <section class="card np-run" data-run>
          <h3><Icon name="rocket" />{t('np.runTitle')}</h3>
          <div class="np-actions">
            <button class="btn" data-action="check" disabled={busy || !pairs.length} onClick={doCheck}><Icon name="check" /><span>{t('np.check')}</span></button>
            <button class="btn primary" data-action="export" disabled={busy || !pairs.length} onClick={() => doExport(pairs)}><Icon name="download" /><span>{busy ? t('pub.exporting') : t('np.exportSel', { n: pairs.length })}</span></button>
            <button class="btn" data-action="zip" disabled={busy || !exportable} onClick={doZip}><Icon name="download" /><span>{t('np.zipAll')}</span></button>
            <span class="grow" />
            <label class="np-force"><input type="checkbox" checked={force} onChange={(e) => setForce(e.currentTarget.checked)} data-force />{t('np.forceExport')}</label>
          </div>
          {!nets.length && <p class="np-banner warn">{t('np.pickNet')}</p>}
          {!chosen.length && <p class="np-banner warn">{t('pub.pickOne')}</p>}
          {errs > 0 && !force && <p class="np-banner err" data-blocked-banner>{t('np.bannerBlocked', { n: errs })}</p>}
          {errs > 0 && force && <p class="np-banner warn" data-forced-banner>{t('np.bannerForced')}</p>}
          {prog && (
            <div class="np-prog" data-progress>
              <div class="np-bar" role="progressbar" aria-label={t('np.runTitle')} aria-valuenow={prog.done} aria-valuemax={prog.total}>
                <i style={{ width: `${progressPct}%` }} />
                {prog.done < prog.total && <span class="np-bar-pending" style={{ left: `${progressPct}%`, width: `${100 / prog.total}%` }} />}
              </div>
              <span class="small muted">{t(prog.label ? 'np.progress' : 'np.progressDone', { done: prog.done, total: prog.total })}{prog.label && ` · ${prog.label}`}</span>
            </div>
          )}
        </section>

        <section class="np-studio">
          <h3 class="np-sec"><Icon name="check" />{t('np.studioTitle')}</h3>
          {!chosen.length && <div class="empty"><Icon name="variants" size={24} /><p>{t('pub.pickOne')}</p></div>}
          {checks.map((c) => <PreflightCard key={c.id || 'base'} c={c} name={vName(c.id)} v={vOf(c.id)} size={sizes[c.id]} busy={busy} force={force}
            onExport={() => doExport(pairs.filter((x) => x.vKey === vKey(c.id)))} />)}
        </section>

        <section class="card np-results-card" data-results-card>
          <h3 class="np-sec"><Icon name="file" />{t('np.resultsTitle')}<span class="grow" />
            <button class="lnk small" data-sizes-toggle onClick={() => setShowSizes(!showSizes)}>{showSizes ? t('np.hideSizes') : t('np.showSizes')}</button>
          </h3>
          <StandingNotice />
          <ResultsTable rows={rows} onDownload={downloadOne} onView={(k) => { const row = rows.find((x) => x.key === k); setView(k); if (row && row.r && row.r.html) setModal({ html: row.r.html, name: row.r.artifact ? row.r.artifact.name : '' }); }}
            onStoreJump={() => { const el = document.getElementById('np-store'); if (el) el.scrollIntoView({ block: 'center' }); }} />
          {showSizes && <pre class="np-sizes" data-sizes>{'network\tvariant\tbytes\tlimit\tstatus\n' + sizesTxt}</pre>}
        </section>
      </div>
      <aside class="ws-right scroll">
        <section class="card np-prevcard">
          <h3><Icon name="preview" />{t('np.previewTitle')}</h3>
          <PreviewPanel r={cur} orient={orient} onOrient={setOrient} log={log} onClear={() => setLog([])} />
        </section>
        <TrackingSection net={cur ? cur.network : focus} log={trk} onClear={() => setTrk([])} />
        <section class="card">
          <h3><Icon name="file" />{t('pub.sizeEst')}</h3>
          <div class="big-n" data-est>{!est ? t('pub.computing') : est.error ? '–' : fmtMB(est.bytes)}</div>
          {est && !est.error && <p class={'small ' + (est.bytes > BUDGET ? 'bad' : 'muted')}>{t('pub.budget', { mb: (BUDGET / 1048576).toFixed(0) })} · {vName(chosen[0] || '')}</p>}
          {parts && (
            <>
              <div class="sizebar">{bar.map(([k, v]) => <i key={k} style={{ width: `${(v / est.bytes) * 100}%`, background: BAR_COLORS[k] }} title={`${k} ${fmtMB(v)}`} />)}</div>
              <dl class="kv">{bar.map(([k, v]) => <Fragment key={k}><dt><i class="dot" style={{ background: BAR_COLORS[k] }} />{t('pub.part.' + k)}</dt><dd>{fmtMB(v)}</dd></Fragment>)}</dl>
            </>
          )}
        </section>
        <section class="card">
          <h3><Icon name="edit" />{t('pub.adSettings')}<span class="muted small"> · {M.variant ? t('pub.adForVariant', { name: M.variant.name }) : t('pub.adForBase')}</span></h3>
          <div class="form2">
            <NumField path="config.playableDuration" label={t('pub.duration')} unit="s" />
            <CheckField path="config.ad.showTutorial" label={t('pub.tutorial')} />
          </div>
        </section>
      </aside>
      {modal && (
        <div class="modal-back tight" onPointerDown={(e) => { if (e.target === e.currentTarget) setModal(null); }}>
          <div class="sheet pub-view" role="dialog" aria-label={t('np.preview')}>
            <header><h3>{t('np.preview')} · {modal.name}</h3><button class="icb" onClick={() => setModal(null)} aria-label={t('common.close')}><Icon name="x" /></button></header>
            <iframe class="pub-frame" title={t('np.preview')} sandbox="allow-scripts" srcDoc={modal.html} />
          </div>
        </div>
      )}
    </div>
  );
}
