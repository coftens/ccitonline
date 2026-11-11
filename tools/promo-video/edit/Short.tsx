/** 第二支：竖屏快剪（约 29 秒）。所有切点落在配乐鼓点上（beats.json 来自 librosa 检测，第 0 拍 = 画面 0 秒）。 */
import React from 'react';
import {AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame} from 'remotion';
import beatData from './beats.json';
import {FPS} from './timeline';

const B0 = beatData.beats[0];
/** 第 k 拍在画面上的秒数 */
const beat = (k: number) => beatData.beats[k] - B0;
const F = (s: number) => Math.round(s * FPS);
const PIXEL = 'CziuPixel', INK = '#2b1a0e', CREAM = '#ffe9a8', PAPER = '#f4e2b8', WOOD = '#6b3e1f';
const outline = (c: string, w: number) =>
  [[-w, 0], [w, 0], [0, -w], [0, w], [-w, -w], [w, -w], [-w, w], [w, w]].map(([x, y]) => `${x}px ${y}px 0 ${c}`).join(',');
const crisp = {fontFamily: PIXEL, WebkitFontSmoothing: 'none', fontSmooth: 'never'} as React.CSSProperties;
const clamp = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

// ---------------------------------------------------------------- 段落（以拍为单位）
const BUILDINGS: {src: string; from: number; name: string; sub?: string}[] = [
  {src: 'p-lib', from: 0.3, name: '图书馆', sub: '图文信息中心'},
  {src: 'p-c1', from: 0.3, name: '第一食堂', sub: '天润楼'},
  {src: 'p-c2', from: 0.3, name: '第二食堂', sub: '天泽楼'},
  {src: 'p-teach2', from: 0.3, name: '教学楼', sub: '阶梯教室 · A–E 幢'},
  {src: 'p-band', from: 1.4, name: '下沉式音乐广场', sub: '果子乐队'},
  {src: 'p-dorm', from: 0.3, name: '宿舍区', sub: '熄灯前的窗'},
  {src: 'p-ngate', from: 0.8, name: '北大门'},
  {src: 'p-gy10', from: 1.0, name: '工业互联网大楼', sub: '10 楼'},
];
const FLASHES: {src: string; from: number; tag: string}[] = [
  {src: 'p-clubs', from: 1.0, tag: '社团招新'},
  {src: 'cat-pet-p', from: 3.4, tag: '撸猫'},
  {src: 'bike-duo-p', from: 3.6, tag: '双人单车'},
  {src: 'picnic-p', from: 10.4, tag: '野餐合照'},
  {src: 'farm-wide-p', from: 1.5, tag: '种地'},
  {src: 'farm-harvest-p', from: 4.0, tag: '收菜'},
  {src: 'fishing-p', from: 5.5, tag: '钓鱼'},
  {src: 'group-meet-p', from: 6.6, tag: '联机'},
  {src: 'p-band', from: 3.0, tag: '听乐队'},
  {src: 'p-clubs-l', from: 2.0, tag: '逛摊位'},
];
/** 以拍为单位：总长 69 拍 ≈ 28.8 秒（再加 0.6 秒尾音），控制在 30 秒内。 */
const K = {hook: 0, build: 4, ask: 4 + 3 * 8, route: 30, flash: 46, tease: 56, end: 64, total: 69};
/** 红线全程实跑 145 秒（scenes-short.ts p-route 的到达记录），压进 16 拍。 */
const ROUTE_RATE = 21.5, ROUTE_FROM = 0.5;

