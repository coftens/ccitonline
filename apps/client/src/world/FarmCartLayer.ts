import Phaser from 'phaser';
import { FARM_CART_RULES as RULES, farmCartBaskets } from '@cziu/shared';
import { FARM_CART_H, FARM_CART_W, FARM_CART_FOOT_Y, farmCartArt, farmCartBasketArt } from '../art/farmCart';
import { PX_PER_M as S } from '../art/ground';
import { removeStaticTexture, staticTexture } from '../rendering/texture';
import type { FarmCartScene } from '../ui/FarmCart';

type Point = { x: number; y: number };
const FONT = "'Fusion Pixel 12px Proportional SC', sans-serif";
/** Where unloaded baskets land: a short stack just right of the cart's home, then they fade. */
const STACK = { x: RULES.home.x + 1.2, y: RULES.home.y + .2 };

/** The player's own cart. Nothing here collides or is shared; the baskets follow what the server harvested. */
export class FarmCartLayer {
  private readonly cart: Phaser.GameObjects.Image;
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private readonly tag: Phaser.GameObjects.Text;
  private readonly textures = new Set<string>();
  private readonly flying = new Set<Phaser.GameObjects.Image>();
  private key = '';
  private alive = true;

  constructor(private readonly scene: Phaser.Scene,private readonly prefix='farm_cart') {
    this.shadow=scene.add.ellipse(0,0,31,8,0x362b20,.22).setVisible(false);
    this.cart = scene.add.image(0, 0, '__WHITE').setOrigin(.5, FARM_CART_FOOT_Y/FARM_CART_H).setVisible(false);
    this.tag = scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: '12px', color: '#4a2f18', backgroundColor: '#f2dcae', padding: { x: 3, y: 1 } }).setOrigin(.5, 1).setVisible(false);
    scene.events.once('shutdown', () => this.destroy());
    void document.fonts.load(`12px ${FONT}`, '0123456789份').catch(() => undefined).then(() => { if (this.alive) this.tag.updateText(); });
  }

  update(cart: FarmCartScene | null, unloads: { items: number; crop: string | null; at: Point }[], now: number) {
    if (!this.alive) return;
    if (!cart) { this.cart.setVisible(false); this.shadow.setVisible(false); this.tag.setVisible(false); this.clearUnloads(); return; }
    for (const u of unloads) this.unload(u.items, u.crop, u.at);
    const baskets = farmCartBaskets(cart.items), wheelFrame=cart.moving?Math.floor(now/110)%2:0, key = `${this.prefix}_${cart.dir}_${baskets}_${cart.crop ?? ''}_${cart.locked ? 1 : 0}_${wheelFrame}`;
    if (key !== this.key) {
      if (!this.textures.has(key)) { staticTexture(this.scene, key, farmCartArt(cart.dir, baskets, cart.crop, cart.locked,wheelFrame)); this.textures.add(key); }
      this.cart.setTexture(key).setOrigin(.5,FARM_CART_FOOT_Y/this.cart.height); this.key = key;
    }
    // A pushed cart rattles a pixel on the soil.
    const bob = cart.moving && Math.floor(now / 110) % 2 ? 1 : 0, x = Math.round(cart.x * S), y = Math.round(cart.y * S);
    this.shadow.setPosition(x+3,y+4).setDepth(y-.2).setVisible(true);
    this.cart.setPosition(x, y - bob).setDepth(y + .5).setVisible(true);
    const zoom = Math.max(1, this.scene.cameras.main.zoom), label = cart.items ? cart.publicBaskets?`${farmCartBaskets(cart.items)} 筐`:`${cart.items} 份` : '';
    if (this.tag.text !== label) this.tag.setText(label);
    this.tag.setVisible(!!label).setScale(1 / zoom);
    const tagX=cart.dir===0?x+FARM_CART_W/2+this.tag.displayWidth/2+4:x,tagY=cart.dir===0?y-10:y-FARM_CART_FOOT_Y-2;
    this.tag.setPosition(tagX,tagY).setDepth(y + 1);
  }

  /** Baskets come off one by one onto a short stack beside home, then fade: the harvest is already in the bag. */
  private unload(items: number, crop: string | null, at: Point) {
    const key = `${this.prefix}_basket_${crop ?? ''}`;
    if (!this.textures.has(key)) { staticTexture(this.scene, key, farmCartBasketArt(crop)); this.textures.add(key); }
    const baskets = Math.max(1, farmCartBaskets(items));
    for (let i = 0; i < baskets; i++) {
      const icon = this.scene.add.image(Math.round(at.x * S), Math.round(at.y * S - 10), key).setDepth(at.y * S + 40).setVisible(false);
      this.flying.add(icon);
      this.scene.tweens.add({
        targets: icon, x: STACK.x * S + (i % 2) * 6, y: { value: STACK.y * S - Math.floor(i / 2) * 6, ease: 'Back.easeOut' }, duration: 260, delay: i * 140,
        onStart: () => icon.setVisible(true),
        onComplete: () => this.scene.tweens.add({ targets: icon, alpha: 0, delay: 900, duration: 400, onComplete: () => { this.flying.delete(icon); icon.destroy(); } }),
      });
    }
  }

  hit(x:number,y:number) { return this.cart.visible && Math.abs(x-this.cart.x)<=FARM_CART_W/2 && y>=this.cart.y-FARM_CART_FOOT_Y && y<=this.cart.y+this.cart.height-FARM_CART_FOOT_Y; }
  private clearUnloads() { for (const icon of this.flying) { this.scene.tweens.killTweensOf(icon); icon.destroy(); } this.flying.clear(); }

  inspect() {
    return { visible: this.cart.visible, shadow:this.shadow.visible, originY:this.cart.displayOriginY, x: this.cart.x, y: this.cart.y, depth: this.cart.depth, texture: this.key, tag: this.tag.visible ? this.tag.text : null, flying: this.flying.size, width: FARM_CART_W };
  }

  destroy() {
    if (!this.alive) return;
    this.alive = false;
    this.clearUnloads();
    this.cart.destroy(); this.shadow.destroy(); this.tag.destroy();
    for (const key of this.textures) removeStaticTexture(this.scene, key);
    this.textures.clear();
  }
}
