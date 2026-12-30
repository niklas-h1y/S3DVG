/**
 * S3DVG — Scalable 3D Vector Graphics
 * A dependency-free, declarative 3D-to-SVG renderer.
 * v0.3.0 — nested groups and grab-to-rotate interaction.
 */
const NS = "http://www.w3.org/2000/svg";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rad = d => d * Math.PI / 180;
const colorShadeCache = new Map();
function makeRotator(rx,ry,rz){
  const cx=Math.cos(rx),sx=Math.sin(rx),cy=Math.cos(ry),sy=Math.sin(ry),cz=Math.cos(rz),sz=Math.sin(rz);
  return p=>{
    const y=p.y*cx-p.z*sx,z=p.y*sx+p.z*cx;
    const x=p.x*cy+z*sy,nz=-p.x*sy+z*cy;
    return {x:x*cz-y*sz,y:x*sz+y*cz,z:nz};
  };
}

function rotate(p, rx, ry, rz) {
  let {x, y, z} = p;
  let c = Math.cos(rx), s = Math.sin(rx);
  [y, z] = [y*c-z*s, y*s+z*c];
  c = Math.cos(ry); s = Math.sin(ry);
  [x, z] = [x*c+z*s, -x*s+z*c];
  c = Math.cos(rz); s = Math.sin(rz);
  [x, y] = [x*c-y*s, x*s+y*c];
  return {x, y, z};
}
function sub(a,b) { return {x:a.x-b.x,y:a.y-b.y,z:a.z-b.z}; }
function cross(a,b) { return {x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x}; }
function normalize(v) { const n=Math.hypot(v.x,v.y,v.z)||1; return {x:v.x/n,y:v.y/n,z:v.z/n}; }
function el(name, attrs={}) {
  const node=document.createElementNS(NS,name);
  for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,String(v));
  return node;
}
function cloneSVGNode(source) {
  if(source.nodeType===3)return document.createTextNode(source.nodeValue||"");
  if(source.nodeType!==1)return null;
  const tagMap={lineargradient:"linearGradient",radialgradient:"radialGradient",clippath:"clipPath",textpath:"textPath",foreignobject:"foreignObject",feblend:"feBlend",fecolormatrix:"feColorMatrix",fecomponenttransfer:"feComponentTransfer",fecomposite:"feComposite",feconvolvematrix:"feConvolveMatrix",fediffuselighting:"feDiffuseLighting",fedistantlight:"feDistantLight",fedropshadow:"feDropShadow",feflood:"feFlood",fefunca:"feFuncA",fefuncb:"feFuncB",fefuncg:"feFuncG",fefuncr:"feFuncR",fegaussianblur:"feGaussianBlur",feimage:"feImage",femerge:"feMerge",femergenode:"feMergeNode",femorphology:"feMorphology",feoffset:"feOffset",fespecularlighting:"feSpecularLighting",fespotlight:"feSpotLight",fetile:"feTile",feturbulence:"feTurbulence"};
  const attrMap={gradientunits:"gradientUnits",gradienttransform:"gradientTransform",spreadmethod:"spreadMethod",patternunits:"patternUnits",patterncontentunits:"patternContentUnits",preserveaspectratio:"preserveAspectRatio",filterunits:"filterUnits",primitiveunits:"primitiveUnits",stddeviation:"stdDeviation",specularconstant:"specularConstant",specularexponent:"specularExponent",limitingconeangle:"limitingConeAngle",markerwidth:"markerWidth",markerheight:"markerHeight",markerunits:"markerUnits",refx:"refX",refy:"refY",viewbox:"viewBox"};
  const name=source.localName||source.tagName.toLowerCase();
  const target=el(tagMap[name.toLowerCase()]||name);
  for(const attr of [...source.attributes]){
    const attrName=attrMap[attr.name.toLowerCase()]||attr.name;
    target.setAttribute(attrName,attr.value);
  }
  for(const child of source.childNodes){const clone=cloneSVGNode(child);if(clone)target.append(clone);}
  return target;
}
function num(node, name, fallback=0) {
  const raw=node.getAttribute(name);
  if(raw===null || raw.trim()==="") return fallback;
  const v=Number(raw);
  return Number.isFinite(v) ? v : fallback;
}
function parsePathData(d) {
  const tokens=d.match(/[a-zA-Z]|[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi)||[];
  const points=[];let i=0,cmd="",x=0,y=0,start=null;
  while(i<tokens.length){
    if(/[a-z]/i.test(tokens[i]))cmd=tokens[i++];
    if(!cmd)break;
    const relative=cmd===cmd.toLowerCase(),upper=cmd.toUpperCase();
    if(upper==="Z"){if(start){x=start[0];y=start[1];}break;}
    if(upper==="M"||upper==="L"){
      if(i+1>=tokens.length)break;
      let nx=Number(tokens[i++]),ny=Number(tokens[i++]);
      if(relative){nx+=x;ny+=y;} x=nx;y=ny;
      points.push([x,y]);if(upper==="M"){start=[x,y];cmd=relative?"l":"L";}
    } else if(upper==="H"){
      let nx=Number(tokens[i++]);x=relative?x+nx:nx;points.push([x,y]);
    } else if(upper==="V"){
      let ny=Number(tokens[i++]);y=relative?y+ny:ny;points.push([x,y]);
    } else { return []; }
  }
  if(points.length>2 && start && Math.hypot(points[0][0]-points[points.length-1][0],points[0][1]-points[points.length-1][1])<1e-8)points.pop();
  return points.length>=3?points:[];
}
function interpolateColor(from,to,t) {
  const parse=value=>{
    const hex=(value||"").trim().replace("#","");
    if(/^[0-9a-f]{3}$/i.test(hex))return hex.split("").map(c=>parseInt(c+c,16));
    if(/^[0-9a-f]{6}$/i.test(hex))return [parseInt(hex.slice(0,2),16),parseInt(hex.slice(2,4),16),parseInt(hex.slice(4,6),16)];
    const rgb=(value||"").match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    return rgb?[Number(rgb[1]),Number(rgb[2]),Number(rgb[3])]:null;
  };
  const a=parse(from),b=parse(to);
  if(!a||!b)return t<1?from:to;
  return "rgb("+a.map((v,i)=>Math.round(v+(b[i]-v)*t)).join(",")+")";
}
function easeProgress(t,name) {
  switch(name){
    case "ease-in": return t*t;
    case "ease-out": return 1-(1-t)*(1-t);
    case "ease-in-out": return t<.5?2*t*t:1-Math.pow(-2*t+2,2)/2;
    case "ease": return t*t*(3-2*t);
    case "ease-in-cubic": return t*t*t;
    case "ease-out-cubic": return 1-Math.pow(1-t,3);
    case "ease-in-out-cubic": return t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
    case "ease-in-sine": return 1-Math.cos(t*Math.PI/2);
    case "ease-out-sine": return Math.sin(t*Math.PI/2);
    case "ease-in-out-sine": return -(Math.cos(Math.PI*t)-1)/2;
    default: return t;
  }
}
function parseTriples(value) {
  const values=(value.match(/[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi)||[]).map(Number);
  const triples=[];
  for(let i=0;i+2<values.length;i+=3)triples.push(values.slice(i,i+3));
  return triples;
}
function colorWithLight(color, intensity) {
  const value=color||"#8b5cf6",cacheKey=value+"|"+intensity;
  if(colorShadeCache.has(cacheKey))return colorShadeCache.get(cacheKey);
  const hex=value.replace("#","");
  let channels;
  if(/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(hex)){
    const full=hex.length===3?hex.split("").map(x=>x+x).join(""):hex;
    const n=parseInt(full,16);
    channels=[(n>>16)&255,(n>>8)&255,n&255];
  } else {
    const rgb=value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if(!rgb)return value;
    channels=[Number(rgb[1]),Number(rgb[2]),Number(rgb[3])];
  }
  const f=v=>Math.round(clamp(v*intensity,0,255));
  const result=`rgb(${f(channels[0])},${f(channels[1])},${f(channels[2])})`;
  if(colorShadeCache.size>2048)colorShadeCache.clear();
  colorShadeCache.set(cacheKey,result);
  return result;
}

class S3DVG extends HTMLElement {
  static get observedAttributes() { return ["width","height","background"]; }
  constructor() {
    super();
    this.attachShadow({mode:"open"});
    this.camera={x:0,y:0,z:420,fov:45,projection:"perspective",tx:0,ty:0,tz:0,orbit:false};
    this.rotation={x:rad(-18),y:rad(28),z:0};
    this.drag=null;
    this._dragOwners=[];
    this.svg=null;
    this._frame=0;
    this._observer=null;
    this._renderFrame=0;
    this._imagePreloads=new Map();
    this._geometryCache=new WeakMap();
    this._primitiveCache=new Map();
    this._nodePools={polygon:[],polyline:[],text:[]};
  }
  connectedCallback() {
    // Observe only light-DOM source markup; SVG output lives in the shadow root.
    this._observer=new MutationObserver(records=>{
      if(!records.length)return;
      const cameraChanged=records.some(record=>
        record.target.nodeName?.toLowerCase()==="s3d-camera" ||
        [...record.addedNodes,...record.removedNodes].some(node=>
          node.nodeName?.toLowerCase()==="s3d-camera"
        )
      );
      if(cameraChanged)this._cameraFromMarkup();
      // Animation already renders once per animation frame. Ignore the
      // attribute records produced by that same animation tick to avoid
      // scheduling a second full-scene render.
      const needsRender=records.some(record=>{
        if(record.type!=="attributes"||!record.attributeName)return true;
        const animations=[...(record.target.children||[])].filter(node=>node.tagName?.toLowerCase()==="animate");
        return !animations.some(animation=>{
          const attribute=animation.getAttribute("attribute")||"";
          return attribute===record.attributeName ||
            (attribute==="rotation"&&["rotate-x","rotate-y","rotate-z"].includes(record.attributeName)) ||
            (attribute==="position"&&["x","y","z"].includes(record.attributeName));
        });
      });
      if(needsRender)this._scheduleRender();
    });
    this._observer.observe(this,{subtree:true,childList:true,attributes:true,characterData:true});
    // Wait until the browser has completed the current parse/upgrade cycle.
    this._scheduleInitialization();
  }
  disconnectedCallback() {
    this._observer?.disconnect();
    this._observer=null;
    if(this._initFrame)cancelAnimationFrame(this._initFrame);
    if(this._renderFrame)cancelAnimationFrame(this._renderFrame);
    if(this._animationFrame)cancelAnimationFrame(this._animationFrame);
    this._initFrame=this._renderFrame=this._animationFrame=0;
  }
  _scheduleRender() {
    if(this._renderFrame)return;
    this._renderFrame=requestAnimationFrame(()=>{
      this._renderFrame=0;
      if(this.isConnected&&this.svg)this.render();
    });
  }
  attributeChangedCallback() {
    if(this.isConnected) this._scheduleInitialization();
  }
  _scheduleInitialization() {
    if(this._initFrame) cancelAnimationFrame(this._initFrame);
    this._initFrame=requestAnimationFrame(() => {
      this._initFrame=0;
      if(!this.isConnected)return;
      this._cameraFromMarkup();
      this._build();
      this._bindDragging();
      this.render();
      this._startAnimations();
    });
  }
  _build() {
    const width=Math.max(1,num(this,"width",700));
    const height=Math.max(1,num(this,"height",500));
    this.shadowRoot.innerHTML=`
      <style>
        :host{display:block;width:100%;max-width:100%;aspect-ratio:${width}/${height};font:14px system-ui,sans-serif}
        svg{display:block;width:100%;height:100%;touch-action:none;background:var(--s3dvg-bg,transparent);border-radius:8px}
        svg:focus{outline:2px solid #60a5fa;outline-offset:3px}
      </style>`;
    this.svg=el("svg",{width,height,viewBox:`0 0 ${width} ${height}`,role:"img",tabindex:"0","aria-label":"Interactive 3D scene"});
    this.svg.style.background=this.getAttribute("background")||"transparent";
    const sourceDefs=this.querySelector("defs");
    if(sourceDefs){
      const defs=el("defs");
      for(const child of sourceDefs.childNodes){const clone=cloneSVGNode(child);if(clone)defs.append(clone);}
      this.svg.append(defs);
    }
    this.shadowRoot.append(this.svg);

  }
  _bindDragging() {
    this._pointers=new Map();
    this._activeOwner=null;
    this._gesture=null;
    const ownerFromEvent=e=>{
      const face=e.target.closest?.("[data-drag-index]");
      if(!face)return null;
      return this._dragOwners[Number(face.getAttribute("data-drag-index"))]||null;
    };
    const permitted=(owner,kind)=>owner?.getAttribute("enabled")==="true" &&
      owner.getAttribute(`allow-${kind}`)!=="false";
    const viewScale=()=>{
      const rect=this.svg.getBoundingClientRect(),vb=this.svg.viewBox.baseVal;
      return {x:vb.width/rect.width,y:vb.height/rect.height};
    };
    const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    const midpoint=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
    const beginGesture=()=>{
      const points=[...this._pointers.values()];
      if(points.length<2)return;
      const scale=viewScale(),mid=midpoint(points[0],points[1]);
      this.drag=null;
      this._gesture={
        distance:Math.max(1,distance(points[0],points[1])),
        midpoint:mid,
        scale
      };
      this.svg.style.cursor="grab";
    };
    this.svg.addEventListener("pointerdown",e=>{
      const owner=ownerFromEvent(e);
      if(this._pointers.size===0){
        const camera=this.querySelector("s3d-camera");
        const orbit=camera?.getAttribute("orbit")==="true";
        if(!orbit&&(!owner || owner.getAttribute("enabled")!=="true"))return;
        this._activeOwner=orbit?null:owner;
      } else if(!this._activeOwner || e.target!==this.svg && !owner) {
        // The second finger may land on an empty part of the same model canvas.
        if(e.pointerType==="mouse")return;
      }
      if(this._pointers.size>=2)return;
      this._pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      try{this.svg.setPointerCapture(e.pointerId);}catch{}
      if(this._pointers.size===2){
        beginGesture();
      } else {
        const scale=viewScale();
        const cameraOrbit=!this._activeOwner&&this.camera.orbit;
        this.drag={owner:this._activeOwner,cameraOrbit,x:e.clientX,y:e.clientY,scaleX:scale.x,scaleY:scale.y,pointerId:e.pointerId};
        this.svg.style.cursor="grabbing";
      }
      e.preventDefault();
    });
    this.svg.addEventListener("pointermove",e=>{
      if(!this._pointers.has(e.pointerId))return;
      this._pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(this._pointers.size>=2 && this._gesture){
        const points=[...this._pointers.values()];
        const nextDistance=Math.max(1,distance(points[0],points[1]));
        const nextMid=midpoint(points[0],points[1]);
        const g=this._gesture,owner=this._activeOwner;
        if(permitted(owner,"zoom")||this.camera.orbit){
          this._zoomCamera(g.distance/nextDistance);
        }
        if(permitted(owner,"pan")){
          const dx=(nextMid.x-g.midpoint.x)*g.scale.x;
          const dy=(nextMid.y-g.midpoint.y)*g.scale.y;
          const focal=(this.svg.viewBox.baseVal.height/2)/Math.tan(rad(this.camera.fov)/2);
          const worldPerPixel=this.camera.projection==="orthographic"?1:this.camera.z/focal;
          this.camera.x-=dx*worldPerPixel;this.camera.tx-=dx*worldPerPixel;
          this.camera.y-=dy*worldPerPixel;this.camera.ty-=dy*worldPerPixel;
        }
        g.distance=nextDistance;
        g.midpoint=nextMid;
        this.render();
        e.preventDefault();
        return;
      }
      if(this.drag && e.pointerId===this.drag.pointerId){
        const d=this.drag,dx=(e.clientX-d.x)*d.scaleX,dy=(e.clientY-d.y)*d.scaleY;
        d.x=e.clientX;d.y=e.clientY;
        if(d.cameraOrbit){
          const c=this.camera,ox=c.x-c.tx,oy=c.y-c.ty,oz=c.z-c.tz;
          const radius=Math.max(1,Math.hypot(ox,oy,oz));
          const yaw=Math.atan2(ox,oz)-dx*.005;
          const pitch=clamp(Math.asin(clamp(oy/radius,-1,1))-dy*.005,-1.48,1.48);
          c.x=c.tx+radius*Math.sin(yaw)*Math.cos(pitch);
          c.y=c.ty+radius*Math.sin(pitch);
          c.z=c.tz+radius*Math.cos(yaw)*Math.cos(pitch);
          this.render();e.preventDefault();
        } else if(permitted(d.owner,"rotate")){
          d.owner.setAttribute("rotate-y",num(d.owner,"rotate-y")+dx*.55);
          d.owner.setAttribute("rotate-x",num(d.owner,"rotate-x")-dy*.55);
          this.render();e.preventDefault();
        }
      }
    });
    const end=e=>{
      if(!this._pointers.has(e.pointerId))return;
      this._pointers.delete(e.pointerId);
      this.drag=null;
      this._gesture=null;
      if(this._pointers.size===1){
        // Do not turn the remaining finger into a rotation after a pinch/pan.
        this._pointers.clear();
      }
      this._activeOwner=null;
      this.svg.style.cursor="";
    };
    this.svg.addEventListener("pointerup",end);
    this.svg.addEventListener("pointercancel",end);
    this.svg.addEventListener("lostpointercapture",end);
    this.svg.addEventListener("wheel",e=>{
      const owner=ownerFromEvent(e)||this._activeOwner;
      if(!permitted(owner,"zoom")&&!this.camera.orbit)return;
      this._zoomCamera(Math.exp(e.deltaY*.001));
      this.render();
      e.preventDefault();
    },{passive:false});
    this.svg.addEventListener("keydown",e=>{
      const owner=this.querySelector('pivotable[enabled="true"]');
      const step=5;
      if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown"].includes(e.key)){
        if(owner&&owner.getAttribute("allow-rotate")!=="false"){
          if(e.key==="ArrowLeft")owner.setAttribute("rotate-y",num(owner,"rotate-y")-step);
          else if(e.key==="ArrowRight")owner.setAttribute("rotate-y",num(owner,"rotate-y")+step);
          else if(e.key==="ArrowUp")owner.setAttribute("rotate-x",num(owner,"rotate-x")-step);
          else if(e.key==="ArrowDown")owner.setAttribute("rotate-x",num(owner,"rotate-x")+step);
          this.render();
        }
        e.preventDefault();
      } else if(["+","=","-","_"].includes(e.key)){
        if(!owner||owner.getAttribute("allow-zoom")!=="false"){
          const factor=(e.key==="+"||e.key==="=")?0.9:1.1;
          this._zoomCamera(factor);
          this.render();
        }
        e.preventDefault();
      }
    });
  }
  _startAnimations() {
    if(this._animationFrame)return;
    const animations=[...this.querySelectorAll("animate")].filter(a=>a.parentElement);
    if(!animations.length)return;
    const start=performance.now();
    const tick=now=>{
      if(!this.isConnected){this._animationFrame=0;return;}
      let active=false;
      for(const a of animations){
        const target=a.parentElement,attribute=a.getAttribute("attribute")||"";
        const durationRaw=a.getAttribute("duration")||"1s";
        const durationMs=Math.max(1,parseFloat(durationRaw)*(durationRaw.includes("ms")?1:1000));
        const repeat=a.getAttribute("repeat")==="indefinite";
        const elapsed=now-start,cycles=elapsed/durationMs;
        if(!repeat&&cycles>=1){this._applyAnimationValue(target,attribute,a.getAttribute("to")||"");continue;}
        active=true;
        let t=cycles%1;
        const direction=a.getAttribute("direction")||"normal";
        if(direction==="alternate"&&Math.floor(cycles)%2===1)t=1-t;
        else if(direction==="reverse")t=1-t;
        t=easeProgress(t,a.getAttribute("easing")||"linear");
        const from=a.getAttribute("from")||"0",to=a.getAttribute("to")||"1";
        if(attribute==="fill"||attribute==="stroke"){
          this._applyAnimationValue(target,attribute,interpolateColor(from,to,t));
        } else {
          const av=from.trim().split(/[ ,]+/).map(Number),bv=to.trim().split(/[ ,]+/).map(Number);
          if(av.length===bv.length&&av.every(Number.isFinite)&&bv.every(Number.isFinite)){
            this._applyAnimationValue(target,attribute,av.map((v,i)=>v+(bv[i]-v)*t).join(" "));
          }
        }
      }
      this.render();
      if(active)this._animationFrame=requestAnimationFrame(tick);else this._animationFrame=0;
    };
    this._animationFrame=requestAnimationFrame(tick);
  }
  _applyAnimationValue(target,attribute,value) {
    const values=value.trim().split(/[ ,]+/);
    if(attribute==="rotation"||attribute==="position"){
      const names=attribute==="rotation"?["rotate-x","rotate-y","rotate-z"]:["x","y","z"];
      names.forEach((name,i)=>{if(values[i]!==undefined)target.setAttribute(name,values[i]);});
    } else if(attribute==="fill"||attribute==="stroke"){
      target.setAttribute(attribute,value);
    } else if(attribute==="vertices"){
      target.setAttribute(attribute,value);
    } else if([
      "rotate-x","rotate-y","rotate-z","x","y","z","opacity",
      "radius","width","height","depth","segments","bottom-radius","top-radius",
      "major-radius","minor-radius","tube-segments","divisions","bevel","bevel-segments"
    ].includes(attribute)){
      // Primitive dimensions are read again by _scene() on every frame, so
      // changing these attributes regenerates the actual face geometry live.
      target.setAttribute(attribute,values[0]);
    }
  }
  _zoomCamera(factor) {
    const c=this.camera;
    const distance=Math.hypot(c.x-c.tx,c.y-c.ty,c.z-c.tz);
    const next=clamp(distance*factor,100,2400),scale=next/(distance||1);
    c.x=c.tx+(c.x-c.tx)*scale;
    c.y=c.ty+(c.y-c.ty)*scale;
    c.z=c.tz+(c.z-c.tz)*scale;
  }
  _cameraFromMarkup() {
    const c=this.querySelector("s3d-camera");
    if(!c){
      this.camera={x:0,y:0,z:420,fov:45,projection:"perspective",tx:0,ty:0,tz:0,orbit:false};
      return;
    }
    this.camera.x=num(c,"x",0); this.camera.y=num(c,"y",0);
    this.camera.z=num(c,"z",420); this.camera.fov=num(c,"fov",45);
    this.camera.projection=c.getAttribute("projection")||"perspective";
    const target=(c.getAttribute("look-at")||"0 0 0").trim().split(/[ ,]+/).map(Number);
    [this.camera.tx,this.camera.ty,this.camera.tz]=target.length===3&&target.every(Number.isFinite)?target:[0,0,0];
    this.camera.orbit=c.getAttribute("orbit")==="true";
  }
  _scene() {
    const objects=[];
    const cachedGeometry=(node,key,build)=>{const old=this._geometryCache.get(node);if(old?.key===key)return old.value;const value=build();this._geometryCache.set(node,{key,value});return value;};
    const cachedPrimitive=(key,build)=>{if(this._primitiveCache.has(key))return this._primitiveCache.get(key);const value=build();if(this._primitiveCache.size>128)this._primitiveCache.clear();this._primitiveCache.set(key,value);return value;};
    // Textures activate automatically when declared. Set image-textures="false"
    // to disable them for maximum performance in image-free or heavy scenes.
    // Associations are indexed once per frame, never searched per triangle.
    const imageNodes=this.getAttribute("image-textures")==="false"
      ?[]
      :[...this.querySelectorAll("s3d-image")];
    const imageTexturesEnabled=imageNodes.length>0;
    const imageNodeByTarget=new Map(imageNodes
      .map((image,index)=>[(image.getAttribute("target")||"").trim().replace(/^#/,""),{image,index}])
      .filter(([target])=>target!==""));
    const ambient=[...this.querySelectorAll("light[type='ambient']")]
      .reduce((s,l)=>s+num(l,"intensity",.25),0);
    const directional=[...this.querySelectorAll("light[type='directional']")];
    const lights=directional.length?directional:[{getAttribute:()=>null,hasAttribute:()=>false}];
    const lightData=lights.map(l=>({
      dir:normalize({x:num(l,"x",-1),y:num(l,"y",-1),z:num(l,"z",1)}),
      intensity:num(l,"intensity",.8)
    }));
    const sourceContextCache=new WeakMap(),sourceSettingsCache=new WeakMap();
    const globalRotate=makeRotator(this.rotation.x,this.rotation.y,this.rotation.z);
    const pushFace=(vertices,fill,stroke,opacity=1,owner=null,source=null)=>{
      if(vertices.length<3)return;
      const localNormal=normalize(cross(sub(vertices[1],vertices[0]),sub(vertices[2],vertices[0])));
      const settingsKey=source||owner||this;
      let settings=sourceSettingsCache.get(settingsKey);
      if(!settings){
        const sourceId=source?.getAttribute?.("id")||"";
        const imageMatch=imageTexturesEnabled&&source?(imageNodeByTarget.get(sourceId)||null):null;
        const imageNode=imageMatch?.image||(imageTexturesEnabled?source?.querySelector?.(":scope > s3d-image"):null);
        const imageNodeIndex=imageMatch?.index??(imageNode?imageNodes.indexOf(imageNode):-1);
        const culling=source?.closest("culling")||this.querySelector(":scope > culling");
        const wireframe=source?.closest("wireframe")||this.querySelector(":scope > wireframe");
        const material=source?.closest("material")||this.querySelector(":scope > material");
        settings={
          imageSide:(imageNode?.getAttribute("side")||"all").toLowerCase(),
          imageSrc:imageNode?.getAttribute("src")?.trim()||"",
          imageIndex:imageNodeIndex,imageFit:imageNode?.getAttribute("fit")||"cover",
          imageOpacity:imageNode?num(imageNode,"opacity",1):1,
          cullingEnabled:culling?culling.getAttribute("enabled")!=="false":true,
          wireframe,material,shading:material?.getAttribute("shading")||"flat",
          backFill:material?.getAttribute("back-fill"),
          specular:Math.max(0,num(material||source||this,"specular",0)),
          shininess:Math.max(1,num(material||source||this,"shininess",32)),
          filter:source?.getAttribute("filter")||null
        };
        sourceSettingsCache.set(settingsKey,settings);
      }
      const textureSide=[["front",localNormal.z],["back",-localNormal.z],["right",localNormal.x],["left",-localNormal.x],["bottom",localNormal.y],["top",-localNormal.y]].sort((a,b)=>b[1]-a[1])[0][0];
      const texture=settings.imageSrc&&settings.imageIndex>=0&&(settings.imageSide==="all"||settings.imageSide===textureSide)
        ?{src:settings.imageSrc,fit:settings.imageFit,opacity:settings.imageOpacity,groupKey:`${settings.imageIndex}:${textureSide}`,side:textureSide}
        :null;
      if(owner) {
        const cacheKey=source||owner;
        let transform=sourceContextCache.get(cacheKey);
        if(!transform){
          const chain=[];
          for(let parent=cacheKey;parent&&parent!==this;parent=parent.parentElement)
            if(parent.matches("pivotable, group")||(parent===source&&parent.querySelector(":scope > animate")))chain.unshift(parent);
          const steps=chain.map(node=>{
            const pivot=node.tagName.toLowerCase()==="pivotable"||(node===source&&!!node.querySelector(":scope > animate"));
            let t,r;
            if(pivot){t=[num(node,"x"),num(node,"y"),num(node,"z")];r=[num(node,"rotate-x"),num(node,"rotate-y"),num(node,"rotate-z")].map(rad);}
            else{t=(node.getAttribute("translate")||"0 0 0").trim().split(/[ ,]+/).map(Number);r=(node.getAttribute("rotate")||"0 0 0").trim().split(/[ ,]+/).map(Number).map(rad);if(t.length!==3||!t.every(Number.isFinite))t=[0,0,0];if(r.length!==3||!r.every(Number.isFinite))r=[0,0,0];}
            return {rotate:makeRotator(...r),x:t[0]||0,y:t[1]||0,z:t[2]||0};
          });
          transform=p=>{let q={...p};for(const step of steps){q=step.rotate(q);q={x:q.x+step.x,y:q.y+step.y,z:q.z+step.z};}return q;};
          sourceContextCache.set(cacheKey,transform);
        }
        vertices=vertices.map(transform);
      }
      const world=vertices.map(globalRotate);
      const n=normalize(cross(sub(world[1],world[0]),sub(world[2],world[0])));
      const center=world.reduce((a,p)=>({x:a.x+p.x/vertices.length,y:a.y+p.y/vertices.length,z:a.z+p.z/vertices.length}),{x:0,y:0,z:0});
      const cameraDelta={x:this.camera.x-center.x,y:this.camera.y-center.y,z:this.camera.z-center.z};
      const facing=n.x*cameraDelta.x+n.y*cameraDelta.y+n.z*cameraDelta.z;
      const wireframe=settings.wireframe,material=settings.material,shading=settings.shading,backFill=settings.backFill;
      if(settings.cullingEnabled&&facing<=0&&!wireframe)return;
      if(facing<0&&backFill)fill=backFill;
      const normal=facing<0?{x:-n.x,y:-n.y,z:-n.z}:n;
      let lit=shading==="unlit"?1:ambient;
      if(shading!=="unlit"){
        for(const l of lightData){
          const diffuse=Math.max(0,normal.x*l.dir.x+normal.y*l.dir.y+normal.z*l.dir.z);
          lit+=diffuse*l.intensity;
          const specular=settings.specular;
          if(specular>0){
            const toCamera=normalize(cameraDelta);
            const halfVector=normalize({x:l.dir.x+toCamera.x,y:l.dir.y+toCamera.y,z:l.dir.z+toCamera.z});
            const shine=Math.pow(Math.max(0,normal.x*halfVector.x+normal.y*halfVector.y+normal.z*halfVector.z),settings.shininess);
            lit+=specular*shine*l.intensity;
          }
        }
        if(shading==="cel")lit=Math.floor(clamp(lit,0,1)*3)/3;
      }
      const intensity=shading==="unlit"?1:clamp(lit,.12,1.35);
      const isWireframe=!!wireframe;
      objects.push({
        vertices:world,
        fill:isWireframe?"none":colorWithLight(fill,intensity),
        stroke:isWireframe?(wireframe.getAttribute("stroke")||"#94a3b8"):stroke,
        dash:isWireframe&&facing<=0?(wireframe.getAttribute("back-dash")||"4 3"):null,
        opacity:isWireframe?num(wireframe,"opacity",opacity):opacity,
        depth:center.z,owner,filter:settings.filter,texture:(isWireframe&&facing<=0)?null:texture
      });
    };
    this.querySelectorAll("mesh").forEach(node=>{
      const vertexText=node.getAttribute("vertices")||"",faceText=node.getAttribute("faces")||"";
      const geometry=cachedGeometry(node,vertexText+"|"+faceText,()=>({
        vertices:parseTriples(vertexText).map(([x,y,z])=>({x,y,z})),
        faces:faceText.trim().split(/[;]+/).map(face=>face.trim().split(/[\s,]+/).map(Number))
      }));
      const {vertices,faces}=geometry;
      for(const face of faces){
        if(face.length<3||!face.every(i=>Number.isInteger(i)&&i>=0&&i<vertices.length))continue;
        pushFace(face.map(i=>vertices[i]),node.getAttribute("fill")||"#8b5cf6",node.getAttribute("stroke")||"none",num(node,"opacity",1),node.closest("pivotable"),node);
      }
    });
    this.querySelectorAll("line, polyline").forEach(node=>{
      const tag=node.tagName.toLowerCase(),points=[];
      if(tag==="line"){
        points.push({x:num(node,"x1"),y:num(node,"y1"),z:num(node,"z1")},{x:num(node,"x2"),y:num(node,"y2"),z:num(node,"z2")});
      } else {
        for(const p of parseTriples(node.getAttribute("points")||""))points.push({x:p[0],y:p[1],z:p[2]});
      }
      if(points.length<2)return;
      const chain=[];
      for(let parent=node;parent&&parent!==this;parent=parent.parentElement)if(parent.matches("pivotable, group"))chain.unshift(parent);
      const world=points.map(point=>{
        let p={...point};
        for(const parent of chain){
          const pivot=parent.tagName.toLowerCase()==="pivotable";
          const r=pivot?[num(parent,"rotate-x"),num(parent,"rotate-y"),num(parent,"rotate-z")]:(parent.getAttribute("rotate")||"0 0 0").trim().split(/[ ,]+/).map(Number);
          const t=pivot?[num(parent,"x"),num(parent,"y"),num(parent,"z")]:(parent.getAttribute("translate")||"0 0 0").trim().split(/[ ,]+/).map(Number);
          p=rotate(p,rad(r[0]||0),rad(r[1]||0),rad(r[2]||0));
          p={x:p.x+(t[0]||0),y:p.y+(t[1]||0),z:p.z+(t[2]||0)};
        }
        return rotate(p,this.rotation.x,this.rotation.y,this.rotation.z);
      });
      objects.push({isLine:true,vertices:world,stroke:node.getAttribute("stroke")||node.getAttribute("fill")||"#ffffff",strokeWidth:num(node,"stroke-width",2),opacity:num(node,"opacity",1),depth:world.reduce((sum,p)=>sum+p.z/world.length,0)});
    });
    this.querySelectorAll("path").forEach(node=>{
      const pathData=node.getAttribute("d")||"";
      const raw=cachedGeometry(node,pathData,()=>parsePathData(pathData));
      if(raw.length<3)return;
      const z=num(node,"z");
      const pts=raw.map(([x,y])=>({x,y,z}));
      pushFace(pts,node.getAttribute("fill")||"#f472b6",node.getAttribute("stroke")||"none",num(node,"opacity",1),node.closest("pivotable"),node);
    });
    this.querySelectorAll("polygon").forEach(node=>{
      const raw=(node.getAttribute("points")||"").trim().split(/\s+/).map(s=>s.split(",").map(Number));
      const pts=raw.filter(p=>p.length>=3&&p.every(Number.isFinite)).map(([x,y,z])=>({x,y,z}));
      pushFace(pts,node.getAttribute("fill")||"#8b5cf6",node.getAttribute("stroke")||"none",num(node,"opacity",1),node.closest("pivotable"),node);
    });
    this.querySelectorAll("cube").forEach(node=>{
      const x=num(node,"x"),y=num(node,"y"),z=num(node,"z");
      const w=num(node,"width",100)/2,h=num(node,"height",100)/2,d=num(node,"depth",100)/2;
      const v=[[-w,-h,-d],[w,-h,-d],[w,h,-d],[-w,h,-d],[-w,-h,d],[w,-h,d],[w,h,d],[-w,h,d]]
        .map(([a,b,c])=>({x:x+a,y:y+b,z:z+c}));
      const faces=[[0,3,2,1],[4,5,6,7],[0,1,5,4],[3,7,6,2],[0,4,7,3],[1,2,6,5]];
      faces.forEach(f=>pushFace(f.map(i=>v[i]),node.getAttribute("fill")||"#3b82f6",node.getAttribute("stroke")||"#172554",num(node,"opacity",1),node.closest("pivotable"),node));
    });
    this.querySelectorAll("sphere").forEach(node=>{
      const x=num(node,"x"),y=num(node,"y"),z=num(node,"z");
      const r=num(node,"radius",50),segments=Math.round(clamp(num(node,"segments",16),6,64));
      const rings=Math.max(4,Math.floor(segments/2));
      const fill=node.getAttribute("fill")||"#8b5cf6",stroke=node.getAttribute("stroke")||"none",opacity=num(node,"opacity",1);
      const geometry=cachedPrimitive(`sphere:${r}:${segments}`,()=>{
        const faces=[],point=(u,v)=>({x:r*Math.sin(v)*Math.cos(u),y:r*Math.cos(v),z:r*Math.sin(v)*Math.sin(u)});
        for(let j=0;j<rings;j++)for(let i=0;i<segments;i++){
          const u0=i*2*Math.PI/segments,u1=(i+1)*2*Math.PI/segments,v0=j*Math.PI/rings,v1=(j+1)*Math.PI/rings;
          faces.push([point(u0,v0),point(u0,v1),point(u1,v1),point(u1,v0)]);
        }
        return faces;
      });
      for(const face of geometry)pushFace(face.map(p=>({x:p.x+x,y:p.y+y,z:p.z+z})),fill,stroke,opacity,node.closest("pivotable"),node);
    });
    this.querySelectorAll("cylinder, cone").forEach(node=>{
      const x=num(node,"x"),y=num(node,"y"),z=num(node,"z");
      const h=num(node,"height",100),segments=Math.round(clamp(num(node,"segments",20),6,96));
      const radius=num(node,"radius",35);
      const bottomRadius=Math.max(0,num(node,"bottom-radius",node.tagName.toLowerCase()==="cone"?radius:radius));
      const topRadius=Math.max(0,num(node,"top-radius",node.tagName.toLowerCase()==="cone"?0:radius));
      const fill=node.getAttribute("fill")||"#14b8a6",stroke=node.getAttribute("stroke")||"none",opacity=num(node,"opacity",1);
      const geometry=cachedPrimitive(`cylinder:${h}:${bottomRadius}:${topRadius}:${segments}`,()=>{
        const bottom=[],top=[],faces=[];
        for(let i=0;i<segments;i++){
          const a=i*2*Math.PI/segments;
          bottom.push({x:bottomRadius*Math.cos(a),y:h/2,z:bottomRadius*Math.sin(a)});
          top.push({x:topRadius*Math.cos(a),y:-h/2,z:topRadius*Math.sin(a)});
        }
        for(let i=0;i<segments;i++){
          const next=(i+1)%segments;
          faces.push(topRadius===0?[bottom[i],bottom[next],top[i]]:[bottom[i],bottom[next],top[next],top[i]]);
        }
        if(bottomRadius>0)faces.push([...bottom].reverse());
        if(topRadius>0)faces.push(top);
        return faces;
      });
      for(const face of geometry)pushFace(face.map(p=>({x:p.x+x,y:p.y+y,z:p.z+z})),fill,stroke,opacity,node.closest("pivotable"),node);
    });
    this.querySelectorAll("torus").forEach(node=>{
      const x=num(node,"x"),y=num(node,"y"),z=num(node,"z");
      const major=Math.max(0,num(node,"major-radius",70)),minor=Math.max(0,num(node,"minor-radius",22));
      const segments=Math.round(clamp(num(node,"segments",36),8,96));
      const tubeSegments=Math.round(clamp(num(node,"tube-segments",12),4,48));
      const fill=node.getAttribute("fill")||"#f59e0b",stroke=node.getAttribute("stroke")||"none",opacity=num(node,"opacity",1);
      const geometry=cachedPrimitive(`torus:${major}:${minor}:${segments}:${tubeSegments}`,()=>{
        const faces=[],point=(u,v)=>({x:(major+minor*Math.cos(v))*Math.cos(u),y:minor*Math.sin(v),z:(major+minor*Math.cos(v))*Math.sin(u)});
        for(let i=0;i<segments;i++)for(let j=0;j<tubeSegments;j++){
          const u0=i*2*Math.PI/segments,u1=(i+1)*2*Math.PI/segments,v0=j*2*Math.PI/tubeSegments,v1=(j+1)*2*Math.PI/tubeSegments;
          faces.push([point(u0,v0),point(u0,v1),point(u1,v1),point(u1,v0)]);
        }
        return faces;
      });
      for(const face of geometry)pushFace(face.map(p=>({x:p.x+x,y:p.y+y,z:p.z+z})),fill,stroke,opacity,node.closest("pivotable"),node);
    });
    this.querySelectorAll("ground").forEach(node=>{
      const x=num(node,"x"),y=num(node,"y"),z=num(node,"z");
      const width=Math.max(1,num(node,"width",400)),depth=Math.max(1,num(node,"depth",400));
      const divisions=Math.round(clamp(num(node,"divisions",10),1,40));
      const fill=node.getAttribute("fill")||"#334155",stroke=node.getAttribute("stroke")||"#64748b",opacity=num(node,"opacity",1);
      const geometry=cachedPrimitive(`ground:${width}:${depth}:${divisions}`,()=>{
        const faces=[];
        for(let ix=0;ix<divisions;ix++)for(let iz=0;iz<divisions;iz++){
          const x0=-width/2+width*ix/divisions,x1=-width/2+width*(ix+1)/divisions;
          const z0=-depth/2+depth*iz/divisions,z1=-depth/2+depth*(iz+1)/divisions;
          faces.push([{x:x0,y:0,z:z0},{x:x1,y:0,z:z0},{x:x1,y:0,z:z1},{x:x0,y:0,z:z1}]);
        }
        return faces;
      });
      for(const face of geometry)pushFace(face.map(p=>({x:p.x+x,y:p.y+y,z:p.z+z})),fill,stroke,opacity,node.closest("pivotable"),node);
    });
    this.querySelectorAll("extrude").forEach(node=>{
      const shape=node.querySelector("shape");
      if(!shape)return;
      const raw=(shape.getAttribute("points")||"").trim().split(/\s+/)
        .map(pair=>pair.split(",").map(Number))
        .filter(pair=>pair.length===2&&pair.every(Number.isFinite));
      if(raw.length<3)return;
      const x=num(node,"x"),y=num(node,"y"),z=num(node,"z"),depth=Math.max(0,num(node,"depth",40));
      const half=depth/2,fill=node.getAttribute("fill")||"#34d399";
      const stroke=node.getAttribute("stroke")||"#064e3b",opacity=num(node,"opacity",1);
      const front=raw.map(([px,py])=>({x:x+px,y:y+py,z:z+half}));
      const back=raw.map(([px,py])=>({x:x+px,y:y+py,z:z-half}));
      const owner=node.closest("pivotable");
      const bevel=Math.max(0,Math.min(num(node,"bevel",0),depth/2));
      const segments=Math.round(clamp(num(node,"bevel-segments",3),1,16));
      const area=raw.reduce((sum,p,i)=>{
        const q=raw[(i+1)%raw.length];
        return sum+p[0]*q[1]-q[0]*p[1];
      },0)/2;
      const orientation=area>=0?1:-1;
      const edges=raw.map((p,i)=>{
        const q=raw[(i+1)%raw.length],dx=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dx,dy)||1;
        // Outward-facing unit normal, independent of polygon winding.
        return {nx:orientation*dy/len,ny:orientation*-dx/len};
      });
      const offsetContour=(distance,faceZ)=>raw.map((p,i)=>{
        const prev=edges[(i+raw.length-1)%raw.length],next=edges[i];
        let bx=prev.nx+next.nx,by=prev.ny+next.ny,bl=Math.hypot(bx,by);
        if(bl<1e-6)return {x:x+p[0],y:y+p[1],z:z+faceZ};
        bx/=bl;by/=bl;
        const denom=bx*next.nx+by*next.ny;
        const miter= Math.abs(denom)>1e-5 ? clamp(distance/denom,-Math.abs(distance)*4,Math.abs(distance)*4) : distance;
        return {x:x+p[0]+bx*miter,y:y+p[1]+by*miter,z:z+faceZ};
      });
      // Outward bevel profile: the front/back faces retain the source outline,
      // while the side wall flares beyond it. This creates a proud external edge
      // instead of shrinking the face into a recessed rim.
      if(bevel>0){
        const sideFront=offsetContour(bevel,half-bevel);
        const sideBack=offsetContour(bevel,-half+bevel);
        for(let i=0;i<raw.length;i++){
          const next=(i+1)%raw.length;
          pushFace([sideBack[i],sideBack[next],sideFront[next],sideFront[i]],fill,stroke,opacity,owner,node);
        }
        const faceFront=raw.map(([px,py])=>({x:x+px,y:y+py,z:z+half}));
        const faceBack=raw.map(([px,py])=>({x:x+px,y:y+py,z:z-half}));
        let previousFront=faceFront,previousBack=faceBack;
        for(let step=1;step<=segments;step++){
          const t=step/segments;
          const eased=Math.sin(t*Math.PI/2);
          const depthProgress=1-Math.cos(t*Math.PI/2);
          const outward=bevel*eased;
          const zOffset=half-bevel*depthProgress;
          const nextFront=offsetContour(outward,zOffset);
          const nextBack=offsetContour(outward,-zOffset);
          for(let i=0;i<raw.length;i++){
            const next=(i+1)%raw.length;
            // Hide internal segment strokes so multi-segment bevels read as one surface.
            // Reverse the front bevel winding so its normal points out of the
            // front-facing surface; backface culling otherwise drops this band.
            pushFace([nextFront[i],nextFront[next],previousFront[next],previousFront[i]],fill,"seamless",opacity,owner,node);
            // The rear bevel uses the opposite-facing winding.
            pushFace([nextBack[next],nextBack[i],previousBack[i],previousBack[next]],fill,"seamless",opacity,owner,node);
          }
          previousFront=nextFront;
          previousBack=nextBack;
        }
        pushFace(faceFront,fill,stroke,opacity,owner,node);
        pushFace([...faceBack].reverse(),fill,stroke,opacity,owner,node);
      } else {
        for(let i=0;i<raw.length;i++){
          const next=(i+1)%raw.length;
          pushFace([back[i],back[next],front[next],front[i]],fill,stroke,opacity,owner,node);
        }
        pushFace(front,fill,stroke,opacity,owner,node);
        pushFace([...back].reverse(),fill,stroke,opacity,owner,node);
      }
    });
    this.querySelectorAll("text3d").forEach(node=>{
      let p={x:num(node,"x"),y:num(node,"y"),z:num(node,"z")};
      const chain=[];
      for(let parent=node;parent&&parent!==this;parent=parent.parentElement){
        if(parent.matches("pivotable, group"))chain.unshift(parent);
      }
      for(const parent of chain){
        const pivot=parent.tagName.toLowerCase()==="pivotable";
        const r=pivot
          ?[num(parent,"rotate-x"),num(parent,"rotate-y"),num(parent,"rotate-z")]
          :(parent.getAttribute("rotate")||"0 0 0").trim().split(/[ ,]+/).map(Number);
        const t=pivot
          ?[num(parent,"x"),num(parent,"y"),num(parent,"z")]
          :(parent.getAttribute("translate")||"0 0 0").trim().split(/[ ,]+/).map(Number);
        p=rotate(p,rad(r[0]||0),rad(r[1]||0),rad(r[2]||0));
        p={x:p.x+(t[0]||0),y:p.y+(t[1]||0),z:p.z+(t[2]||0)};
      }
      p=rotate(p,this.rotation.x,this.rotation.y,this.rotation.z);
      objects.push({
        isText:true,point:p,text:node.textContent.trim(),
        size:num(node,"size",24),fill:node.getAttribute("fill")||"#ffffff",
        anchor:node.getAttribute("anchor")||"middle",depth:p.z
      });
    });
    return objects;
  }
  _project(p,w,h,frame=null) {
    const c=this.camera;
    if(!frame){
      const forward=normalize({x:c.tx-c.x,y:c.ty-c.y,z:c.tz-c.z});
      const upReference=Math.abs(forward.y)>.999?{x:0,y:0,z:1}:{x:0,y:-1,z:0};
      const right=normalize(cross(upReference,forward));
      const down=normalize(cross(right,forward));
      frame={c,forward,right,down,focal:(h/2)/Math.tan(rad(c.fov)/2)};
    }
    const delta={x:p.x-frame.c.x,y:p.y-frame.c.y,z:p.z-frame.c.z};
    const x=delta.x*frame.right.x+delta.y*frame.right.y+delta.z*frame.right.z;
    const y=delta.x*frame.down.x+delta.y*frame.down.y+delta.z*frame.down.z;
    const depth=delta.x*frame.forward.x+delta.y*frame.forward.y+delta.z*frame.forward.z;
    if(depth<=1)return null;
    if(frame.c.projection==="orthographic")return {x:w/2+x,y:h/2+y};
    return {x:w/2+x*frame.focal/depth,y:h/2+y*frame.focal/depth};
  }
  toSVG() {
    if(!this.svg)return "";
    const clone=this.svg.cloneNode(true);
    clone.setAttribute("xmlns",NS);
    const background=this.svg.style.background;
    if(background)clone.setAttribute("style",`background:${background}`);
    return new XMLSerializer().serializeToString(clone);
  }
  render() {
    if(!this.svg)return;
    const vb=this.svg.viewBox.baseVal,w=vb.width,h=vb.height;
    this.svg.replaceChildren();
    const c=this.camera,forward=normalize({x:c.tx-c.x,y:c.ty-c.y,z:c.tz-c.z});
    const upReference=Math.abs(forward.y)>.999?{x:0,y:0,z:1}:{x:0,y:-1,z:0};
    const right=normalize(cross(upReference,forward));
    const down=normalize(cross(right,forward));
    const projection={c,forward,right,down,focal:(h/2)/Math.tan(rad(c.fov)/2)};
    const output=document.createDocumentFragment();
    const poolCursor={polygon:0,polyline:0,text:0};
    const acquire=(tag,attrs)=>{
      const pool=this._nodePools[tag],index=poolCursor[tag]++;
      const node=pool[index]||(pool[index]=el(tag));
      for(const attr of [...node.attributes])node.removeAttribute(attr.name);
      while(node.firstChild)node.firstChild.remove();
      for(const [name,value] of Object.entries(attrs))node.setAttribute(name,String(value));
      return node;
    };
    const faces=this._scene().sort((a,b)=>a.depth-b.depth);
    const textureDefs=el("defs");
    const textureGroups=new Map();
    let textureIndex=0;
    this._dragOwners=[];
    for(const item of faces){
      if(item.isLine){
        const pts=item.vertices.map(p=>this._project(p,w,h,projection));
        if(pts.some(p=>!p)||pts.every(p=>p.x<0)||pts.every(p=>p.x>w)||pts.every(p=>p.y<0)||pts.every(p=>p.y>h))continue;
        const line=acquire("polyline",{points:pts.map(p=>`${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" "),fill:"none",stroke:item.stroke,"stroke-width":item.strokeWidth,opacity:item.opacity,"stroke-linecap":"round","stroke-linejoin":"round"});
        output.append(line);
        continue;
      }
      if(item.isText){
        const screen=this._project(item.point,w,h,projection);
        if(!screen)continue;
        const label=acquire("text",{
          x:screen.x,y:screen.y,fill:item.fill,"font-size":item.size,
          "text-anchor":item.anchor,"dominant-baseline":"middle","pointer-events":"none"
        });
        label.textContent=item.text;
        output.append(label);
        continue;
      }
      const pts=item.vertices.map(p=>this._project(p,w,h,projection));
      if(pts.some(p=>!p)||pts.every(p=>p.x<0)||pts.every(p=>p.x>w)||pts.every(p=>p.y<0)||pts.every(p=>p.y>h))continue;
      const pointString=pts.map(p=>`${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
      const attrs={
        points:pointString,
        fill:item.fill,stroke:item.stroke==="seamless"?item.fill:item.stroke,
        "stroke-width":item.stroke==="seamless"?.8:1.2,"stroke-linejoin":"round",opacity:item.opacity
      };
      if(item.filter)attrs.filter=item.filter;
      if(item.dash)attrs["stroke-dasharray"]=item.dash;
      if(item.owner&&item.owner.getAttribute("enabled")==="true"){
        const index=this._dragOwners.push(item.owner)-1;
        attrs["data-drag-index"]=index;
        attrs.style="cursor:grab";
      }
      const polygon=acquire("polygon",attrs);
      output.append(polygon);
      if(item.texture?.src){
        const key=item.texture.groupKey||item.texture.src;
        let group=textureGroups.get(key);
        if(!group){
          group={src:item.texture.src,fit:item.texture.fit,opacity:item.texture.opacity,xs:[],ys:[],faces:[]};
          textureGroups.set(key,group);
        }
        group.xs.push(...pts.map(p=>p.x));group.ys.push(...pts.map(p=>p.y));
        group.faces.push(polygon);
      }
    }
    // Shared patterns keep the six-image-per-side limit while each textured
    // face remains in painter order, allowing nearer geometry to occlude it.
    for(const group of textureGroups.values()){
      // Preload external images once so animated SVG rebuilds do not continually restart decoding.
      let preload=this._imagePreloads.get(group.src);
      if(!preload){
        preload=new Image();
        preload.decoding="async";
        this._imagePreloads.set(group.src,preload);
        preload.onload=()=>this._scheduleRender();
        preload.onerror=()=>this.dispatchEvent(new CustomEvent("s3dvg-image-error",{detail:{src:group.src},bubbles:true}));
        preload.src=group.src;
      }
      if(!preload.complete||!preload.naturalWidth)continue;
      const textureId=`s3dvg-pattern-${textureIndex++}`;
      const x=Math.min(...group.xs),y=Math.min(...group.ys);
      const width=Math.max(1,Math.max(...group.xs)-x),height=Math.max(1,Math.max(...group.ys)-y);
      const preserve=group.fit==="stretch"?"none":group.fit==="contain"?"xMidYMid meet":"xMidYMid slice";
      const pattern=el("pattern",{id:textureId,patternUnits:"userSpaceOnUse",patternContentUnits:"userSpaceOnUse",x,y,width,height});
      const image=el("image",{x,y,width,height,opacity:group.opacity,preserveAspectRatio:preserve,visibility:"visible",display:"inline","pointer-events":"none"});
      image.setAttribute("href",group.src);
      image.setAttributeNS("http://www.w3.org/1999/xlink","xlink:href",group.src);
      if(!preload._s3dvgLoadEventSent){
        preload._s3dvgLoadEventSent=true;
        this.dispatchEvent(new CustomEvent("s3dvg-image-load",{detail:{src:group.src},bubbles:true}));
      }
      pattern.append(image);
      textureDefs.append(pattern);
      for(const face of group.faces)face.setAttribute("fill",`url(#${textureId})`);
    }
    if(textureDefs.childNodes.length)this.svg.append(textureDefs);
    this.svg.append(output);
    this.dispatchEvent(new CustomEvent("s3dvg-render",{bubbles:true}));
  }
}
if(!customElements.get("s3d-vg")) customElements.define("s3d-vg",S3DVG);
window.S3DVG = S3DVG;
