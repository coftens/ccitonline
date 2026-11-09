import { PASSPORT_STAMPS, type CampusLabel } from '@cziu/shared';
import { byId } from '../hud';
import { openPanel } from './Panels';

/** Stamp places (label ids) and the sets that earn a title. */
const STAMPS = PASSPORT_STAMPS;
const SETS: { name: string; title: string; ids: string[] }[] = [
  { name: '四桥', title: '四桥行者', ids: ['br_lanling', 'br_jinling', 'br_piling', 'br_yanling'] },
  { name: '两门', title: '常信迎宾员', ids: ['south_gate', 'north_gate'] },
  { name: '干饭', title: '干饭人', ids: ['canteen1', 'canteen2'] },
  { name: '运动', title: '操场常客', ids: ['stadium', 'gym'] },
];
const KEY = 'cziu.stamps';
/** landmarks: stamp within this many metres of the label; buildings: when E would show their card */
const NEAR_M = 9;

/**
 * 打卡护照: walk up to a landmark to stamp it (kept in this browser); collect a set for a title. The stamps are
 * red seals (印章) on a paper page, opened from the toolbar.
 */
export class Passport {
  private readonly got: Record<string, number>;
  private readonly places: CampusLabel[];
  private toastTimer = 0;

  constructor(labels: CampusLabel[]) {
    const byId_ = new Map(labels.map((l) => [l.id, l]));
    this.places = STAMPS.map((id) => byId_.get(id)).filter((l): l is CampusLabel => !!l);
    let saved: Record<string, number> = {};
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    } catch { /* private mode / bad data */ }
    this.got = saved && typeof saved === 'object' ? saved : {};
    byId('tb-pass').addEventListener('click', () => this.toggle());
    byId('pass-panel').addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('.close')) this.toggle(false);
    });
    this.render();
  }

  get count(): number {
    return this.places.filter((l) => this.got[l.id]).length;
  }

  get total(): number {
    return this.places.length;
  }

  /** called after a new stamp (account sync) */
  onStamp: () => void = () => {};

  /** label id → stamp time, for syncing with an account */
  get stamps(): Record<string, number> {
    return { ...this.got };
  }

  /** Add stamps from the account (earliest time wins). */
  merge(stamps: Record<string, number>) {
    for (const [k, v] of Object.entries(stamps)) if (!this.got[k] || v < this.got[k]) this.got[k] = v;
    try { localStorage.setItem(KEY, JSON.stringify(this.got)); } catch { /* private mode */ }
    this.render();
  }

  /** Called a few times a second with the player's position and the building whose card E would open. */
  check(x: number, y: number, nearBuilding: CampusLabel | null) {
    for (const l of this.places) {
      if (this.got[l.id]) continue;
      const hit = l.kind === 'building' ? nearBuilding?.id === l.id || (l.id === 'stadium' && Math.hypot(l.x - x, l.y - y) < 40) : Math.hypot(l.x - x, l.y - y) < NEAR_M;
      if (hit) this.stamp(l);
    }
  }

  private stamp(l: CampusLabel) {
    this.got[l.id] = Date.now();
    try {
      localStorage.setItem(KEY, JSON.stringify(this.got));
    } catch { /* private mode */ }
    const done = SETS.find((s) => s.ids.includes(l.id) && s.ids.every((id) => this.got[id]));
    this.toast(l.name, done ? `集齐「${done.name}」，获得称号「${done.title}」` : `打卡护照 ${this.count}/${this.places.length}`);
    this.render();
    this.onStamp();
  }

  private toast(name: string, sub: string) {
    const t = byId('toast');
    t.replaceChildren(seal(name, true), Object.assign(document.createElement('div'), { className: 'txt', innerHTML: '' }));
    const txt = t.querySelector('.txt')!;
    const a = document.createElement('b');
    a.textContent = `盖章！${name}`;
    const b = document.createElement('div');
    b.className = 'dim';
    b.textContent = sub;
    txt.append(a, b);
    t.hidden = false;
    t.classList.remove('show');
    void t.offsetWidth;
    t.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => (t.hidden = true), 3200);
  }

  toggle(show?: boolean) {
    const p = byId('pass-panel');
    p.hidden = show === undefined ? !p.hidden : !show;
    if (!p.hidden) { openPanel(p); this.render(); }
  }

  private render() {
    byId('tb-pass').textContent = `护照 ${this.count}/${this.places.length}`;
    const [head, ...rest] = this.view(true);
    byId('pass-panel').replaceChildren(head, ...rest);
  }

  /** The passport page (stamp grid, sets, hint); with a head + close button for the pop-up. */
  view(withHead = false): HTMLElement[] {
    const grid = document.createElement('div');
    grid.className = 'pass-grid';
    for (const l of this.places) {
      const cell = document.createElement('div');
      cell.className = `cell${this.got[l.id] ? ' got' : ''}`;
      cell.append(seal(l.name, !!this.got[l.id]));
      const n = document.createElement('div');
      n.className = 'name';
      n.textContent = this.got[l.id] ? l.name : '？？？';
      cell.title = this.got[l.id] ? `${l.name} · ${new Date(this.got[l.id]).toLocaleDateString('zh-CN')}` : '还没去过';
      cell.append(n);
      grid.append(cell);
    }
    const sets = document.createElement('div');
    sets.className = 'pass-sets';
    for (const s of SETS) {
      const have = s.ids.filter((id) => this.got[id]).length;
      const row = document.createElement('div');
      row.className = have === s.ids.length ? 'done' : '';
      row.textContent = `${s.name} ${have}/${s.ids.length} → 称号「${s.title}」`;
      sets.append(row);
    }
    const hint = document.createElement('div');
    hint.className = 'dim';
    hint.textContent = '走到地标旁边自动盖章，记录保存在这台设备的浏览器里（登录后跟着账号走）。';
    if (!withHead) return [grid, sets, hint];
    const head = document.createElement('div');
    head.className = 'card-head';
    head.innerHTML = `<span class="card-title">打卡护照</span><span class="tag">${this.count}/${this.places.length}</span><button class="btn close">关闭</button>`;
    return [head, grid, sets, hint];
  }
}

/** A red seal with the first two characters of the place (grey dashed ring when not yet stamped). */
function seal(name: string, got: boolean): HTMLElement {
  const s = document.createElement('div');
  s.className = `seal${got ? '' : ' empty'}`;
  const core = name.replace(/[（(].*$/, '').replace(/^(常州信息职业技术大学)/, '');
  s.textContent = got ? core.slice(0, 2) : '？';
  // a slight random tilt, fixed per place, like a hand-pressed stamp
  let h = 0;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) | 0;
  s.style.setProperty('--tilt', `${(h % 15) - 7}deg`);
  return s;
}
