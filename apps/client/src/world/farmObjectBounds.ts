import type Phaser from 'phaser';

/** Visible sprites only: text labels and glow effects are not the managed object. */
export function farmObjectBounds(...images:(Phaser.GameObjects.Image|null|undefined)[]){
  const bounds=images.filter(image=>image?.visible).map(image=>image!.getBounds());
  return bounds.length?{left:Math.min(...bounds.map(b=>b.left)),top:Math.min(...bounds.map(b=>b.top)),right:Math.max(...bounds.map(b=>b.right)),bottom:Math.max(...bounds.map(b=>b.bottom))}:null;
}
