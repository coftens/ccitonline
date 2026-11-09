import { farmAtlas } from './farmAssets';
import type { FarmFruitKind, FarmSeason } from '@cziu/shared';
import {farmTropicalTreeArt} from './farmTropicalTreeArt';
export {farmFruitAnchors} from './farmTropicalTreeArt';

/** Native fruitTrees.png: six 80px rows, four young stages then spring/summer/fall/winter at 48px each. */
export const FARM_FRUIT_TREE_ART:Record<Exclude<FarmFruitKind,'banana'|'mango'>,{row:number;sapling:number;fruit:number}>={
  cherry:{row:0,sapling:628,fruit:638},apricot:{row:1,sapling:629,fruit:634},
  orange:{row:2,sapling:630,fruit:635},peach:{row:3,sapling:631,fruit:636},
  pomegranate:{row:4,sapling:632,fruit:637},apple:{row:5,sapling:633,fruit:613},
};
export const FARM_FRUIT_TREE_WIDTH=48,FARM_FRUIT_TREE_HEIGHT=80;
const seasons:FarmSeason[]=['spring','summer','autumn','winter'];

/** The native mature tree has foliage/blossoms but no fruit; actual inventory fruit is hung separately. */
export function farmFruitTreeArt(kind:FarmFruitKind,stage:number,season:FarmSeason='summer'):HTMLCanvasElement{
  const tropical=farmTropicalTreeArt(kind,stage,season);if(tropical)return tropical;
  const sheet=farmAtlas('fruitTrees');if(!sheet)throw Error('Fruit tree atlas is not loaded');
  const def=FARM_FRUIT_TREE_ART[kind as keyof typeof FARM_FRUIT_TREE_ART];if(!def)throw Error('Unknown fruit tree sprite');
  const frame=stage>=4?4+seasons.indexOf(season):Math.max(0,Math.min(3,Math.floor(stage)));
  const cv=document.createElement('canvas');cv.width=FARM_FRUIT_TREE_WIDTH;cv.height=FARM_FRUIT_TREE_HEIGHT;
  const c=cv.getContext('2d')!;c.imageSmoothingEnabled=false;
  c.drawImage(sheet,frame*48,def.row*80,48,80,0,0,48,80);return cv;
}

export function farmFruitTreeHeight(stage:number):number{return [19,34,48,60,80][Math.max(0,Math.min(4,Math.floor(stage)))];}
