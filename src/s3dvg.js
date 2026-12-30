/**
 * S3DVG — Scalable 3D Vector Graphics
 * A dependency-free, declarative 3D-to-SVG renderer.
 * v0.3.0 — nested groups and grab-to-rotate interaction.
 */
const NS = "http://www.w3.org/2000/svg";
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rad = d => d * Math.PI / 180;
const isVector3 = p => !!p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);

function rotate(p, rx, ry, rz) {
  if(!isVector3(p))return {x:0,y:0,z:0};
  let {x, y, z} = p;
  let c = Math.cos(rx), s = Math.sin(rx);
  [y, z] = [y*c-z*s, y*s+z*c];
  c = Math.cos(ry); s = Math.sin(ry);
  [x, z] = [x*c+z*s, -x*s+z*c];
  c = Math.cos(rz); s = Math.sin(rz);
  [x, y] = [x*c-y*s, x*s+y*c];
  return {x, y, z};
}
function makeRotator(rx,ry,rz) {
  const cx=Math.cos(rx),sx=Math.sin(rx),cy=Math.cos(ry),sy=Math.sin(ry),cz=Math.cos(rz),sz=Math.sin(rz);
  return p=>{
    if(!isVector3(p))return {x:0,y:0,z:0};
    const y=p.y*cx-p.z*sx,z=p.y*sx+p.z*cx;
    const x=p.x*cy+z*sy,rzv=-p.x*sy+z*cy;
    return {x:x*cz-y*sz,y:x*sz+y*cz,z:rzv};
  };
}
function sub(a,b) { if(!isVector3(a)||!isVector3(b))return {x:0,y:0,z:0}; return {x:a.x-b.x,y:a.y-b.y,z:a.z-b.z}; }
function cross(a,b) { if(!isVector3(a)||!isVector3(b))return {x:0,y:0,z:0}; return {x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x}; }
function normalize(v) { if(!isVector3(v))return {x:0,y:0,z:1}; const n=Math.hypot(v.x,v.y,v.z)||1; return {x:v.x/n,y:v.y/n,z:v.z/n}; }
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
const parsedColorCache=new Map();
function colorWithLight(color, intensity) {
  const value=color||"#8b5cf6";
  let channels=parsedColorCache.get(value);
  if(channels===undefined){
    const hex=value.replace("#","");
    if(/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(hex)){
      const full=hex.length===3?hex.split("").map(x=>x+x).join(""):hex;
      const n=parseInt(full,16);
      channels=[(n>>16)&255,(n>>8)&255,n&255];
    }else{
      const rgb=value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
      channels=rgb?[Number(rgb[1]),Number(rgb[2]),Number(rgb[3])]:null;
    }
    if(parsedColorCache.size>=256)parsedColorCache.clear();
    parsedColorCache.set(value,channels);
  }
  if(!channels)return value;
  const f=v=>Math.round(clamp(v*intensity,0,255));
  return "rgb("+f(channels[0])+","+f(channels[1])+","+f(channels[2])+")";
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
  }
  _diagnosticsEnabled() { return this.getAttribute("diagnostics")==="true"; }
  _diag(level,message,detail={}) {
    if(!this._diagnosticsEnabled())return;
    const entry={level,message,time:typeof performance!=="undefined"?performance.now():Date.now(),detail};
    this._diagnosticLog??=[];
    this._diagnosticLog.push(entry);
    if(this._diagnosticLog.length>200)this._diagnosticLog.shift();
    const threshold=this.getAttribute("diagnostics-level")||"info";
    const rank={info:0,warn:1,error:2};
    if((rank[level]??0)>=(rank[threshold]??0)){
      const method=level==="error"?"error":level==="warn"?"warn":"info";
      console[method]?.("[S3DVG]",message,detail);
    }
    this.dispatchEvent(new CustomEvent("s3dvg-diagnostic",{detail:entry,bubbles:true}));
  }
  getDiagnostics() { return (this._diagnosticLog||[]).map(entry=>({...entry,detail:{...entry.detail}})); }
  clearDiagnostics() { this._diagnosticLog=[]; }
  setDiagnostics(enabled=true,level="info") {
    this.setAttribute("diagnostics",String(!!enabled));
    this.setAttribute("diagnostics-level",level);
    this._diag("info","Diagnostics enabled",{level});
    return this;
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
      try {
        this._cameraFromMarkup();
        this._build();
        this._bindDragging();
        this._diag("info","Scene initialized",{camera:{...this.camera},width:num(this,"width",700),height:num(this,"height",500)});
        this.render();
        this._startAnimations();
      } catch(error) {
        this._diag("error","Scene initialization failed",{error:String(error),stack:error?.stack||""});
      }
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
    this._defsLayer=el("defs");
    this._sceneLayer=el("g",{"data-s3dvg-scene":"true"});
    this._svgPools={polygon:[],polyline:[],text:[]};
    this.svg.append(this._defsLayer,this._sceneLayer);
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
        const orbit=this.camera.orbit;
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
      this.render();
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
    const sceneRotate=makeRotator(this.rotation.x,this.rotation.y,this.rotation.z);
    const debugStats={tested:0,culled:0,visible:0,textured:0,chunkCulled:0};
    // Conservative camera-frustum tests on 8x8 procedural surface chunks.
    // These tests never reject a face because of its winding/front-facing direction.
    const vb=this.svg?.viewBox?.baseVal;
    const viewWidth=vb?.width||num(this,"width",700),viewHeight=vb?.height||num(this,"height",500);
    const cam=this.camera,forward=normalize({x:cam.tx-cam.x,y:cam.ty-cam.y,z:cam.tz-cam.z});
    const upRef=Math.abs(forward.y)>.999?{x:0,y:0,z:1}:{x:0,y:-1,z:0};
    const right=normalize(cross(upRef,forward)),down=normalize(cross(right,forward));
    const tanHalf=Math.tan(rad(cam.fov)/2),aspect=viewWidth/viewHeight;
    const buildGridChunks=(grid,rowSteps,columnSteps,size=8)=>{
      const chunks=[];
      for(let i=0;i<rowSteps;i+=size)for(let j=0;j<columnSteps;j+=size){
        const ie=Math.min(rowSteps,i+size),je=Math.min(columnSteps,j+size);
        let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
        for(let x=i;x<=ie;x++)for(let z=j;z<=je;z++){
          const p=grid[x][z];
          if(p.x<minX)minX=p.x;if(p.x>maxX)maxX=p.x;
          if(p.y<minY)minY=p.y;if(p.y>maxY)maxY=p.y;
          if(p.z<minZ)minZ=p.z;if(p.z>maxZ)maxZ=p.z;
        }
        chunks.push({i,j,ie,je,minX,minY,minZ,maxX,maxY,maxZ});
      }
      return chunks;
    };
    const chunkOutside=(bounds,node,owner)=>{
      const {minX,minY,minZ,maxX,maxY,maxZ}=bounds;
      const chain=[];
      for(let parent=owner?(node||owner):null;parent&&parent!==this;parent=parent.parentElement)
        if(parent.matches("pivotable, group")||(parent===node&&parent.querySelector(":scope > animate")))chain.unshift(parent);
      const transforms=chain.map(parent=>{
        const pivot=parent.tagName.toLowerCase()==="pivotable"||(parent===node&&!!parent.querySelector(":scope > animate"));
        let rx,ry,rz,tx,ty,tz;
        if(pivot){rx=rad(num(parent,"rotate-x"));ry=rad(num(parent,"rotate-y"));rz=rad(num(parent,"rotate-z"));tx=num(parent,"x");ty=num(parent,"y");tz=num(parent,"z");}
        else{
          const tr=(parent.getAttribute("translate")||"0 0 0").trim().split(/[ ,]+/).map(Number);
          const rot=(parent.getAttribute("rotate")||"0 0 0").trim().split(/[ ,]+/).map(Number);
          [tx,ty,tz]=tr.length===3&&tr.every(Number.isFinite)?tr:[0,0,0];
          [rx,ry,rz]=(rot.length===3&&rot.every(Number.isFinite)?rot:[0,0,0]).map(rad);
        }
        const turn=makeRotator(rx,ry,rz);
        return p=>{const q=turn(p);return {x:q.x+tx,y:q.y+ty,z:q.z+tz};};
      });
      const outside=[true,true,true,true,true];
      for(let mask=0;mask<8;mask++){
        let p={x:mask&1?maxX:minX,y:mask&2?maxY:minY,z:mask&4?maxZ:minZ};
        for(const apply of transforms)p=apply(p);
        p=sceneRotate(p);
        const dx=p.x-cam.x,dy=p.y-cam.y,dz=p.z-cam.z;
        const sx=dx*right.x+dy*right.y+dz*right.z;
        const sy=dx*down.x+dy*down.y+dz*down.z;
        const depth=dx*forward.x+dy*forward.y+dz*forward.z;
        const planes=cam.projection==="orthographic"
          ?[depth-1,sx+viewWidth/2,viewWidth/2-sx,sy+viewHeight/2,viewHeight/2-sy]
          :[depth-1,sx+depth*tanHalf*aspect,depth*tanHalf*aspect-sx,sy+depth*tanHalf,depth*tanHalf-sy];
        for(let k=0;k<5;k++)if(planes[k]>0)outside[k]=false;
      }
      return outside.some(Boolean);
    };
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
    const textureShapeIds=new WeakMap();
    const textureNodeBySource=new WeakMap();
    const faceContextBySource=new WeakMap();
    const transformBySource=new WeakMap();
    const worldVertexCacheBySource=new WeakMap();
    const meshTextureBounds=new WeakMap();
    const imageIndexByNode=new WeakMap(imageNodes.map((node,index)=>[node,index]));
    let nextTextureShapeId=0;
    const ambient=[...this.querySelectorAll("light[type='ambient']")]
      .reduce((s,l)=>s+num(l,"intensity",.25),0);
    const directional=[...this.querySelectorAll("light[type='directional']")];
    const lights=directional.length?directional:[{getAttribute:()=>null,hasAttribute:()=>false}];
    const lightData=lights.map(l=>({
      dir:normalize({x:num(l,"x",-1),y:num(l,"y",-1),z:num(l,"z",1)}),
      intensity:num(l,"intensity",.8)
    }));
    const pushFace=(vertices,fill,stroke,opacity=1,owner=null,source=null)=>{
      if(!Array.isArray(vertices)||vertices.length<3||vertices.some(p=>!isVector3(p)))return;
      debugStats.tested++;
      const localNormal=normalize(cross(sub(vertices[1],vertices[0]),sub(vertices[2],vertices[0])));
      let textureInfo=source?textureNodeBySource.get(source):null;
      if(!textureInfo){
        const sourceId=source?.getAttribute?.("id")||"";
        const imageMatch=imageTexturesEnabled&&source
          ?(imageNodeByTarget.get(sourceId)||null)
          :null;
        const imageNode=imageMatch?.image||(imageTexturesEnabled?source?.querySelector?.(":scope > s3d-image"):null);
        textureInfo={
          imageNode,
          imageNodeIndex:imageMatch?.index??(imageNode?(imageIndexByNode.get(imageNode)??-1):-1),
          imageSide:(imageNode?.getAttribute("side")||"all").toLowerCase(),
          imageSrc:imageNode?.getAttribute("src")?.trim()||"",
          fit:imageNode?.getAttribute("fit")||"cover",
          textureOpacity:imageNode?num(imageNode,"opacity",1):1,
          shapeType:(source?.localName||source?.tagName||"").toLowerCase()
        };
        if(source)textureNodeBySource.set(source,textureInfo);
      }
      const {imageNode,imageNodeIndex,imageSide,imageSrc,fit,textureOpacity,shapeType}=textureInfo;
      let dominantTextureSide=null;
      if(imageTexturesEnabled){
        const ax=Math.abs(localNormal.x),ay=Math.abs(localNormal.y),az=Math.abs(localNormal.z);
        if(az>=ax&&az>=ay)dominantTextureSide=localNormal.z>=0?"front":"back";
        else if(ax>=ay)dominantTextureSide=localNormal.x>=0?"right":"left";
        else dominantTextureSide=localNormal.y>=0?"top":"bottom";
      }
      // A sphere is one continuous curved surface, not six planar sides.
      // Keep all of its visible triangles in one projected texture group.
      const textureSide=shapeType==="sphere"&&imageSide==="all"?"all":dominantTextureSide;
      let textureShapeId="";
      if(source&&imageNode){
        if(!textureShapeIds.has(source))textureShapeIds.set(source,nextTextureShapeId++);
        textureShapeId=textureShapeIds.get(source);
      }
      const texture=imageNode&&imageSrc&&imageNodeIndex>=0&&(imageSide==="all"||imageSide===textureSide)
        ?{src:imageSrc,fit,opacity:textureOpacity,shapeType,groupKey:`${imageNodeIndex}:${textureShapeId}:${textureSide}`,side:textureSide}
        :null;
      if(texture&&shapeType==="sphere"){
        const sx=num(source,"x"),sy=num(source,"y"),sz=num(source,"z"),radius=Math.max(1,num(source,"radius",50));
        texture.uv=vertices.map(p=>({
          u:Math.atan2(p.z-sz,p.x-sx)/(Math.PI*2)+.5,
          // Keep pole UVs slightly inside the image bounds; exact 0/1
          // coordinates can fall on an SVG pattern's outer edge.
          v:clamp(Math.acos(clamp((p.y-sy)/radius,-1,1))/Math.PI,.0001,.9999)
        }));
      } else if(texture&&shapeType==="mesh"){
        // Project each mesh face onto its dominant local plane, using the
        // complete mesh bounds so the texture stays anchored in object space.
        let bounds=meshTextureBounds.get(source);
        if(!bounds){
          const meshVertices=parseTriples(source.getAttribute("vertices")||"");
          bounds={x:[Infinity,-Infinity],y:[Infinity,-Infinity],z:[Infinity,-Infinity]};
          for(const [x,y,z] of meshVertices){
            if(x<bounds.x[0])bounds.x[0]=x;if(x>bounds.x[1])bounds.x[1]=x;
            if(y<bounds.y[0])bounds.y[0]=y;if(y>bounds.y[1])bounds.y[1]=y;
            if(z<bounds.z[0])bounds.z[0]=z;if(z>bounds.z[1])bounds.z[1]=z;
          }
          meshTextureBounds.set(source,bounds);
        }
        const axis=Math.abs(localNormal.z)>=Math.abs(localNormal.x)&&Math.abs(localNormal.z)>=Math.abs(localNormal.y)
          ?["x","y"]
          :Math.abs(localNormal.x)>=Math.abs(localNormal.y)?["z","y"]:["x","z"];
        const minA=bounds[axis[0]][0],maxA=bounds[axis[0]][1];
        const minB=bounds[axis[1]][0],maxB=bounds[axis[1]][1];
        const rangeA=Math.max(1e-8,maxA-minA),rangeB=Math.max(1e-8,maxB-minB);
        texture.uv=vertices.map(p=>({u:(p[axis[0]]-minA)/rangeA,v:1-(p[axis[1]]-minB)/rangeB}));
      } else if(texture&&shapeType==="cube"&&vertices.length===4){
        // Each cube face is a quad: map its four actual projected corners
        // through two affine triangles rather than a screen-space pattern.
        texture.uv=[
          {u:0,v:0},
          {u:1,v:0},
          {u:1,v:1},
          {u:0,v:1}
        ];
      }
      let faceContext=source?faceContextBySource.get(source):null;
      if(!faceContext){
        const chain=[];
        for(let parent=source||owner;parent && parent!==this;parent=parent.parentElement) {
          if(parent.matches("pivotable, group") || (parent===source && parent.querySelector(":scope > animate")))chain.unshift(parent);
        }
        faceContext={
          chain,
          culling:source?.closest("culling")||this.querySelector(":scope > culling"),
          wireframe:source?.closest("wireframe")||this.querySelector(":scope > wireframe"),
          material:source?.closest("material")||this.querySelector(":scope > material"),
          outlines:source?.closest("outlines")||this.querySelector(":scope > outlines")
        };
        if(source)faceContextBySource.set(source,faceContext);
      }
      let transform=null;
      if(owner) {
        // Build each source's ancestor transform chain once per frame.
        transform=transformBySource.get(source);
        if(!transform){
          const transforms=faceContext.chain.map(node=>{
            const isPivot=node.tagName.toLowerCase()==="pivotable" || (node===source && !!node.querySelector(":scope > animate"));
            let rx,ry,rz,tx,ty,tz;
            if(isPivot) {
              rx=rad(num(node,"rotate-x")); ry=rad(num(node,"rotate-y")); rz=rad(num(node,"rotate-z"));
              tx=num(node,"x"); ty=num(node,"y"); tz=num(node,"z");
            } else {
              const translate=(node.getAttribute("translate")||"0 0 0").trim().split(/[ ,]+/).map(Number);
              const rotation=(node.getAttribute("rotate")||"0 0 0").trim().split(/[ ,]+/).map(Number);
              [tx,ty,tz]=translate.length===3&&translate.every(Number.isFinite)?translate:[0,0,0];
              [rx,ry,rz]=(rotation.length===3&&rotation.every(Number.isFinite)?rotation:[0,0,0]).map(rad);
            }
            const turn=makeRotator(rx,ry,rz);
            return p=>{const q=turn(p);return {x:q.x+tx,y:q.y+ty,z:q.z+tz};};
          });
          transform=vertex=>{let p=vertex;for(const apply of transforms)p=apply(p);return p;};
          if(source)transformBySource.set(source,transform);
        }
      }
      let worldCache=source?worldVertexCacheBySource.get(source):null;
      if(source&&!worldCache){worldCache=new WeakMap();worldVertexCacheBySource.set(source,worldCache);}
      const world=new Array(vertices.length);
      let centerX=0,centerY=0,centerZ=0;
      for(let i=0;i<vertices.length;i++){
        const vertex=vertices[i];
        let p=worldCache?.get(vertex);
        if(!p){
          p=transform?transform(vertex):vertex;
          p=sceneRotate(p);
          if(worldCache)worldCache.set(vertex,p);
        }
        world[i]=p;
        centerX+=p.x/vertices.length;centerY+=p.y/vertices.length;centerZ+=p.z/vertices.length;
      }
      const n=normalize(cross(sub(world[1],world[0]),sub(world[2],world[0])));
      const center={x:centerX,y:centerY,z:centerZ};
      const toCamera=normalize({x:this.camera.x-center.x,y:this.camera.y-center.y,z:this.camera.z-center.z});
      const facing=n.x*toCamera.x+n.y*toCamera.y+n.z*toCamera.z;
      const culling=faceContext.culling;
      const cullingEnabled=culling ? culling.getAttribute("enabled")!=="false" : true;
      const wireframe=faceContext.wireframe;
      if(cullingEnabled&&facing<=0&&!wireframe){debugStats.culled++;return;}
      const material=faceContext.material;
      const shading=material?.getAttribute("shading")||"flat";
      const backFill=material?.getAttribute("back-fill");
      if(facing<0&&backFill)fill=backFill;
      const normal=facing<0?{x:-n.x,y:-n.y,z:-n.z}:n;
      let lit=shading==="unlit"?1:ambient;
      if(shading!=="unlit"){
        for(const l of lightData){
          const diffuse=Math.max(0,normal.x*l.dir.x+normal.y*l.dir.y+normal.z*l.dir.z);
          lit+=diffuse*l.intensity;
          const specular=Math.max(0,num(material||source||this,"specular",0));
          if(specular>0){
            const halfVector=normalize({x:l.dir.x+toCamera.x,y:l.dir.y+toCamera.y,z:l.dir.z+toCamera.z});
            const shine=Math.pow(Math.max(0,normal.x*halfVector.x+normal.y*halfVector.y+normal.z*halfVector.z),Math.max(1,num(material||source||this,"shininess",32)));
            lit+=specular*shine*l.intensity;
          }
        }
        if(shading==="cel")lit=Math.floor(clamp(lit,0,1)*3)/3;
      }
      const intensity=shading==="unlit"?1:clamp(lit,.12,1.35);
      const isWireframe=!!wireframe;
      const outlinesEnabled=faceContext.outlines?.getAttribute("enabled")==="true";
      debugStats.visible++;
      if(texture)debugStats.textured++;
      objects.push({
        vertices:world,
        fill:isWireframe?"none":colorWithLight(fill,intensity),
        stroke:isWireframe?(wireframe.getAttribute("stroke")||"#94a3b8"):(outlinesEnabled?stroke:"none"),
        dash:isWireframe&&facing<=0?(wireframe.getAttribute("back-dash")||"4 3"):null,
        opacity:isWireframe?num(wireframe,"opacity",opacity):opacity,
        depth:(center.x-this.camera.x)*toCamera.x+(center.y-this.camera.y)*toCamera.y+(center.z-this.camera.z)*toCamera.z,owner,filter:source?.getAttribute("filter")||null,texture:(isWireframe&&facing<=0)?null:texture
      });
    };
    this._meshCache??=new WeakMap();
    this.querySelectorAll("mesh").forEach(node=>{
      const vertexText=node.getAttribute("vertices")||"",faceText=node.getAttribute("faces")||"";
      const signature=vertexText+"|"+faceText;
      let geometry=this._meshCache.get(node);
      if(!geometry||geometry.signature!==signature){
        const vertices=parseTriples(vertexText).map(([x,y,z])=>({x,y,z}));
        const faces=faceText.trim().split(/[;]+/).map(face=>face.trim().split(/[\s,]+/).map(Number));
        geometry={signature,vertices,faces};this._meshCache.set(node,geometry);
      }
      for(const face of geometry.faces){
        if(face.length<3||!face.every(i=>Number.isInteger(i)&&i>=0&&i<geometry.vertices.length))continue;
        pushFace(face.map(i=>geometry.vertices[i]),node.getAttribute("fill")||"#8b5cf6",node.getAttribute("stroke")||"none",num(node,"opacity",1),node.closest("pivotable"),node);
      }
    });
    // Procedural mathematical curves:    // Procedural mathematical curves: evaluate x(t), y(t), z(t) and
    // feed the sampled 3D points through the same projection pipeline as lines.
    this.querySelectorAll("s3d-math").forEach(node=>{
      const mode=(node.getAttribute("mode")||"curve").toLowerCase();
      if(mode==="surface"){
        const parseRange=(attribute,fallback)=> {
          const values=(node.getAttribute(attribute)||fallback).trim().split(/[ ,]+/).map(Number);
          return values.length===2&&values.every(Number.isFinite)&&values[0]!==values[1]?values:null;
        };
        const xRange=parseRange("x-range","-100 100"),zRange=parseRange("z-range","-100 100");
        const stepValues=(node.getAttribute("steps")||"32 32").trim().split(/[ ,]+/).map(Number);
        if(!xRange||!zRange||stepValues.length<1||stepValues.length>2||!stepValues.every(Number.isFinite)){
          this._diag("warn","Invalid s3d-math surface ranges or steps",{xRange:node.getAttribute("x-range"),zRange:node.getAttribute("z-range"),steps:node.getAttribute("steps")});return;
        }
        const dragging=this.drag!==null||this._gesture!==null,detailScale=dragging?2:1;
        const xSteps=Math.max(2,Math.round(clamp(stepValues[0],2,240)/detailScale));
        const zSteps=Math.max(2,Math.round(clamp(stepValues[1]??stepValues[0],2,240)/detailScale));
        const expression=node.getAttribute("y")||"0",signature=JSON.stringify([expression,xRange,zRange,xSteps,zSteps]);
        this._mathGeometryCache??=new WeakMap();
        let cached=this._mathGeometryCache.get(node);
        if(!cached||cached.signature!==signature){
          let evaluate;
          try{evaluate=new Function("x","z","Math",'"use strict"; return ('+expression+');');}
          catch(error){this._diag("error","Invalid s3d-math surface expression",{expression,error:String(error)});return;}
          const grid=[];
          try{
            for(let i=0;i<=xSteps;i++){
              const x=xRange[0]+(xRange[1]-xRange[0])*i/xSteps,row=[];
              for(let j=0;j<=zSteps;j++){
                const z=zRange[0]+(zRange[1]-zRange[0])*j/zSteps,y=Number(evaluate(x,z,Math));
                if(!Number.isFinite(y))throw new Error("Expression returned a non-finite height");
                row.push({x,y,z});
              }
              grid.push(row);
            }
          }catch(error){this._diag("error","s3d-math surface evaluation failed",{expression,error:String(error)});return;}
          cached={signature,grid,chunks:buildGridChunks(grid,xSteps,zSteps)};this._mathGeometryCache.set(node,cached);
        }
        const grid=cached.grid,fill=node.getAttribute("fill")||"#8b5cf6",stroke=node.getAttribute("stroke")||"none";
        const opacity=num(node,"opacity",1),owner=node.closest("pivotable");
        const cameraDistance=Math.max(1,Math.hypot(cam.x-cam.tx,cam.y-cam.ty,cam.z-cam.tz));
        const cellWorld=Math.max(Math.abs(xRange[1]-xRange[0])/xSteps,Math.abs(zRange[1]-zRange[0])/zSteps);
        const projectedCell=(viewHeight*.5/Math.tan(rad(cam.fov)/2))*cellWorld/cameraDistance;
        const lodStride=node.getAttribute("lod")==="false"?1:(projectedCell<.75?4:projectedCell<1.5?2:1);
        this._lastMathLodStride=Math.max(this._lastMathLodStride||1,lodStride);
        const quad=[null,null,null,null];
        for(const chunk of cached.chunks){
          if(chunkOutside(chunk,node,owner)){debugStats.chunkCulled++;continue;}
          for(let i=chunk.i;i<chunk.ie;i+=lodStride)for(let j=chunk.j;j<chunk.je;j+=lodStride){
            const nextI=Math.min(chunk.ie,i+lodStride),nextJ=Math.min(chunk.je,j+lodStride);
            quad[0]=grid[i][j];quad[1]=grid[nextI][j];quad[2]=grid[nextI][nextJ];quad[3]=grid[i][nextJ];
            pushFace(quad,fill,stroke,opacity,owner,node);
          }
        }
        return;
      }
      if(mode==="parametric"){
        const parseRange=(attribute,fallback)=> {
          const values=(node.getAttribute(attribute)||fallback).trim().split(/[ ,]+/).map(Number);
          return values.length===2&&values.every(Number.isFinite)&&values[0]!==values[1]?values:null;
        };
        const uRange=parseRange("u-range","0 6.283185307179586"),vRange=parseRange("v-range","-30 30");
        const stepValues=(node.getAttribute("steps")||"32 8").trim().split(/[ ,]+/).map(Number);
        if(!uRange||!vRange||stepValues.length!==2||!stepValues.every(Number.isFinite)){
          this._diag("warn","Invalid s3d-math parametric ranges or steps",{uRange:node.getAttribute("u-range"),vRange:node.getAttribute("v-range"),steps:node.getAttribute("steps")});return;
        }
        const uSteps=Math.round(clamp(stepValues[0],2,240)),vSteps=Math.round(clamp(stepValues[1],2,120));
        const expressions=["x","y","z"].map(axis=>node.getAttribute(axis)||"0");
        const signature=JSON.stringify(["parametric",expressions,uRange,vRange,uSteps,vSteps]);
        this._mathGeometryCache??=new WeakMap();
        let cached=this._mathGeometryCache.get(node);
        if(!cached||cached.signature!==signature){
          let evaluators;
          try{evaluators=expressions.map(expression=>new Function("u","v","Math",'"use strict"; return ('+expression+');'));}
          catch(error){this._diag("error","Invalid s3d-math parametric expression",{expressions,error:String(error)});return;}
          const grid=[];
          try{
            for(let i=0;i<=uSteps;i++){
              const u=uRange[0]+(uRange[1]-uRange[0])*i/uSteps,row=[];
              for(let j=0;j<=vSteps;j++){
                const v=vRange[0]+(vRange[1]-vRange[0])*j/vSteps,values=evaluators.map(evaluate=>Number(evaluate(u,v,Math)));
                if(!values.every(Number.isFinite))throw new Error("Expression returned a non-finite coordinate");
                row.push({x:values[0],y:values[1],z:values[2]});
              }
              grid.push(row);
            }
          }catch(error){this._diag("error","s3d-math parametric evaluation failed",{expressions,error:String(error)});return;}
          cached={signature,grid,chunks:buildGridChunks(grid,uSteps,vSteps)};this._mathGeometryCache.set(node,cached);
        }
        const grid=cached.grid,fill=node.getAttribute("fill")||"#8b5cf6",stroke=node.getAttribute("stroke")||"none";
        const opacity=num(node,"opacity",1),owner=node.closest("pivotable");
        const quad=[null,null,null,null];
        for(const chunk of cached.chunks){
          if(chunkOutside(chunk,node,owner)){debugStats.chunkCulled++;continue;}
          for(let i=chunk.i;i<chunk.ie;i++)for(let j=chunk.j;j<chunk.je;j++){
            quad[0]=grid[i][j];quad[1]=grid[i+1][j];quad[2]=grid[i+1][j+1];quad[3]=grid[i][j+1];
            pushFace(quad,fill,stroke,opacity,owner,node);
          }
        }
        return;
      }
      if(mode!=="curve")return;
      const range=(node.getAttribute("t-range")||"0 6.283185307179586").trim().split(/[ ,]+/).map(Number);
      if(range.length!==2||!range.every(Number.isFinite)||range[0]===range[1]){
        this._diag("warn","Invalid s3d-math t-range",{range:node.getAttribute("t-range")});
        return;
      }
      const steps=Math.round(clamp(num(node,"steps",100),2,5000));
      const expressions=["x","y","z"].map(axis=>node.getAttribute(axis)||"0");
      const signature=JSON.stringify(["curve",expressions,range,steps]);
      this._mathGeometryCache??=new WeakMap();
      let cached=this._mathGeometryCache.get(node);
      if(!cached||cached.signature!==signature){
        let evaluators;
        try{
          evaluators=expressions.map(expression=>new Function("t","Math",'"use strict"; return ('+expression+');'));
        }catch(error){
          this._diag("error","Invalid s3d-math expression",{expressions,error:String(error)});
          return;
        }
        const points=[];
        try{
          for(let i=0;i<=steps;i++){
            const t=range[0]+(range[1]-range[0])*i/steps;
            const values=evaluators.map(evaluate=>Number(evaluate(t,Math)));
            if(!values.every(Number.isFinite))throw new Error("Expression returned a non-finite coordinate");
            points.push({x:values[0],y:values[1],z:values[2]});
          }
        }catch(error){
          this._diag("error","s3d-math evaluation failed",{expressions,error:String(error)});
          return;
        }
        cached={signature,points};
        this._mathGeometryCache.set(node,cached);
      }
      const points=cached.points;
      const chain=[];
      for(let parent=node;parent&&parent!==this;parent=parent.parentElement)if(parent.matches("pivotable, group"))chain.unshift(parent);
      const world=points.map(point=>{
        let p={...point};
        for(const parent of chain){
          const pivot=parent.tagName.toLowerCase()==="pivotable";
          const rotation=pivot?[num(parent,"rotate-x"),num(parent,"rotate-y"),num(parent,"rotate-z")]:(parent.getAttribute("rotate")||"0 0 0").trim().split(/[ ,]+/).map(Number);
          const translation=pivot?[num(parent,"x"),num(parent,"y"),num(parent,"z")]:(parent.getAttribute("translate")||"0 0 0").trim().split(/[ ,]+/).map(Number);
          p=rotate(p,rad(rotation[0]||0),rad(rotation[1]||0),rad(rotation[2]||0));
          p={x:p.x+(translation[0]||0),y:p.y+(translation[1]||0),z:p.z+(translation[2]||0)};
        }
        return rotate(p,this.rotation.x,this.rotation.y,this.rotation.z);
      });
      const center=world.reduce((sum,p)=>({x:sum.x+p.x/world.length,y:sum.y+p.y/world.length,z:sum.z+p.z/world.length}),{x:0,y:0,z:0});
      const view=normalize({x:this.camera.x-center.x,y:this.camera.y-center.y,z:this.camera.z-center.z});
      const depth=(center.x-this.camera.x)*view.x+(center.y-this.camera.y)*view.y+(center.z-this.camera.z)*view.z;
      objects.push({isLine:true,vertices:world,stroke:node.getAttribute("stroke")||"#f472b6",strokeWidth:num(node,"stroke-width",2),opacity:num(node,"opacity",1),depth});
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
      const raw=parsePathData(node.getAttribute("d")||"");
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
      const point=(u,v)=>({x:x+r*Math.sin(v)*Math.cos(u),y:y+r*Math.cos(v),z:z+r*Math.sin(v)*Math.sin(u)});
      for(let j=0;j<rings;j++) for(let i=0;i<segments;i++){
        const u0=i*2*Math.PI/segments,u1=(i+1)*2*Math.PI/segments;
        const v0=j*Math.PI/rings,v1=(j+1)*Math.PI/rings;
        const a=point(u0,v0),b=point(u1,v0),c=point(u1,v1),d=point(u0,v1);
        // Use non-degenerate cap triangles. A quad at either pole contains
        // duplicate vertices, which produced a zero normal and culled cap.
        if(j===0) pushFace([a,c,d],fill,stroke,opacity,node.closest("pivotable"),node);
        else if(j===rings-1) pushFace([a,b,c],fill,stroke,opacity,node.closest("pivotable"),node);
        else {
          pushFace([a,b,c],fill,stroke,opacity,node.closest("pivotable"),node);
          pushFace([a,c,d],fill,stroke,opacity,node.closest("pivotable"),node);
        }
      }
    });
    this.querySelectorAll("cylinder, cone").forEach(node=>{
      const x=num(node,"x"),y=num(node,"y"),z=num(node,"z");
      const h=num(node,"height",100),segments=Math.round(clamp(num(node,"segments",20),6,96));
      const radius=num(node,"radius",35);
      const bottomRadius=Math.max(0,num(node,"bottom-radius",node.tagName.toLowerCase()==="cone"?radius:radius));
      const topRadius=Math.max(0,num(node,"top-radius",node.tagName.toLowerCase()==="cone"?0:radius));
      const fill=node.getAttribute("fill")||"#14b8a6",stroke=node.getAttribute("stroke")||"none",opacity=num(node,"opacity",1);
      const bottom=[],top=[];
      for(let i=0;i<segments;i++){
        const a=i*2*Math.PI/segments;
        bottom.push({x:x+bottomRadius*Math.cos(a),y:y+h/2,z:z+bottomRadius*Math.sin(a)});
        top.push({x:x+topRadius*Math.cos(a),y:y-h/2,z:z+topRadius*Math.sin(a)});
      }
      for(let i=0;i<segments;i++){
        const next=(i+1)%segments;
        const face=topRadius===0?[bottom[i],bottom[next],top[i]]:[bottom[i],bottom[next],top[next],top[i]];
        pushFace(face,fill,stroke,opacity,node.closest("pivotable"),node);
      }
      if(bottomRadius>0)pushFace([...bottom].reverse(),fill,stroke,opacity,node.closest("pivotable"),node);
      if(topRadius>0)pushFace(top,fill,stroke,opacity,node.closest("pivotable"),node);
    });
    this.querySelectorAll("torus").forEach(node=>{
      const x=num(node,"x"),y=num(node,"y"),z=num(node,"z");
      const major=Math.max(0,num(node,"major-radius",70)),minor=Math.max(0,num(node,"minor-radius",22));
      const segments=Math.round(clamp(num(node,"segments",36),8,96));
      const tubeSegments=Math.round(clamp(num(node,"tube-segments",12),4,48));
      const fill=node.getAttribute("fill")||"#f59e0b",stroke=node.getAttribute("stroke")||"none",opacity=num(node,"opacity",1);
      const point=(u,v)=>({x:x+(major+minor*Math.cos(v))*Math.cos(u),y:y+minor*Math.sin(v),z:z+(major+minor*Math.cos(v))*Math.sin(u)});
      for(let i=0;i<segments;i++)for(let j=0;j<tubeSegments;j++){
        const u0=i*2*Math.PI/segments,u1=(i+1)*2*Math.PI/segments;
        const v0=j*2*Math.PI/tubeSegments,v1=(j+1)*2*Math.PI/tubeSegments;
        pushFace([point(u0,v0),point(u0,v1),point(u1,v1),point(u1,v0)],fill,stroke,opacity,node.closest("pivotable"),node);
      }
    });
    this.querySelectorAll("ground").forEach(node=>{
      const x=num(node,"x"),y=num(node,"y"),z=num(node,"z");
      const width=Math.max(1,num(node,"width",400)),depth=Math.max(1,num(node,"depth",400));
      const divisions=Math.round(clamp(num(node,"divisions",10),1,40));
      const fill=node.getAttribute("fill")||"#334155",stroke=node.getAttribute("stroke")||"#64748b",opacity=num(node,"opacity",1);
      for(let ix=0;ix<divisions;ix++)for(let iz=0;iz<divisions;iz++){
        const x0=x-width/2+width*ix/divisions,x1=x-width/2+width*(ix+1)/divisions;
        const z0=z-depth/2+depth*iz/divisions,z1=z-depth/2+depth*(iz+1)/divisions;
        // Winding faces toward the default camera after the scene's initial X tilt.
        const quad=[{x:x0,y,z:z0},{x:x1,y,z:z0},{x:x1,y,z:z1},{x:x0,y,z:z1}];
        pushFace(quad,fill,stroke,opacity,node.closest("pivotable"),node);
      }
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
    this._debugStats=debugStats;
    return objects;
  }
  _project(p,w,h,frame=null) {
    if(!isVector3(p)||!this.camera)return null;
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
  _outsideViewport(points,w,h,padding=2) {
    if(!Array.isArray(points)||points.length===0||points.some(p=>!p||!Number.isFinite(p.x)||!Number.isFinite(p.y)))return false;
    // A primitive can be rejected only when every projected vertex lies
    // beyond the same viewport plane. This is conservative for polygons
    // and polylines, including those that partially cross the viewport.
    return points.every(p=>p.x < -padding) ||
      points.every(p=>p.x > w+padding) ||
      points.every(p=>p.y < -padding) ||
      points.every(p=>p.y > h+padding);
  }
  _renderFailureOverlay(error) {
    const debug=this.querySelector(":scope > debug");
    if(!debug || debug.getAttribute("enabled")==="false" || !this.svg)return;
    const vb=this.svg.viewBox.baseVal,x=10,y=10,width=Math.max(220,Math.min(vb.width-20,700)),height=64;
    const panel=el("g",{"data-s3dvg-debug-error":"true","pointer-events":"none"});
    panel.append(el("rect",{x,y,width,height,rx:6,fill:"#450a0a",opacity:.96,stroke:"#f87171","stroke-width":1}));
    const title=el("text",{x:x+10,y:y+22,fill:"#fecaca","font-size":"12","font-family":"ui-monospace, monospace"});
    title.textContent="S3DVG RENDER ERROR";
    const detail=el("text",{x:x+10,y:y+44,fill:"#fff1f2","font-size":"11","font-family":"ui-monospace, monospace"});
    detail.textContent=String(error).slice(0,Math.max(20,Math.floor((width-20)/6.5)));
    panel.append(title,detail);this.svg.append(panel);
  }
  _renderDebugOverlay() {
    const debug=this.querySelector(":scope > debug");
    if(!debug || debug.getAttribute("enabled")==="false")return;
    const c=this.camera,dx=c.x-c.tx,dy=c.y-c.ty,dz=c.z-c.tz;
    const axis=(positive,negative,value)=>Math.abs(value)<1e-6?"—":value>0?positive:negative;
    const orientation={fb:axis("FRONT","BACK",dz),lr:axis("RIGHT","LEFT",dx),ud:axis("DOWN","UP",dy)};
    const show=(debug.getAttribute("show")||"orientation camera stats culling textures").toLowerCase().split(/[ ,]+/);
    const lines=[];
    if(show.includes("orientation"))lines.push("FB: "+orientation.fb+"   LR: "+orientation.lr+"   UD: "+orientation.ud);
    if(show.includes("camera"))lines.push("Camera: "+[c.x,c.y,c.z].map(v=>v.toFixed(1)).join(", ")+"  Target: "+[c.tx,c.ty,c.tz].map(v=>v.toFixed(1)).join(", "));
    if(show.includes("stats"))lines.push("Generated: "+(this._lastSceneCounts?.faces||0)+"  Render: "+(this._lastRenderedCount||0)+"  Time: "+(this._lastRenderDuration||0).toFixed(2)+" ms");
    if(show.includes("culling"))lines.push("Backface culled: "+(this._debugStats?.culled||0)+"  Chunk culled: "+(this._debugStats?.chunkCulled||0)+"  Off-screen: "+(this._lastFrustumCulled||0)+"  LOD: "+(this._lastMathLodStride||1)+"x");
    if(show.includes("textures"))lines.push("Textured faces: "+(this._debugStats?.textured||0)+"  Images: "+this._imagePreloads.size);
    if(show.includes("rotation"))lines.push("Scene rotation: "+[this.rotation.x,this.rotation.y,this.rotation.z].map(v=>(v*180/Math.PI).toFixed(1)+"°").join(", "));
    if(show.includes("diagnostics")){
      const recent=(this._diagnosticLog||[]).slice(-Math.max(1,Math.min(8,Number(debug.getAttribute("max-logs"))||4)));
      for(const entry of recent)lines.push(entry.level.toUpperCase()+": "+entry.message+(entry.detail?.error?" — "+String(entry.detail.error).slice(0,100):""));
      if(!recent.length)lines.push("Diagnostics: no messages yet");
    }
    if(!lines.length)return;
    const width=Math.max(210,...lines.map(line=>line.length*6.4+20)),height=lines.length*19+16;
    const pos=(debug.getAttribute("position")||"top-left").toLowerCase(),pad=10,vb=this.svg.viewBox.baseVal;
    const x=pos.includes("right")?vb.width-width-pad:pad,y=pos.includes("bottom")?vb.height-height-pad:pad;
    const panel=el("g",{"data-s3dvg-debug":"true","pointer-events":"none"});
    panel.append(el("rect",{x,y,width,height,rx:6,fill:debug.getAttribute("background")||"#0f172a",opacity:num(debug,"opacity",.88),stroke:"#94a3b8","stroke-width":.7}));
    lines.forEach((line,index)=>{const label=el("text",{x:x+9,y:y+19+index*19,fill:debug.getAttribute("color")||"#e2e8f0","font-size":debug.getAttribute("font-size")||"11","font-family":"ui-monospace, SFMono-Regular, Menlo, monospace"});label.textContent=line;panel.append(label);});
    this.svg.append(panel);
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
    const started=performance.now();
    try {
      this._renderUnsafe();
      this._lastRenderDuration=performance.now()-started;
      const now=performance.now();
      if(!this._lastRenderDiagnostic||now-this._lastRenderDiagnostic>=1000){
        this._lastRenderDiagnostic=now;
        this._diag("info","Render completed",{durationMs:Number((now-started).toFixed(2)),...(this._lastSceneCounts||{}),svgElements:this.svg?.querySelectorAll("*").length||0,imageTextures:this._lastTextureCount||0});
      }
    } catch(error) {
      this._diag("error","Render failed",{error:String(error),stack:error?.stack||""});
      this._renderFailureOverlay(error);
    }
  }
  _renderUnsafe() {
    if(!this.svg)return;
    const vb=this.svg.viewBox.baseVal,w=vb.width,h=vb.height;
    this.svg.querySelector('[data-s3dvg-debug="true"]')?.remove();
    const poolCursor={polygon:0,polyline:0,text:0};
    const acquire=(kind,attrs)=>{
      const pool=this._svgPools[kind],index=poolCursor[kind]++;
      const node=pool[index]||(pool[index]=el(kind));
      if(kind==="polygon"){
        node.setAttribute("points",attrs.points);
        node.setAttribute("fill",attrs.fill);
        node.setAttribute("stroke",attrs.stroke);
        node.setAttribute("stroke-width",String(attrs["stroke-width"]));
        node.setAttribute("stroke-linejoin","round");
        node.setAttribute("opacity",String(attrs.opacity));
        if(attrs.filter)node.setAttribute("filter",attrs.filter);
        else if(node._s3dvgHadFilter)node.removeAttribute("filter");
        if(attrs["stroke-dasharray"])node.setAttribute("stroke-dasharray",attrs["stroke-dasharray"]);
        else if(node._s3dvgHadDash)node.removeAttribute("stroke-dasharray");
        if(attrs["data-drag-index"]!==undefined){
          node.setAttribute("data-drag-index",String(attrs["data-drag-index"]));
          node.setAttribute("style","cursor:grab");
        }else if(node._s3dvgHadDrag){
          node.removeAttribute("data-drag-index");node.removeAttribute("style");
        }
        node._s3dvgHadFilter=!!attrs.filter;
        node._s3dvgHadDash=!!attrs["stroke-dasharray"];
        node._s3dvgHadDrag=attrs["data-drag-index"]!==undefined;
        return node;
      }
      for(const attribute of [...node.attributes])node.removeAttribute(attribute.name);
      for(const [name,value] of Object.entries(attrs))node.setAttribute(name,String(value));
      if(kind==="text")node.textContent="";
      return node;
    };
    const c=this.camera,forward=normalize({x:c.tx-c.x,y:c.ty-c.y,z:c.tz-c.z});
    const upReference=Math.abs(forward.y)>.999?{x:0,y:0,z:1}:{x:0,y:-1,z:0};
    const right=normalize(cross(upReference,forward));
    const down=normalize(cross(right,forward));
    const projection={c,forward,right,down,focal:(h/2)/Math.tan(rad(c.fov)/2)};
    const projectedVertexCache=new WeakMap();
    const projectVertex=p=>{
      if(projectedVertexCache.has(p))return projectedVertexCache.get(p);
      const screen=this._project(p,w,h,projection);
      projectedVertexCache.set(p,screen);
      return screen;
    };
    const output=document.createDocumentFragment();
    this._lastMathLodStride=1;
    const faces=this._scene();
    if(faces.length>1)faces.sort((a,b)=>a.depth-b.depth);
    let sceneFaceCount=0,sceneLineCount=0,sceneTextCount=0;
    for(const item of faces){
      if(item.isLine)sceneLineCount++;
      else if(item.isText)sceneTextCount++;
      else sceneFaceCount++;
    }
    this._lastRenderFaceCount=sceneFaceCount;
    this._lastSceneCounts={objects:faces.length,faces:sceneFaceCount,lines:sceneLineCount,text:sceneTextCount};
    const defs=el("defs");
    // Rebuild definitions while keeping the outer SVG defs node stable.
    const sourceDefs=this.querySelector(":scope > defs");
    if(sourceDefs){for(const child of sourceDefs.childNodes){const clone=cloneSVGNode(child);if(clone)defs.append(clone);}}
    const textureGroups=new Map();
    let textureIndex=0;
    this._dragOwners=[];
    this._lastFrustumCulled=0;
    this._lastRenderedCount=0;
    for(const item of faces){
      if(item.isLine){
        const pts=item.vertices.map(projectVertex);
        if(pts.some(p=>!p))continue;
        if(this._outsideViewport(pts,w,h)){this._lastFrustumCulled++;continue;}
        output.append(acquire("polyline",{points:pts.map(p=>p.x.toFixed(2)+","+p.y.toFixed(2)).join(" "),fill:"none",stroke:item.stroke,"stroke-width":item.strokeWidth,opacity:item.opacity,"stroke-linecap":"round","stroke-linejoin":"round"}));
        this._lastRenderedCount++;
        continue;
      }
      if(item.isText){
        const screen=this._project(item.point,w,h,projection);
        if(!screen)continue;
        const textPadding=Math.max(2,Number(item.size)||24);
        if(screen.x < -textPadding || screen.x > w+textPadding || screen.y < -textPadding || screen.y > h+textPadding){this._lastFrustumCulled++;continue;}
        const label=acquire("text",{x:screen.x,y:screen.y,fill:item.fill,"font-size":item.size,"text-anchor":item.anchor,"dominant-baseline":"middle","pointer-events":"none"});
        label.textContent=item.text;
        output.append(label);
        this._lastRenderedCount++;
        continue;
      }
      const pts=item.vertices.map(p=>this._project(p,w,h,projection));
      if(pts.some(p=>!p))continue;
      if(this._outsideViewport(pts,w,h)){this._lastFrustumCulled++;continue;}
      const pointString=pts.map(p=>`${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(" ");
      const attrs={points:pointString,fill:item.fill,stroke:item.stroke==="seamless"?item.fill:item.stroke,"stroke-width":item.stroke==="seamless"?.8:1.2,"stroke-linejoin":"round",opacity:item.opacity};
      if(item.filter)attrs.filter=item.filter;
      if(item.dash)attrs["stroke-dasharray"]=item.dash;
      if(item.owner&&item.owner.getAttribute("enabled")==="true"){
        const index=this._dragOwners.push(item.owner)-1;
        attrs["data-drag-index"]=index;
        attrs.style="cursor:grab";
      }
      const polygon=acquire("polygon",attrs);
      output.append(polygon);
      this._lastRenderedCount++;
      if(item.texture?.src&&["sphere","mesh","cube"].includes(item.texture.shapeType)&&item.texture.uv?.length===item.vertices.length){
        let preload=this._imagePreloads.get(item.texture.src);
        if(!preload){
          preload=new Image();preload.decoding="async";this._imagePreloads.set(item.texture.src,preload);
          preload.onload=()=>{this._diag("info","Image texture loaded",{src:item.texture.src,width:preload.naturalWidth,height:preload.naturalHeight});this._scheduleRender();};
          preload.onerror=()=>{this._diag("error","Image texture failed to load",{src:item.texture.src});this.dispatchEvent(new CustomEvent("s3dvg-image-error",{detail:{src:item.texture.src},bubbles:true}));};
          preload.src=item.texture.src;
        }
        if(preload.complete&&preload.naturalWidth){
          if(!preload._s3dvgLoadEventSent){preload._s3dvgLoadEventSent=true;this.dispatchEvent(new CustomEvent("s3dvg-image-load",{detail:{src:item.texture.src},bubbles:true}));}
          const iw=preload.naturalWidth,ih=preload.naturalHeight;
          const triangles=Array.from({length:Math.max(0,item.vertices.length-2)},(_,i)=>[0,i+1,i+2]);
          for(const indices of triangles){
            const uv=indices.map(index=>({...item.texture.uv[index]}));
            if(item.texture.shapeType==="sphere"){for(let i=1;i<3;i++){while(uv[i].u-uv[0].u>.5)uv[i].u-=1;while(uv[i].u-uv[0].u<-.5)uv[i].u+=1;}}
            const src=uv.map(p=>({x:p.u*iw,y:p.v*ih})),dst=indices.map(index=>pts[index]);
            const dx1=src[1].x-src[0].x,dy1=src[1].y-src[0].y,dx2=src[2].x-src[0].x,dy2=src[2].y-src[0].y;
            const det=dx1*dy2-dx2*dy1;if(Math.abs(det)<1e-8)continue;
            const sx1=dst[1].x-dst[0].x,sy1=dst[1].y-dst[0].y,sx2=dst[2].x-dst[0].x,sy2=dst[2].y-dst[0].y;
            const a=(sx1*dy2-sx2*dy1)/det,c=(dx1*sx2-dx2*sx1)/det,b=(sy1*dy2-sy2*dy1)/det,d=(dx1*sy2-dx2*sy1)/det;
            const e=dst[0].x-a*src[0].x-c*src[0].y,f=dst[0].y-b*src[0].x-d*src[0].y;
            const clipId=`s3dvg-texture-clip-${textureIndex++}`;
            const clip=el("clipPath",{id:clipId,clipPathUnits:"userSpaceOnUse"});
            clip.append(el("polygon",{points:src.map(p=>`${p.x.toFixed(4)},${p.y.toFixed(4)}`).join(" ")}));
            defs.append(clip);
            // Apply the affine transform to a group so the image and its
            // UV-space clip path share exactly the same coordinate system.
            const mapped=el("g",{transform:`matrix(${a} ${b} ${c} ${d} ${e} ${f})`,"clip-path":`url(#${clipId})`});
            // Sphere longitude wraps at the UV seam. Repeat the source image
            // horizontally so triangles crossing u=0/1 never expose empty
            // space or appear as detached fragments.
            const offsets=item.texture.shapeType==="sphere"?[-iw,0,iw]:[0];
            for(const imageX of offsets){
              const image=el("image",{x:imageX,y:0,width:iw,height:ih,opacity:item.texture.opacity,preserveAspectRatio:"none"});
              image.setAttribute("href",item.texture.src);image.setAttributeNS("http://www.w3.org/1999/xlink","xlink:href",item.texture.src);
              mapped.append(image);
            }
            output.append(mapped);
          }
        }
        continue;
      }
      if(!item.texture?.src)continue;
      const key=item.texture.groupKey||item.texture.src;
      let group=textureGroups.get(key);
      if(!group){
        group={src:item.texture.src,fit:item.texture.fit,opacity:item.texture.opacity,shapeType:item.texture.shapeType,polygons:[],points:[]};
        textureGroups.set(key,group);
      }
      group.polygons.push(polygon);
      group.points.push(...pts);
    }

    // One SVG pattern per shape-side, not one clip path and image-use per
    // triangle. Every face in the group shares the same screen-space texture.
    this._lastTextureCount=textureGroups.size;
    for(const group of textureGroups.values()){
      let preload=this._imagePreloads.get(group.src);
      if(!preload){
        preload=new Image();
        preload.decoding="async";
        this._imagePreloads.set(group.src,preload);
        preload.onload=()=>{this._diag("info","Image texture loaded",{src:group.src,width:preload.naturalWidth,height:preload.naturalHeight});this._scheduleRender();};
        preload.onerror=()=>{this._diag("error","Image texture failed to load",{src:group.src});this.dispatchEvent(new CustomEvent("s3dvg-image-error",{detail:{src:group.src},bubbles:true}));};
        preload.src=group.src;
      }
      if(!preload.complete||!preload.naturalWidth)continue;
      if(!preload._s3dvgLoadEventSent){
        preload._s3dvgLoadEventSent=true;
        this.dispatchEvent(new CustomEvent("s3dvg-image-load",{detail:{src:group.src},bubbles:true}));
      }
      const xs=group.points.map(p=>p.x),ys=group.points.map(p=>p.y);
      const x=Math.min(...xs),y=Math.min(...ys);
      const bw=Math.max(1,Math.max(...xs)-x),bh=Math.max(1,Math.max(...ys)-y);
      const iw=preload.naturalWidth,ih=preload.naturalHeight;
      let sx,sy,tx=x,ty=y;
      if(group.fit==="stretch"){
        sx=bw/iw;sy=bh/ih;
      }else{
        const scale=group.fit==="contain"?Math.min(bw/iw,bh/ih):Math.max(bw/iw,bh/ih);
        sx=sy=scale;
        tx+=(bw-iw*scale)/2;
        ty+=(bh-ih*scale)/2;
      }
      const patternId=`s3dvg-texture-${textureIndex++}`;
      const isFaceMappedShape=group.shapeType==="cube";
      const preserveAspectRatio=group.fit==="stretch"?"none":group.fit==="contain"?"xMidYMid meet":"xMidYMid slice";
      const pattern=isFaceMappedShape
        ?el("pattern",{id:patternId,patternUnits:"objectBoundingBox",patternContentUnits:"objectBoundingBox",x:0,y:0,width:1,height:1})
        :el("pattern",{id:patternId,patternUnits:"userSpaceOnUse",patternContentUnits:"userSpaceOnUse",x,y,width:bw,height:bh});
      const image=isFaceMappedShape
        ?el("image",{x:0,y:0,width:1,height:1,opacity:group.opacity,preserveAspectRatio})
        :el("image",{x:tx,y:ty,width:iw*sx,height:ih*sy,opacity:group.opacity,preserveAspectRatio:"none"});
      image.setAttribute("href",group.src);
      image.setAttributeNS("http://www.w3.org/1999/xlink","xlink:href",group.src);
      pattern.append(image);
      defs.append(pattern);
      for(const polygon of group.polygons)polygon.setAttribute("fill",`url(#${patternId})`);
    }
    this._defsLayer.replaceChildren(...defs.childNodes);
    this._sceneLayer.replaceChildren(output);
    this._renderDebugOverlay();
    this.dispatchEvent(new CustomEvent("s3dvg-render",{bubbles:true}));
  }
}
if(!customElements.get("s3d-vg")) customElements.define("s3d-vg",S3DVG);
window.S3DVG = S3DVG;
