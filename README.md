# S3DVG (Scalable 3D Vector Graphics)

**S3DVG** is a zero-dependency JavaScript 3D vector engine that brings the core modeling, shading, rigging, animation, and export workflows of 3D creation suites (like Blender) into declarative, human-readable XML/HTML markup.

Write familiar SVG-style tags enhanced with 3D geometry, modifiers, lights, and materials—and S3DVG renders them into resolution-independent, interactive 2D `<svg>` elements in real time.

---

## ✨ Key Capabilities

* **Declarative 3D Modeling:** Build scenes using 3D SVG primitives (`<polygon>`, `<path>`, `<line>`, `<circle>`, `<text>`) plus procedural 3D meshes (`<cube>`, `<sphere>`, `<cylinder>`, `<torus>`).
* **Non-Destructive Modifiers:** Extrude 2D paths into 3D solids, add multi-segment **bevels**, subdivide surfaces, mirror symmetry, and array-clone objects directly in markup.
* **Lights, Materials & Shading:** Real-time flat shading, gradient shading, ambient/directional/point lights, specular highlights, and cast ground shadows.
* **Camera & Viewport Controls:** Configurable perspective or orthographic `<camera>` rigs with orbit, pan, zoom, and focal-length controls.
* **Real-Time 3D Animation:** Smooth 60fps `requestAnimationFrame` timeline powered by declarative `<animate>` tags, parent-child `<g>` hierarchies, and `<bone>` rigs.
* **Vector & 3D Mesh Exporting:** Download any camera angle as a clean, editable 2D `.svg` file (for Figma/Illustrator) or export the 3D geometry as a `.obj` mesh (for Blender or 3D printing).
* **External Asset Loading (`fetch()`):** Load standalone `.s3dvg`, `.svg`, or `.obj` files asynchronously from GitHub or any URL.

---

## 🚀 Quick Start

### 1. Include the Library
Load S3DVG directly from GitHub via jsDelivr:

```html
<script src="https://jsdelivr.net"></script>
```

### 2. Create a Lit, Animated, Beveled 3D Scene
```html
<s3dvg id="hero-scene" width="700" height="500" controls="orbit">
  
  <!-- Camera & Lighting -->
  <camera x="0" y="-80" z="350" fov="45" projection="perspective" />
  <light type="ambient" intensity="0.3" />
  <light type="directional" x="-100" y="-150" z="120" intensity="0.9" color="#ffffff" />

  <!-- Material Definition -->
  <defs>
    <material id="brushed-blue" fill="#3b82f6" specular="#93c5fd" roughness="0.35" />
  </defs>

  <!-- Beveled 3D Extrusion with Continuous Rotation -->
  <g id="emblem">
    <animate attributeName="rotate-y" from="0" to="360" dur="8s" repeatCount="indefinite" />
    <extrude points="-60,-60 60,-60 60,60 -60,60" depth="30" bevel="8" bevel-segments="3" material="url(#brushed-blue)" />
    <text x="0" y="6" z="-1" fill="#ffffff" font-size="22" text-anchor="middle">S3DVG</text>
  </g>

</s3dvg>
```

### 3. Load External Scene Files via `fetch()`
Store reusable models in separate `.s3dvg` or `.txt` files on GitHub and import them dynamically:

```html
<s3dvg width="700" height="500" src="https://githubusercontent.com"></s3dvg>
```

### 4. Export to 2D `.svg` or 3D `.obj`
Because S3DVG maintains both 3D coordinates in memory and real `<svg>` nodes in the DOM, exporting takes a single method call:

```javascript
const scene = document.getElementById('hero-scene');

// Download current camera view as an editable 2D vector file
scene.exportSVG('my-render.svg');

// Download the 3D geometry as a Wavefront .obj mesh for Blender
scene.exportOBJ('my-model.obj');
```

---

## 🧱 Blender-Inspired Architecture

### 1. Primitives & Procedural Meshes

| Tag | 3D Attributes | Description |
| :--- | :--- | :--- |
| `<polygon>` / `<path>` | `points="x,y,z ..."`, `d="M x,y,z C ..."` | Freeform 3D faces and true 3D cubic/quadratic Bézier curves. |
| `<cube>` / `<sphere>` / `<cylinder>` | `x`, `y`, `z`, `radius`, `segments` | Built-in parametric 3D mesh generators. |
| `<text>` | `x`, `y`, `z`, `depth`, `bevel` | Depth-scaled 2D labels or extruded 3D typography. |

### 2. Non-Destructive Modifiers
Wrap any shape or apply attributes to modify geometry procedurally:
* **Extrude & Bevel (`<extrude depth="40" bevel="6" bevel-segments="2">`):** Converts flat 2D `<path>` or `<polygon>` outlines into solid 3D meshes with crisp or rounded chamfered edges.
* **Subdivision (`subdivide="2"`):** Smooths low-poly meshes using Catmull-Clark style face splitting.
* **Mirror (`<mirror axis="x">`):** Duplicates and reflects geometry across X, Y, or Z axes in real time.
* **Array (`<array count="8" offset-x="30" rotate-y="45">`):** Repeats objects linearly or radially around a pivot point.

### 3. Materials, Lighting & Rendering
* **Shading Modes:** Switch between `wireframe`, `flat` (faceted polygon normals), and `smooth` (SVG `<linearGradient>` interpolation across faces).
* **Lights (`<light>`):** Supports `ambient`, `directional` (sun), and `point` lights with distance falloff.
* **Backface Culling & Z-Sorting:** Automatically culls hidden interior faces and sorts visible polygons using centroid/BSP depth sorting.

### 4. Hierarchy, Rigging & Animation
* **Transform Groups (`<g translate="..." rotate="..." scale="...">`):** Parent-child object hierarchies for mechanical parts and characters.
* **Animation Loop (`<animate>`):** Driven by `requestAnimationFrame` to interpolate 3D transforms, camera fly-throughs, and vertex morphs smoothly at 60fps.

---

## 🗺️ Development Roadmap

### Phase 1: Core Engine & Primitives
- [ ] 3D rotation matrices & perspective/orthographic projection
- [ ] Painter's algorithm depth sorting & backface culling
- [ ] Core 3D SVG primitives (`polygon`, `polyline`, `line`, `rect`, `circle`, `path`, `text`)
- [ ] `<s3dvg>` Web Component & `fetch()` external file loader

### Phase 2: Modeling & Modifiers
- [ ] 2D-to-3D `<extrude>` generator with polygon offsetting
- [ ] Multi-segment `<bevel>` edge chamfering
- [ ] Procedural `<mirror>` and `<array>` modifiers
- [ ] Built-in parametric primitives (`<cube>`, `<sphere>`, `<cylinder>`, `<torus>`)

### Phase 3: Lighting, Materials & Shading
- [ ] Surface normal calculation & directional/point lighting
- [ ] Specular highlights & roughness properties via `<material>`
- [ ] Smooth shading approximation using dynamic `<linearGradient>` fills
- [ ] Projected ground-plane shadows

### Phase 4: Animation, Rigging & Exporting
- [ ] Nested `<g>` parent-child transform hierarchies
- [ ] `requestAnimationFrame` engine for `<animate>` keyframes & camera paths
- [ ] `.exportSVG()` snapshot downloader (clean 2D vector output)
- [ ] `.exportOBJ()` 3D mesh exporter & 2D `.svg` path importer

---

## 📄 License

This project is open source under the [MIT License](LICENSE).
