# 行程地图（Trip Maps）

纯静态、零构建的自驾行程地图仓库，数据与视图解耦，直接部署于 GitHub Pages。

## 目录结构

```
.
├── index.html              # 行程目录页（读取 trips/manifest.json）
├── trip.html               # 通用行程地图页（访问方式：trip.html?id=<trip_id>）
├── assets/
│   ├── leaflet.css         # Leaflet 1.9.4 样式
│   ├── leaflet.js          # Leaflet 1.9.4 脚本
│   ├── trip.css            # 行程页公共样式（支持日/夜主题）
│   └── trip.js             # 通用地图与表格联动渲染器
└── trips/
    ├── manifest.json       # 目录索引（决定首页展示顺序与卡片摘要）
    ├── 2027-01-guilin.json # 柳州—阳朔—桂林 5日行程数据
    └── 2026-06-yili.json   # 伊犁环线 10日行程数据
```

## 新增一条行程（2 步）

1. 在 `trips/` 下新建 `<YYYY-MM-slug>.json`（如 `2027-05-chuanxi.json`）。
2. 在 `trips/manifest.json` 顶部追加一条索引记录，推送到 `main` 分支即可上线，无需修改任何 HTML/CSS/JS。

## 数据 Schema 说明

### 1. `trips/manifest.json`

数组元素结构：

```json
{
  "id": "2027-01-guilin",
  "title": "柳州 — 阳朔 — 桂林",
  "date": "2027.01.01 – 01.05",
  "accent": "#16a085",
  "desc": "路线摘要",
  "tags": ["5天4晚", "约 340 km"]
}
```

### 2. `trips/<id>.json`

坐标统一采用高德 GCJ-02 坐标系（与高德底图和 App 导航完全对齐）。

```json
{
  "id": "2027-01-guilin",
  "title": "行程标题",
  "meta": "副标题说明",
  "src": "gx_trip",
  "amapTripUri": "可选：高德个人行程地图 scheme",
  "center": [24.75, 110.0],
  "zoom": 8,
  "nodes": {
    "key": {
      "short": "表格与地图标签短名",
      "name": "高德导航用完整名称",
      "lon": 110.295828,
      "lat": 25.273797,
      "role": "可选：start | hub | end",
      "dir": "可选：top | bottom | left | right（防止相邻标签重叠）",
      "off": [0, -8],
      "mapless": false
    }
  },
  "days": [
    {
      "type": "transit | drive | stay",
      "day": "D1",
      "date": "1/1 五",
      "mode": "可选：自驾 | 打车",
      "color": "#16a085",
      "seq": ["a", "b"],
      "legs": ["d1a"],
      "extraNodes": ["可选：当天额外点亮的景点 key"],
      "dashed": { "key": "ring", "tooltip": "可选：虚线支线/环湖说明" },
      "area": { "nodes": ["x", "y"], "radius": 10000, "tooltip": "可选：stay 类型景区范围圈" },
      "labels": ["151km / 1.9h"],
      "dist": "160km / 2.2h",
      "stayKey": "住宿点 node key（或用 stay 纯文本）",
      "suffix": "可选：终点后缀如 还车",
      "tip": "一行要点",
      "story": "简短补充说明"
    }
  ],
  "paths": {
    "d1a": [[24.20418, 109.3988], [24.3358, 109.41514]]
  }
}
```

## 约束与约定

- 轨迹坐标 `paths[leg]` 中每个点为 Leaflet 顺序 `[lat, lon]`（GCJ-02）；`nodes[k]` 中为 `lon`、`lat` 分列。
- 道路轨迹可由 OSRM（WGS-84）获取后经 GCJ-02 纠偏，并将起终点吸附至高德核实坐标。
- 移动端点击任意路段或住宿点时，优先通过 `iosamap://` / `amapuri://` 直唤高德 App，1.2s 内未切出则自动回落至高德网页导航。
