import { CHAR_W, DIRS, RIDE_FRAMES, frameIndex } from './character';
import { avatarPalette, buildAvatarSheet } from './avatars';

export const TWO_SEAT_W = 56;
export const TWO_SEAT_H = 48;
export const TWO_SEAT_COLORS = ['#458c80', '#c16755', '#526d94', '#d4ad59'];
const EDGE = '#343436', TYRE = '#414548', CREAM = '#e9debd', METAL = '#b8c4c4', METAL_DK = '#727f86';
const LEATHER = '#78503c', LEATHER_HI = '#b98358', BASKET = '#b58f58', BASKET_HI = '#e1c594';

/** Integer pixel brushes: outlined strokes keep slim metal and bent limbs legible. */
function brushes(c: CanvasRenderingContext2D) {
  const rect = (x: number, y: number, w: number, h: number, color: string) => {
    c.fillStyle = color; c.fillRect(Math.round(x), Math.round(y), w, h);
  };
  const line = (ax: number, ay: number, bx: number, by: number, color: string, width = 1) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay)));
    for (let i = 0; i <= steps; i++) rect(ax + (bx - ax) * i / steps, ay + (by - ay) * i / steps, width, width, color);
  };
  const tube = (ax: number, ay: number, bx: number, by: number, color: string, width = 1) => {
    line(ax - 1, ay - 1, bx - 1, by - 1, EDGE, width + 2); line(ax, ay, bx, by, color, width);
  };
  const saddle = (x: number, y: number, w: number) => {
    rect(x - 1, y, w + 2, 3, EDGE); rect(x, y, w, 2, LEATHER); rect(x + 1, y, w - 2, 1, LEATHER_HI);
  };
  return { rect, line, tube, saddle };
}