// ---------------------------------------------------------------- 小部件
const Video: React.FC<{src: string; from: number; rate?: number}> = ({src, from, rate = 1}) => (
  <OffthreadVideo src={staticFile(`clips/cfr/${src}.mp4`)} startFrom={F(from)} playbackRate={rate} muted style={{width: 1080, height: 1920}} />
);
/** 卡点放大：切进来时 1.12 倍，0.15 秒回到 1 倍。 */
const Punch: React.FC<{children: React.ReactNode; amount?: number}> = ({children, amount = 0.12}) => {
  const f = useCurrentFrame(), s = 1 + amount * interpolate(f, [0, 9], [1, 0], {...clamp, easing: Easing.out(Easing.cubic)});
  return <AbsoluteFill style={{transform: `scale(${s})`}}>{children}</AbsoluteFill>;
};
const Flash: React.FC<{len?: number; color?: string}> = ({len = 5, color = '#fff'}) => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{backgroundColor: color, opacity: interpolate(f, [0, len], [0.9, 0], clamp)}} />;
};
const Big: React.FC<{text: string; size: number; y: number; color?: string; delay?: number; slam?: boolean}> = ({text, size, y, color = CREAM, delay = 0, slam = true}) => {
  const f = useCurrentFrame() - delay;
  const s = slam ? interpolate(f, [0, 7], [1.7, 1], {...clamp, easing: Easing.out(Easing.back(2))}) : 1;
  return (
    <div style={{position: 'absolute', left: 0, right: 0, top: y, textAlign: 'center', opacity: f < 0 ? 0 : 1, transform: `scale(${s})`,
      ...crisp, fontSize: size, color, textShadow: outline(INK, Math.max(3, size / 24)) + `, 0 ${size / 10}px 0 ${INK}`, letterSpacing: size / 14}}>
      {text}
    </div>
  );
};
const Counter: React.FC<{n: number}> = ({n}) => {
  const f = useCurrentFrame(), s = interpolate(f, [0, 6], [1.35, 1], {...clamp, easing: Easing.out(Easing.cubic)});
  return (
    <div style={{position: 'absolute', right: 48, top: 120, transform: `scale(${s})`, transformOrigin: 'right top', ...crisp, fontSize: 60, color: '#3b2412',
      background: PAPER, border: `6px solid ${WOOD}`, outline: `3px solid ${INK}`, boxShadow: `0 9px 0 ${INK}`, padding: '8px 22px 12px', letterSpacing: 4}}>
      {String(n).padStart(2, '0')}<span style={{fontSize: 36, color: '#8a5a33'}}>/08</span>
    </div>
  );
};
const Tag: React.FC<{text: string}> = ({text}) => (
  <div style={{position: 'absolute', left: 48, bottom: 260, ...crisp, fontSize: 60, color: '#3b2412', background: PAPER, border: `6px solid ${WOOD}`,
    outline: `3px solid ${INK}`, boxShadow: `0 9px 0 ${INK}`, padding: '8px 26px 12px', letterSpacing: 4}}>{text}</div>
);

/** 片头：竖屏里从整个校园俯冲进图书馆。 */
const MapDive: React.FC<{dur: number}> = ({dur}) => {
  const f = useCurrentFrame(), k = Math.min(1, f / F(dur)), e = Easing.in(Easing.cubic)(k);
  const s = 0.34 * Math.pow(1.6 / 0.34, e), cx = 3840 + (4280 - 3840) * e, cy = 2880 + (3080 - 2880) * e;
  return (
    <AbsoluteFill style={{backgroundColor: '#1c4a86', overflow: 'hidden'}}>
      <Img src={staticFile('map/campus-7680.jpg')} style={{position: 'absolute', width: 7680, height: 5760, transformOrigin: '0 0',
        transform: `translate(${540 - cx * s}px, ${960 - cy * s}px) scale(${s})`, imageRendering: s > 0.7 ? 'pixelated' : 'auto', filter: `blur(${e > 0.8 ? (e - 0.8) * 20 : 0}px)`}} />
    </AbsoluteFill>
  );
};

/** 红线路线的小地图：路线随进度画出来，亮点是主角。顶点后面是实跑时到达的秒数（途经点来自录制日志，其余按路网估计）。 */
const ROUTE: [number, number, number][] = [[557, 128, 0], [557, 146, 2.8], [650, 147, 17.5], [690, 180, 25.6], [700.6, 195.5, 31.4], [721.7, 298.2, 53.6],
  [705, 400, 77], [687.8, 447.6, 84.2], [557.9, 453, 112.6], [559, 620.4, 145]];
const RUN_TIME = 145;
const at = (t: number): [number, number] => {
  let i = 0; while (i < ROUTE.length - 2 && t > ROUTE[i + 1][2]) i++;
  const a = ROUTE[i], b = ROUTE[i + 1], k = Math.max(0, Math.min(1, (t - a[2]) / (b[2] - a[2])));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
};
const RouteMap: React.FC<{t: number}> = ({t}) => {
  // 小地图取校园 7680 图的一块（米 → 像素：(x-20)*8, (y-44)*8），缩到 0.11
  const S = 0.11, X0 = 4040, Y0 = 560, W = 1600 * S, H = 4240 * S;
  const px = ([x, y]: number[]) => [((x - 20) * 8 - X0) * S, ((y - 44) * 8 - Y0) * S];
  const done = ROUTE.filter((p) => p[2] <= t).map(px), me = px(at(t));
  return (
    <div style={{position: 'absolute', right: 40, top: 300, width: W, height: H, overflow: 'hidden', border: `6px solid ${WOOD}`, outline: `3px solid ${INK}`, boxShadow: `0 9px 0 ${INK}`}}>
      <Img src={staticFile('map/campus-7680.jpg')} style={{position: 'absolute', left: -X0 * S, top: -Y0 * S, width: 7680 * S, height: 5760 * S}} />
      <svg width={W} height={H} style={{position: 'absolute', left: 0, top: 0}}>
        <polyline points={ROUTE.map(px).map((p) => p.join(',')).join(' ')} fill="none" stroke="rgba(255,255,255,.6)" strokeWidth={5} strokeDasharray="6 6" />
        <polyline points={[...done, me].map((p) => p.join(',')).join(' ')} fill="none" stroke="#e0302a" strokeWidth={8} strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={me[0]} cy={me[1]} r={11} fill="#ffe9a8" stroke={INK} strokeWidth={4} />
      </svg>
    </div>
  );
};
/** 跑到这些地方时弹出地名（实跑秒数）。 */
const PINGS: [number, string][] = [[0, '北大门'], [24, '阶梯教室'], [40, '教学楼'], [92, '图书馆'], [121, '一食堂 · 二食堂'], [137, '南大门']];

