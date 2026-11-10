import { FARM_COOK_BATCHES, FARM_COOK_METHODS, FARM_COOK_ORDER_HINT, FARM_COOK_RULES as RULES, FARM_COOK_STAGES, FARM_COOK_STATION as STATION, FARM_COOK_STEP_NAMES, ITEM_BY_ID,
  farmCookBatches, farmCookFill, farmCookHeatLimit, farmCookInput, farmCookMethod, farmCookNeedle, farmCookRank, farmCookRecipe, farmCookStage, farmCookSteps, farmCookZone,
  farmIngredientCount, farmInputPlan, farmCropQuality, type FarmCookEffect, type FarmCookMsg, type FarmCookReply, type FarmCookState, type FarmCookView, type FarmRecipe, type SelfState } from '@cziu/shared';
import { itemImg } from '../art/items';
import { FARM_COOK_ART_W, FARM_COOK_ART_H } from '../art/farmCooking';
import type { FarmCookScene } from '../world/FarmCookLayer';
import { note } from './Card';
import { ScenePopover } from './ScenePopover';
import { flash, h } from './Sheet';
import './CanteenShift.css';
import './FarmCooking.css';

export interface FarmCookHooks {
  self(): SelfState | null;
  send(message: FarmCookMsg): void;
  screen(x: number, y: number): { x: number; y: number } | null;
  pos(): { x: number; y: number };
  login(): void;
  walk(x: number, y: number): void;
  /** Still on the way there; false once the player has taken over or the route ended. */
  walking(): boolean;
  effect(effect: FarmCookEffect, recipe: FarmRecipe | null): void;
}
type Pending = { rid: string; op: string; until: number };
/** A press on the plate button or on E/Space; `pointer` is null for a key. */
type Hold = { start: number; pointer: number | null; key?: string };
type ScenePress = {pointer:number;x:number;y:number;at:number;identity:string};
/** Tighter than the server's reach, so latency can't turn an open popover into a refusal. */
const REACH = RULES.reach - .2, REQUEST_TIMEOUT = 4000, WALK_MS = 20_000, SPILL = 1.08;
/** The server takes one cooking request per 100 ms from a window; a quicker one waits its turn rather than being refused. */
const SEND_GAP = 120;
const hash = (text: string) => { let v = 2166136261; for (let i = 0; i < text.length; i++) { v ^= text.charCodeAt(i); v = Math.imul(v, 16777619); } return v >>> 0; };
const name = (id: string) => ITEM_BY_ID[id]?.name ?? id;

/**
 * 上灶: a small popover beside the pot on the prep bench. The player never freezes; a step away, an outside tap, Esc or a
 * change of account or line closes it and lets the pot go, and nothing has left the bag until the plate lands.
 */
export class FarmCookUI {
  private readonly popover: ScenePopover;
  private root: HTMLElement | null = null;
  private key = '';
  private pending: Pending | null = null;
  private want: { recipe: string; until: number } | null = null;
  /** The recipe on show before its pot exists: the batch choice, or the wait for the first reply. */
  private choosing: string | null = null;
  /** The pot this window lit. Another window's pot is not this window's to play. */
  private mine: string | null = null;
  private mineRecipe: string | null = null;
  /** The last plated round, shown above "再做一锅" so the player can go again without the recipe card. */
  private result: { text: string; sub?: string } | null = null;
  private hold: Hold | null = null;
  private scenePress: ScenePress | null = null;
  private panelPress: ScenePress | null = null;
  private sceneTarget: HTMLElement | null = null;
  private ignoredScenePointer: number | null = null;
  private autoSent = '';
  private live: { needle: HTMLElement | null; fill: HTMLElement | null } = { needle: null, fill: null };
  private acct: number | null = null;
  private line = 0;
  private clockOffset = 0;
  private lastAt = 0;
  private lastSend = -Infinity;
  private destroyed = false;

