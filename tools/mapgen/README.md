# tools/mapgen：地图数据采集工具

这些脚本只在构建时使用，不打包进游戏。产出放在 `data/sources/`（原始数据）和 `docs/ref/`（参考图）。

| 脚本 | 作用 | 产出 |
|---|---|---|
| `dwg_parse.mjs` | 用 libredwg（WASM 版）把 `.dwg` 转成 JSON。需要先 `npm i @mlightcad/libredwg-web@0.8.3`；这个库是 GPL 授权，只在构建工具里用 | `db.json` |
| `amap_poi.py` | 用高德 Web端（JS API）key，按 JS SDK 的调用方式请求 REST 接口，抓取校区多边形内的 POI，坐标从 GCJ-02 转成 WGS84 | `data/sources/amap_pois_campus.json` |
| `amap_sat.py` | 拼接高德卫星瓦片（style=6），再平移到 WGS84。最高只到 z18，z19 没有影像 | `docs/ref/07-*.jpg` |
| `pano720.py` | 下载 720 云全景：室外取立方体六个面并拼成环视条，室内只取预览图 | `docs/ref/720/` |

OSM 数据直接调官方 API（Overpass 在这台机器上连不上）：

```
curl "https://api.openstreetmap.org/api/0.6/map.json?bbox=119.935,31.668,119.968,31.692" -o data/sources/osm_area_YYYYMMDD.json
```

## 网络：Clash TUN 下访问国内站

这台机器开着 Clash 全局代理加 TUN（fake-IP，地址段 198.18.x）。amap.com 和 720yun.com 的 TLS 握手会被截断。解决办法沿用 `D:\zhihuiqix` 项目：本机起一个直连代理，用 223.5.5.5 解析域名，TCP 连接绑定到物理网卡，不改 Clash 配置。

```
python D:\zhihuiqix\experiments\service_integration\direct_proxy.py --serve 18941
```

然后设置 `DIRECT_PROXY=http://127.0.0.1:18941`。端口用 18941，是为了不和 zhihuiqix 自己的 18931 冲突。

## 高德 key

通过环境变量 `AMAP_KEY` 和 `AMAP_JSCODE` 传入（Web端 key 及其安全密钥）。不要把 key 写进仓库里的任何文件。

## 授权

- 720 全景和高德卫星图、高德 POI 只作内部参考，用于美术参考、描轮廓、摆设施，不随游戏发布
- 进入游戏的几何以 CAD 和 OSM 为准，并标注「© OpenStreetMap 贡献者（ODbL）」
