# S3DVG (Scalable 3D Vector Graphics)

**S3DVG** is a lightweight, zero-dependency JavaScript library that brings declarative 3D markup to the web. Write human-readable XML/HTML tags with `x`, `y`, and `z` coordinates, and S3DVG projects them into crisp, scalable, interactive 2D `<svg>` graphics in real time.

---

## ✨ Why S3DVG?

Standard SVG is strictly two-dimensional, while full 3D engines (like Three.js) require heavy WebGL setups and imperative JavaScript. **S3DVG bridges the gap**:
* **Declarative Markup:** Build 3D shapes using familiar SVG-style tags (`<polygon>`, `<line>`, `<circle>`, `<path>`, `<text>`).
* **Resolution-Independent:** Outputs real DOM `<svg>` elements that stay razor-sharp at any zoom level.
* **Zero Dependencies:** Pure vanilla JavaScript—no build tools, bundlers, or WebGL required.
* **External Scene Loading:** Load standalone `.s3dvg` or `.txt` model files asynchronously via `fetch()`.

---

## 🚀 Quick Start

### 1. Include the Library
Load S3DVG directly from GitHub via jsDelivr:

```html
<script src="https://jsdelivr.net"></script>
```

### 2. Write 3D Markup in HTML
Add an `<s3dvg>` container anywhere in your HTML body:

```html
<s3dvg width="600" height="400" focal-length="400" interactive="true">
  <!-- 3D Pyramid -->
  <polygon points="-60,50,-60  60,50,-60  0,-70,0" fill="rgba(59,130,246,0.8)" stroke="#60a5fa" />
  <polygon points="60,50,-60   60,50,60   0,-70,0" fill="rgba(37,99,235,0.8)" stroke="#60a5fa" />
  <polygon points="60,50,60   -60,50,60   0,-70,0" fill="rgba(29,78,216,0.8)" stroke="#60a5fa" />
  <polygon points="-60,50,60  -60,50,-60  0,-70,0" fill="rgba(30,64,175,0.8)" stroke="#60a5fa" />

  <!-- 3D Label -->
  <text x="0" y="-85" z="0" fill="#f8fafc" text-anchor="middle">Apex</text>
</s3dvg>
```

### 3. Load External Scene Files via `fetch()`
Store your 3D models in external `.s3dvg` or `.txt` files and load them dynamically:

```html
<s3dvg id="viewer" width="600" height="400" src="https://githubusercontent.com"></s3dvg>
```

---

## 🧩 Supported Elements & Attributes

| Tag | 3D Attributes | Description |
| :--- | :--- | :--- |
| `<s3dvg>` | `width`, `height`, `focal-length`, `src` | Root viewport container that initializes the 3D scene. |
| `<polygon>` | `points="x,y,z x,y,z ..."` | Closed 3D face sorted automatically by depth. |
| `<polyline>` | `points="x,y,z x,y,z ..."` | Connected 3D line segments. |
| `<line>` | `x1`, `y1`, `z1`, `x2`, `y2`, `z2` | Single line connecting two 3D coordinates. |
| `<rect>` | `x`, `y`, `z`, `width`, `height`, `plane` | 3D rectangular plane (`xy`, `xz`, or `yz`). |
| `<circle>` | `cx`, `cy`, `z`, `r` | Perspective-scaled 3D point or sphere. |
| `<path>` | `d="M x,y,z C ..."` | True 3D Bézier curves and paths. |
| `<text>` | `x`, `y`, `z` | Depth-scaled 3D text labels anchored in space. |

---

## 🗺️ Roadmap

- [ ] Core 3D rotation & perspective projection math
- [ ] Painter's algorithm depth sorting
- [ ] Support for core SVG primitives (`polygon`, `line`, `rect`, `circle`, `path`, `text`)
- [ ] Custom `<s3dvg>` Web Component wrapper (`s3dvg.js`)
- [ ] Built-in `src` attribute support using `fetch()` for external `.txt` / `.s3dvg` files
- [ ] Backface culling & directional flat shading (3D lighting)
- [ ] Touch controls & zoom support

---

## 📄 License

This project is open source and available under the [MIT License](LICENSE).