  constructor(private readonly hooks: FarmCookHooks) {
    this.popover = new ScenePopover(hooks, () => this.closed());
    window.addEventListener('keydown', this.keyDown, true);
    window.addEventListener('keyup', this.keyUp, true);
    window.addEventListener('blur', this.dropHold);
    document.addEventListener('pointerdown', this.otherPointer, true);
    document.addEventListener('pointerdown', this.sceneDown, true);
    document.addEventListener('pointermove', this.sceneMove, true);
    document.addEventListener('pointerup', this.sceneUp, true);
    document.addEventListener('pointercancel', this.sceneCancel, true);
  }

  private get state(): FarmCookState | null { return this.hooks.self()?.farmCook ?? null; }
  /** This window's pot, or null. */
  get pot(): FarmCookView | null { const a = this.state?.active; return a && a.id === this.mine ? a : null; }
  get serverNow() { return Date.now() + this.clockOffset; }
  private get busy() { return !!this.pending && performance.now() < this.pending.until; }
  get active() { return !!this.root; }
  private dist() { const p = this.hooks.pos(); return Math.hypot(p.x - STATION.x, p.y - STATION.y); }
  takeDismissTap() { return this.popover.takeDismissTap(); }

  /** From the recipe card: walk to the bench if needed, then light the stove or offer the batch sizes. */
  start(id: string) {
    if (this.destroyed) return;
    if (!this.hooks.self()) { this.hooks.login(); return; }
    if (!farmCookRecipe(id)) return;
    if (this.dist() <= REACH) { this.arrive(id); return; }
    this.want = { recipe: id, until: performance.now() + WALK_MS };
    this.hooks.walk(STATION.x, STATION.y);
  }

  private arrive(id: string) {
    this.want = null;
    const rounds = this.state?.mastery[id] ?? 0;
    this.choosing = id; this.result = null;
    this.open();
    if (farmCookBatches(rounds).length === 1) this.begin(id, 1);
  }

  private begin(id: string, batch: number) {
    const recipe=farmCookRecipe(id);if(!recipe)return;
    const plan=farmInputPlan(this.hooks.self()?.bag??{},farmCookInput(recipe,batch));
    this.choosing = id; this.result = null;
    this.send({ op: 'begin', recipe: id, batch,expectedInputs:plan?.items });
  }

  /** What a scene scene layer draws: only this window's pot. */
  scene(): FarmCookScene | null {
    const pot = this.pot, recipe = pot ? farmCookRecipe(pot.recipe) : null;
    if (!pot || !recipe) return null;
    const method = farmCookMethod(recipe), elapsed = this.serverNow - pot.stepAt;
    return { method, step: pot.step, needle: pot.step === 'heat' ? farmCookNeedle(elapsed, method) : 0, fill: this.fillNow() };
  }

  receive(m: FarmCookReply) {
    if (this.destroyed) return;
    const op = this.pending?.rid === m.rid ? this.pending.op : null;
    if (op) this.pending = null;
    if (m.duplicate) { this.refresh(); return; }
    const pot = this.state?.active ?? null, recipe = farmCookRecipe(pot?.recipe ?? this.choosing ?? '') ?? null;
    if (op === 'begin' && m.accepted) {
      this.choosing = null;
      // The popover was closed while the stove was being lit: let this pot go at once.
      if (!this.root || !pot) { if (pot) this.hooks.send({ t: 'farmCook', rid: crypto.randomUUID(), op: 'cancel', session: pot.id }); return; }
      this.mine = pot.id; this.mineRecipe = pot.recipe;
    }
    if (m.effect) this.hooks.effect(m.effect, recipe);
    if (!m.accepted) {
      if (m.reason) note(m.reason, m.effect?.sub);
      if (op === 'begin') { this.choosing = null; if (!this.pot) this.close(); }
      if (m.effect?.kind === 'cancel') { this.mine = null; this.close(); }
      this.refresh();
      return;
    }
    if (m.effect?.kind === 'done') {
      flash(m.effect.text ?? '做好了', m.effect.sub);
      this.choosing ??= this.mineRecipe; this.mine = null; this.result = { text: m.effect.text ?? '做好了', sub: m.effect.sub };
      this.refresh(); return;
    }
    if (m.effect?.kind === 'begin' && m.effect.text) flash(m.effect.text, m.effect.sub);
    this.refresh();
  }

