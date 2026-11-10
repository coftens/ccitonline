import {
  ADOPT, COATS, COAT_BY_ID, COLLARS, ITEMS, PERSONAS, PERSONA_NAME, ZONES, ZONE_BY_ID, animalLooks,
  type AnimalRec, type ClientMsg, type PetAct, type Species,
} from '@cziu/shared';
import { animalPortrait } from '../art/animals';
import type { Sound } from '../audio/Sound';
import type { AnimalLayer } from '../world/AnimalLayer';
import type { Account } from './Account';
import { note, para, row, type Card, type CardAction } from './Card';
import type { Play } from './Play';
import { Sheet, btn, h, shrinkPhoto } from './Sheet';

export interface PetHooks {
  send(m: ClientMsg): void;
  account: Account;
  play: Play;
  card: Card;
  audio: Sound;
  layer: AnimalLayer;
  /** the camera photo (the existing 拍照) */
  photo(name: string): void;
  openBestiary(): void;
  /** the player, metres */
  pos(): { x: number; y: number };
}

const API = `${import.meta.env.BASE_URL}campus/api/`;
const FIELD_NAME = { name: '名字', persona: '性格', intro: '介绍' } as const;
type Field = keyof typeof FIELD_NAME;

interface Detail {
  a: AnimalRec;
  props: Record<Field, { id: number; text: string; by: string; at: number; votes: number; mine: boolean }[]>;
  comments: { id: number; by: string; text: string; at: number }[];
  photos: { id: number; by: string; at: number; status: string; own: number; likes: number; liked: number }[];
  bond: { aff: number; n: number; first: number } | null;
}

const hearts = (aff: number) => '❤'.repeat(Math.min(5, Math.floor(aff / 20))) + '♡'.repeat(5 - Math.min(5, Math.floor(aff / 20)));
const date = (ms: number) => new Date(ms).toLocaleDateString('zh-CN');

/**
 * 第八批 #3 #5 #7 #9: the cards and pages around the campus animals — the card you get near one (摸摸 / 喂食 / 逗玩 /
 * 拍照), its page (names, personas and intros proposed and liked by players, photos, comments, reports), the 图鉴,
 * the rescue station and its registration form.
 */
export class Pets {
  private readonly page: Sheet;
  private readonly form: Sheet;
  private cur = 0;
  private detail: Detail | null = null;
  /** registration form state */
  private draft = { species: 'cat' as Species, coat: 'orange', collar: 'none', persona: 'friendly', zone: 'station', name: '', intro: '', photo: '' };
  /** local blob URLs for my own photos still waiting for review */
  private readonly ownUrls = new Map<number, string>();

  /** 第九批: more buttons on the station's card (donating a 猫窝) */
  stationExtra: () => CardAction[] = () => [];

  constructor(private readonly h: PetHooks) {
    this.page = new Sheet('pet-sheet', '小动物档案', ['资料', '照片', '留言', '举报'], (tab, body) => this.renderPage(tab, body));
    this.form = new Sheet('adopt-sheet', '登记校园小动物', [], (_t, body) => this.renderForm(body));
  }

  // ---------------------------------------------------------------------------------------------- the card

  /** Near an animal (E / click): who it is, and what you can do with it. */
  card(a: AnimalRec) {
    const s = this.h.play.self;
    const aff = s?.bonds[a.id];
    const facts: Node[] = [
      h('div.pet-head', null, animalPortrait(a.species, a.coat, a.collar, 3, 16), h('div', null,
        row('毛色', animalLooks(a)), row('性格', `${PERSONA_NAME[a.persona] ?? a.persona} · ${PERSONAS.find((p) => p.id === a.persona)?.desc ?? ''}`),
        row('常出没', ZONE_BY_ID[a.zone]?.name ?? a.zone),
        row('亲密度', aff !== undefined ? `${hearts(aff)} ${aff}` : s ? '还不认识（互动一次就收录进图鉴）' : '登录后可以互动'))),
    ];
    const pages: Node[][] = [facts, [para(a.intro || '还没有介绍，去档案里写一条吧。'), row('登记', `${a.by} · ${date(a.at)}`), row('全校互动', `${a.pets} 次`)]];
    const actions: CardAction[] = [];
    if (!s) actions.push({ label: '登录后互动', run: () => this.h.account.toggle(true) });
    else {
      actions.push({ label: '摸摸', run: () => this.act(a, 'pet') });
      const treats = ITEMS.filter((i) => i.feeds === a.species && (s.bag[i.id] ?? 0) > 0).sort((p, q) => (q.aff ?? 0) - (p.aff ?? 0));
      actions.push(treats.length
        ? { label: `喂${treats[0].name}（${s.bag[treats[0].id]}）`, run: () => this.act(a, 'feed', treats[0].id) }
        : { label: '喂食', run: () => note(`包里没有${a.species === 'cat' ? '猫条、猫罐头或猫粮' : '狗粮或磨牙棒'}`, '救助站小卖部有卖，跑腿任务也会奖励') });
      actions.push({ label: '逗玩', run: () => this.act(a, 'play') });
      actions.push({ label: '拍照', run: () => { this.act(a, 'photo'); this.h.photo(a.name); } });
    }
    actions.push({ label: '档案', run: () => this.open(a.id) });
    this.h.card.show({ title: a.name, tag: a.species === 'cat' ? '校园猫' : '校园狗', pages, actions });
  }

