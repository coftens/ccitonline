import React from 'react';
import {AbsoluteFill, Audio, Easing, Img, OffthreadVideo, Sequence, interpolate, staticFile, useCurrentFrame} from 'remotion';
import cues from './cues.json';
import {END_CARD_AFTER, FPS, PLACED, TOTAL} from './timeline';

const F = (s: number) => Math.round(s * FPS);
/** 结尾段从主配乐的这一秒接入（Bit Quest 60 秒起是最明亮的一段）。 */
const MUSIC_FINALE_AT = 60;
const PIXEL = 'CziuPixel';
const INK = '#2b1a0e', CREAM = '#ffe9a8', PAPER = '#f4e2b8', WOOD = '#6b3e1f';
const outline = (c: string, w: number) =>
  [[-w, 0], [w, 0], [0, -w], [0, w], [-w, -w], [w, -w], [-w, w], [w, w]].map(([x, y]) => `${x}px ${y}px 0 ${c}`).join(',');
const crisp: React.CSSProperties = {fontFamily: PIXEL, WebkitFontSmoothing: 'none', fontSmooth: 'never', imageRendering: 'pixelated'} as React.CSSProperties;

// ---------------------------------------------------------------- 画面组件
const Shot: React.FC<{src: string; from: number}> = ({src, from}) => (
  <AbsoluteFill style={{backgroundColor: '#000'}}>
    <OffthreadVideo src={staticFile(`clips/cfr/${src}.mp4`)} startFrom={F(from)} muted style={{width: 1920, height: 1080, imageRendering: 'pixelated'}} />
  </AbsoluteFill>
);

/** 木框羊皮纸地名牌（游戏界面的样式），从左侧滑入。 */
const PlaceTag: React.FC<{text: string; dur: number}> = ({text, dur}) => {
  const f = useCurrentFrame();
  const x = interpolate(f, [F(0.15), F(0.45)], [-520, 64], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)});
  const o = interpolate(f, [F(dur - 0.3), F(dur - 0.05)], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  return (
    <div style={{position: 'absolute', left: x, top: 56, opacity: o, ...crisp, fontSize: 48, color: '#3b2412', background: PAPER,
      border: `6px solid ${WOOD}`, outline: `3px solid ${INK}`, boxShadow: `0 9px 0 ${INK}`, padding: '10px 30px 12px', letterSpacing: 2}}>
      {text}
    </div>
  );
};

const Subtitle: React.FC<{text: string}> = ({text}) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, 5], [0, 1], {extrapolateRight: 'clamp'});
  return (
    <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 84, opacity: o}}>
      <div style={{...crisp, fontSize: 48, color: '#fffaf0', textShadow: outline(INK, 4) + `, 0 8px 0 ${INK}`, letterSpacing: 3}}>{text}</div>
    </AbsoluteFill>
  );
};