// ---------------------------------------------------------------- 主体
export const Short: React.FC = () => {
  const len = (a: number, b: number) => F(beat(b)) - F(beat(a));
  const routeDur = beat(K.flash) - beat(K.route);
  return (
    <AbsoluteFill style={{backgroundColor: '#000'}}>
      {/* 钩子：俯冲进校园 */}
      <Sequence from={0} durationInFrames={len(K.hook, K.build)}>
        <MapDive dur={beat(K.build)} />
        <Big text="常信人" size={168} y={560} delay={F(beat(1))} />
        <Big text="这些地方你认得几个？" size={72} y={800} color="#fffaf0" delay={F(beat(2))} />
      </Sequence>
      {/* 八栋楼，每栋三拍 */}
      {BUILDINGS.map((b, i) => {
        const a = K.build + 3 * i;
        return (
          <Sequence key={b.src} from={F(beat(a))} durationInFrames={len(a, a + 3)}>
            <Punch><Video src={b.src} from={b.from} /></Punch>
            <Flash len={4} />
            <Big text={b.name} size={b.name.length > 5 ? 96 : 120} y={1340} />
            {b.sub && <Big text={b.sub} size={48} y={1500} color="#fffaf0" delay={4} slam={false} />}
            <Counter n={i + 1} />
          </Sequence>
        );
      })}
      {/* 全认出来了？→ 骑一遍红线 */}
      <Sequence from={F(beat(K.ask))} durationInFrames={len(K.ask, K.route)}>
        <Punch amount={0.2}><Video src="p-teach" from={1.2} /></Punch>
        <AbsoluteFill style={{backgroundColor: 'rgba(0,0,0,.35)'}} />
        <Big text="全认出来了？" size={110} y={720} />
        <Big text="那就跟着这条路走一遍" size={64} y={900} color="#fffaf0" delay={F(beat(K.ask + 1) - beat(K.ask))} />
      </Sequence>
      <Sequence from={F(beat(K.route))} durationInFrames={len(K.route, K.flash)}>
        <Video src="p-route" from={ROUTE_FROM} rate={ROUTE_RATE} />
        <Flash len={5} />
        <RouteFrame dur={routeDur} />
      </Sequence>
      {/* 玩法一拍一闪 */}
      {FLASHES.map((c, i) => (
        <Sequence key={c.src + i} from={F(beat(K.flash + i))} durationInFrames={len(K.flash + i, K.flash + i + 1)}>
          <Punch amount={0.08}><Video src={c.src} from={c.from} /></Punch>
          <Tag text={c.tag} />
        </Sequence>
      ))}
      {/* 悬念 */}
      <Sequence from={F(beat(K.tease))} durationInFrames={len(K.tease, K.end)}>
        <Tease beats={[0, 3, 6].map((k) => F(beat(K.tease + k) - beat(K.tease)))} />
      </Sequence>
      {/* 结尾 */}
      <Sequence from={F(beat(K.end))} durationInFrames={len(K.end, K.total) + F(0.6)}>
        <Video src="finale-wave-p" from={0.8} />
        <Flash len={6} />
        <AbsoluteFill style={{background: 'linear-gradient(180deg, rgba(0,0,0,.55) 0%, rgba(0,0,0,0) 35%, rgba(0,0,0,0) 60%, rgba(0,0,0,.65) 100%)'}} />
        <Big text="像素常信" size={168} y={200} />
        <Big text="常信人的像素校园" size={56} y={420} color="#fffaf0" delay={6} slam={false} />
        <div style={{position: 'absolute', left: 0, right: 0, bottom: 230, display: 'flex', justifyContent: 'center'}}>
          <div style={{...crisp, fontSize: 72, color: '#3b2412', background: PAPER, border: `6px solid ${WOOD}`, outline: `3px solid ${INK}`, boxShadow: `0 9px 0 ${INK}`, padding: '12px 40px 16px', letterSpacing: 4}}>czcit.online</div>
        </div>
        <Big text="手机 · 电脑 · 浏览器打开即玩" size={44} y={1790} color="#fffaf0" slam={false} />
      </Sequence>
      {/* 声音：配乐 + 卡点音效 */}
      <Audio src={staticFile('audio/short.mp3')} startFrom={F(B0)}
        volume={(f) => 0.9 * interpolate(f, [F(beat(K.tease)) - 4, F(beat(K.tease)), F(beat(K.end)) - 2, F(beat(K.end))], [1, 0.25, 0.25, 1], clamp) * interpolate(f, [F(beat(K.total)) - F(1.2), F(beat(K.total)) + F(0.6)], [1, 0], clamp)} />
      {BUILDINGS.map((_, i) => <Sequence key={`b${i}`} from={F(beat(K.build + 3 * i))} durationInFrames={F(0.4)}><Audio src={staticFile('audio/sfx/hit.wav')} volume={0.55} /></Sequence>)}
      {BUILDINGS.map((_, i) => <Sequence key={`c${i}`} from={F(beat(K.build + 3 * i)) + 6} durationInFrames={F(0.2)}><Audio src={staticFile('audio/sfx/blip.wav')} volume={0.45} /></Sequence>)}
      {[K.ask, K.route, K.flash, K.end].map((k) => <Sequence key={`w${k}`} from={F(beat(k)) - 10} durationInFrames={F(0.5)}><Audio src={staticFile('audio/sfx/whoosh.wav')} volume={0.6} /></Sequence>)}
      {[0, 3, 6].map((k) => <Sequence key={`g${k}`} from={F(beat(K.tease + k))} durationInFrames={F(0.45)}><Audio src={staticFile('audio/sfx/glitch.wav')} volume={0.5} /></Sequence>)}
    </AbsoluteFill>
  );
};