  update(available: boolean, line: number) {
    if (this.destroyed) return;
    const at = this.state?.at ?? 0;
    if (at && at !== this.lastAt) { this.lastAt = at; this.clockOffset = at - Date.now(); }
    const acct = this.hooks.self()?.acct ?? null;
    if (acct !== this.acct || line !== this.line) { this.close(); this.want = null; this.mine = null; this.pending = null; }
    this.acct = acct; this.line = line;
    if (this.pending && performance.now() >= this.pending.until) this.pending = null;
    // Opens once the walk has ended: a popover opened on the way would close at the very next step.
    if (this.want) {
      if (!available || performance.now() > this.want.until) this.want = null;
      else if (!this.hooks.walking()) { if (this.dist() <= REACH) this.arrive(this.want.recipe); else { this.want = null; note(`走到加工坊的${STATION.name}旁再上灶`); } }
    }
    if (!this.root) return;
    if (!available || !this.popover.holds(acct, line)) { this.close(); return; }
    const active = this.state?.active ?? null;
    if (this.mine && active?.id !== this.mine) {
      // The state lands just before the reply: a plate in flight ends the pot, and the popover waits to show the result.
      if (!active && this.pending?.op === 'plate') { this.choosing = this.mineRecipe; this.mine = null; }
      else {
        if (active) note('这一锅已在另一个窗口重新开始', '这里的浮层已关闭，没有扣材料');
        this.mine = null; this.close(); return;
      }
    }
    this.refresh();
    this.tick();
    this.popover.position();
    this.positionSceneTarget();
  }

  /** The bar moves every frame without rebuilding the popover; a pot left over its fourth pass is sent in as burnt. */
  private tick() {
    const pot = this.pot, recipe = pot ? farmCookRecipe(pot.recipe) : null;
    if (!pot || !recipe) return;
    const method = farmCookMethod(recipe), elapsed = this.serverNow - pot.stepAt;
    if (pot.step === 'heat') {
      if (this.live.needle) this.live.needle.style.left = `${(farmCookNeedle(elapsed, method) * 100).toFixed(1)}%`;
      const mark = `${pot.id}:${pot.attempt}`;
      if (elapsed > farmCookHeatLimit(method) + 120 && !this.busy && this.autoSent !== mark) { this.autoSent = mark; this.send({ op: 'heat', session: pot.id, elapsed: Math.round(elapsed) }); }
    } else if (pot.step === 'plate') {
      const fill = this.fillNow();
      if (this.live.fill) this.live.fill.style.width = `${(Math.min(fill, 1) * 100).toFixed(1)}%`;
      this.live.fill?.classList.toggle('over', fill > 1);
      if (fill >= SPILL) this.releaseHold();
    }
  }

  private fillNow() {
    const pot = this.pot, recipe = pot ? farmCookRecipe(pot.recipe) : null;
    return this.hold && recipe ? farmCookFill(performance.now() - this.hold.start, farmCookMethod(recipe)) : 0;
  }

  private tapHeat() {
    const pot = this.pot;
    if (!pot || pot.step !== 'heat' || this.busy) return;
    this.send({ op: 'heat', session: pot.id, elapsed: Math.max(0, Math.round(this.serverNow - pot.stepAt)) });
  }

  private startHold(pointer: number | null, key?: string) {
    const pot = this.pot;
    if (!pot || pot.step !== 'plate' || this.busy || this.hold) return;
    this.hold = { start: performance.now(), pointer, key };
    this.root?.classList.add('holding');
  }

  private releaseHold() {
    const pot = this.pot, hold = this.hold;
    this.hold = null; this.root?.classList.remove('holding');
    if (!pot || !hold || pot.step !== 'plate') return;
    this.send({ op: 'plate', session: pot.id, hold: Math.max(1, Math.round(performance.now() - hold.start)) });
  }

