/**
 * MapLibre GL JS 臺灣全島互動地理雷達導航地圖模組
 * 標示十座著名橋樑真實經緯度座標，支援點擊標記同步飛越切換 3D 主場景。
 * 內建離線／無網路環境自動備援之臺灣本島與澎湖、金門向量輪廓底圖，確保 PWA 離線模式亦能完美運作。
 */

const TAIWAN_FALLBACK_GEOJSON = {
  type: 'FeatureCollection',
  features: [
    {
      // 臺灣本島精簡海岸線輪廓
      type: 'Feature',
      properties: { name: '臺灣本島' },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [121.54, 25.30], [121.92, 25.13], [122.01, 25.01], [121.88, 24.58],
          [121.63, 24.00], [121.49, 23.45], [121.15, 22.76], [120.89, 22.25],
          [120.85, 21.90], [120.72, 21.93], [120.45, 22.44], [120.17, 22.63],
          [120.08, 23.08], [120.14, 23.62], [120.41, 24.16], [120.68, 24.62],
          [120.98, 24.92], [121.39, 25.17], [121.54, 25.30]
        ]]
      }
    },
    {
      // 金門與烈嶼輪廓
      type: 'Feature',
      properties: { name: '金門群島' },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [118.21, 24.42], [118.33, 24.40], [118.47, 24.44], [118.46, 24.52],
          [118.31, 24.49], [118.22, 24.46], [118.21, 24.42]
        ]]
      }
    },
    {
      // 澎湖群島輪廓
      type: 'Feature',
      properties: { name: '澎湖群島' },
      geometry: {
        type: 'Polygon',
        coordinates: [[
          [119.48, 23.54], [119.68, 23.53], [119.69, 23.70], [119.50, 23.69], [119.48, 23.54]
        ]]
      }
    }
  ]
};

export class TaiwanBridgeMiniMap {
  constructor(containerId, bridgesData, onSelectBridge) {
    this.containerId = containerId;
    this.bridgesData = bridgesData;
    this.onSelectBridge = onSelectBridge;
    this.markers = new Map();
    this.map = null;
    this._initMap();
  }

  _buildFallbackStyle() {
    return {
      version: 8,
      sources: {
        tw_land: {
          type: 'geojson',
          data: TAIWAN_FALLBACK_GEOJSON
        }
      },
      layers: [
        {
          id: 'background',
          type: 'background',
          paint: { 'background-color': '#071324' }
        },
        {
          id: 'tw-fill',
          type: 'fill',
          source: 'tw_land',
          paint: { 'fill-color': '#132e4a', 'fill-opacity': 0.92 }
        },
        {
          id: 'tw-outline',
          type: 'line',
          source: 'tw_land',
          paint: { 'line-color': '#38bdf8', 'line-width': 1.6, 'line-opacity': 0.75 }
        }
      ]
    };
  }

  _initMap() {
    const maplibregl = window.maplibregl;
    const el = document.getElementById(this.containerId);
    if (!maplibregl || !el) return;

    const onlineStyle = 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';
    const initialStyle = navigator.onLine ? onlineStyle : this._buildFallbackStyle();

    this.map = new maplibregl.Map({
      container: this.containerId,
      style: initialStyle,
      center: [120.35, 23.85],
      zoom: 6.1,
      pitch: 36,
      bearing: 0,
      attributionControl: false
    });

    // 若離線或圖磚載入失敗，自動無縫切換至內建向量臺灣底圖
    this.map.on('error', () => {
      if (!this._usedFallback) {
        this._usedFallback = true;
        this.map.setStyle(this._buildFallbackStyle());
      }
    });

    this.map.on('load', () => {
      this._createMarkers();
    });

    // 即使底圖仍在載入也先行掛上互動標記
    this._createMarkers();
  }

  _createMarkers() {
    const maplibregl = window.maplibregl;
    if (!maplibregl || !this.map || this.markers.size > 0) return;

    this.bridgesData.forEach((b, index) => {
      const markerEl = document.createElement('button');
      markerEl.type = 'button';
      markerEl.className = 'map-bridge-pin';
      markerEl.title = `${b.order} ${b.name}（${b.location}）`;
      markerEl.innerHTML = `<span class="pin-num">${b.order}</span><span class="pin-label">${b.name}</span>`;

      markerEl.addEventListener('click', (ev) => {
        ev.stopPropagation();
        if (this.onSelectBridge) this.onSelectBridge(index);
      });

      const marker = new maplibregl.Marker({ element: markerEl, anchor: 'center' })
        .setLngLat(b.coords)
        .addTo(this.map);

      this.markers.set(b.id, markerEl);
    });
  }

  focusBridge(bridgeData) {
    if (!bridgeData) return;
    this.markers.forEach((el, id) => {
      el.classList.toggle('active', id === bridgeData.id);
    });

    if (this.map) {
      this.map.flyTo({
        center: bridgeData.coords,
        zoom: Math.min(bridgeData.mapZoom || 13, 12.2),
        bearing: bridgeData.mapBearing || 0,
        pitch: 42,
        duration: 1600,
        essential: true
      });
    }
  }

  showAllTaiwan() {
    if (!this.map) return;
    this.map.flyTo({
      center: [120.2, 23.9],
      zoom: 5.9,
      bearing: 0,
      pitch: 20,
      duration: 1200
    });
  }

  resize() {
    if (this.map) this.map.resize();
  }
}
