'use strict';
/* CLIENT (Pixi backend) - small pictures made by the canvas painters (a grass clump, a shadow, a name tag) are packed into shared texture pages
 * so thousands of sprites share a few textures and Pixi can draw them in a handful of batches. A picture is added once, under a string key, the
 * first time it is needed (`atlas.texture(key, make)`); pages are shelf-packed, padded by 1 transparent pixel against bleeding, nearest-filtered,
 * and re-uploaded by `flush()`, which the renderer calls once a frame: only the part of a page that was painted since the last flush is sent to the
 * GPU (DynamicAtlas.upload). Nothing is evicted: callers only put in pictures from bounded sets. */
class DynamicAtlas {
  constructor(size = 1024) { this.size = size; this.pages = []; this.frames = new Map(); this.bytes = 0; }

  _newPage() {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = this.size;
    const page = { canvas, ctx: canvas.getContext('2d'), x: 0, y: 0, rowH: 0, dirty: false, rects: null, source: new PIXI.CanvasSource({ resource: canvas, scaleMode: 'nearest', autoGenerateMipmaps: false }) };
    page.ctx.imageSmoothingEnabled = false;
    this.pages.push(page); this.bytes += this.size * this.size * 4; return page;
  }

  /** The texture for `key`; `make()` returns the canvas to pack the first time (it is not called again). Null if the picture is bigger than a page. */
  texture(key, make) {
    let t = this.frames.get(key);
    if (t !== undefined) return t;
    const c = make(), w = c.width, h = c.height, pad = 1;
    if (w + 2 * pad > this.size || h + 2 * pad > this.size) { this.frames.set(key, null); return null; }
    let page = this.pages[this.pages.length - 1] || this._newPage();
    if (page.x + w + 2 * pad > this.size) { page.x = 0; page.y += page.rowH; page.rowH = 0; }          // next shelf
    if (page.y + h + 2 * pad > this.size) { page = this._newPage(); }
    const x = page.x + pad, y = page.y + pad;
    page.ctx.drawImage(c, x, y); page.x += w + 2 * pad; page.rowH = Math.max(page.rowH, h + 2 * pad); DynamicAtlas.touch(page, x - pad, y - pad, w + 2 * pad, h + 2 * pad);
    t = new PIXI.Texture({ source: page.source, frame: new PIXI.Rectangle(x, y, w, h) });
    this.frames.set(key, t); return t;
  }

  /** Free the pages (their textures with them); the atlas is not used again. */
  destroy() { for (const p of this.pages) p.source.destroy(); this.pages.length = 0; this.frames.clear(); this.bytes = 0; }

  /** Upload the pages that gained pictures since the last flush. */
  flush(renderer) { for (const p of this.pages) DynamicAtlas.upload(renderer, p); }

  /** Note that the w x h box at (x, y) of a page was painted. Boxes on one shelf (overlapping rows) grow one rect; a new shelf starts another
   *  (page.rects; page.dirty = true means the whole page). */
  static touch(p, x, y, w, h) {
    const rs = p.rects || (p.rects = []), r = rs[rs.length - 1];
    if (r && y < r[3] && y + h > r[1]) { if (x < r[0]) r[0] = x; if (y < r[1]) r[1] = y; if (x + w > r[2]) r[2] = x + w; if (y + h > r[3]) r[3] = y + h; }
    else rs.push([x, y, x + w, y + h]);
  }

  /** Send what was painted on a page since the last upload to the GPU: just those boxes (WebGL2 can copy part of a canvas), not the whole 4-16 MB
   *  page every time one picture is added. The whole page when it is new, after a lost context (dirty), or on WebGL1. */
  static upload(renderer, p) {
    const rs = p.rects, full = p.dirty;
    if (!full && !(rs && rs.length)) return;
    p.dirty = false; p.rects = null;
    const ts = renderer && renderer.texture, gl = ts && ts._gl, src = p.source, c = p.canvas, glt = ts && ts._glTextures && ts._glTextures[src.uid];
    if (full || !gl || renderer.context.webGLVersion !== 2 || !glt || glt.width !== c.width || glt.height !== c.height) { src.update(); return; }
    gl.bindTexture(gl.TEXTURE_2D, glt.texture); ts._boundTextures[ts._activeTextureLocation] = src;             // (as Pixi's own upload does, so its record of what is bound stays true)
    const pma = src.alphaMode === 'premultiply-alpha-on-upload';
    if (ts._premultiplyAlpha !== pma) { ts._premultiplyAlpha = pma; gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pma); }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, c.width);
    for (const r of rs) {
      const x0 = Math.max(0, r[0]), y0 = Math.max(0, r[1]), w = Math.min(c.width, r[2]) - x0, h = Math.min(c.height, r[3]) - y0;
      if (w < 1 || h < 1) continue;
      gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, x0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, y0);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x0, y0, w, h, glt.format, glt.type, c);
    }
    gl.pixelStorei(gl.UNPACK_ROW_LENGTH, 0); gl.pixelStorei(gl.UNPACK_SKIP_PIXELS, 0); gl.pixelStorei(gl.UNPACK_SKIP_ROWS, 0);
  }
}

/** A pool of sprites drawn in call order: begin(), place() each one, end() hides the unused. A sprite is only told what changed (Pixi rebuilds its
 *  draw list when a filter comes or goes, so a filter kept from last frame is left alone). `filters`: null or an array kept by the caller. */
class SpritePool {
  constructor(container) { this.container = container; this.list = []; this.used = 0; }
  begin() { this.used = 0; }
  place(texture, x, y, w, h, filters = null) {
    let s = this.list[this.used];
    if (!s) { s = new PIXI.Sprite(); s._pf = null; this.container.addChild(s); this.list[this.used] = s; }
    this.used++;
    if (s._texture !== texture) s.texture = texture;
    s.position.set(x, y); s.scale.set(w / texture.width, h / texture.height);                    // (both do nothing when unchanged)
    if (!(s.localDisplayStatus & 2)) s.visible = true;
    if (s._pf !== filters) { s.filters = filters; s._pf = filters; }
    return s;
  }
  end() { for (let i = this.used; i < this.list.length; i++) { const s = this.list[i]; if (s.localDisplayStatus & 2) s.visible = false; else break; } }   // (the hidden ones are all at the end)
}
