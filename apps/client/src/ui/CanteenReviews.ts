import { CANTEEN_NAMES, type CanteenShop, type CanteenDetail, type CanteenRequest, type CanteenReview } from '@cziu/shared';
import type { Account } from './Account';
import { Sheet, btn, h } from './Sheet';
import { row } from './Card';
import './canteenReviews.css';

const starText = ['','很不满意','不太满意','一般','满意','很满意'];
const stars = (n: number) => '★'.repeat(Math.round(n)) + '☆'.repeat(5-Math.round(n));
const location = (s: {place:string;floor:number}) => `${CANTEEN_NAMES[s.place]} · ${s.floor} 楼`;
const when = (at: number) => new Date(at).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Shanghai'});

export class CanteenReviews {
  readonly sheet: Sheet;
  private place = 'canteen1';
  private floor = 0;
  private shopId = 0;
  private page = 1;
  private query = '';
  private generation = 0;
  private applying = false;
  constructor(private readonly account: Account, private readonly gate: () => string | null) {
    this.sheet = new Sheet('rate-sheet','校园食味录',['找店铺','满意度榜','我的补充','历史评价'],(tab,body) => this.render(tab,body));
    this.sheet.el.classList.add('canteen-sheet');
  }

  open(place: string, floor = 0) {
    this.place = place; this.floor = floor === 1 || floor === 2 ? floor : 0;
    this.shopId = 0; this.page = 1; this.query = ''; this.applying = false;
    this.sheet.open('找店铺');
  }

  summary(place: string) {
    const value = h('span',null,'店铺载入中……');
    void this.account.api<CanteenShop[]>('GET','canteen/shops').then(list => {
      const shops = list.filter(s => s.place === place);
      value.textContent = shops.length ? `${shops.length} 家店铺 · 1 / 2 楼 · 查看评分与榜单` : '店铺征集中 · 可以补充你熟悉的店铺';
    }).catch(() => { value.textContent = '店铺暂时载入失败'; });
    return row('食味录',value);
  }

  private refresh() { void this.sheet.refresh(); }
  private field(label: string, input: HTMLElement) { return h('label.cr-field',null,h('span',null,label),input); }
  private tabs(values: [string,number|string][], selected: number|string, action: (v:any)=>void) {
    return h('div.cr-segments',null,...values.map(([label,value]) => {
      const b = btn(label,() => action(value),{cls:value===selected?'on':''}); b.setAttribute('aria-pressed',String(value===selected)); return b;
    }));
  }
  private filters(body: HTMLElement, search = false) {
    const controls = h('div.cr-filters',null,
      this.tabs([['第一食堂','canteen1'],['第二食堂','canteen2']],this.place,v => {this.place=v;this.shopId=0;this.refresh();}),
      this.tabs([['全部楼层',0],['1 楼',1],['2 楼',2]],this.floor,v=>{this.floor=v;this.refresh();}));
    if (search) {
      const input = h('input',{type:'search',placeholder:'搜索店名或位置',value:this.query,'aria-label':'搜索店铺'});
      input.addEventListener('input',()=>{this.query=input.value;this.filterCards(body);});controls.append(input);
    }
    body.append(controls);
  }

  private filterCards(body: HTMLElement) {
    let shown = 0;
    body.querySelectorAll<HTMLElement>('[data-shop-search]').forEach(el=>{el.hidden=!el.dataset.shopSearch!.toLocaleLowerCase().includes(this.query.trim().toLocaleLowerCase());if(!el.hidden)shown++;});
    const empty=body.querySelector<HTMLElement>('.cr-search-empty'); if(empty)empty.hidden=shown>0 || !this.query.trim();
  }

