// Start page (owner OPTIMIZE this wave): big "open Map_1" call to action (with or without the 3-step tour, optimize/tour.jsx),
// 3 steps explained in plain Vietnamese, templates, recent projects (open / duplicate / delete), open a project file, drop a file.
import { useEffect, useState } from 'preact/hooks';
import { M } from './store.js';
import { useStore, t } from './ui.jsx';
import { getLang } from './i18n.js';
import { Icon } from './icons.jsx';
import { TEMPLATES, resolveVariant, gameplayOf } from './v2.js';
import { LevelMap } from './levelmap.jsx';
import { builtinUIAssets } from '../ui/assets.js'; // FINAL: the airport has no sawmill routes for LevelMap: the card shows the Map4 logo
import { openFilePicker } from './commands.js';
import { LangSwitch } from './lang_switch.jsx';
import { fmtAgo, fmtS } from './fmt.js';
import { measurePacing } from './v2.js';
import { startTour, tourDone } from './optimize/tour.jsx';
import { tx, Help } from './optimize/ui_util.jsx';
import './optimize/optimize.css';

// open the Map_1 template; the tour runs on demand, and once on the very first project of this browser
function openMap1(tour) { const first = !tourDone(); M.newProject(TEMPLATES[0].id); if (tour || first) startTour(); }

function TemplateCard({ tpl }) {
  const lvl = resolveVariant(tpl.project, null);
  const pc = measurePacing(lvl);
  const nameKey = 'tpl.' + tpl.id;
  const title = t(nameKey) === nameKey ? tpl.name : t(nameKey);
  const descKey = 'tpl.' + tpl.id + '.desc';
  const desc = t(descKey) === descKey ? tpl.description : t(descKey);
  const gp = gameplayOf(lvl); // GAMEPLAY REGISTRY: badge of the template's gameplay
  const logo = !tpl.thumb && builtinUIAssets().image('logo_airport');
  return (
    <button class="tcard" data-template={tpl.id} onClick={() => M.newProject(tpl.id)}>
      <div class="tcard-img">{tpl.thumb ? <img src={tpl.thumb} alt="" /> : logo ? <img src={logo} alt="" style={{ objectFit: 'contain', padding: '14px' }} /> : <LevelMap level={lvl} />}</div>
      <div class="tcard-b">
        <strong>{title}</strong> {gp && <span class="tcard-gp" data-gameplay={gp.id}>{(getLang() === 'en' ? gp.label_en : gp.label_vi) || gp.label_en}</span>}
        {desc && <p>{desc}</p>}
        <div class="tcard-m">
          <span title={t('pace.firstCash')}><Icon name="flag" size={12} /> {fmtS(pc.firstCash, 0)}</span>
          <span>{tpl.project.variants.length} {t('var.count')}</span>
          <span class="tcard-chips">{tpl.project.variants.map((v) => <i key={v.id} style={{ background: v.color }} />)}</span>
        </div>
      </div>
      <span class="tcard-go"><Icon name="plus" size={14} />{t('start.create')}</span>
    </button>
  );
}

function RecentRow({ r }) {
  const [busy, setBusy] = useState(false);
  const del = async (e) => {
    e.stopPropagation();
    if (!window.confirm(t('start.deleteConfirm', { name: r.name }))) return;
    setBusy(true);
    await M.deleteProjectById(r.id);
  };
  return (
    <div class="rrow" role="button" tabIndex={0} data-project={r.id} onClick={() => M.openProjectById(r.id)}
      onKeyDown={(e) => { if (e.key === 'Enter') M.openProjectById(r.id); }}>
      <span class="rrow-ic"><Icon name="file" /></span>
      <span class="rrow-t">
        <strong>{r.name}</strong>
        <em>{fmtAgo(r.updatedAt, t)} · {r.variants} {t('var.count')}{r.template ? ` · ${r.template}` : ''}</em>
      </span>
      <span class="tcard-chips">{(r.colors || []).map((c, i) => <i key={i} style={{ background: c }} />)}</span>
      <button class="icb" title={t('start.duplicate')} aria-label={t('start.duplicate')} disabled={busy} onClick={(e) => { e.stopPropagation(); M.duplicateProjectById(r.id); }}><Icon name="copy" /></button>
      <button class="icb danger" title={t('start.delete')} aria-label={t('start.delete')} disabled={busy} onClick={del}><Icon name="trash" /></button>
    </div>
  );
}