const RouteFrame: React.FC<{dur: number}> = ({dur}) => {
  const f = useCurrentFrame();
  // 画面里的实跑时间 = 快进后的源视频时间
  const t = Math.min(RUN_TIME, ROUTE_FROM + (f / FPS) * ROUTE_RATE);
  const frameAt = (sec: number) => Math.max(0, F((sec - ROUTE_FROM) / ROUTE_RATE));
  return (
    <>
      <RouteMap t={t} />
      <div style={{position: 'absolute', left: 48, top: 130, ...crisp, fontSize: 52, color: '#fffaf0', textShadow: outline(INK, 4), letterSpacing: 4}}>推荐路线 · ×{Math.round(ROUTE_RATE)}</div>
      {PINGS.map(([sec, text], i) => {
        // 地名只亮约一秒，不拖到画面已经离开那里
        const from = frameAt(sec), to = Math.min(from + F(1.0), i + 1 < PINGS.length ? frameAt(PINGS[i + 1][0]) : F(dur));
        return <Sequence key={text} from={from} durationInFrames={Math.max(1, to - from)}><Big text={text} size={text.length > 5 ? 84 : 100} y={1380} /></Sequence>;
      })}
    </>
  );
};

/** 悬念：夜景压暗，三张故障字卡踩在三个强拍上。 */
const Tease: React.FC<{beats: number[]}> = ({beats}) => {
  const f = useCurrentFrame();
  const cards: [string, number, string?][] = [['猫鼠游戏？', 128], ['老师来了？', 128], ['更多玩法', 128, '敬请期待']];
  const i = beats.filter((b) => f >= b).length - 1, local = f - beats[i];
  const jx = local < 8 ? ((local * 37) % 13) - 6 : 0;
  const [text, size, sub] = cards[i];
  return (
    <AbsoluteFill style={{backgroundColor: '#05060c'}}>
      <AbsoluteFill style={{opacity: 0.45, filter: 'saturate(.6) brightness(.6)'}}><Video src="p-night" from={1.0} /></AbsoluteFill>
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 30%, rgba(0,0,8,.8) 100%)'}} />
      {local < 3 && <AbsoluteFill style={{backgroundColor: '#fff', opacity: 0.5}} />}
      <div style={{position: 'absolute', left: 0, right: 0, top: 780, textAlign: 'center', ...crisp, fontSize: size, letterSpacing: 10, color: '#f4f6ff',
        transform: `translateX(${jx}px)`, textShadow: `${-6 - Math.abs(jx)}px 0 0 rgba(255,40,80,.85), ${6 + Math.abs(jx)}px 0 0 rgba(40,220,255,.85), ${outline('#05060c', 5)}`}}>{text}</div>
      {sub && <div style={{position: 'absolute', left: 0, right: 0, top: 980, textAlign: 'center', ...crisp, fontSize: 64, letterSpacing: 12, color: CREAM, textShadow: outline(INK, 4)}}>{sub}</div>}
    </AbsoluteFill>
  );
};

export const SHORT_DURATION = F(beat(K.total)) + F(0.6);