/** Slim city bicycle with cream tyres, a curved low frame, leather seats and a woven basket. */
export function twoSeatVehicle(variant: number, direction: number, phase = 0): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = TWO_SEAT_W; cv.height = TWO_SEAT_H;
  const c = cv.getContext('2d')!, { rect, line, tube, saddle } = brushes(c), color = TWO_SEAT_COLORS[variant % 4];
  const wheel = (cx: number, cy: number, rx: number, ry: number) => {
    for (let y = -Math.ceil(ry) - 1; y <= ry + 1; y++) for (let x = -Math.ceil(rx) - 1; x <= rx + 1; x++) {
      const d = Math.hypot(x / rx, y / ry);
      if (d <= 1.1 && d > .88) rect(cx + x, cy + y, 1, 1, TYRE);
      else if (d <= .88 && d > .7) rect(cx + x, cy + y, 1, 1, CREAM);
      else if (d <= .7 && d > .58) rect(cx + x, cy + y, 1, 1, METAL_DK);
    }
    line(cx - rx + 2, cy, cx + rx - 2, cy, METAL); line(cx, cy - ry + 2, cx, cy + ry - 2, METAL);
    if (rx > 3) {
      if (phase) { line(cx - 4, cy - 4, cx + 4, cy + 4, METAL_DK); line(cx + 4, cy - 4, cx - 4, cy + 4, METAL_DK); }
      rect(cx - 1, cy - 1, 3, 3, EDGE); rect(cx, cy, 1, 1, METAL);
    }
  };
  if (direction === 1 || direction === 2) {
    // Left-facing master. Rear seat is sixteen pixels behind the driver.
    wheel(11, 38, 8, 8); wheel(44, 38, 8, 8);
    line(6, 30, 15, 30, color); line(4, 32, 6, 30, color); line(15, 30, 18, 33, color);
    line(39, 30, 48, 30, color); line(36, 33, 39, 30, color); line(48, 30, 51, 33, color);
    tube(15, 27, 11, 38, METAL);
    tube(16, 28, 18, 33, color); tube(18, 33, 27, 36, color); tube(27, 36, 29, 29, color);
    tube(29, 29, 44, 38, color); tube(27, 37, 44, 38, color);
    line(18, 34, 27, 37, '#d6d1ae'); rect(26, 35, 16, 3, EDGE); rect(27, 35, 14, 2, color); rect(28, 35, 8, 1, '#d9d5bf');
    rect(18, 31, 2, 2, CREAM); rect(19, 31, 1, 1, LEATHER_HI);
    tube(29, 27, 29, 30, METAL); saddle(25, 26, 8);
    tube(38, 30, 43, 26, METAL_DK); tube(43, 26, 49, 30, METAL_DK); saddle(39, 26, 12);
    // Open rear grab loop and small footrests.
    line(50, 21, 50, 27, METAL); line(46, 20, 49, 20, METAL); rect(46, 20, 3, 1, LEATHER);
    line(38, 40, 49, 40, METAL_DK); rect(39, 40, 10, 1, METAL); rect(51, 31, 2, 2, '#d97356');
    tube(15, 27, 16, 21, METAL); tube(16, 21, 20, 20, METAL); rect(19, 19, 4, 2, LEATHER);
    // Tapered wicker basket with a restrained woven pattern.
    rect(4, 21, 10, 1, EDGE); rect(4, 22, 10, 2, BASKET_HI); rect(5, 24, 8, 4, BASKET); rect(6, 28, 6, 1, EDGE);
    for (const x of [6, 9, 12]) line(x, 23, x - (x === 12 ? 1 : 0), 27, LEATHER_HI);
    rect(5, 24, 8, 1, BASKET_HI); rect(6, 26, 6, 1, BASKET_HI); rect(3, 24, 2, 2, '#fff0b2');
    rect(25, 40 + phase, 5, 1, EDGE);
    if (direction === 2) return mirror(cv);
  } else {
    const front = direction === 0;
    wheel(28, front ? 19 : 21, 2.4, 5.5); wheel(28, front ? 40 : 41, 2.4, 5.5);
    tube(27, 21, 27, 39, color, 2); line(27, 25, 27, 36, CREAM);
    if (front) {
      saddle(23, 14, 10); line(21, 16, 21, 23, METAL_DK); line(34, 16, 34, 23, METAL_DK);
      rect(19, 23, 5, 1, METAL); rect(32, 23, 5, 1, METAL);
      saddle(24, 26, 7);
      tube(18, 27, 37, 27, METAL); rect(17, 26, 4, 2, LEATHER); rect(35, 26, 4, 2, LEATHER);
      rect(21, 28, 14, 1, EDGE); rect(22, 29, 12, 5, BASKET); rect(23, 34, 10, 1, EDGE);
      for (const x of [24, 27, 30, 33]) rect(x, 29, 1, 5, BASKET_HI);
      rect(22, 30, 12, 1, BASKET_HI); rect(23, 32, 10, 1, BASKET_HI); rect(27, 35, 3, 2, '#fff0b2');
    } else {
      tube(18, 19, 37, 19, METAL); rect(17, 18, 4, 2, LEATHER); rect(35, 18, 4, 2, LEATHER);
      saddle(24, 26, 7); saddle(23, 38, 10);
      line(21, 32, 21, 38, METAL_DK); line(34, 32, 34, 38, METAL_DK);
      rect(19, 40, 5, 1, METAL); rect(32, 40, 5, 1, METAL); rect(26, 45, 4, 2, '#d97356');
    }
  }
  return cv;
}

function mirror(source: HTMLCanvasElement): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = source.width; cv.height = source.height;
  const c = cv.getContext('2d')!; c.translate(cv.width, 0); c.scale(-1, 1); c.drawImage(source, 0, 0); return cv;
}