  /** A hold that was interrupted is not a plate: nothing is sent and the player presses again. */
  private readonly dropHold = () => { this.scenePress=null;this.panelPress=null;if (this.hold) { this.hold = null; this.root?.classList.remove('holding'); if (this.live.fill) this.live.fill.style.width = '0%'; } };

  private timingIdentity(){const p=this.pot;return p?`${p.id}:${p.attempt}:${p.step}`:null;}
  /** A scene target, not a new visible action button. It follows the actual vessel and keeps the existing panel open. */
  private overVessel(x:number,y:number){
    const a=this.hooks.screen(STATION.ax,STATION.ay),b=this.hooks.screen(STATION.ax+1,STATION.ay);if(!a||!b)return false;
    const zoom=Math.abs(b.x-a.x)/16,w=Math.max(44,FARM_COOK_ART_W*zoom),h=Math.max(44,FARM_COOK_ART_H*zoom),cy=a.y-FARM_COOK_ART_H*zoom/2;
    return Math.abs(x-a.x)<=w/2&&Math.abs(y-cy)<=h/2;
  }
  private positionSceneTarget(){
    const target=this.sceneTarget,p=this.pot;if(!target)return;target.hidden=!this.root||!p||!['heat','plate'].includes(p.step);if(target.hidden)return;
    const a=this.hooks.screen(STATION.ax,STATION.ay),b=this.hooks.screen(STATION.ax+1,STATION.ay);if(!a||!b){target.hidden=true;return;}
    const zoom=Math.abs(b.x-a.x)/16,w=Math.max(44,FARM_COOK_ART_W*zoom),h=Math.max(44,FARM_COOK_ART_H*zoom);
    Object.assign(target.style,{left:`${a.x-w/2}px`,top:`${a.y-FARM_COOK_ART_H*zoom/2-h/2}px`,width:`${w}px`,height:`${h}px`});
  }
  private readonly sceneDown=(event:PointerEvent)=>{
    const p=this.pot;if(this.ignoredScenePointer===event.pointerId||!this.root||!p||!['heat','plate'].includes(p.step)||this.busy||this.dist()>REACH||event.target!==this.sceneTarget||!this.overVessel(event.clientX,event.clientY))return;
    event.preventDefault();event.stopImmediatePropagation();
    this.scenePress={pointer:event.pointerId,x:event.clientX,y:event.clientY,at:performance.now(),identity:this.timingIdentity()!};
    if(p.step==='plate')this.startHold(event.pointerId);
  };
  private readonly sceneMove=(event:PointerEvent)=>{const p=this.scenePress??this.panelPress;if(!p||p.pointer!==event.pointerId)return;if(Math.hypot(event.clientX-p.x,event.clientY-p.y)>12)this.dropHold();};
  private readonly sceneCancel=(event:PointerEvent)=>{if(this.ignoredScenePointer===event.pointerId)this.ignoredScenePointer=null;if((this.scenePress??this.panelPress)?.pointer===event.pointerId)this.dropHold();};
  private readonly sceneUp=(event:PointerEvent)=>{
    if(this.ignoredScenePointer===event.pointerId){this.ignoredScenePointer=null;return;}
    const p=this.scenePress;if(!p||p.pointer!==event.pointerId)return;event.preventDefault();event.stopImmediatePropagation();this.scenePress=null;
    if(p.identity!==this.timingIdentity()||this.busy||this.dist()>REACH||!this.overVessel(event.clientX,event.clientY)||Math.hypot(event.clientX-p.x,event.clientY-p.y)>12){this.dropHold();return;}
    if(this.pot?.step==='heat'){if(performance.now()-p.at<=600)this.tapHeat();}else if(this.hold?.pointer===event.pointerId)this.releaseHold();
  };