  private async render(tab: string, body: HTMLElement) {
    const gen = ++this.generation;
    const current = () => gen === this.generation && this.sheet.isOpen;
    body.replaceChildren(h('p.dim',{'role':'status'},'正在翻开食味录……'));
    try {
      if (tab==='找店铺' && this.applying) { this.requestForm(body); return; }
      if (tab==='找店铺' && this.shopId) {
        const d=await this.account.api<CanteenDetail>('GET',`canteen/shops/${this.shopId}?page=${this.page}`);
        if(current())this.detail(body,d);return;
      }
      if (tab==='我的补充') {
        const requests=await this.account.api<CanteenRequest[]>('GET','canteen/requests'); if(!current())return;
        body.replaceChildren(h('div.cr-heading',null,h('h3',null,'一起补全校园味道'),h('p.dim',null,'审核通过后，店铺会出现在对应食堂与楼层。')));
        body.append(btn('没有相关店铺？补充一家',()=>this.apply()));
        if(!requests.length)body.append(h('div.cr-empty',null,'还没有提交过店铺。'));
        for(const r of requests)body.append(h('article.cr-request',null,h('div.cr-row',null,h('b',null,r.name),h('span.cr-badge',null,{pending:'待审核',approved:'已收录',rejected:'未通过'}[r.status])),h('p.dim',null,`${location(r)} · ${when(r.at)}`),r.reply?h('p',null,r.reply):null));
        return;
      }
      if(tab==='历史评价') {
        const place=this.place;
        const d=await this.account.api<{n:number;avg:number;recent:CanteenReview[]}>('GET',`ratings/${place}`);if(!current())return;
        body.replaceChildren();this.filters(body);
        body.append(h('div.cr-heading',null,h('h3',null,'以前的食堂总评价'),h('p.dim',null,'这些评价没有关联具体店铺，保留作为历史记录，不计入店铺榜单。')));
        body.append(h('p',null,d.n?`${CANTEEN_NAMES[place]} · ${d.avg.toFixed(1)} 分 · ${d.n} 条`:'还没有历史评价'));
        for(const review of d.recent)body.append(this.review({...review,region:review.region||'历史评价未记录'}));return;
      }
      const all=await this.account.api<CanteenShop[]>('GET','canteen/shops');if(!current())return;
      let shops=all.filter(s=>s.place===this.place&&(!this.floor||s.floor===this.floor));
      body.replaceChildren(h('div.cr-heading',null,h('span.cr-eyebrow',null,'CAMPUS · FOOD NOTES'),h('h3',null,tab==='满意度榜'?'今天，去哪里吃？':'找到店铺，再聊聊味道'),h('p.dim',null,tab==='满意度榜'?'4–5 星视为满意。每人一份当前评分，至少 3 人评价入榜。':'认准食堂与楼层，让每一份评价都留给对的店。')));
      this.filters(body,tab==='找店铺');
      if(tab==='满意度榜') {
        shops=shops.filter(s=>s.n>=3).sort((a,b)=>b.satisfied-a.satisfied||b.avg-a.avg||b.n-a.n||a.id-b.id);
        body.append(h('p.cr-caption',null,'按满意度排序，同分依次比较均分、评价人数。隐藏评价不参与统计。'));
      }
      const grid=h('div.cr-grid');body.append(grid);
      shops.forEach((s,i)=>grid.append(this.shopCard(s,tab==='满意度榜'?i+1:0)));
      if(!shops.length)grid.append(h('div.cr-empty',null,h('b',null,tab==='满意度榜'?'榜单正在积累口碑':'这一层的店铺还没有收录'),h('p.dim',null,tab==='满意度榜'?'达到 3 人评价后，就会出现在这里。':'知道店名的话，点下面的入口补充给管理员。')));
      if(tab==='找店铺') {body.append(h('p.cr-search-empty.dim',{hidden:true},'没有找到相关店铺，可以换个关键词，或补充一家。'));this.filterCards(body);}
      body.append(h('div.cr-add',null,h('div',null,h('b',null,'没有相关店铺？'),h('p.dim',null,'填写店名和楼层，审核后大家就能评价。')),btn('补充店铺',()=>this.apply())));
    } catch(e) {
      if(current()) body.replaceChildren(h('p',{'role':'alert'},(e as Error).message),btn('重试',()=>this.refresh()),btn('返回店铺',()=>{this.shopId=0;this.applying=false;this.sheet.tab='找店铺';this.refresh();}));
    }
  }