/** 片头：整个校园的蓝图慢慢变成像素彩图，镜头推向图书馆。 */
const MapOpening: React.FC<{dur: number}> = ({dur}) => {
  const f = useCurrentFrame(), k = Math.min(1, f / F(dur));
  const e = Easing.inOut(Easing.cubic)(k);
  // 图片 7680×5760；从整图（宽 1920 → 比例 0.25）推到图书馆附近（比例 0.95）
  const s = 0.25 * Math.pow(0.95 / 0.25, e), cx = 3840 + (4280 - 3840) * e, cy = 2880 + (3010 - 2880) * e;
  const color = interpolate(k, [0.3, 0.62], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const style: React.CSSProperties = {position: 'absolute', left: 0, top: 0, width: 7680, height: 5760, transformOrigin: '0 0',
    transform: `translate(${960 - cx * s}px, ${540 - cy * s}px) scale(${s})`, imageRendering: s > 0.6 ? 'pixelated' : 'auto'};
  return (
    <AbsoluteFill style={{backgroundColor: '#1c4a86', overflow: 'hidden'}}>
      <Img src={staticFile('map/campus-blueprint.jpg')} style={style} />
      <Img src={staticFile('map/campus-7680.jpg')} style={{...style, opacity: color}} />
      <AbsoluteFill style={{background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 55%, rgba(0,0,0,.45) 100%)'}} />
    </AbsoluteFill>
  );
};

const Title: React.FC = () => {
  const f = useCurrentFrame();
  const o = interpolate(f, [F(0.35), F(0.75)], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const y = interpolate(f, [F(0.35), F(0.75)], [24, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)});
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', opacity: o, transform: `translateY(${y}px)`}}>
      <div style={{...crisp, fontSize: 192, color: CREAM, textShadow: outline(INK, 8) + `, 0 18px 0 ${INK}`, letterSpacing: 18, marginTop: -120}}>像素常信</div>
      <div style={{...crisp, fontSize: 48, color: '#fffaf0', textShadow: outline(INK, 4), letterSpacing: 6, marginTop: 28}}>常州信息职业技术大学 · 像素校园</div>
    </AbsoluteFill>
  );
};

const NightTitle: React.FC = () => {
  const f = useCurrentFrame();
  const o = interpolate(f, [F(0.6), F(1.6)], [0, 0.9], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const jitter = f % 23 < 2 ? 3 : 0;
  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', opacity: o}}>
      <div style={{...crisp, fontSize: 96, color: '#d9e4ff', textShadow: outline('#0a0d18', 5) + ', 0 0 28px rgba(160,190,255,.45)', letterSpacing: 16, transform: `translateX(${jitter}px)`, marginTop: -160}}>
        七不思议 · 第八节课
      </div>
    </AbsoluteFill>
  );
};

const EndCard: React.FC<{dur: number}> = ({dur}) => {
  const f = useCurrentFrame();
  const o = interpolate(f, [0, F(0.5)], [0, 1], {extrapolateRight: 'clamp'});
  const pan = interpolate(f, [0, F(dur)], [0, -160]);
  return (
    <AbsoluteFill style={{opacity: o, overflow: 'hidden', backgroundColor: '#1f2b1c'}}>
      <Img src={staticFile('map/campus-7680.jpg')} style={{position: 'absolute', width: 7680, height: 5760, transformOrigin: '0 0',
        transform: `translate(${960 - 4100 * 0.42 + pan}px, ${540 - 2900 * 0.42}px) scale(0.42)`, filter: 'blur(5px) brightness(.5) saturate(.9)'}} />
      <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center', flexDirection: 'column'}}>
        <div style={{...crisp, fontSize: 168, color: CREAM, textShadow: outline(INK, 8) + `, 0 16px 0 ${INK}`, letterSpacing: 16}}>像素常信</div>
        <div style={{...crisp, fontSize: 48, color: '#fffaf0', textShadow: outline(INK, 4), letterSpacing: 4, marginTop: 30}}>和同学一起，云游常信校园</div>
        <div style={{...crisp, fontSize: 36, color: '#fffaf0', textShadow: outline(INK, 3), letterSpacing: 4, marginTop: 22}}>手机 · 电脑 · 打开浏览器即玩</div>
        <div style={{...crisp, fontSize: 60, color: '#3b2412', background: PAPER, border: `6px solid ${WOOD}`, outline: `3px solid ${INK}`,
          boxShadow: `0 9px 0 ${INK}`, padding: '12px 44px 16px', marginTop: 48, letterSpacing: 4}}>czcit.online</div>
      </AbsoluteFill>
      <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: 28}}>
        <div style={{...crisp, fontSize: 24, color: 'rgba(255,250,240,.75)', textShadow: outline(INK, 2), textAlign: 'center', lineHeight: '34px'}}>
          画面均为游戏实机录制 · 人物名称为虚构 · 部分农耕美术素材来自《星露谷物语》，已获授权使用<br />
          配乐：{'"Bit Quest" Kevin MacLeod (incompetech.com) CC BY 4.0'} · {'"Hush Hamlet" Zane Little Music CC0'} · 配音：MiniMax 语音合成
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** 段落切换时的短暂白闪（片头 → 片名、悬念 → 结尾）。 */
const Flash: React.FC<{len?: number}> = ({len = 0.25}) => {
  const f = useCurrentFrame();
  return <AbsoluteFill style={{backgroundColor: '#fff', opacity: interpolate(f, [0, F(len)], [0.85, 0], {extrapolateRight: 'clamp'})}} />;
};

// ---------------------------------------------------------------- 声音
const VO = PLACED.map((s) => ({id: s.vo, a: s.voAt, b: s.voAt + cues[s.vo].dur}));
const night = PLACED.find((s) => s.id === 'night')!, finale = PLACED.find((s) => s.id === 'finale')!;
/** 有人说话时音乐压低到 30%，前后 0.3 秒平滑过渡。 */
const duck = (t: number) => VO.reduce((v, {a, b}) => Math.min(v, interpolate(t, [a - 0.3, a, b, b + 0.4], [1, 0.3, 0.3, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})), 1);

export const Promo: React.FC = () => (
  <AbsoluteFill style={{backgroundColor: '#000'}}>
    {PLACED.map((s) => (
      <React.Fragment key={s.id}>
        {s.id === 'open' && <Sequence from={0} durationInFrames={F(s.dur)}><MapOpening dur={s.dur} /></Sequence>}
        {s.shots.map((c) => (
          <Sequence key={c.src} from={F(c.start)} durationInFrames={F(s.id === 'finale' ? Math.min(c.dur, END_CARD_AFTER + 0.6) : c.dur) + 1}>
            <Shot src={c.src} from={c.from} />
            {c.tag && <PlaceTag text={c.tag} dur={c.dur} />}
          </Sequence>
        ))}
        {s.id === 'title' && <><Sequence from={F(s.start)} durationInFrames={F(s.dur)}><Title /></Sequence><Sequence from={F(s.start)} durationInFrames={F(0.3)}><Flash /></Sequence></>}
        {s.id === 'night' && <Sequence from={F(s.start)} durationInFrames={F(s.dur)}><AbsoluteFill style={{background: 'radial-gradient(ellipse at center, rgba(0,0,0,0) 40%, rgba(0,0,10,.7) 100%)'}} /><NightTitle /></Sequence>}
        {s.id === 'finale' && <>
          <Sequence from={F(s.start)} durationInFrames={F(0.3)}><Flash /></Sequence>
          <Sequence from={F(s.start + END_CARD_AFTER)} durationInFrames={F(s.dur - END_CARD_AFTER)}><EndCard dur={s.dur - END_CARD_AFTER} /></Sequence>
        </>}
        {cues[s.vo].cues.map((c, i) => (
          <Sequence key={`${s.vo}-${i}`} from={F(s.voAt + c.start)} durationInFrames={Math.max(1, F(c.end - c.start))}><Subtitle text={c.text} /></Sequence>
        ))}
        <Sequence from={F(s.voAt)}><Audio src={staticFile(`audio/vo/${s.vo}.mp3`)} /></Sequence>
      </React.Fragment>
    ))}
    {/* 主配乐：开头到悬念段前；悬念段换夜曲；结尾回到主配乐的明亮段落 */}
    <Sequence from={0} durationInFrames={F(night.start + 0.4)}>
      <Audio src={staticFile('audio/main.mp3')} volume={(f) => 0.8 * duck(f / FPS) * interpolate(f, [0, F(1), F(night.start - 0.6), F(night.start + 0.4)], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})} />
    </Sequence>
    <Sequence from={F(night.start - 0.2)} durationInFrames={F(night.dur + 0.6)}>
      <Audio src={staticFile('audio/night.mp3')} volume={(f) => 0.9 * duck(night.start - 0.2 + f / FPS) * interpolate(f, [0, F(0.8), F(night.dur - 0.2), F(night.dur + 0.6)], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})} />
    </Sequence>
    <Sequence from={F(finale.start)} durationInFrames={F(finale.dur)}>
      <Audio src={staticFile('audio/main.mp3')} startFrom={F(MUSIC_FINALE_AT)}
        volume={(f) => 0.8 * duck(finale.start + f / FPS) * interpolate(f, [0, F(0.3), F(finale.dur - 2.2), F(finale.dur)], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})} />
    </Sequence>
  </AbsoluteFill>
);

export const DURATION = F(TOTAL);