  private readonly otherPointer = (event: PointerEvent) => {
    const pointer=(this.scenePress??this.panelPress)?.pointer??this.hold?.pointer;
    if(pointer!==undefined&&event.pointerId!==pointer){this.ignoredScenePointer=event.pointerId;this.dropHold();}
  };

  private panelDown(event:PointerEvent){
    event.preventDefault();
    if(this.ignoredScenePointer===event.pointerId||this.busy||this.dist()>REACH)return false;
    const identity=this.timingIdentity();if(!identity)return false;
    this.panelPress={pointer:event.pointerId,x:event.clientX,y:event.clientY,at:performance.now(),identity};
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    return true;
  }

  private panelUp(event:PointerEvent){
    const p=this.panelPress;if(!p||p.pointer!==event.pointerId)return false;
    this.panelPress=null;
    if(p.identity!==this.timingIdentity()||this.busy||this.dist()>REACH||Math.hypot(event.clientX-p.x,event.clientY-p.y)>12){this.dropHold();return false;}
    return true;
  }

  private readonly keyDown = (event: KeyboardEvent) => {
    const pot = this.pot;
    if (!this.root || !pot || (pot.step !== 'heat' && pot.step !== 'plate')) return;
    const action = event.key === 'e' || event.key === 'E' || event.key === ' ';
    if (!action) { this.dropHold(); return; }
    event.preventDefault(); event.stopImmediatePropagation();
    if (event.repeat) return;
    if (pot.step === 'heat') this.tapHeat(); else this.startHold(null,event.key.toLowerCase());
  };

  private readonly keyUp = (event: KeyboardEvent) => {
    if (!this.hold || this.hold.pointer !== null || event.key.toLowerCase()!==this.hold.key) return;
    event.preventDefault(); event.stopImmediatePropagation();
    this.releaseHold();
  };

  private send(fields: { op: string; [key: string]: unknown }) {
    if (this.busy) return;
    const rid = crypto.randomUUID();
    this.pending = { rid, op: fields.op, until: performance.now() + REQUEST_TIMEOUT };
    // Timings were measured before this wait, and the server allows for that much delay.
    const go = () => { if (this.destroyed) return; this.lastSend = performance.now(); this.hooks.send({ t: 'farmCook', rid, ...fields } as FarmCookMsg); };
    const wait = this.lastSend + SEND_GAP - performance.now();
    if (wait > 0) setTimeout(go, wait); else go();
    this.refresh();
  }

  private open() {
    const self = this.hooks.self();
    if (!self) return;
    if (!this.root) {
      this.root = this.popover.show('section.canteen-shift-popup.farm-cook-popup', '上灶', self.acct, this.line, { ax: STATION.ax, ay: STATION.ay, width:FARM_COOK_ART_W,height:FARM_COOK_ART_H });
      this.sceneTarget=h('div.farm-cook-scene-target',{'aria-label':'料理锅的操作区域'});document.body.append(this.sceneTarget);
      for(const kind of ['pointerdown','pointerup','touchstart','touchend','mousedown','mouseup','click','dblclick','contextmenu'])this.sceneTarget.addEventListener(kind,event=>{event.preventDefault();event.stopPropagation();},{passive:false});
      this.key = '';
    }
    this.refresh();
    this.popover.position();
    this.positionSceneTarget();
  }

  close() { this.popover.close(); }

  /** Whatever closed the popover, this window's pot goes with it; nothing was taken, so there is nothing to give back. */
  private closed() {
    const pot = this.pot;
    this.root = null; this.key = ''; this.choosing = null; this.dropHold();
    this.sceneTarget?.remove();this.sceneTarget=null;this.ignoredScenePointer=null;
    this.live = { needle: null, fill: null };
    if (pot) this.hooks.send({ t: 'farmCook', rid: crypto.randomUUID(), op: 'cancel', session: pot.id });
    this.mine = null;
  }

