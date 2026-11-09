export interface RenderSupport {
  canvas: HTMLCanvasElement;
  context: WebGLRenderingContext | null;
  dpr: number;
  reason: string;
}

/** iOS includes iPadOS using a desktop user agent. */
export function appleMobile(): boolean {
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
}

export function mobileGraphics(): boolean {
  return appleMobile() || matchMedia('(pointer: coarse)').matches;
}

/** Keep full-screen targets within a modest pixel budget, including high-DPI phones. */
export function renderDpr(width: number, height: number, deviceDpr: number, maxSize = 4096): number {
  return Math.max(.25, Math.min(deviceDpr || 1, 2, Math.sqrt(4_000_000 / Math.max(1, width * height)), (maxSize - 1) / Math.max(1, width, height)));
}

/** Test a real texture-backed framebuffer on the context Phaser will use. */
export function renderSupport(forceCanvas = false): RenderSupport {
  const canvas = document.createElement('canvas');
  let dpr = renderDpr(innerWidth, innerHeight, appleMobile() ? 1 : devicePixelRatio);
  const fallback = (reason: string): RenderSupport => ({ canvas: document.createElement('canvas'), context: null, dpr, reason });
  if (forceCanvas) return fallback('compatibility');
  if (appleMobile()) return fallback('ios-memory-budget');
  let gl: WebGLRenderingContext | null = null;
  try {
    canvas.width = Math.max(1, Math.round(innerWidth * dpr));
    canvas.height = Math.max(1, Math.round(innerHeight * dpr));
    gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, stencil: true, premultipliedAlpha: true });
    if (!gl || gl.isContextLost()) return fallback('webgl-unavailable');
    const maxSize = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    dpr = renderDpr(innerWidth, innerHeight, devicePixelRatio, maxSize);
    canvas.width = Math.max(1, Math.round(innerWidth * dpr));
    canvas.height = Math.max(1, Math.round(innerHeight * dpr));
    const texture = gl.createTexture(), framebuffer = gl.createFramebuffer();
    if (!texture || !framebuffer) throw new Error('graphics-allocation');
    try {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, canvas.width, canvas.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE || gl.getError() !== gl.NO_ERROR) throw new Error('framebuffer-unavailable');
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null);
      gl.deleteFramebuffer(framebuffer); gl.deleteTexture(texture);
    }
    return { canvas, context: gl, dpr, reason: 'webgl' };
  } catch {
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return fallback('framebuffer-unavailable');
  }
}