/** Articulated knees and reaching hands, preserving each avatar's head and outfit. */
function seatedFigure(look: number, direction: number, phase: number, passenger: boolean): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = TWO_SEAT_W; cv.height = TWO_SEAT_H;
  const c = cv.getContext('2d')!, avatar = buildAvatarSheet(look), pal = avatarPalette(look);
  const { rect, tube } = brushes(c);
  const color = (letter: string, fallback = 'p') => {
    const value = pal[letter] ?? pal[fallback] ?? [70, 55, 45]; return 'rgb(' + value.join(',') + ')';
  };
  const pants = color('p'), shade = color('P'), shoe = color('b'), sleeve = color('w'), hand = color('s');
  type Point = [number, number];
  const leg = (hip: Point, knee: Point, foot: Point, tint: string) => {
    tube(...hip, ...knee, tint, 2); tube(...knee, foot[0], foot[1] - 1, tint, 2);
    rect(foot[0] - 1, foot[1], 5, 2, EDGE); rect(foot[0], foot[1], 3, 1, shoe);
  };
  if (direction === 1 || direction === 2) {
    const near: Point[] = passenger ? [[28, 26], [23, 30], [23, 37]] : phase ? [[28, 26], [22, 30], [28, 39]] : [[28, 26], [25, 32], [23, 41]];
    const far: Point[] = passenger ? [[29, 26], [26, 31], [27, 38]] : phase ? [[29, 26], [26, 31], [24, 41]] : [[29, 26], [22, 29], [29, 38]];
    leg(far[0], far[1], far[2], shade);
    const body = document.createElement('canvas'); body.width = CHAR_W; body.height = 19;
    const b = body.getContext('2d')!; b.drawImage(avatar, frameIndex('left', 0) * CHAR_W, 0, CHAR_W, 19, 0, 0, CHAR_W, 19);
    const pixels = b.getImageData(0, 0, CHAR_W, 19);
    // Put away carried bags and replace the hanging arm with the riding pose.
    for (let y = 12; y < 19; y++) for (let x = 0; x < CHAR_W; x++) {
      if (x < 4 || x > 12) pixels.data[(y * CHAR_W + x) * 4 + 3] = 0;
    }
    b.putImageData(pixels, 0, 0); c.drawImage(body, 20, 7);
    if (passenger) { tube(27, 19, 27, 24, sleeve, 2); rect(27, 25, 2, 2, hand); }
    else { tube(27, 19, 23, 22, sleeve, 2); tube(23, 22, 20, 21, hand); rect(19, 20, 2, 2, hand); }
    leg(near[0], near[1], near[2], pants);
    if (direction === 2) return mirror(cv);
  } else {
    // The fore/aft view foreshortens the rear seat; feet stay above the back wheel.
    if (passenger) c.translate(0, direction === 0 ? 4 : -4);
    const py = passenger ? direction === 3 ? 32 : 37 : phase ? 39 : 36, other = passenger ? py : phase ? 36 : 39;
    leg([24, 26], [22, 31], [22, py], shade); leg([29, 26], [32, 31], [32, other], pants);
    c.drawImage(avatar, frameIndex(DIRS[direction], 0) * CHAR_W, 0, CHAR_W, 19, 20, 7, CHAR_W, 19);
    if (passenger) { tube(23, 21, 23, 26, sleeve, 2); tube(32, 21, 32, 26, sleeve, 2); rect(23, 27, 2, 2, hand); rect(32, 27, 2, 2, hand); }
    else {
      const y = direction === 0 ? 27 : 19;
      tube(23, 20, 19, y, sleeve, 2); tube(32, 20, 36, y, sleeve, 2); rect(18, y, 2, 2, hand); rect(36, y, 2, 2, hand);
    }
  }
  return cv;
}