  /** Rebuilds only when something the popover shows has changed. */
  private refresh() {
    const root = this.root, state = this.state;
    if (!root || !state) return;
    const pot = this.pot, id = pot?.recipe ?? this.choosing, recipe = id ? farmCookRecipe(id) : undefined;
    if (!recipe) { this.close(); return; }
    const bag = this.hooks.self()?.bag ?? {}, counts = Object.keys(recipe.input).map(i => farmIngredientCount(bag, i));
    const key = JSON.stringify([pot, this.choosing, this.result, state.mastery[recipe.id] ?? 0, state.bonusToday, counts, this.busy && this.pending?.op]);
    if (key === this.key) return;
    this.key = key;
    this.dropHold();
    this.live = { needle: null, fill: null };
    if (pot) this.renderPot(root, recipe, pot, state);
    else this.renderChoice(root, recipe, state);
    this.popover.position();
  }

  private heading(recipe: FarmRecipe, sub: string, batch = 1) {
    const close = h('button.btn.canteen-close', { type: 'button', 'aria-label': '关闭' }, '×');
    close.addEventListener('click', () => this.close());
    const icon = itemImg(recipe.output, true, 1);
    icon.classList.add('canteen-icon');
    const title = `${recipe.name}${batch > 1 ? ` ×${batch}` : ''}`;
    return h('div.canteen-heading', null, icon, h('div.canteen-title', null, h(`b${title.length > 5 ? '.long' : ''}`, null, title), h('small', null, sub)), close);
  }

  /** The batch buttons already say how many rounds unlock them, so the heading only counts. */
  private rankLine(recipe: FarmRecipe, state: FarmCookState) {
    const rounds = state.mastery[recipe.id] ?? 0;
    return `${farmCookRank(rounds)} · 已做 ${rounds} 轮`;
  }

  private renderChoice(root: HTMLElement, recipe: FarmRecipe, state: FarmCookState) {
    const rounds = state.mastery[recipe.id] ?? 0, bag = this.hooks.self()?.bag ?? {}, method = FARM_COOK_METHODS[farmCookMethod(recipe)];
    const parts: Node[] = [this.heading(recipe, `${method.vessel} · ${this.rankLine(recipe, state)}`)];
    const waiting = this.busy ? this.pending!.op : null;
    if (waiting === 'begin' || waiting === 'plate') { parts.push(h('p.canteen-status', null, waiting === 'begin' ? '点火中…' : '装盘中…')); root.replaceChildren(...parts); return; }
    if (this.result) parts.push(h('p.canteen-status.farm-cook-result', null, h('b', null, this.result.text), this.result.sub ? h('small', null, this.result.sub) : null));
    parts.push(h('p.canteen-caption', null, farmCookBatches(rounds).length > 1 ? '再做一锅：熟练了，可以一锅多做几份。装盘成功才扣料。' : '再做一锅：装盘成功才扣料。'));
    parts.push(h('div.farm-cook-batches', null, ...FARM_COOK_BATCHES.map(b => {
      const enough = !!farmInputPlan(bag, farmCookInput(recipe, b.size)), unlocked = rounds >= b.rounds;
      const button = h('button.canteen-choice.farm-cook-batch', { type: 'button' }, h('b', null, `×${b.size}`),
        h('small', null, !unlocked ? `做满 ${b.rounds} 轮` : enough ? `得 ${recipe.count * b.size} 份` : '材料不够')) as HTMLButtonElement;
      button.disabled = !unlocked || !enough || this.busy;
      button.addEventListener('click', () => this.begin(recipe.id, b.size));
      return button;
    })));
    root.replaceChildren(...parts);
  }

  private steps(recipe: FarmRecipe, pot: FarmCookView) {
    const all = farmCookSteps(recipe), at = all.indexOf(pot.step);
    return h('ol.farm-cook-steps', null, ...all.map((s, i) => h(`li${i < at ? '.done' : i === at ? '.now' : ''}`, null, `${i < at ? '✓' : i + 1} ${FARM_COOK_STEP_NAMES[s]}`)));
  }