  private act(a: AnimalRec, act: PetAct, item?: string) {
    this.h.send({ t: 'pet', id: a.id, act, item });
  }

  /** The server says someone did something to an animal (me: by is my peer id). */
  onPet(id: number, act: PetAct, ok: boolean, by: { x: number; y: number } | null, mine: boolean, text?: string) {
    const p = by ?? this.h.pos();
    this.h.layer.react(id, act, ok, p.x, p.y, mine);
    if (mine && text) note(text, ok ? '' : this.h.layer.get(id)?.move.p === 'aloof' ? '高冷的小家伙，下次带点吃的试试' : '');
    if (mine && this.page.isOpen && this.cur === id) void this.load(id);
  }

  // ---------------------------------------------------------------------------------------------- its page

  open(id: number, tab?: string) {
    this.cur = id;
    this.detail = null;
    this.page.open(tab);
    void this.load(id);
  }

  private async load(id: number) {
    try {
      this.detail = await this.h.account.api<Detail>('GET', `animals/${id}`);
      if (this.cur === id) void this.page.refresh();
    } catch (e) {
      this.page.body.replaceChildren(para((e as Error).message, 'dim'));
    }
  }

  private renderPage(tab: string, body: HTMLElement) {
    const d = this.detail;
    if (!d || d.a.id !== this.cur) { body.replaceChildren(para('载入中……', 'dim')); return; }
    const a = this.h.layer.get(d.a.id) ?? d.a;
    this.page.setTitle(`${a.name} · 小动物档案`);
    this.page.setTag(a.species === 'cat' ? '校园猫' : '校园狗');
    if (tab === '资料') return this.renderInfo(body, d, a);
    if (tab === '照片') return this.renderPhotos(body, d);
    if (tab === '留言') return this.renderComments(body, d);
    return this.renderReport(body, d);
  }

  private renderInfo(body: HTMLElement, d: Detail, a: AnimalRec) {
    const cover = a.cover ? h('img.cover', { src: `${API}photos/${a.cover}`, alt: a.name }) : null;
    const head = h('div.pet-head', null, animalPortrait(a.species, a.coat, a.collar, 4, 16), h('div', null,
      row('毛色', animalLooks(a)), row('性格', PERSONA_NAME[a.persona] ?? a.persona), row('常出没', ZONE_BY_ID[a.zone]?.name ?? a.zone),
      row('登记', `${a.by} · ${date(a.at)}`), row('全校互动', `${a.pets} 次`),
      row('我的亲密度', d.bond ? `${hearts(d.bond.aff)} ${d.bond.aff}（${d.bond.n} 次，${date(d.bond.first)} 认识）` : '还没收录'),
      h('div.dim', null, a.intro)), cover);
    const sections = (['name', 'persona', 'intro'] as Field[]).map((f) => this.proposals(d, f));
    body.replaceChildren(head, para('名字、性格、介绍都由大家提名、点赞决定：显示的是赞最多的那条。每人每项一票，可以改投。', 'dim'), ...sections);
  }