/** Passenger sheets omit the bicycle so each player's appearance remains independent. */
export function twoSeatSheet(look: number, variant: number, passenger = false): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = TWO_SEAT_W * RIDE_FRAMES; cv.height = TWO_SEAT_H;
  const c = cv.getContext('2d')!;
  for (let direction = 0; direction < 4; direction++) for (let phase = 0; phase < 2; phase++) {
    const x = (direction * 2 + phase) * TWO_SEAT_W;
    if (!passenger) c.drawImage(variant>=100?deliveryTricycleVehicle(variant-100,direction,phase):twoSeatVehicle(variant, direction, phase), x, 0);
    c.drawImage(seatedFigure(look, direction, phase, passenger), x, 0);
    if (!passenger && direction === 0) {
      const bike = twoSeatVehicle(variant>=100?0:variant, direction, phase); c.drawImage(bike, 20, 27, 16, 10, x + 20, 27, 16, 10);
    }
  }
  return cv;
}

/** Nose-in parking view shares the wicker basket, leather seat and cream tyre treatment. */
export function deliveryTricycleVehicle(crates:number,direction:number,phase=0):HTMLCanvasElement{
  if(direction===2)return mirror(deliveryTricycleVehicle(crates,1,phase));
  const cv=twoSeatVehicle(0,direction,phase),c=cv.getContext('2d')!,{rect,line}=brushes(c),side=direction===1;
  // The working cargo axle replaces the rear passenger seat. The rider keeps the existing articulated pose.
  const x=side?35:14,y=side?20:direction===0?12:31,w=side?20:28;
  c.clearRect(x-1,y-3,w+2,side?15:11);
  rect(x-2,y+13,4,10,TYRE);rect(x+w-2,y+13,4,10,TYRE);rect(x-1,y+15,2,6,CREAM);rect(x+w-1,y+15,2,6,CREAM);
  line(x,y+18,x+w,y+18,METAL);rect(x-1,y+8,w+2,7,EDGE);rect(x,y+9,w,5,'#3d786e');rect(x,y+9,w,1,'#86b09a');rect(x+1,y+13,w-2,1,'#234e48');
  for(let n=0;n<Math.min(4,crates);n++){
    const cx=x+1+(n%2)*Math.floor((w-2)/2),cy=y+3-Math.floor(n/2)*6,cw=Math.floor((w-4)/2);
    rect(cx-1,cy-1,cw+2,7,EDGE);rect(cx,cy,cw,5,BASKET);rect(cx,cy,cw,1,BASKET_HI);rect(cx+1,cy+3,cw-2,1,'#775538');rect(cx+2,cy+1,1,4,BASKET_HI);rect(cx+cw-3,cy+1,1,4,BASKET_HI);rect(cx+2,cy-2,cw-4,2,'#7b9f54');
  }
  rect(x+w-2,y+10,2,3,'#e9bd63');return cv;
}

/** Nose-in parking view shares the wicker basket, leather seat and cream tyre treatment. */
export function parkedTwoSeatBike(variant: number): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = 14; cv.height = 27;
  const { rect, line } = brushes(cv.getContext('2d')!), color = TWO_SEAT_COLORS[variant % 4];
  rect(6, 15, 3, 11, TYRE); rect(7, 17, 1, 7, CREAM);
  rect(6, 5, 3, 13, EDGE); rect(7, 5, 1, 12, color);
  rect(2, 4, 10, 1, EDGE); rect(1, 4, 3, 2, LEATHER); rect(10, 4, 3, 2, LEATHER); rect(4, 4, 6, 1, METAL);
  rect(4, 1, 7, 2, EDGE); rect(5, 1, 5, 1, LEATHER_HI);
  rect(3, 10, 9, 4, EDGE); rect(4, 10, 7, 2, LEATHER); rect(4, 10, 7, 1, LEATHER_HI);
  line(3, 8, 3, 15, METAL_DK); line(11, 8, 11, 15, METAL_DK);
  rect(1, 18, 5, 1, METAL); rect(9, 18, 4, 1, METAL);
  rect(3, 6, 9, 3, BASKET); rect(3, 6, 9, 1, BASKET_HI); rect(5, 7, 1, 2, BASKET_HI); rect(8, 7, 1, 2, BASKET_HI);
  rect(6, 9, 3, 1, '#fff0b2'); rect(7, 15, 2, 2, '#d97356'); return cv;
}