  private renderPot(root: HTMLElement, recipe: FarmRecipe, pot: FarmCookView, state: FarmCookState) {
    const method = farmCookMethod(recipe), m = FARM_COOK_METHODS[method];
    const bonus = state.bonusToday < state.bonusLimit ? `零失误多 1 份（今天还可加 ${state.bonusLimit - state.bonusToday} 份）` : `今天的 ${state.bonusLimit} 份加份已满`;
    const parts: Node[] = [this.heading(recipe, `${m.vessel} · ${farmCookRank(state.mastery[recipe.id] ?? 0)}`, pot.batch), this.steps(recipe, pot)];
    if(pot.step==='heat'&&!farmCookSteps(recipe).includes('order')&&pot.inputs&&Object.keys(pot.inputs).some(id=>!Object.hasOwn(recipe.input,id)))parts.push(h('p.canteen-caption',null,`用料：${Object.entries(pot.inputs).map(([id,n])=>`${name(id)} × ${n}`).join('、')}`));
    if (pot.step === 'order') parts.push(...this.orderStep(recipe, pot));
    else if (pot.step === 'heat') parts.push(...this.heatStep(pot, method));
    else parts.push(...this.plateStep(pot, method));
    parts.push(h(`p.canteen-caption.farm-cook-note${pot.mistakes ? '.miss' : ''}`, null, pot.mistakes ? `失误 ${pot.mistakes} 次，这一锅评良，份数照常` : bonus));
    root.replaceChildren(...parts);
  }

  private orderStep(recipe: FarmRecipe, pot: FarmCookView): Node[] {
    // The layout is shuffled per attempt, so the left-to-right order never gives the answer away.
    const items = Object.keys(recipe.input).sort((a, b) => hash(`${pot.id}:${pot.attempt}:${a}`) - hash(`${pot.id}:${pot.attempt}:${b}`));
    const row = h('div.farm-cook-items', null, ...items.map(id => {
      const done = pot.picked.includes(id);
      const inputs=pot.inputs?farmInputPlan(pot.inputs,{[id]:recipe.input[id]*pot.batch})?.items:undefined;
      const exact=Object.entries(inputs??{[id]:recipe.input[id]*pot.batch});
      const detail=exact.map(([item,n])=>`${name(item)} ×${n}`).join('、');
      const label=exact.length===1?name(exact[0][0]):name(id);
      const amount=exact.length===1?`×${exact[0][1]}`:exact.map(([item,n])=>`${({normal:'普',silver:'银',gold:'金',iridium:'铱'} as const)[farmCropQuality(item)]}${n}`).join(' ');
      const button = h(`button.farm-cook-item${done ? '.in' : ''}`, { type: 'button', 'aria-pressed': done,'aria-label':detail,title:detail }, itemImg(exact[0][0], true, 2), h('span', null, label), h('small', null, done ? '已下锅' : `${exact.length===1?FARM_COOK_STAGES[farmCookStage(id)]+' ':''}${amount}`)) as HTMLButtonElement;
      button.disabled = done || this.busy;
      button.addEventListener('click', () => { if (!done) this.send({ op: 'pick', session: pot.id, item: id }); });
      return button;
    }));
    const inPot = pot.picked.length ? `锅里：${pot.picked.map(name).join(' → ')}` : '锅里还是空的';
    return [h('p.canteen-status', null, FARM_COOK_ORDER_HINT), row, h('p.canteen-caption', null, inPot)];
  }

