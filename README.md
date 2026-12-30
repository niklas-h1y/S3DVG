# S3DVG (Scalable 3D Vector Graphics)

S3DVG is a dependency-free JavaScript 3D renderer that turns declarative HTML-like markup into interactive, resolution-independent SVG.

## Live demo

Open `index.html` through any static web server (for example, `npx serve .`). No build step or runtime dependencies are required.

## Quick start

```html
<script type="module" src="./src/s3dvg.js"></script>

<s3dvg width="800" height="600" controls="orbit">
  <camera x="0" y="0" z="420" fov="45" projection="perspective"></camera>
  <light type="ambient" intensity="0.3"></light>
  <light type="directional" x="-100" y="-150" z="120" intensity="0.9"></light>
  <cube x="0" y="0" z="0" width="120" height="120" depth="120" fill="#3b82f6"></cube>
  <polygon points="-80,80,0 80,80,0 0,-80,0" fill="#f97316"></polygon>
</s3dvg>
```

## Current functionality

- Custom `<s3dvg>` Web Component; renders into a shadow-DOM SVG.
- Perspective and orthographic camera projection.
- 3D polygon and cube primitives.
- Ambient and directional diffuse lighting.
- Face-normal backface culling and painter-style depth sorting.
- Pointer orbit controls and wheel zoom.
- Zero dependencies; native browser ES modules.

## Roadmap

- [ ] Sphere, cylinder, torus and line primitives
- [ ] Nested group transforms and scene graph
- [ ] SVG path extrusion and bevel modifiers
- [ ] Materials, specular highlights and shadows
- [ ] Animation timeline
- [ ] SVG and OBJ export
- [ ] Automated browser tests and API documentation

## Development

Serve the repository root over HTTP and open `index.html`. The library is in `src/s3dvg.js`.

## License

MIT