  private proposals(d: Detail, f: Field): HTMLElement {
    const vote = this.h.play.short('vote'), propose = this.h.play.short('propose');
    const list = d.props[f].map((p, i) => h('div.prop' + (i === 0 ? '.top' : ''), null,
      h('span.txt', null, f === 'persona' ? PERSONA_NAME[p.text] ?? p.text : p.text),
      h('span.dim', null, `${p.by}`),
      btn(`${p.mine ? '❤' : '♡'} ${p.votes}`, async () => {
        try { this.detail = await this.h.account.api<Detail>('POST', `animals/${d.a.id}/votes`, { proposal: p.id }); void this.page.refresh(); } catch (e) { note((e as Error).message); }
      }, { disabled: vote, cls: p.mine ? 'liked' : '' })));
    let input: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    if (f === 'persona') input = h('select', null, ...PERSONAS.map((p) => h('option', { value: p.id }, `${p.name}：${p.desc}`)));
    else if (f === 'name') input = h('input', { maxLength: 8, placeholder: '新名字（1–8 个字）' });
    else input = h('textarea', { maxLength: 80, rows: 2, placeholder: '写一段介绍（80 字以内）' });
    const status = h('span.dim');
    const add = btn('提名', async () => {
      try {
        this.detail = await this.h.account.api<Detail>('POST', `animals/${d.a.id}/proposals`, { field: f, text: input.value.trim() });
        void this.page.refresh();
      } catch (e) { status.textContent = (e as Error).message; }
    }, { disabled: propose });
    return h('div.group', null, h('h4', null, `${FIELD_NAME[f]} · ${d.props[f].length} 条提名`), ...list,
      h('div.prop-add', null, input, add), propose ? h('div.dim', null, `提名：${propose}`) : status);
  }

