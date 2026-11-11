/** 按 edit/config.json 选定音色与配乐：复制配音、字幕时间轴和音乐到渲染用的公共目录（output/promo-video/audio）。
 *   node prep.mjs        （在 tools/promo-video 下运行）
 */
import {copyFileSync,mkdirSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
const PUB='../../output/promo-video',cfg=JSON.parse(readFileSync('edit/config.json','utf8'));
mkdirSync(join(PUB,'audio/vo'),{recursive:true});
const voiceDir=join(PUB,'voice',cfg.voice);
for(let i=1;i<=9;i++)copyFileSync(join(voiceDir,`L${i}.mp3`),join(PUB,'audio/vo',`L${i}.mp3`));
copyFileSync(join(voiceDir,'cues.json'),'edit/cues.json');
copyFileSync(join(PUB,cfg.main),join(PUB,'audio/main.mp3'));
copyFileSync(join(PUB,cfg.night),join(PUB,'audio/night.mp3'));
console.log('prepared',cfg.voice,'|',cfg.main,'|',cfg.night);
