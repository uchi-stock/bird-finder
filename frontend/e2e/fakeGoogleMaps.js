// 偽のGoogleマップ（テスト用）。本物のGoogle Maps JavaScript APIは、外部へ通信し、APIキーが要る。
// 単体テスト（src/setupTests.ts）とE2E（e2e/helpers.ts）の、どちらも、この1つのファイルを使う。
// アプリ（src/googleMaps.ts）は、window.google.mapsがすでにあれば、スクリプトを読み込まず、それを使う。
// アプリが使う部分だけを、本物と同じ名前・同じ形で作る: Map・AdvancedMarkerElement・InfoWindow・LatLngBounds・event・importLibrary。
// 画面には、ピン（content）とポップアップ（InfoWindowの中身）を、地図の要素の中へ、そのまま置く。
// 吹き出しは、本物と同じく、背景が白で、文字色は、指定せず、ページから引き継ぐ（ダークモードの読みにくさを、再現できるように）。
(function () {
  if (window.google && window.google.maps && window.google.maps.__fake) return;

  const bag = (o) => (o.__listeners ||= {});
  function addListener(o, ev, fn) {
    (bag(o)[ev] ||= []).push(fn);
    return {
      remove() {
        const a = bag(o)[ev] || [];
        const i = a.indexOf(fn);
        if (i >= 0) a.splice(i, 1);
      },
    };
  }
  function emit(o, ev) {
    for (const fn of (bag(o)[ev] || []).slice()) fn();
  }

  class LatLngBounds {
    constructor() {
      this.south = 90;
      this.north = -90;
      this.west = 180;
      this.east = -180;
    }
    extend(p) {
      this.south = Math.min(this.south, p.lat);
      this.north = Math.max(this.north, p.lat);
      this.west = Math.min(this.west, p.lng);
      this.east = Math.max(this.east, p.lng);
      return this;
    }
    toJSON() {
      return { south: this.south, west: this.west, north: this.north, east: this.east };
    }
  }

  class InfoWindow {
    constructor() {
      this.content = null;
      this.box = null;
    }
    setContent(c) {
      this.content = c;
    }
    open(opts) {
      this.close();
      const map = opts && opts.map;
      if (!map) return;
      const box = document.createElement("div");
      box.className = "gm-style-iw-d";
      box.style.cssText = "position:absolute;left:12px;top:64px;max-width:60%;z-index:5;padding:8px;background:#fff;border:1px solid #999;border-radius:6px";
      if (typeof this.content === "string") box.textContent = this.content;
      else if (this.content) box.append(this.content);
      map.layer.append(box);
      this.box = box;
    }
    close() {
      if (this.box) this.box.remove();
      this.box = null;
    }
  }

  class Map {
    constructor(el, opts) {
      this.el = el;
      this.zoom = opts.zoom;
      this.center = opts.center;
      el.classList.add("fake-gmap");
      this.layer = document.createElement("div");
      this.layer.className = "fake-gmap-layer";
      this.layer.style.cssText = "position:absolute;inset:0;overflow:hidden";
      this.markers = new Set();
      el.append(this.layer);
      this.idleSoon();
    }
    idleSoon() {
      this.layout();
      setTimeout(() => emit(this, "idle"), 0);
    }
    // ピンを、中心と拡大に合わせた位置へ置く（実際の地図と同じ計算）。地図の外のピンは、見えない位置になる
    layout() {
      const w = this.el.clientWidth || 390;
      const h = this.el.clientHeight || 700;
      const degPerPx = 360 / (256 * Math.pow(2, this.zoom));
      for (const m of this.markers) {
        const x = w / 2 + (m.position.lng - this.center.lng) / degPerPx;
        const y = h / 2 - (m.position.lat - this.center.lat) / (degPerPx * Math.cos((this.center.lat * Math.PI) / 180));
        m.content.style.position = "absolute";
        m.content.style.left = x + "px";
        m.content.style.top = y + "px";
      }
    }
    getZoom() {
      return this.zoom;
    }
    setZoom(z) {
      this.zoom = z;
      this.idleSoon();
    }
    setCenter(c) {
      this.center = c;
      this.idleSoon();
    }
    getCenter() {
      return this.center;
    }
    // 表示範囲は、実際の地図と同じ計算（Webメルカトルの、256pxタイル）で、要素の大きさと拡大から作る。
    // 要素の大きさが取れない環境（jsdom）では、スマホ幅（390x700）として扱う
    getBounds() {
      const w = this.el.clientWidth || 390;
      const h = this.el.clientHeight || 700;
      const degPerPx = 360 / (256 * Math.pow(2, this.zoom));
      const lngHalf = (w * degPerPx) / 2;
      const latHalf = (h * degPerPx * Math.cos((this.center.lat * Math.PI) / 180)) / 2;
      const b = new LatLngBounds();
      b.extend({ lat: this.center.lat - latHalf, lng: this.center.lng - lngHalf });
      b.extend({ lat: this.center.lat + latHalf, lng: this.center.lng + lngHalf });
      return b;
    }
    fitBounds(b) {
      const j = b.toJSON();
      this.center = { lat: (j.south + j.north) / 2, lng: (j.west + j.east) / 2 };
      this.zoom = 13;
      this.idleSoon();
    }
    addListener(ev, fn) {
      return addListener(this, ev, fn);
    }
  }

  class AdvancedMarkerElement {
    constructor(opts) {
      this.content = opts.content;
      this.position = opts.position;
      this.title = opts.title;
      this.currentMap = null;
      if (this.title) this.content.setAttribute("title", this.title);
      this.content.addEventListener("click", () => emit(this, "click"));
      this.map = opts.map || null;
    }
    set map(m) {
      if (this.currentMap) {
        this.content.remove();
        this.currentMap.markers.delete(this);
      }
      this.currentMap = m || null;
      if (m) {
        m.layer.append(this.content);
        m.markers.add(this);
        m.layout();
      }
    }
    get map() {
      return this.currentMap;
    }
    addListener(ev, fn) {
      return addListener(this, ev, fn);
    }
  }

  const maps = {
    __fake: true,
    Map,
    InfoWindow,
    LatLngBounds,
    marker: { AdvancedMarkerElement },
    event: {
      addListenerOnce(o, ev, fn) {
        const l = addListener(o, ev, () => {
          l.remove();
          fn();
        });
        return l;
      },
      removeListener(l) {
        l.remove();
      },
    },
    importLibrary: async () => maps,
  };
  window.google = { maps };
})();