  private renderPhotos(body: HTMLElement, d: Detail) {
    const short = this.h.play.short('propose'), like = this.h.play.short('vote');
    const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
    const status = h('span.dim');
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      status.textContent = '压缩上传中……';
      try {
        const p = await shrinkPhoto(f);
        this.detail = await this.h.account.api<Detail>('POST', `animals/${d.a.id}/photos`, { photo: p.data });
        void this.page.refresh();
      } catch (e) { status.textContent = (e as Error).message; }
    });
    const grid = h('div.photo-grid', null, ...d.photos.map((p) => {
      const img = h('img', { alt: '', loading: 'lazy' });
      if (p.status === 'ok') img.src = `${API}photos/${p.id}`;
      else void this.ownPhoto(p.id).then((u) => { if (u) img.src = u; });
      return h('div.photo' + (p.status !== 'ok' ? '.pending' : '') + (d.a.cover === p.id ? '.cover' : ''), null, img,
        h('div.cap', null, h('span', null, p.by), p.status === 'ok'
          ? btn(`${p.liked ? '❤' : '♡'} ${p.likes}`, async () => {
            try { await this.h.account.api('POST', `photos/${p.id}/like`, { on: !p.liked }); void this.load(d.a.id); } catch (e) { note((e as Error).message); }
          }, { disabled: like })
          : h('span.tag', null, '审核中')));
    }));
    body.replaceChildren(
      para('大家拍到的日常照片。照片要管理员审核后才公开；赞最多的一张当封面。', 'dim'),
      d.photos.length ? grid : para('还没有照片。', 'dim'),
      h('div.map-actions', null, status, file, btn('上传照片', () => file.click(), { disabled: short })),
      ...(short ? [para(`上传照片：${short}`, 'dim')] : []),
    );
  }

  /** My photo waiting for review: fetched with my token. */
  private async ownPhoto(id: number): Promise<string | null> {
    const hit = this.ownUrls.get(id);
    if (hit) return hit;
    try {
      const r = await fetch(`${API}photos/${id}`, { headers: { authorization: `Bearer ${this.h.account.token}` } });
      if (!r.ok) return null;
      const u = URL.createObjectURL(await r.blob());
      this.ownUrls.set(id, u);
      return u;
    } catch { return null; }
  }

  private renderComments(body: HTMLElement, d: Detail) {
    const short = this.h.play.short('propose');
    const input = h('input', { maxLength: 60, placeholder: '说点什么（60 字以内）' });
    const status = h('span.dim');
    body.replaceChildren(
      ...(d.comments.length ? d.comments.map((c) => h('div.comment', null, h('b', null, c.by), h('span', null, c.text), h('span.dim', null, date(c.at)))) : [para('还没有留言。', 'dim')]),
      h('div.prop-add', null, input, btn('留言', async () => {
        try { await this.h.account.api('POST', `animals/${d.a.id}/comments`, { text: input.value.trim() }); void this.load(d.a.id); } catch (e) { status.textContent = (e as Error).message; }
      }, { disabled: short })),
      short ? para(`留言：${short}`, 'dim') : status,
    );
  }

  private renderReport(body: HTMLElement, d: Detail) {
    const short = this.h.play.short('report');
    let kind = 'dup', dup = 0;
    const kinds = h('div.chips');
    const others = this.h.layer.list.filter((a) => a.id !== d.a.id);
    const picker = h('div.pick-grid', null, ...others.map((a) => {
      const c = h('button.pick', { title: a.name }, animalPortrait(a.species, a.coat, a.collar, 2, 16), h('span', null, a.name));
      c.addEventListener('click', () => { dup = a.id; picker.querySelectorAll('.pick').forEach((x) => x.classList.toggle('on', x === c)); });
      return c;
    }));
    const dupBox = h('div', null, h('h4', null, '它和哪一只是同一只？'), picker);
    const pickKind = (k: string) => { kind = k; dupBox.hidden = k !== 'dup'; kinds.querySelectorAll('.btn').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.k === k)); };
    for (const [k, n] of [['dup', '重复动物'], ['name', '名字不当'], ['photo', '照片不当'], ['other', '其他']]) {
      const b = btn(n, () => pickKind(k));
      b.dataset.k = k;
      kinds.append(b);
    }
    const text = h('textarea', { maxLength: 100, rows: 2, placeholder: '补充说明（选填）' });
    const status = h('span.dim');
    body.replaceChildren(
      para('发现同一只动物被登记了两次、名字或照片不合适，可以举报。管理员审核通过后，重复的那只会自动并入原来那只（照片、留言和亲密度都保留）。', 'dim'),
      kinds, dupBox, text,
      h('div.map-actions', null, status, btn('提交举报', async () => {
        if (kind === 'dup' && !dup) { status.textContent = '先选一下它和哪只重复'; return; }
        try {
          await this.h.account.api('POST', `animals/${d.a.id}/reports`, { kind, dupOf: dup || undefined, text: text.value.trim() });
          status.textContent = '已提交，等管理员审核';
        } catch (e) { status.textContent = (e as Error).message; }
      }, { disabled: short })),
    );
    pickKind('dup');
  }

  // ---------------------------------------------------------------------------------------------- 图鉴

  /** The 动物图鉴 page for the 校园档案 (bonded ones in colour, the rest as silhouettes). */
  bestiary(): Node[] {
    const s = this.h.play.self;
    const all = this.h.layer.list.sort((p, q) => p.id - q.id);
    const got = all.filter((a) => s?.bonds[a.id] !== undefined).length;
    const grid = h('div.beast-grid', null, ...all.map((a) => {
      const known = s?.bonds[a.id] !== undefined;
      const c = h('button.beast' + (known ? '.got' : ''), { title: known ? a.name : '还没认识' },
        animalPortrait(a.species, a.coat, a.collar, 2, 16, known ? undefined : '#6a5a48'),
        h('b', null, known ? a.name : '？？？'),
        h('span.dim', null, known ? `${COAT_BY_ID[a.coat]?.name ?? ''} · ${PERSONA_NAME[a.persona]}` : ZONE_BY_ID[a.zone]?.name ?? ''),
        known ? h('span.aff', null, hearts(s!.bonds[a.id])) : null);
      c.addEventListener('click', () => this.open(a.id));
      return c;
    }));
    return [
      para(s ? `已收录 ${got} / ${all.length} 只。和一只小动物互动一次（摸摸、喂食、逗玩或拍照）就会收录。` : '登录账号后，和小动物互动一次就会收录进图鉴（游客是幽灵，小动物看不见你）。', 'dim'),
      all.length ? grid : para('还没有玩家登记的小动物。欢迎带上校园里小动物的真实照片，到救助站登记。'),
      h('div.dim', null, '想登记新的校园小动物？到图文信息中心东南、樱花园西边的「小动物救助站」。'),
    ];
  }

  // ---------------------------------------------------------------------------------------------- the station

  stationCard() {
    const s = this.h.play.self;
    const short = this.h.play.short('adopt');
    const mine = s?.adopted ?? { n: 0, last: 0 };
    const limit = mine.n >= ADOPT.perAccount ? `每个账号最多登记 ${ADOPT.perAccount} 只` : mine.last && Date.now() - mine.last < ADOPT.perDays * 86400_000 ? `每 ${ADOPT.perDays} 天只能登记 1 只` : null;
    const pages: Node[][] = [
      [para('受伤的、走丢的校园小动物先送到这里。常驻的猫狗都在登记本上有一页：名字、脾气、常去的地方。志愿者每天来喂食、打扫。'),
        row('已建档', `${this.h.layer.list.length} 只`),
        row('我已收录', s ? `${Object.keys(s.bonds).length} 只` : '登录后可以和它们互动'),
        row('登记条件', '本校学生（认证）· 声望 ≥ 60 · 信用 ≥ 70 · 每人每 7 天 1 只、最多 3 只')],
      [para('登记时要上传一张它的照片，起名字、选毛色和性格，选它常出没的地方。登记成功后它会出现在地图上，所有人都看得到；名字、性格和介绍之后由大家提名、点赞决定。'),
        para('发现重复登记的动物可以在它的档案里举报，管理员审核后会合并。', 'dim')],
    ];
    const actions: CardAction[] = [
      { label: '动物图鉴', run: () => this.h.openBestiary() },
      { label: short ? `登记（${short}）` : limit ? `登记（${limit}）` : '登记小动物', run: () => (short || limit ? note(short ?? limit!, '在「更多 → 账号」里看还差什么') : this.form.open()) },
      { label: '小卖部', run: () => this.h.play.shopCard('rescue') },
      ...this.stationExtra(),
    ];
    this.h.card.show({ title: '小动物救助站', tag: '救助站', pages, actions });
  }

  private renderForm(body: HTMLElement) {
    const d = this.draft;
    const preview = h('div.adopt-preview');
    const paint = () => preview.replaceChildren(
      animalPortrait(d.species, d.coat, d.collar, 5, 16), animalPortrait(d.species, d.coat, d.collar, 5, 5), animalPortrait(d.species, d.coat, d.collar, 5, 22));
    const chips = <T extends string>(list: { id: T; name: string }[], get: () => string, set: (v: T) => void) => {
      const box = h('div.chips');
      const draw = () => box.querySelectorAll('.btn').forEach((b) => b.classList.toggle('on', (b as HTMLElement).dataset.k === get()));
      for (const it of list) { const b = btn(it.name, () => { set(it.id); draw(); paint(); }); b.dataset.k = it.id; box.append(b); }
      draw();
      return box;
    };
    const coatBox = h('div');
    const drawCoats = () => coatBox.replaceChildren(chips(COATS.filter((c) => c.species === d.species), () => d.coat, (v) => (d.coat = v)));
    const species = chips([{ id: 'cat' as Species, name: '猫' }, { id: 'dog' as Species, name: '狗' }], () => d.species, (v) => {
      d.species = v;
      d.coat = COATS.find((c) => c.species === v)!.id;
      drawCoats();
    });
    drawCoats();
    const name = h('input', { maxLength: 8, placeholder: '名字（1–8 个字，不能和已有的重名）', value: d.name });
    name.addEventListener('input', () => (d.name = name.value));
    const intro = h('textarea', { maxLength: 80, rows: 2, placeholder: '介绍一下它（选填，80 字以内）', value: d.intro });
    intro.addEventListener('input', () => (d.intro = intro.value));
    const zone = h('select', null, ...ZONES.map((z) => h('option', { value: z.id, selected: z.id === d.zone }, z.name)));
    zone.addEventListener('change', () => (d.zone = zone.value));
    const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
    const shot = h('div.adopt-photo', null, d.photo ? h('img', { src: d.photo, alt: '' }) : h('span.dim', null, '还没选照片'));
    const status = h('span.dim');
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      try { d.photo = (await shrinkPhoto(f)).data; shot.replaceChildren(h('img', { src: d.photo, alt: '' })); } catch (e) { status.textContent = (e as Error).message; }
    });
    paint();
    body.replaceChildren(
      h('div.adopt', null,
        h('div.adopt-left', null, preview, shot, btn('选一张它的照片', () => file.click()), file),
        h('div.adopt-right', null,
          h('h4', null, '猫还是狗'), species,
          h('h4', null, '毛色'), coatBox,
          h('h4', null, '项圈'), chips(COLLARS, () => d.collar, (v) => (d.collar = v)),
          h('h4', null, '性格'), chips(PERSONAS, () => d.persona, (v) => (d.persona = v)),
          h('h4', null, '常出没的地方'), zone,
          h('h4', null, '名字和介绍'), name, intro)),
      para('照片会给管理员审核；名字、性格和介绍以后由大家提名点赞，你填的是第一条。', 'dim'),
      h('div.map-actions', null, status, btn('提交登记', async () => {
        if (!d.photo) { status.textContent = '要先选一张照片'; return; }
        if (!d.name.trim()) { status.textContent = '给它起个名字'; return; }
        status.textContent = '提交中……';
        try {
          const a = await this.h.account.api<AnimalRec>('POST', 'animals', { ...d, name: d.name.trim(), intro: d.intro.trim() });
          this.h.layer.upsert(a);
          this.draft = { ...this.draft, name: '', intro: '', photo: '' };
          this.form.close();
          this.h.audio.play('stamp');
          note(`登记成功：「${a.name}」`, '它已经出现在地图上了');
        } catch (e) { status.textContent = (e as Error).message; }
      })),
    );
  }
}