  private shopCard(s:CanteenShop, rank:number) {
    const card=h('button.cr-shop',{type:'button','data-shop-search':`${s.name} ${s.note}`},
      h('div.cr-row',null,h('span.cr-badge',null,`${s.floor} 楼`),rank?h('span.cr-rank',null,`NO.${String(rank).padStart(2,'0')}`):null),
      h('h4',null,s.name),h('p.cr-location',null,location(s)),s.note?h('p.cr-note',null,s.note):null,
      h('div.cr-score',null,h('strong',null,s.n?s.avg.toFixed(1):'—'),h('div',null,h('span.cr-stars',null,s.n?stars(s.avg):'暂无评分'),h('small',null,`${s.n} 人评价${s.n&&s.n<3?' · 口碑积累中':''}`))),
      h('div.cr-row.cr-shop-foot',null,h('span',null,s.n?`满意度 ${s.satisfied}%`:'来留下第一份评价'),h('span',null,'查看 ›')));
    card.addEventListener('click',()=>{this.shopId=s.id;this.page=1;this.sheet.tab='找店铺';this.refresh();});return card;
  }

  private review(r:CanteenReview) {
    return h('article.cr-review',null,h('div.cr-row',null,h('b',null,r.name),h('span.cr-stars',{'aria-label':`${r.stars} 星`},stars(r.stars))),h('p',null,r.text||'这位同学留下了评分。'),h('div.cr-review-meta',null,h('span',null,`IP 属地：${r.region}`),h('time',null,when(r.at))));
  }

  private detail(body:HTMLElement,d:CanteenDetail) {
    const s=d.shop;
    body.replaceChildren(btn('‹ 返回店铺',()=>{this.shopId=0;this.refresh();},{cls:'cr-back'}),
      h('div.cr-detail-head',null,h('span.cr-badge',null,location(s)),h('h3',null,s.name),s.note?h('p.dim',null,s.note):null,h('div.cr-score',null,h('strong',null,s.n?s.avg.toFixed(1):'—'),h('div',null,h('span.cr-stars',null,s.n?stars(s.avg):'还没有评分'),h('p.dim',null,`${s.n} 人评价 · ${s.n?`满意度 ${s.satisfied}%`:'等你来尝第一口'}`)))));
    const reason=this.gate() || (!d.canEdit?(d.mine?.hidden?'你的评价已被管理员隐藏，暂时不能修改':'今天已评价，明天可以更新'):null);
    let pick=d.mine?.stars??0;
    const choices=h('div.cr-star-choices',{'role':'group','aria-label':'选择评分'}),hint=h('span.cr-star-hint',null,pick?starText[pick]:'点亮星星，给这次用餐打分');
    const paint=()=>choices.querySelectorAll('button').forEach((b,i)=>{b.classList.toggle('on',i<pick);b.setAttribute('aria-pressed',String(i+1===pick));});
    for(let i=1;i<=5;i++) {
      const b=btn('★',()=>{pick=i;paint();hint.textContent=starText[i];},{disabled:!!reason,title:`${i} 星 · ${starText[i]}`});
      b.setAttribute('aria-label',`${i} 星 · ${starText[i]}`);choices.append(b);
    }
    paint();
    const text=h('textarea',{rows:3,maxLength:200,placeholder:'味道、分量、价格或服务，有什么想分享？（选填）',value:d.mine?.text??'',disabled:!!reason,'aria-label':'店铺评价'});
    const count=h('span.dim',null,`${[...text.value].length}/200`);text.addEventListener('input',()=>{count.textContent=`${[...text.value].length}/200`;});
    const status=h('p.cr-status',{'role':'status'});
    const submit=btn(d.mine?'更新我的评价':'提交评价',async()=>{
      if(!pick){status.textContent='先选择 1–5 星，再提交吧。';return;}
      submit.disabled=true;status.textContent='正在保存……';
      try{await this.account.api('POST',`canteen/shops/${s.id}`,{stars:pick,text:text.value});this.refresh();}
      catch(e){status.textContent=(e as Error).message;submit.disabled=false;}
    },{disabled:!!reason,cls:'cr-primary'});
    body.append(h('section.cr-compose',null,h('h4',null,d.mine?'我的评价':'我来评价'),choices,hint,text,h('div.cr-row',null,count,submit),status,
      h('p.cr-caption',null,reason||'在本食堂门口或一、二楼可提交；每天可更新一次，每人只计一份当前评分。'),h('p.cr-caption',null,'评价公开昵称及提交时的 IP 属地（省份或国家），不公开完整 IP。')));
    body.append(h('div.cr-row.cr-review-title',null,h('h4',null,'同学们的用餐笔记'),h('span.dim',null,`${d.total} 人 · 最新更新优先`)));
    if(!d.reviews.length)body.append(h('div.cr-empty',null,'还没有评价，期待你的真实体验。'));
    d.reviews.forEach(r=>body.append(this.review(r)));
    if(d.total>10)body.append(h('div.cr-pagination',null,btn('上一页',()=>{this.page--;this.refresh();},{disabled:d.page<=1}),h('span',null,`${d.page} / ${Math.ceil(d.total/10)}`),btn('下一页',()=>{this.page++;this.refresh();},{disabled:d.page*10>=d.total})));
  }

