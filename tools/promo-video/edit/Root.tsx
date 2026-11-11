import React from 'react';
import {Composition, continueRender, delayRender, staticFile} from 'remotion';
import {DURATION, Promo} from './Promo';
import {SHORT_DURATION, Short} from './Short';
import {FPS} from './timeline';

// 游戏同款像素字体（fusion-pixel-12px），渲染前先加载完
const wait = delayRender('pixel font');
new FontFace('CziuPixel', `url(${staticFile('fonts/fusion-pixel.woff2')})`).load()
  .then((font) => { document.fonts.add(font); continueRender(wait); })
  .catch((e) => { console.error(e); continueRender(wait); });

export const Root: React.FC = () => (
  <>
    <Composition id="Promo" component={Promo} durationInFrames={DURATION} fps={FPS} width={1920} height={1080} />
    <Composition id="Short" component={Short} durationInFrames={SHORT_DURATION} fps={FPS} width={1080} height={1920} />
  </>
);