export function StartPage() {
  useStore();
  useEffect(() => { M.refreshRecent(); }, []);
  const recent = M.recent || [];
  return (
    <div class="start">
      <header class="start-top">
        <div class="brand big"><span class="brand-mark">TM</span><span class="brand-t">{t('app.name')}</span></div>
        <span class="grow" />
        <LangSwitch />
      </header>
      <div class="start-body">
        <section class="start-hero">
          <h1>{t('start.title')}</h1>
          <p>{t('start.sub')}</p>
          <div class="st-hero-cta">
            <button class="btn primary" data-start="map1" onClick={() => openMap1(false)} title={tx('Tạo dự án mới từ sân bay Map_1 của game', 'New project from the game\'s Map_1 airport')}>
              <Icon name="plus" />{tx('Mở mẫu Map_1 (Sân bay)', 'Open the Map_1 template (airport)')}</button>
            <button class="btn" data-start="tour" onClick={() => openMap1(true)}><Icon name="info" />{tx('Mở kèm hướng dẫn 3 bước', 'Open with the 3-step tour')}</button>
            <button class="btn" onClick={openFilePicker}><Icon name="folder" />{t('start.openFile')}</button>
          </div>
          <div class="st-steps">
            {[[tx('Chỉnh cảnh và lối chơi', 'Edit the scene and gameplay'), tx('Kéo thả vật thể trên sân bay, đổi tiền thưởng, tốc độ máy bay, âm thanh.', 'Drag objects on the airport, change rewards, plane speed, sounds.')],
              [tx('Chơi thử', 'Play it'), tx('Bấm Xem thử để chơi đúng bản quảng cáo sẽ xuất, trên khung điện thoại.', 'Press Preview to play the exact ad in a phone frame.')],
              [tx('Tối ưu và xuất', 'Optimise and export'), tx('Chọn mức Nhẹ / Cân bằng / Đẹp trong tab Tối ưu, rồi Xuất quảng cáo cho từng mạng.', 'Pick Light / Balanced / Best in the Optimise tab, then export one ad per network.')]].map(([h, d], i) => (
              <div class="st-step" key={i}><b>{i + 1}</b><strong>{h}</strong><p>{d}</p></div>
            ))}
          </div>
        </section>
        <section class="start-sec">
          <div class="sec-h"><h2>{t('start.templates')}</h2><Help vi="Mẫu là một dự án làm sẵn từ game Unity. Bấm để tạo bản sao riêng của bạn; mẫu gốc không bị sửa." en="A template is a ready project made from the Unity game. Click to create your own copy; the template is never changed." /><span class="muted">{t('start.templatesHint')}</span></div>
          <div class="tgrid">{TEMPLATES.map((tpl) => <TemplateCard key={tpl.id} tpl={tpl} />)}</div>
        </section>
        <section class="start-sec">
          <div class="sec-h">
            <h2>{t('start.recent')}</h2><Help vi="Dự án tự lưu trong trình duyệt này. Bấm để mở lại; nút sao chép tạo bản thử nghiệm." en="Projects save themselves in this browser. Click to reopen; copy makes a test copy." />
            <span class="grow" />
            <button class="btn" onClick={openFilePicker}><Icon name="folder" /><span>{t('start.openFile')}</span></button>
          </div>
          {recent.length ? <div class="rlist">{recent.map((r) => <RecentRow key={r.id} r={r} />)}</div> : (
            <div class="empty">
              <Icon name="folder" size={28} />
              <p>{t('start.noRecent')}</p>
              <span class="muted">{t('start.dropHint')}</span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