  private apply(){this.applying=true;this.shopId=0;this.sheet.tab='找店铺';this.refresh();}
  private requestForm(body:HTMLElement) {
    const place=h('select',{'aria-label':'食堂'},...Object.entries(CANTEEN_NAMES).map(([v,n])=>h('option',{value:v,selected:v===this.place},n)));
    const floor=h('select',{'aria-label':'楼层'},h('option',{value:1,selected:this.floor!==2},'1 楼'),h('option',{value:2,selected:this.floor===2},'2 楼'));
    const name=h('input',{maxLength:24,placeholder:'请按招牌填写，例如店铺完整名称',required:true});
    const note=h('textarea',{maxLength:100,rows:3,placeholder:'可填写招牌菜、靠近哪个楼梯等，方便核实（选填）'});
    const status=h('p',{'role':'status'}),reason=this.gate();
    const submit=btn('提交给管理员',async()=>{
      if(name.value.trim().length<2){status.textContent='请填写至少 2 个字的店铺名称';name.focus();return;}
      submit.disabled=true;status.textContent='正在提交……';
      try{await this.account.api('POST','canteen/requests',{place:place.value,floor:Number(floor.value),name:name.value,note:note.value});this.applying=false;this.sheet.tab='我的补充';this.refresh();}
      catch(e){status.textContent=(e as Error).message;submit.disabled=false;}
    },{disabled:!!reason,cls:'cr-primary'});
    body.replaceChildren(btn('‹ 返回店铺',()=>{this.applying=false;this.refresh();}),h('div.cr-heading',null,h('h3',null,'补上一家校园小店'),h('p.dim',null,'两座食堂的售餐店铺仅在 1 楼、2 楼。请填写真实店名，审核通过后开放评价。')),
      h('div.cr-form-grid',null,this.field('所在食堂',place),this.field('所在楼层',floor)),this.field('店铺名称',name),this.field('位置或补充说明',note),status,
      reason?h('p.dim',null,`${reason}。通过本校学生认证、声望 ≥10、信用 ≥60 后可补充。`):h('p.dim',null,'24 小时内最多补充 3 家；相同店铺无需重复申请。'),submit);
  }
}