  private heatStep(pot: FarmCookView, method: ReturnType<typeof farmCookMethod>): Node[] {
    const m = FARM_COOK_METHODS[method].heat, zone = farmCookZone(pot.id, pot.attempt, 'heat', method);
    const needle = h('i.farm-cook-needle'), bar = h('div.farm-cook-bar.heat', { role: 'button', 'aria-label': `${m.verb}：指针在亮区时点这里` },
      h('span.farm-cook-zone', { style: `left:${zone.from * 100}%;width:${(zone.to - zone.from) * 100}%` }), needle, h('small.low', null, method === 'mix' ? '轻' : '小火'), h('small.high', null, method === 'mix' ? '重' : '大火'));
    bar.addEventListener('pointerdown',e=>this.panelDown(e));
    bar.addEventListener('pointercancel',this.dropHold);
    bar.addEventListener('pointerup',e=>{if(this.panelUp(e))this.tapHeat();});
    const button = h('button.canteen-choice.primary.farm-cook-go', { type: 'button' }, h('b', null, `${m.verb}！`), h('small', null, '指针进亮区时点')) as HTMLButtonElement;
    button.disabled = this.busy;
    button.addEventListener('pointerdown',e=>this.panelDown(e));
    button.addEventListener('pointercancel',this.dropHold);
    button.addEventListener('pointerup',e=>{if(this.panelUp(e))this.tapHeat();});
    button.addEventListener('click',e=>{if(e.detail===0)this.tapHeat();});
    this.live.needle = needle;
    return [h('p.canteen-status', null, `${m.verb}：指针进亮区时点锅（E / 空格）`), bar, button];
  }

  private plateStep(pot: FarmCookView, method: ReturnType<typeof farmCookMethod>): Node[] {
    const m = FARM_COOK_METHODS[method].plate, zone = farmCookZone(pot.id, pot.attempt, 'plate', method);
    const fill = h('i.farm-cook-fill'), bar = h('div.farm-cook-bar.plate', null, fill, h('span.farm-cook-line', { style: `left:${zone.from * 100}%;width:${(zone.to - zone.from) * 100}%` }));
    const button = h('button.canteen-choice.primary.farm-cook-go.hold', { type: 'button' }, h('b', null, `按住${m.verb}`), h('small', null, '到线内松手')) as HTMLButtonElement;
    button.disabled = this.busy;
    button.addEventListener('pointerdown', e => { if(this.panelDown(e))this.startHold(e.pointerId); });
    button.addEventListener('pointerup', event => { if (this.panelUp(event)&&this.hold?.pointer === event.pointerId) this.releaseHold(); });
    button.addEventListener('pointercancel', this.dropHold);
    button.addEventListener('contextmenu', e => e.preventDefault());
    this.live.fill = fill;
    return [h('p.canteen-status', null, `${m.verb}：按住锅，到线内松手（E / 空格）`), bar, button];
  }

  inspect() {
    const pot = this.pot, recipe = pot ? farmCookRecipe(pot.recipe) : null, method = recipe ? farmCookMethod(recipe) : null, at = this.hooks.pos();
    return {
      me: this.hooks.screen(at.x, at.y), head: this.hooks.screen(at.x, at.y - 28 / 16), potAt: this.hooks.screen(STATION.ax, STATION.ay),
      open: !!this.root, pot: pot ? { id: pot.id, step: pot.step, attempt: pot.attempt, picked: pot.picked, mistakes: pot.mistakes, batch: pot.batch, stepAt: pot.stepAt } : null,
      choosing: this.choosing, pending: this.busy, walking: !!this.want, holding: !!this.hold, offset: this.clockOffset,
      zone: pot && method && pot.step !== 'order' ? farmCookZone(pot.id, pot.attempt, pot.step, method) : null,
      sweep: method ? FARM_COOK_METHODS[method].heat.sweepMs : null, fillMs: method ? FARM_COOK_METHODS[method].plate.fillMs : null,
    };
  }

  destroy() {
    if (this.destroyed) return;
    this.destroyed = true;
    this.popover.destroy();
    window.removeEventListener('keydown', this.keyDown, true);
    window.removeEventListener('keyup', this.keyUp, true);
    window.removeEventListener('blur', this.dropHold);
    document.removeEventListener('pointerdown', this.otherPointer, true);
    document.removeEventListener('pointerdown', this.sceneDown, true);
    document.removeEventListener('pointermove', this.sceneMove, true);
    document.removeEventListener('pointerup', this.sceneUp, true);
    document.removeEventListener('pointercancel', this.sceneCancel, true);
  }
}
