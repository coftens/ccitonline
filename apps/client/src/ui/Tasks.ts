import { taskEntries, type CampusMeta, type SelfState, type WView, type TaskEntry } from '@cziu/shared';
import { btn, h, Sheet } from './Sheet';
import { para } from './Card';

interface TaskHost {
  meta: CampusMeta; self(): SelfState | null; wonder(): WView | null; job(): string | null;
  open(task: TaskEntry): void; navigate(place?: string, point?: { x: number; y: number }): void;
  openWonders(): void;
}

export class Tasks {
  readonly panel: Sheet;
  readonly hud: HTMLElement;
  private rows: TaskEntry[] = [];
  private signature = '';
  private collapsed = matchMedia('(max-width: 600px)').matches;
  constructor(private readonly host: TaskHost) {
    this.panel = new Sheet('tasks', '任务手账', ['已接任务'], (_t, body) => this.render(body));
    const button = btn('任务', () => this.panel.toggle(), { title: '已接任务（K）' }); button.id = 'tb-tasks';
    document.getElementById('toolbar')!.append(button);
    this.hud = h('section.panel', { id: 'task-tracker', hidden: true, 'aria-label': '已接任务追踪' });
    document.getElementById('hud')!.append(this.hud);
  }

  update() {
    const rows = taskEntries(this.host.self(), this.host.wonder(), this.host.meta, this.host.job());
    const signature = JSON.stringify([this.host.wonder()?.access.unlocked ?? false, rows]);
    if (this.signature === signature) return;
    this.signature = signature; this.rows = rows;
    this.draw(); void this.panel.refresh();
  }

  private draw() {
    this.hud.hidden = this.rows.length === 0;
    const head = h('div.task-tracker-head', null, btn(`任务追踪 · ${this.rows.length}`, () => this.panel.open()),
      btn(this.collapsed ? '展开' : '收起', () => { this.collapsed = !this.collapsed; this.draw(); }, { title: '展开或收起已接任务' }));
    const list = h('div.task-tracker-list', { hidden: this.collapsed }, ...this.rows.map(t => {
      const row = h('button.task-track', { type: 'button', 'data-kind': t.kind, title: `${t.title}：${t.objective}` },
        h('span.task-kind', null, t.category), h('b', null, t.title), h('span.task-objective', null, t.objective), t.detail ? h('small', null, t.detail) : null);
      row.addEventListener('click', () => this.host.open(t)); return row;
    }));
    this.hud.replaceChildren(head, list);
  }

  private render(body: HTMLElement) {
    this.panel.setTag(`${this.rows.length} 项进行中`);
    body.replaceChildren(...(this.rows.length ? this.rows.map(t => h('div.task-entry', { 'data-kind': t.kind },
      h('div.task-entry-head', null, h('span.task-kind', null, t.category), h('b', null, t.title), t.paused ? h('span.dim', null, '已暂停') : null),
      para(t.objective), t.detail ? para(t.detail, 'dim') : null,
      h('div.acts', null, btn('查看任务', () => this.host.open(t)), t.place || t.point ? btn('导航', () => { this.panel.close(); this.host.navigate(t.place, t.point); }) : null))) :
      [h('div.w-section', null, h('h3', null, '暂时没有已接任务'), para('去公告栏或找校园里的人接每日委托，也可以在手账中接取学期目标、制作委托与救助站支线。', 'dim'))]));
    if (this.host.wonder()?.access.unlocked && !this.rows.some(t => t.id === 'wonders')) body.append(h('div.w-section', null,
      h('h3', null, '已开放的活动'), btn('七不思议 · 永久开放', () => this.host.openWonders())));
  }
}
