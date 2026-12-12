// Inspector tab "Map": pick the map the working scene shows (docs/MAP_TAB.md). Switching is one undoable step; edits of
// the map you leave stay in the project (project.mapStash) and come back when you switch back.
import { M } from '../store.js';
import { useStore } from '../ui.jsx';
import { ts } from './i18n.js';
import { MAPS } from '../../shared/maps.js';
import { exportProjectFile } from '../commands.js';
import '../map_sync.js';

export function MapPanel() {
  useStore();
  const cur = M.mapId;
  return (
    <div class="pn" data-scene="map">
      <p class="pn-hint">{ts('map.hint')}</p>
      <div class="seg full" role="group" aria-label={ts('tab.map')}>
        {MAPS.map((m) => (
          <button key={m.id} class={cur === m.id ? 'on' : ''} disabled={!m.load()} onClick={() => M.setMap(m.id)} data-map={m.id} title={m.load() ? '' : ts('map.missing')}>{m.label}</button>
        ))}
      </div>
      <div class="pn-sec" data-map-default>
        <p class="pn-hint">{ts('map.defHint')}</p>
        <button class="btn" onClick={() => { if (M.setMapDefault()) { exportProjectFile(); M.toast('ok', ts('map.defSaved')); } }} data-map-default-set>{ts('map.defSet')}</button>
        {M.mapDefault(cur) && <button class="btn" onClick={() => M.clearMapDefault()} data-map-default-clear>{ts('map.defClear')}</button>}
        <p class="pn-hint" data-map-default-state>{M.mapDefault(cur) ? ts('map.defOn') : ts('map.defOff')}</p>
      </div>
    </div>
  );
}
