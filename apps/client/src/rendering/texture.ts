import type Phaser from 'phaser';

/** Static art needs a texture, not CanvasTexture's extra full-size getImageData copy. */
export function staticTexture(scene: Phaser.Scene, key: string, canvas: HTMLCanvasElement): Phaser.Textures.Texture {
  const texture = scene.textures.create(key, canvas, canvas.width, canvas.height)!;
  texture.add('__BASE', 0, 0, 0, canvas.width, canvas.height);
  return texture;
}

/** Release detached canvas storage immediately instead of waiting for Safari's GC. */
export function removeStaticTexture(scene: Phaser.Scene, key: string) {
  if (!scene.textures.exists(key)) return;
  const canvases = scene.textures.get(key).source.map(s => s.image).filter((image): image is HTMLCanvasElement => image instanceof HTMLCanvasElement);
  scene.textures.remove(key);
  for (const canvas of canvases) { canvas.width = 1; canvas.height = 1; }
}
