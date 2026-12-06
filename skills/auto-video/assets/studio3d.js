/* Reusable Single-Take Three.js Cinema Rig for agy-auto-video (Mode: 3d / hybrid)
 * Requires window.THREE (three@0.149.0, auto-injected by build.py when Mode: 3d or Studio3D is used).
 * Provides:
 *   - Deterministic hf-seek rendering via ExplainerStage (preserveDrawingBuffer: true, zero async loaders)
 *   - Procedural studio softbox PMREM HDRI reflections + safe anti-whiteout ACES Filmic bloom composer
 *   - Synchronous base64 IEEE-754 Float32 / Uint16 / Uint32 BufferGeometry loader (window.STUDIO_ASSETS)
 *   - PBR material presets + HiDPI matte CanvasTexture plaques with <= 8 deg lens-facing & caption-safe clamping
 *   - Smooth C2 camera keyframe spline + multi-act handoff registry
 */
(function (global) {
  "use strict";
  if (global.Studio3D) return;

  function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function smoothstep(a, b, x) {
    if (a === b) return x < a ? 0 : 1;
    const u = clamp((x - a) / (b - a), 0, 1);
    return u * u * (3 - 2 * u);
  }
  function smootherstep(a, b, x) {
    if (a === b) return x < a ? 0 : 1;
    const u = clamp((x - a) / (b - a), 0, 1);
    return u * u * u * (u * (u * 6 - 15) + 10);
  }
  function env(t, t0, t1, fi, fo) {
    if (t <= t0 || t >= t1) return 0;
    const up = fi > 0 ? smoothstep(t0, t0 + fi, t) : 1;
    const dn = fo > 0 ? 1 - smoothstep(t1 - fo, t1, t) : 1;
    return up * dn;
  }
  function seededRng(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shakeVec(t, tTrigger, amp, dur) {
    const dt = t - tTrigger;
    if (dt < 0 || dt > dur) return { x: 0, y: 0, z: 0, roll: 0 };
    const a = amp * Math.pow(1 - dt / dur, 2.2);
    return {
      x: (Math.sin(dt * 59.3) * 0.65 + Math.cos(dt * 97.1) * 0.35) * a,
      y: (Math.cos(dt * 67.7) * 0.65 + Math.sin(dt * 113.5) * 0.35) * a * 0.85,
      z: Math.sin(dt * 43.9) * a * 0.4,
      roll: Math.sin(dt * 51.2) * a * 0.08,
    };
  }

  function decodeBytes(b64) {
    const bin = typeof global.atob === "function" ? global.atob(b64) : Buffer.from(b64, "base64").toString("binary");
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  function toF32(arr) {
    if (!arr) return null;
    if (arr instanceof Float32Array) return arr;
    return typeof arr === "string" ? new Float32Array(decodeBytes(arr)) : new Float32Array(arr);
  }

  function buildGeo(spec) {
    const THREE = global.THREE;
    if (!THREE) throw new Error("Studio3D requires window.THREE loaded first");
    if (!spec) throw new Error("Studio3D.buildGeo: missing mesh spec");
    if (spec.isBufferGeometry) return spec;
    const geo = new THREE.BufferGeometry();
    const pos = toF32(spec.positions || spec.pos || spec.v);
    if (!pos) throw new Error("Studio3D.buildGeo: missing positions");
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const vCount = pos.length / 3;
    const nrm = toF32(spec.normals || spec.nrm || spec.n);
    if (nrm && nrm.length === pos.length) geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
    const uvs = toF32(spec.uvs || spec.uv);
    if (uvs && uvs.length === vCount * 2) geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    const idxRaw = spec.indices || spec.idx || spec.f;
    if (idxRaw) {
      let idx;
      if (idxRaw instanceof Uint32Array || idxRaw instanceof Uint16Array) idx = idxRaw;
      else if (typeof idxRaw === "string") {
        idx = (spec.indexType === "u32" || (spec.indexType !== "u16" && vCount > 65535))
          ? new Uint32Array(decodeBytes(idxRaw))
          : new Uint16Array(decodeBytes(idxRaw));
      } else {
        idx = vCount > 65535 ? new Uint32Array(idxRaw) : new Uint16Array(idxRaw);
      }
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    if (!geo.attributes.normal) geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }

  function loadAsset(name, bag) {
    const store = bag || global.STUDIO_ASSETS || {};
    if (!store[name]) throw new Error("Studio3D.loadAsset: missing asset '" + name + "'");
    return buildGeo(store[name]);
  }

  function _catmull(p0, p1, p2, p3, u) {
    const u2 = u * u, u3 = u2 * u;
    return 0.5 * (
      (2 * p1)
      + (-p0 + p2) * u
      + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2
      + (-p0 + 3 * p1 - 3 * p2 + p3) * u3
    );
  }

  function cameraSpline(keyframes, opts) {
    const kfs = (keyframes || []).slice().sort(function (a, b) { return a.t - b.t; });
    const useCatmull = (opts && opts.mode === "catmull") || (kfs.some(function (k) { return k.mode === "catmull"; }));
    return function samplePose(t) {
      if (!kfs.length) return { pos: [0, 1.2, 7.5], target: [0, 0, 0], fov: 42, roll: 0 };
      if (t <= kfs[0].t) return kfs[0];
      if (t >= kfs[kfs.length - 1].t) return kfs[kfs.length - 1];
      let i = 0;
      while (i < kfs.length - 2 && t >= kfs[i + 1].t) i++;
      const a = kfs[i], b = kfs[i + 1];
      const rawU = clamp((t - a.t) / Math.max(1e-5, b.t - a.t), 0, 1);
      const easeType = b.ease || a.ease;
      let u;
      if (easeType === "linear") {
        u = rawU;
      } else if (easeType === "expo") {
        u = rawU < 0.5 ? 0.5 * Math.pow(2, 20 * rawU - 10) : 1 - 0.5 * Math.pow(2, -20 * rawU + 10);
      } else if (easeType === "whip") {
        u = rawU < 0.5 ? 16 * Math.pow(rawU, 5) : 1 - Math.pow(-2 * rawU + 2, 5) * 0.5;
      } else if (easeType === "overshoot") {
        const base = rawU < 0.5 ? 16 * Math.pow(rawU, 5) : 1 - Math.pow(-2 * rawU + 2, 5) * 0.5;
        const ring = Math.sin(rawU * Math.PI * 2.5) * Math.exp(-rawU * 4.8) * 0.055 * smoothstep(0.35, 0.7, rawU) * (1 - smoothstep(0.92, 1.0, rawU));
        u = base + ring;
      } else {
        u = useCatmull ? rawU : smootherstep(0, 1, rawU);
      }
      if (useCatmull && kfs.length >= 3 && easeType !== "whip" && easeType !== "overshoot") {
        const k0 = kfs[Math.max(0, i - 1)];
        const k3 = kfs[Math.min(kfs.length - 1, i + 2)];
        const su = smoothstep(0, 1, rawU);
        return {
          pos: [
            _catmull(k0.pos[0], a.pos[0], b.pos[0], k3.pos[0], u),
            _catmull(k0.pos[1], a.pos[1], b.pos[1], k3.pos[1], u),
            _catmull(k0.pos[2], a.pos[2], b.pos[2], k3.pos[2], u),
          ],
          target: [
            _catmull(k0.target[0], a.target[0], b.target[0], k3.target[0], u),
            _catmull(k0.target[1], a.target[1], b.target[1], k3.target[1], u),
            _catmull(k0.target[2], a.target[2], b.target[2], k3.target[2], u),
          ],
          fov: lerp(a.fov || 42, b.fov || 42, su),
          roll: lerp(a.roll || 0, b.roll || 0, su),
        };
      }
      return {
        pos: [lerp(a.pos[0], b.pos[0], u), lerp(a.pos[1], b.pos[1], u), lerp(a.pos[2], b.pos[2], u)],
        target: [lerp(a.target[0], b.target[0], u), lerp(a.target[1], b.target[1], u), lerp(a.target[2], b.target[2], u)],
        fov: lerp(a.fov || 42, b.fov || 42, u),
        roll: lerp(a.roll || 0, b.roll || 0, u),
      };
    };
  }

  function blendPoses(pA, pB, k) {
    const u = smootherstep(0, 1, k);
    return {
      pos: [lerp(pA.pos[0], pB.pos[0], u), lerp(pA.pos[1], pB.pos[1], u), lerp(pA.pos[2], pB.pos[2], u)],
      target: [lerp(pA.target[0], pB.target[0], u), lerp(pA.target[1], pB.target[1], u), lerp(pA.target[2], pB.target[2], u)],
      fov: lerp(pA.fov || 42, pB.fov || 42, u),
      roll: lerp(pA.roll || 0, pB.roll || 0, u),
    };
  }

  function buildStudioEnvMap(THREE, renderer, isWarm) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(isWarm ? 0x090705 : 0x060d1d);
    function softbox(hex, intensity, w, h, pos, look) {
      const m = new THREE.Mesh(
        new THREE.PlaneGeometry(w, h),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(intensity), side: THREE.DoubleSide, toneMapped: false })
      );
      m.position.set(pos[0], pos[1], pos[2]);
      m.lookAt(look[0], look[1], look[2]);
      envScene.add(m);
    }
    if (isWarm) {
      softbox(0xfff1d6, 2.05, 24, 16, [0, 18, 2], [0, 0, 0]);
      softbox(0xdca74c, 1.75, 9, 24, [-16, 6, 10], [0, 0, 0]);
      softbox(0xf0e4cb, 1.55, 9, 24, [16, 6, 8], [0, 0, 0]);
      softbox(0xb88635, 1.25, 22, 10, [0, 8, -18], [0, 0, 0]);
    } else {
      softbox(0xdbeafe, 2.8, 26, 18, [0, 18, 2], [0, 0, 0]);
      softbox(0x38bdf8, 2.4, 8, 24, [-16, 5, 10], [0, 0, 0]);
      softbox(0xfde68a, 2.0, 8, 24, [16, 6, 8], [0, 0, 0]);
      softbox(0x60a5fa, 2.2, 22, 10, [0, 8, -18], [0, 0, 0]);
    }
    const rt = pmrem.fromScene(envScene, 0.035);
    pmrem.dispose();
    return rt.texture;
  }

  function createMaterials(THREE, envMap) {
    return {
      titaniumBrushed: function (o) { return new THREE.MeshStandardMaterial(Object.assign({ color: 0x9aa5b4, metalness: 0.9, roughness: 0.26, envMap: envMap, envMapIntensity: 1.4 }, o)); },
      titaniumDark: function (o) { return new THREE.MeshStandardMaterial(Object.assign({ color: 0x263040, metalness: 0.86, roughness: 0.32, envMap: envMap, envMapIntensity: 1.25 }, o)); },
      chromeMirror: function (o) { return new THREE.MeshStandardMaterial(Object.assign({ color: 0xeaf2fb, metalness: 0.96, roughness: 0.12, envMap: envMap, envMapIntensity: 1.65 }, o)); },
      mattePlaque: function (o) { return new THREE.MeshStandardMaterial(Object.assign({ color: 0xffffff, metalness: 0.04, roughness: 0.92, envMapIntensity: 0.25 }, o)); },
      sapphireGlass: function (o) { return new THREE.MeshPhysicalMaterial(Object.assign({ color: 0x60a5fa, emissive: 0x0b2948, emissiveIntensity: 0.45, metalness: 0.1, roughness: 0.09, transparent: true, opacity: 0.72, clearcoat: 1.0, envMap: envMap, envMapIntensity: 1.5 }, o)); },
      vaultGold: function (o) { return new THREE.MeshStandardMaterial(Object.assign({ color: 0xfbbf24, emissive: 0x451a03, emissiveIntensity: 0.3, metalness: 0.9, roughness: 0.22, envMap: envMap, envMapIntensity: 1.5 }, o)); },
      imperialGold: function (o) { return new THREE.MeshStandardMaterial(Object.assign({ color: 0xd9a84e, emissive: 0x1c0f02, emissiveIntensity: 0.14, metalness: 0.90, roughness: 0.24, envMap: envMap, envMapIntensity: 1.38 }, o)); },
      obsidianLacquer: function (o) { return new THREE.MeshPhysicalMaterial(Object.assign({ color: 0x07070b, emissive: 0x020204, emissiveIntensity: 0.06, metalness: 0.55, roughness: 0.20, clearcoat: 0.72, clearcoatRoughness: 0.14, envMap: envMap, envMapIntensity: 0.95 }, o)); },
      cinnabarSeal: function (o) { return new THREE.MeshStandardMaterial(Object.assign({ color: 0x8f1d14, emissive: 0x160302, emissiveIntensity: 0.12, metalness: 0.34, roughness: 0.44, envMap: envMap, envMapIntensity: 0.72 }, o)); },
      emeraldCore: function (o) { return new THREE.MeshStandardMaterial(Object.assign({ color: 0x10b981, emissive: 0x10b981, emissiveIntensity: 1.2, metalness: 0.5, roughness: 0.24, envMap: envMap, envMapIntensity: 1.2 }, o)); },
      emissiveGlow: function (hex, intensity, o) { return new THREE.MeshBasicMaterial(Object.assign({ color: new THREE.Color(hex).multiplyScalar(intensity === undefined ? 1.5 : intensity), toneMapped: false }, o)); },
    };
  }

  function createBloomComposer(THREE, renderer, W, H, opts) {
    opts = opts || {};
    const isWebGL2 = renderer.capabilities.isWebGL2;
    const canFloat = (isWebGL2 && renderer.extensions.has("EXT_color_buffer_float")) || renderer.extensions.has("EXT_color_buffer_half_float");
    const rtType = canFloat ? THREE.HalfFloatType : THREE.UnsignedByteType;
    function makeRT(w, h, depth, samples) {
      const rt = new THREE.WebGLRenderTarget(w, h, { type: rtType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: Boolean(depth), stencilBuffer: false });
      if (isWebGL2 && samples > 0 && canFloat) rt.samples = samples;
      return rt;
    }
    const rtScene = makeRT(W, H, true, 4);
    const w1 = Math.max(1, Math.floor(W / 2)), h1 = Math.max(1, Math.floor(H / 2));
    const rtBright = makeRT(w1, h1, false, 0), rtBlurH = makeRT(w1, h1, false, 0), rtBlurV = makeRT(w1, h1, false, 0);
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadVert = "varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }";

    const matBright = new THREE.ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: "uniform sampler2D tDiffuse; uniform float uThreshold; varying vec2 vUv; void main(){ vec3 c=texture2D(tDiffuse,vUv).rgb; float br=max(c.r,max(c.g,c.b)); float w=max(0.0,br-uThreshold)/max(br,1e-4); gl_FragColor=vec4(c*w,1.0); }",
      uniforms: { tDiffuse: { value: rtScene.texture }, uThreshold: { value: opts.threshold === undefined ? 1.05 : opts.threshold } },
      depthTest: false, depthWrite: false,
    });
    const matBlur = new THREE.ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: "uniform sampler2D tDiffuse; uniform vec2 uStep; varying vec2 vUv; void main(){ vec3 s=texture2D(tDiffuse,vUv).rgb*0.227027; s+=texture2D(tDiffuse,vUv+uStep*1.384615).rgb*0.316216; s+=texture2D(tDiffuse,vUv-uStep*1.384615).rgb*0.316216; s+=texture2D(tDiffuse,vUv+uStep*3.230769).rgb*0.070270; s+=texture2D(tDiffuse,vUv-uStep*3.230769).rgb*0.070270; gl_FragColor=vec4(s,1.0); }",
      uniforms: { tDiffuse: { value: null }, uStep: { value: new THREE.Vector2(1 / w1, 0) } },
      depthTest: false, depthWrite: false,
    });
    const matComp = new THREE.ShaderMaterial({
      vertexShader: quadVert,
      fragmentShader: [
        "uniform sampler2D tScene; uniform sampler2D tBloom; uniform float uStrength; uniform float uExposure; uniform float uVignette;",
        "uniform float uAnamorphic; uniform float uChromatic; uniform float uGrain; uniform float uTiltShift; uniform float uFocusY; uniform float uFocusBand; uniform float uTime; uniform vec2 uRes;",
        "uniform float uRadialBlur; uniform float uFlash; uniform vec2 uFlarePos; uniform float uFlareIntensity; uniform vec3 uFlareColor; uniform vec2 uMotionBlur;",
        "varying vec2 vUv;",
        "float hash21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }",
        "vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0); }",
        "vec3 toSRGB(vec3 c){ return mix(c*12.92, 1.055*pow(max(c,vec3(0.0)),vec3(1.0/2.4))-0.055, step(vec3(0.0031308),c)); }",
        "vec3 sampleScene(vec2 uv){",
        "  vec3 res = texture2D(tScene, uv).rgb;",
        "  if (uChromatic > 0.0005) {",
        "    vec2 ca = (uv - 0.5) * uChromatic * 0.012;",
        "    res = vec3(texture2D(tScene, uv + ca).r, res.g, texture2D(tScene, uv - ca).b);",
        "  }",
        "  return res;",
        "}",
        "void main(){",
        "  vec3 base = sampleScene(vUv);",
        "  if (dot(uMotionBlur, uMotionBlur) > 0.0000008) {",
        "    vec2 mb = clamp(uMotionBlur, vec2(-0.055), vec2(0.055));",
        "    vec3 accMb = base * 0.24;",
        "    accMb += (sampleScene(clamp(vUv + mb * 0.16, vec2(0.001), vec2(0.999))) + sampleScene(clamp(vUv - mb * 0.16, vec2(0.001), vec2(0.999)))) * 0.20;",
        "    accMb += (sampleScene(clamp(vUv + mb * 0.32, vec2(0.001), vec2(0.999))) + sampleScene(clamp(vUv - mb * 0.32, vec2(0.001), vec2(0.999)))) * 0.12;",
        "    accMb += (sampleScene(clamp(vUv + mb * 0.48, vec2(0.001), vec2(0.999))) + sampleScene(clamp(vUv - mb * 0.48, vec2(0.001), vec2(0.999)))) * 0.06;",
        "    base = accMb;",
        "  }",
        "  if (uRadialBlur > 0.001) {",
        "    vec2 dir = vUv - 0.5;",
        "    vec3 rb = base * 0.30;",
        "    rb += sampleScene(vUv - dir * (0.018 * uRadialBlur)) * 0.24;",
        "    rb += sampleScene(vUv - dir * (0.038 * uRadialBlur)) * 0.20;",
        "    rb += sampleScene(vUv - dir * (0.062 * uRadialBlur)) * 0.16;",
        "    rb += sampleScene(vUv - dir * (0.090 * uRadialBlur)) * 0.10;",
        "    base = mix(base, rb, clamp(uRadialBlur * 1.1, 0.0, 1.0));",
        "  }",
        "  if (uTiltShift > 0.001) {",
        "    float blurAmt = smoothstep(uFocusBand, 0.56, abs(vUv.y - uFocusY)) * uTiltShift;",
        "    if (blurAmt > 0.005) {",
        "      vec2 px = (blurAmt * 7.5) / max(uRes, vec2(1.0));",
        "      vec3 acc = base * 0.20;",
        "      acc += sampleScene(vUv + vec2(px.x, 0.0)) * 0.10;",
        "      acc += sampleScene(vUv - vec2(px.x, 0.0)) * 0.10;",
        "      acc += sampleScene(vUv + vec2(0.0, px.y)) * 0.10;",
        "      acc += sampleScene(vUv - vec2(0.0, px.y)) * 0.10;",
        "      acc += sampleScene(vUv + vec2(px.x, px.y) * 0.72) * 0.10;",
        "      acc += sampleScene(vUv + vec2(-px.x, px.y) * 0.72) * 0.10;",
        "      acc += sampleScene(vUv + vec2(px.x, -px.y) * 0.72) * 0.10;",
        "      acc += sampleScene(vUv + vec2(-px.x, -px.y) * 0.72) * 0.10;",
        "      base = mix(base, acc, clamp(blurAmt * 1.15, 0.0, 1.0));",
        "    }",
        "  }",
        "  vec3 hdr = base + uStrength * texture2D(tBloom, vUv).rgb;",
        "  if (uAnamorphic > 0.001) {",
        "    vec3 st = texture2D(tBloom, vUv).rgb * 0.28;",
        "    st += (texture2D(tBloom, vUv + vec2(0.018, 0.0)).rgb + texture2D(tBloom, vUv - vec2(0.018, 0.0)).rgb) * 0.22;",
        "    st += (texture2D(tBloom, vUv + vec2(0.042, 0.0)).rgb + texture2D(tBloom, vUv - vec2(0.042, 0.0)).rgb) * 0.14;",
        "    st += (texture2D(tBloom, vUv + vec2(0.078, 0.0)).rgb + texture2D(tBloom, vUv - vec2(0.078, 0.0)).rgb) * 0.08;",
        "    hdr += st * vec3(0.92, 0.98, 1.18) * uAnamorphic * 0.85;",
        "  }",
        "  if (uFlareIntensity > 0.001) {",
        "    float asp = max(0.5, uRes.x / max(1.0, uRes.y));",
        "    vec2 dp = (vUv - uFlarePos) * vec2(asp, 1.0);",
        "    float r = length(dp);",
        "    float core = exp(-r * 38.0) * 1.45 + exp(-r * 9.5) * 0.34;",
        "    float hx = exp(-abs(dp.y) * 210.0) * exp(-abs(dp.x) * 6.5);",
        "    float vy = exp(-abs(dp.x) * 210.0) * exp(-abs(dp.y) * 9.0);",
        "    hdr += uFlareColor * (core + hx * 0.95 + vy * 0.72) * uFlareIntensity;",
        "  }",
        "  vec2 d = vUv - 0.5; hdr *= clamp(1.0 - uVignette * dot(d, d) * 1.7, 0.58, 1.0);",
        "  if (uFlash > 0.001) {",
        "    hdr += vec3(1.15, 1.08, 0.96) * uFlash * 2.4;",
        "  }",
        "  if (uGrain > 0.001) {",
        "    float g = (hash21(vUv * uRes + vec2(floor(uTime * 30.0) * 19.3, 7.1)) - 0.5) * uGrain * 0.042;",
        "    hdr = max(hdr + vec3(g), vec3(0.0));",
        "  }",
        "  gl_FragColor = vec4(toSRGB(aces(hdr * uExposure)), 1.0);",
        "}"
      ].join("\n"),
      uniforms: {
        tScene: { value: rtScene.texture },
        tBloom: { value: rtBlurV.texture },
        uStrength: { value: opts.bloomStrength === undefined ? 0.42 : opts.bloomStrength },
        uExposure: { value: opts.exposure === undefined ? 1.0 : opts.exposure },
        uVignette: { value: opts.vignette === undefined ? 0.22 : opts.vignette },
        uAnamorphic: { value: opts.anamorphic === undefined ? 0.0 : opts.anamorphic },
        uChromatic: { value: opts.chromatic === undefined ? 0.0 : opts.chromatic },
        uGrain: { value: opts.grain === undefined ? 0.0 : opts.grain },
        uTiltShift: { value: opts.tiltShift === undefined ? 0.0 : opts.tiltShift },
        uFocusY: { value: opts.focusY === undefined ? 0.5 : opts.focusY },
        uFocusBand: { value: opts.focusBand === undefined ? 0.18 : opts.focusBand },
        uRadialBlur: { value: opts.radialBlur === undefined ? 0.0 : opts.radialBlur },
        uFlash: { value: opts.flash === undefined ? 0.0 : opts.flash },
        uFlarePos: { value: new THREE.Vector2(0.5, 0.5) },
        uFlareIntensity: { value: 0.0 },
        uFlareColor: { value: new THREE.Color(0xF6D38A) },
        uMotionBlur: { value: new THREE.Vector2(0.0, 0.0) },
        uTime: { value: 0.0 },
        uRes: { value: new THREE.Vector2(W, H) },
      },
      depthTest: false, depthWrite: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), matBright);
    const postScene = new THREE.Scene();
    postScene.add(quad);

    return {
      params: {
        threshold: matBright.uniforms.uThreshold.value,
        bloomStrength: matComp.uniforms.uStrength.value,
        exposure: matComp.uniforms.uExposure.value,
        vignette: matComp.uniforms.uVignette.value,
        anamorphic: matComp.uniforms.uAnamorphic.value,
        chromatic: matComp.uniforms.uChromatic.value,
        grain: matComp.uniforms.uGrain.value,
        tiltShift: matComp.uniforms.uTiltShift.value,
        focusY: matComp.uniforms.uFocusY.value,
        focusBand: matComp.uniforms.uFocusBand.value,
        radialBlur: matComp.uniforms.uRadialBlur.value,
        flash: matComp.uniforms.uFlash.value,
        flareIntensity: 0.0,
        flarePos: [0.5, 0.5],
        flareColor: 0xF6D38A,
        motionBlur: [0.0, 0.0],
        shutter: opts.shutter === undefined ? 0.0 : opts.shutter,
      },
      render: function (scene, camera, tc) {
        renderer.setRenderTarget(rtScene);
        renderer.clear();
        renderer.render(scene, camera);
        matBright.uniforms.uThreshold.value = this.params.threshold;
        quad.material = matBright;
        renderer.setRenderTarget(rtBright);
        renderer.render(postScene, ortho);
        quad.material = matBlur;
        matBlur.uniforms.tDiffuse.value = rtBright.texture;
        matBlur.uniforms.uStep.value.set(1 / w1, 0);
        renderer.setRenderTarget(rtBlurH);
        renderer.render(postScene, ortho);
        matBlur.uniforms.tDiffuse.value = rtBlurH.texture;
        matBlur.uniforms.uStep.value.set(0, 1 / h1);
        renderer.setRenderTarget(rtBlurV);
        renderer.render(postScene, ortho);
        matComp.uniforms.uStrength.value = this.params.bloomStrength;
        matComp.uniforms.uExposure.value = this.params.exposure;
        matComp.uniforms.uVignette.value = this.params.vignette;
        matComp.uniforms.uAnamorphic.value = this.params.anamorphic;
        matComp.uniforms.uChromatic.value = this.params.chromatic;
        matComp.uniforms.uGrain.value = this.params.grain;
        matComp.uniforms.uTiltShift.value = this.params.tiltShift;
        matComp.uniforms.uFocusY.value = this.params.focusY;
        matComp.uniforms.uFocusBand.value = this.params.focusBand;
        matComp.uniforms.uRadialBlur.value = this.params.radialBlur;
        matComp.uniforms.uFlash.value = this.params.flash;
        matComp.uniforms.uFlareIntensity.value = this.params.flareIntensity;
        if (Array.isArray(this.params.flarePos)) {
          matComp.uniforms.uFlarePos.value.set(this.params.flarePos[0], this.params.flarePos[1]);
        }
        matComp.uniforms.uFlareColor.value.set(this.params.flareColor);
        if (Array.isArray(this.params.motionBlur)) {
          matComp.uniforms.uMotionBlur.value.set(this.params.motionBlur[0] || 0, this.params.motionBlur[1] || 0);
        }
        matComp.uniforms.uTime.value = tc || 0.0;
        quad.material = matComp;
        renderer.setRenderTarget(null);
        renderer.render(postScene, ortho);
      },
    };
  }

  const registeredActs = [];
  function registerAct(name, span, factoryFn) {
    if (typeof span === "function") {
      factoryFn = span;
      span = null;
    }
    registeredActs.push({ name: name, span: span, factory: factoryFn });
  }

  function createStudio(compId, canvasOrSel, opts) {
    const THREE = global.THREE;
    if (!THREE) throw new Error("Studio3D requires window.THREE (three@0.149.0) loaded first");
    if (typeof compId === "object" && compId !== null) {
      opts = canvasOrSel || {};
      canvasOrSel = compId;
      compId = opts.compId || "world-comp";
    }
    opts = opts || {};
    const data = global.__EXPLAINER_DATA__ || { width: 1920, height: 1080, fps: 30, duration: 60, scenes: [], words: [] };
    const th = data.theme || {};
    const palette = {
      background: th.background || "#040406",
      surface: th.surface || "#0C0C10",
      text: th.text || "#F6EFE2",
      muted: th.muted || "#7E7A72",
      accent: th.accent || "#E2AE58",
      accent2: th.accent2 || "#C83828",
      good: th.good || "#10B981",
      warn: th.warn || "#E2AE58",
      danger: th.danger || "#C83828",
    };
    const W = Number(opts.width || data.width || 1920);
    const H = Number(opts.height || data.height || 1080);
    const duration = Number(opts.duration || data.duration || 60);

    const canvas = typeof canvasOrSel === "string" ? document.querySelector(canvasOrSel) : canvasOrSel;
    // The WebGL canvas is the whole film, so tell the layout audit a full-frame cover is intended.
    if (canvas && canvas.setAttribute) canvas.setAttribute("data-layout-allow-occlusion", "");
    const renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: true,
    });
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.outputEncoding = THREE.LinearEncoding;
    renderer.toneMapping = THREE.NoToneMapping;

    const bgHex = opts.background === undefined ? (data.theme ? palette.background : 0x060d1d) : opts.background;
    const bgLinear = new THREE.Color(bgHex).convertSRGBToLinear();
    renderer.setClearColor(bgLinear, 1.0);

    const scene = new THREE.Scene();
    scene.background = bgLinear;
    if (opts.fog !== false) scene.fog = new THREE.FogExp2(bgLinear, opts.fogDensity || 0.011);

    const isWarmTheme = (function () {
      if (opts.lighting === "warm") return true;
      if (opts.lighting === "cool") return false;
      if (!data.theme || !palette.accent) return false;
      const ac = new THREE.Color(palette.accent);
      return ac.r > ac.b * 1.25 && ac.r > 0.45;
    })();
    const envMap = buildStudioEnvMap(THREE, renderer, isWarmTheme);
    scene.environment = envMap;

    const camera = new THREE.PerspectiveCamera(opts.fov || 42, W / H, 0.15, 280);
    camera.position.set(0, 1.2, 7.4);

    scene.add(new THREE.HemisphereLight(isWarmTheme ? 0xe8c98a : 0xbae6fd, isWarmTheme ? 0x060504 : 0x091326, isWarmTheme ? 0.52 : 0.72));
    const keyLight = new THREE.DirectionalLight(isWarmTheme ? 0xfff0d4 : 0xf0f9ff, isWarmTheme ? 1.22 : 1.35);
    keyLight.position.set(-6.5, 11.0, 9.5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(isWarmTheme ? 0xd9a145 : 0x38bdf8, isWarmTheme ? 0.88 : 0.95);
    rimLight.position.set(8.0, 6.0, -7.5);
    scene.add(rimLight);
    const camFill = new THREE.PointLight(isWarmTheme ? 0xffe4bc : 0xe0f2fe, isWarmTheme ? 0.30 : 0.48, 42, 1.5);
    camera.add(camFill);
    scene.add(camera);

    const bloom = createBloomComposer(THREE, renderer, W, H, opts.bloom);
    const materials = createMaterials(THREE, envMap);
    const expStage = global.ExplainerStage.create(compId || "world-comp", { width: W, height: H, duration: duration, drift: false });
    expStage.setDrift(false);

    function createCanvasTexture(tw, th, drawFn) {
      const c = document.createElement("canvas");
      c.width = tw;
      c.height = th;
      const g = c.getContext("2d");
      const tex = new THREE.CanvasTexture(c);
      tex.encoding = THREE.sRGBEncoding;
      tex.anisotropy = 8;
      if (typeof drawFn === "function") {
        drawFn(g, tw, th);
        tex.needsUpdate = true;
      }
      return {
        canvas: c,
        ctx: g,
        texture: tex,
        update: function (fn) { fn(g, tw, th); tex.needsUpdate = true; },
      };
    }

    // Matte anti-whiteout 3D HUD/callout plaque facing camera cleanly
    function makePlaque(label, popts) {
      const o = popts || {};
      const tw = o.texWidth || 768, th = o.texHeight || 192;
      const worldW = o.width || 2.8, worldH = o.height || (worldW * (th / tw));
      const bg = o.bg || "#0B1326", fg = o.fg || "#F8FAFC", border = o.border || "#38BDF8";
      const ct = createCanvasTexture(tw, th, function (g, cw, ch) {
        g.clearRect(0, 0, cw, ch);
        g.fillStyle = bg;
        g.strokeStyle = border;
        g.lineWidth = 8;
        g.beginPath();
        g.roundRect(10, 10, cw - 20, ch - 20, 34);
        g.fill();
        g.stroke();
        g.fillStyle = fg;
        g.font = "800 " + (o.fontSize || 62) + 'px "Ftitle", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", -apple-system, sans-serif';
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(label || ""), cw * 0.5, ch * 0.52);
      });
      const mat = new THREE.MeshBasicMaterial({ map: ct.texture, transparent: true, toneMapped: false });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(worldW, worldH), mat);
      mesh.userData.canvasTex = ct;
      return mesh;
    }

    const _tmpPos = new THREE.Vector3();
    const _camQuat = new THREE.Quaternion();
    function faceCamera(mesh, maxTiltRad) {
      if (!mesh) return;
      camera.getWorldQuaternion(_camQuat);
      mesh.quaternion.slerp(_camQuat, maxTiltRad === undefined ? 0.92 : clamp(1 - maxTiltRad, 0.75, 1));
    }

    function clampAboveCaptions(mesh, maxScreenYRatio) {
      if (!mesh) return;
      const limitNdcY = 1 - 2 * (maxScreenYRatio || (H > W ? 0.70 : 0.76));
      mesh.getWorldPosition(_tmpPos);
      _tmpPos.project(camera);
      if (_tmpPos.y < limitNdcY) {
        _tmpPos.y = limitNdcY;
        _tmpPos.unproject(camera);
        if (mesh.parent) mesh.parent.worldToLocal(_tmpPos);
        mesh.position.copy(_tmpPos);
      }
    }

    // Synchronously bake a HiDPI glyph texture atlas for InstancedMesh woodblocks, neon signs, or glyph tunnels
    function makeGlyphAtlas(chars, gopts) {
      const o = gopts || {};
      const list = Array.isArray(chars) ? chars.map(String) : Array.from(String(chars || "汉"));
      const count = Math.max(1, list.length);
      const cols = o.cols || Math.ceil(Math.sqrt(count));
      const rows = Math.ceil(count / cols);
      const cell = o.cellSize || 256;
      const mode = (o.mode || "wood").toLowerCase();
      const palette = o.palette || ["#00F0FF", "#FF2E93", "#A855F7", "#FBBF24", "#34D399"];
      const fontFam = o.font || '"Fserif", "Ftitle", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", serif';
      const ct = createCanvasTexture(cols * cell, rows * cell, function (g, cw, ch) {
        g.clearRect(0, 0, cw, ch);
        const rng = seededRng(o.seed || 9001);
        for (let i = 0; i < count; i++) {
          const cx = (i % cols) * cell;
          const cy = Math.floor(i / cols) * cell;
          const glyph = list[i] || " ";
          g.save();
          g.translate(cx, cy);
          if (mode === "wood") {
            const tone = Math.floor(rng() * 18);
            g.fillStyle = "rgb(" + (196 - tone) + "," + (162 - tone) + "," + (116 - Math.floor(tone * 0.8)) + ")";
            g.fillRect(0, 0, cell, cell);
            // Wood grain lines
            g.strokeStyle = "rgba(88, 56, 28, 0.16)";
            g.lineWidth = 2;
            for (let k = 0; k < 12; k++) {
              const ly = rng() * cell;
              g.beginPath(); g.moveTo(0, ly); g.lineTo(cell, ly + (rng() - 0.5) * 14); g.stroke();
            }
            g.strokeStyle = "rgba(62, 38, 18, 0.45)";
            g.lineWidth = 8;
            g.strokeRect(4, 4, cell - 8, cell - 8);
            g.fillStyle = o.fg || "#26180C";
          } else if (mode === "neon") {
            const neonCol = palette[i % palette.length];
            g.fillStyle = o.bg || "#070914";
            g.fillRect(0, 0, cell, cell);
            g.strokeStyle = neonCol;
            g.lineWidth = 10;
            g.shadowColor = neonCol;
            g.shadowBlur = 18;
            g.strokeRect(12, 12, cell - 24, cell - 24);
            g.fillStyle = neonCol;
            if (o.showUnicode !== false && glyph.codePointAt(0)) {
              const cp = "U+" + glyph.codePointAt(0).toString(16).toUpperCase().padStart(4, "0");
              g.save();
              g.shadowBlur = 6;
              g.font = "700 " + Math.round(cell * 0.11) + 'px "Fnum", monospace';
              g.textAlign = "center";
              g.textBaseline = "bottom";
              g.fillStyle = "rgba(248, 250, 252, 0.86)";
              g.fillText(cp, cell * 0.5, cell - 22);
              g.restore();
            }
          } else if (mode === "gold-silk") {
            g.clearRect(0, 0, cell, cell);
            g.fillStyle = o.fg || (rng() < 0.28 ? "#E2AE58" : "#F6EFE2");
            g.shadowColor = "rgba(226, 174, 88, 0.55)";
            g.shadowBlur = 12;
          } else if (mode === "outline-gold") {
            g.clearRect(0, 0, cell, cell);
            g.strokeStyle = o.fg || "#E2AE58";
            g.lineWidth = o.lineWidth || 3;
          } else {
            if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, cell, cell); }
            g.fillStyle = o.fg || "#F8FAFC";
          }
          g.translate(cell * 0.5, cell * (mode === "neon" ? 0.44 : 0.52));
          if (o.mirror) g.scale(-1, 1);
          g.font = "800 " + Math.round(cell * (o.fontRatio || (mode === "neon" ? 0.54 : 0.64))) + "px " + fontFam;
          g.textAlign = "center";
          g.textBaseline = "middle";
          if (mode === "outline-gold") g.strokeText(glyph, 0, 0);
          else g.fillText(glyph, 0, 0);
          g.restore();
        }
      });
      ct.texture.wrapS = THREE.ClampToEdgeWrapping;
      ct.texture.wrapT = THREE.ClampToEdgeWrapping;
      return {
        texture: ct.texture,
        cols: cols,
        rows: rows,
        count: count,
        chars: list,
        uvFor: function (idx) {
          const k = ((idx % count) + count) % count;
          const col = k % cols;
          const row = Math.floor(k / cols);
          return {
            u0: col / cols,
            v0: 1 - (row + 1) / rows,
            uScale: 1 / cols,
            vScale: 1 / rows,
          };
        },
      };
    }

    // Translucent glass Leader-Line 3D HUD Callout (auto-clamped inside safe screen bounds)
    function makeCallout(title, sub, copts) {
      const o = copts || {};
      const accent = o.accent || "#FBBF24";
      const alignRight = Boolean(o.alignRight);
      const cardW = o.width || 2.85;
      const tw = o.texWidth || 820, th = o.texHeight || 198;
      const ct = createCanvasTexture(tw, th, function (g, cw, ch) {
        g.clearRect(0, 0, cw, ch);
        g.fillStyle = o.bg || "rgba(4, 8, 22, 0.82)";
        g.strokeStyle = "rgba(255, 255, 255, 0.22)";
        g.lineWidth = 3;
        g.beginPath(); g.roundRect(12, 12, cw - 24, ch - 24, 20); g.fill(); g.stroke();
        g.fillStyle = accent;
        g.beginPath(); g.roundRect(alignRight ? cw - 26 : 18, 28, 9, ch - 56, 5); g.fill();
        g.fillStyle = o.fg || "#F8FAFC";
        g.font = '800 54px "Fserif", "Ftitle", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
        g.textAlign = alignRight ? "right" : "left";
        g.textBaseline = "middle";
        const tx = alignRight ? cw - 48 : 48;
        g.fillText(String(title || ""), tx, sub ? 74 : ch * 0.52);
        if (sub) {
          g.fillStyle = accent;
          g.font = '600 32px "Fbody", "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
          g.fillText(String(sub), tx, 136);
        }
      });
      const cardMat = new THREE.MeshBasicMaterial({ map: ct.texture, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false });
      const card = new THREE.Mesh(new THREE.PlaneGeometry(cardW, cardW * (th / tw)), cardMat);
      card.renderOrder = 22;
      scene.add(card);
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
      const lineMat = new THREE.LineBasicMaterial({ color: new THREE.Color(accent), transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false });
      const line = new THREE.Line(lineGeo, lineMat);
      line.renderOrder = 21;
      scene.add(line);
      const dotMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(1.6), transparent: true, opacity: 0, side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false });
      const dot = new THREE.Mesh(new THREE.RingGeometry(0.055, 0.105, 32), dotMat);
      dot.renderOrder = 22;
      scene.add(dot);
      return { card: card, cardMat: cardMat, line: line, lineGeo: lineGeo, lineMat: lineMat, dot: dot, dotMat: dotMat, alignRight: alignRight, halfW: cardW * 0.49 };
    }

    const _hudRight = new THREE.Vector3();
    function updateCallout(hud, anchor, cardPos, alpha) {
      const vis = alpha > 0.02;
      hud.card.visible = vis; hud.line.visible = vis; hud.dot.visible = vis;
      if (!vis) return;
      hud.cardMat.opacity = alpha; hud.lineMat.opacity = alpha * 0.85; hud.dotMat.opacity = alpha * 0.95;
      hud.card.position.set(cardPos[0], cardPos[1], cardPos[2]);
      hud.card.updateMatrixWorld();
      faceCamera(hud.card, 0);
      hud.card.getWorldPosition(_tmpPos);
      _tmpPos.project(camera);
      if (_tmpPos.y > 0.72 || _tmpPos.y < -0.42 || _tmpPos.x < -0.56 || _tmpPos.x > 0.56) {
        _tmpPos.y = clamp(_tmpPos.y, -0.42, 0.72);
        _tmpPos.x = clamp(_tmpPos.x, -0.56, 0.56);
        _tmpPos.unproject(camera);
        hud.card.position.copy(_tmpPos);
        hud.card.updateMatrixWorld();
      }
      hud.dot.position.set(anchor[0], anchor[1], anchor[2]);
      hud.dot.updateMatrixWorld();
      faceCamera(hud.dot, 0);
      _hudRight.set(1, 0, 0).applyQuaternion(camera.quaternion);
      const endPt = hud.card.position.clone().addScaledVector(_hudRight, hud.alignRight ? hud.halfW : -hud.halfW);
      const elbow = new THREE.Vector3(lerp(anchor[0], endPt.x, 0.55), endPt.y, lerp(anchor[2], endPt.z, 0.55));
      const pArr = hud.lineGeo.attributes.position;
      pArr.setXYZ(0, anchor[0], anchor[1], anchor[2]);
      pArr.setXYZ(1, elbow.x, elbow.y, elbow.z);
      pArr.setXYZ(2, endPt.x, endPt.y, endPt.z);
      pArr.needsUpdate = true;
    }

    // 3-state HiDPI 3D Glyph plane: 1px hairline outline -> warm ivory-gold luminous fill + optional Pinyin ruby
    function makeKineticGlyph(text, kopts) {
      const o = kopts || {};
      const tw = o.texWidth || 512, th = o.texHeight || 512;
      const worldW = o.width || 1.8, worldH = worldW * (th / tw);
      const fontFam = o.font || '"Fserif", "Ftitle", serif';
      const fSize = Math.round(th * (o.fontRatio || 0.56));
      const outlineCol = o.outlineColor || palette.accent || "#E2AE58";
      const fillTop = o.fillTop || palette.text || "#FFF8EC";
      const fillBot = o.fillBottom || palette.accent || "#E2AE58";
      const cinnabar = o.cinnabarColor || palette.accent2 || "#C83828";
      const rubyText = o.ruby || "";

      const texOut = createCanvasTexture(tw, th, function (g, cw, ch) {
        g.clearRect(0, 0, cw, ch);
        if (rubyText) {
          g.font = "600 " + Math.round(ch * 0.085) + 'px "Fbody", sans-serif';
          g.fillStyle = outlineCol;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(rubyText, cw * 0.5, ch * 0.14);
        }
        g.font = "800 " + fSize + "px " + fontFam;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.lineWidth = o.lineWidth || 3.5;
        g.strokeStyle = outlineCol;
        g.strokeText(String(text || ""), cw * 0.5, ch * (rubyText ? 0.57 : 0.52));
      });
      const texLit = createCanvasTexture(tw, th, function (g, cw, ch) {
        g.clearRect(0, 0, cw, ch);
        if (rubyText) {
          g.font = "600 " + Math.round(ch * 0.085) + 'px "Fbody", sans-serif';
          g.fillStyle = fillTop;
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(rubyText, cw * 0.5, ch * 0.14);
        }
        g.font = "800 " + fSize + "px " + fontFam;
        g.textAlign = "center";
        g.textBaseline = "middle";
        const grad = g.createLinearGradient(0, ch * 0.22, 0, ch * 0.82);
        grad.addColorStop(0, o.cinnabar ? "#FFB4A2" : fillTop);
        grad.addColorStop(0.65, o.cinnabar ? cinnabar : fillBot);
        grad.addColorStop(1, o.cinnabar ? "#8A1F16" : fillBot);
        g.shadowColor = o.cinnabar ? cinnabar : fillBot;
        g.shadowBlur = 22;
        g.fillStyle = grad;
        g.fillText(String(text || ""), cw * 0.5, ch * (rubyText ? 0.57 : 0.52));
      });
      const matOut = new THREE.MeshBasicMaterial({ map: texOut.texture, transparent: true, opacity: 1, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
      const matLit = new THREE.MeshBasicMaterial({ map: texLit.texture, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
      const grp = new THREE.Group();
      const geo = new THREE.PlaneGeometry(worldW, worldH);
      const mOut = new THREE.Mesh(geo, matOut);
      const mLit = new THREE.Mesh(geo, matLit);
      mLit.position.z = 0.01;
      grp.add(mOut, mLit);
      return {
        group: grp,
        setState: function (outlineAlpha, fillMix, scaleMul) {
          matOut.opacity = clamp(outlineAlpha === undefined ? 1 : outlineAlpha, 0, 1);
          const fm = clamp(fillMix === undefined ? 0 : fillMix, 0, 1);
          matLit.opacity = fm;
          matLit.color.setRGB(1 + fm * 0.35, 1 + fm * 0.28, 1 + fm * 0.18);
          if (scaleMul !== undefined) grp.scale.setScalar(scaleMul);
        },
      };
    }

    const _penProj = new THREE.Vector3();
    function setLightPen(worldPos, intensity, hexColor) {
      if (!worldPos || !intensity || intensity <= 0.001) {
        bloom.params.flareIntensity = 0.0;
        return;
      }
      if (Array.isArray(worldPos)) _penProj.set(worldPos[0], worldPos[1], worldPos[2]);
      else _penProj.copy(worldPos);
      _penProj.project(camera);
      if (_penProj.z > 1.0) {
        bloom.params.flareIntensity = 0.0;
        return;
      }
      const uvx = _penProj.x * 0.5 + 0.5;
      const uvy = _penProj.y * 0.5 + 0.5;
      const edgeFade = smoothstep(-0.18, 0.05, uvx) * smoothstep(1.18, 0.95, uvx) * smoothstep(-0.18, 0.05, uvy) * smoothstep(1.18, 0.95, uvy);
      bloom.params.flarePos = [uvx, uvy];
      bloom.params.flareIntensity = Number(intensity) * edgeFade;
      if (hexColor !== undefined) bloom.params.flareColor = hexColor;
    }

    let pendingShake = { x: 0, y: 0, z: 0, roll: 0 };
    function applyShake(t, triggers, amp, dur) {
      const list = Array.isArray(triggers) ? triggers : [triggers];
      let sx = 0, sy = 0, sz = 0, sr = 0;
      for (let i = 0; i < list.length; i++) {
        const s = shakeVec(t, Number(list[i]), amp === undefined ? 0.14 : amp, dur === undefined ? 0.38 : dur);
        sx += s.x; sy += s.y; sz += s.z; sr += s.roll;
      }
      pendingShake.x += sx;
      pendingShake.y += sy;
      pendingShake.z += sz;
      pendingShake.roll += sr;
    }

    // Zero-cut continuous 3D spatial-station choreographer
    function createStationRig(stations, ropts) {
      const ro = ropts || {};
      const list = stations || [];
      const built = [];
      const kfs = [];
      const clipOff = expStage.clipStart || 0;
      const margin = ro.visibilityMargin === undefined ? 2.8 : ro.visibilityMargin;
      for (let i = 0; i < list.length; i++) {
        const st = list[i];
        const grp = new THREE.Group();
        const anc = st.anchor || [0, 0, 0];
        grp.position.set(anc[0], anc[1], anc[2]);
        scene.add(grp);
        const inst = typeof st.build === "function" ? (st.build(grp, api) || {}) : {};
        const span = st.span || [0, duration];
        built.push({ st: st, grp: grp, inst: inst, t0: span[0], t1: span[1] });
        if (Array.isArray(st.camPath)) {
          for (let j = 0; j < st.camPath.length; j++) {
            const kp = st.camPath[j];
            kfs.push({
              t: kp.t,
              pos: [anc[0] + kp.pos[0], anc[1] + kp.pos[1], anc[2] + kp.pos[2]],
              target: [anc[0] + kp.target[0], anc[1] + kp.target[1], anc[2] + kp.target[2]],
              fov: kp.fov || 42,
              roll: kp.roll || 0,
              ease: kp.ease,
            });
          }
        } else if (st.cam) {
          const tMid = st.cam.t !== undefined ? st.cam.t : (span[0] + span[1]) * 0.5;
          kfs.push({
            t: tMid,
            pos: [anc[0] + st.cam.pos[0], anc[1] + st.cam.pos[1], anc[2] + st.cam.pos[2]],
            target: [anc[0] + st.cam.target[0], anc[1] + st.cam.target[1], anc[2] + st.cam.target[2]],
            fov: st.cam.fov || 42,
            roll: st.cam.roll || 0,
          });
        }
      }
      if (kfs.length && ro.autoCamera !== false) {
        customCameraFn = cameraSpline(kfs, { mode: ro.camMode || "catmull" });
      }
      tickFns.push(function (t) {
        const refT = (ro.localTime !== false || clipOff === 0) ? t : t + clipOff;
        for (let i = 0; i < built.length; i++) {
          const item = built[i];
          const vis = refT >= item.t0 - margin && refT <= item.t1 + margin;
          item.grp.visible = vis;
          if (vis) {
            const localT = clamp(refT - item.t0, 0, Math.max(0.001, item.t1 - item.t0));
            const alpha = env(refT, item.t0 - margin * 0.6, item.t1 + margin * 0.6, 0.5, 0.5);
            if (typeof item.st.update === "function") item.st.update(refT, localT, alpha, item.grp, item.inst);
            else if (typeof item.inst.update === "function") item.inst.update(refT, localT, alpha);
          }
        }
      });
      return { stations: built, keyframes: kfs };
    }
    // Fullscreen GLSL Raymarching Quad auto-bound to live Studio3D camera & audio uniforms
    const rayQuads = [];
    const _rqR = new THREE.Vector3(), _rqU = new THREE.Vector3(), _rqF = new THREE.Vector3();
    function makeRaymarchQuad(fragShader, extraUniforms) {
      const uniforms = Object.assign({
        uCamPos: { value: new THREE.Vector3() },
        uCamRight: { value: new THREE.Vector3(1, 0, 0) },
        uCamUp: { value: new THREE.Vector3(0, 1, 0) },
        uCamFwd: { value: new THREE.Vector3(0, 0, -1) },
        uTanHalfFov: { value: 0.364 },
        uAspect: { value: W / H },
        uTime: { value: 0 },
        uAlpha: { value: 1 },
        uEnergy: { value: 0 },
        uBass: { value: 0 },
        uBeat: { value: 0 },
      }, extraUniforms || {});
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        uniforms: uniforms,
        vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.0,1.0); }",
        fragmentShader: fragShader,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
      mesh.frustumCulled = false;
      mesh.renderOrder = 15;
      scene.add(mesh);
      const entry = { mesh: mesh, material: mat, uniforms: uniforms };
      rayQuads.push(entry);
      return entry;
    }

    let customCameraFn = null;
    const tickFns = [];
    const preRenderFns = [];
    const builtActs = [];
    const _mbCamPos = new THREE.Vector3();
    const _mbTgt = new THREE.Vector3();
    const _mbR = new THREE.Vector3();
    const _mbU = new THREE.Vector3();

    function initActsIfNeeded() {
      if (builtActs.length || !registeredActs.length) return;
      for (let i = 0; i < registeredActs.length; i++) {
        const entry = registeredActs[i];
        const inst = entry.factory(api);
        if (inst && inst.group) scene.add(inst.group);
        builtActs.push({ name: entry.name, span: entry.span || inst.span || [0, duration], inst: inst });
      }
    }

    function applyPose(pose, t) {
      if (!pose) return;
      const drift = opts.drift === false ? 0 : 1;
      const dx = Math.sin(t * 0.65) * 0.06 * drift + pendingShake.x;
      const dy = Math.cos(t * 0.52) * 0.045 * drift + pendingShake.y;
      const dz = pendingShake.z;
      const roll = (pose.roll || 0) + pendingShake.roll;
      camera.position.set(pose.pos[0] + dx, pose.pos[1] + dy, pose.pos[2] + dz);
      camera.fov = pose.fov || 42;
      camera.up.set(Math.sin(roll), Math.cos(roll), 0);
      camera.lookAt(pose.target[0] + pendingShake.x * 0.35, pose.target[1] + pendingShake.y * 0.35, pose.target[2]);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      pendingShake.x = pendingShake.y = pendingShake.z = pendingShake.roll = 0;
    }

    const api = {
      THREE: THREE,
      W: W,
      H: H,
      duration: duration,
      renderer: renderer,
      scene: scene,
      camera: camera,
      bloom: bloom,
      materials: materials,
      palette: palette,
      theme: palette,
      stage: expStage,
      sceneInfo: expStage.scene,
      cue: expStage.cue,
      energy: expStage.energy,
      bass: expStage.bass,
      mid: expStage.mid,
      high: expStage.high,
      sectionEnergy: expStage.sectionEnergy,
      beatPulse: expStage.beatPulse,
      kickPulse: expStage.kickPulse,
      transientPulse: expStage.transientPulse,
      impactDecay: expStage.impactDecay,
      odometerAt: expStage.odometerAt,
      isLightPolarity: expStage.isLightPolarity,
      glyphData: expStage.glyphData,
      audioMeta: expStage.audioMeta,
      clamp: clamp,
      lerp: lerp,
      smoothstep: smoothstep,
      smootherstep: smootherstep,
      env: env,
      seededRng: seededRng,
      shakeVec: shakeVec,
      buildGeo: buildGeo,
      loadAsset: loadAsset,
      cameraSpline: cameraSpline,
      createStationRig: createStationRig,
      createCanvasTexture: createCanvasTexture,
      makePlaque: makePlaque,
      makeKineticGlyph: makeKineticGlyph,
      makeGlyphAtlas: makeGlyphAtlas,
      makeCallout: makeCallout,
      updateCallout: updateCallout,
      makeRaymarchQuad: makeRaymarchQuad,
      setLightPen: setLightPen,
      applyShake: applyShake,
      faceCamera: faceCamera,
      clampAboveCaptions: clampAboveCaptions,
      setCameraPath: function (keyframesOrFn, copts) {
        customCameraFn = typeof keyframesOrFn === "function" ? keyframesOrFn : cameraSpline(keyframesOrFn, copts);
        return api;
      },
      onTick: function (fn) { if (typeof fn === "function") tickFns.push(fn); return api; },
      onPreRender: function (fn) { if (typeof fn === "function") preRenderFns.push(fn); return api; },
      finalize: function () { expStage.finalize(); return api; },
    };

    if (global.Studio3DKit && typeof global.Studio3DKit.bind === "function") {
      api.kit = global.Studio3DKit.bind(api);
    }

    expStage.onTick(function (t) {
      pendingShake.x = pendingShake.y = pendingShake.z = pendingShake.roll = 0;
      initActsIfNeeded();
      const tc = clamp(Number(t || 0), 0, duration);
      let pose = customCameraFn ? customCameraFn(tc) : null;

      if (builtActs.length) {
        const win = opts.handoffWindow === undefined ? 1.1 : opts.handoffWindow;
        for (let i = 0; i < builtActs.length; i++) {
          const a = builtActs[i];
          const t0 = a.span[0], t1 = a.span[1];
          const vis = tc >= t0 - win && tc <= t1 + win;
          if (a.inst.group) a.inst.group.visible = vis;
          if (vis && typeof a.inst.update === "function") a.inst.update(tc);
        }
        if (!pose) {
          let activeIdx = 0;
          for (let i = 0; i < builtActs.length; i++) {
            if (tc >= builtActs[i].span[0]) activeIdx = i;
          }
          const cur = builtActs[activeIdx];
          pose = cur.inst.getCameraPose ? cur.inst.getCameraPose(tc) : null;
          if (activeIdx > 0 && win > 0) {
            const prev = builtActs[activeIdx - 1];
            const boundary = cur.span[0];
            if (Math.abs(tc - boundary) < win * 0.5 && prev.inst.getCameraPose && pose) {
              const k = (tc - (boundary - win * 0.5)) / win;
              pose = blendPoses(prev.inst.getCameraPose(tc), pose, k);
            }
          }
        }
      }

      if (pose) applyPose(pose, tc);
      for (let i = 0; i < tickFns.length; i++) tickFns[i](tc, api);
      if (pose && (pendingShake.x || pendingShake.y || pendingShake.z || pendingShake.roll)) {
        applyPose(pose, tc);
      }
      if (rayQuads.length) {
        const me = camera.matrixWorld.elements;
        _rqR.set(me[0], me[1], me[2]).normalize();
        _rqU.set(me[4], me[5], me[6]).normalize();
        _rqF.set(-me[8], -me[9], -me[10]).normalize();
        const thf = Math.tan((camera.fov * Math.PI) / 360);
        const en = expStage.energy(tc), bs = expStage.bass(tc), bp = expStage.beatPulse(tc);
        for (let i = 0; i < rayQuads.length; i++) {
          const u = rayQuads[i].uniforms;
          u.uCamPos.value.copy(camera.position);
          u.uCamRight.value.copy(_rqR);
          u.uCamUp.value.copy(_rqU);
          u.uCamFwd.value.copy(_rqF);
          u.uTanHalfFov.value = thf;
          u.uTime.value = tc;
          u.uEnergy.value = en;
          u.uBass.value = bs;
          u.uBeat.value = bp;
        }
      }
      if (bloom.params.shutter > 0.001 && customCameraFn && pose && tc > 0.001) {
        const posePrev = customCameraFn(Math.max(0, tc - 1 / 30));
        if (posePrev && posePrev.pos && posePrev.target) {
          const me = camera.matrixWorld.elements;
          _mbR.set(me[0], me[1], me[2]).normalize();
          _mbU.set(me[4], me[5], me[6]).normalize();
          _mbCamPos.set(pose.pos[0] - posePrev.pos[0], pose.pos[1] - posePrev.pos[1], pose.pos[2] - posePrev.pos[2]);
          _mbTgt.set(pose.target[0] - posePrev.target[0], pose.target[1] - posePrev.target[1], pose.target[2] - posePrev.target[2]);
          const sh = bloom.params.shutter;
          const vx = clamp((-_mbCamPos.dot(_mbR) * 0.095 + _mbTgt.dot(_mbR) * 0.06) * sh, -0.045, 0.045);
          const vy = clamp((-_mbCamPos.dot(_mbU) * 0.095 + _mbTgt.dot(_mbU) * 0.06) * sh, -0.045, 0.045);
          bloom.params.motionBlur = [vx, vy];
        }
      }
      for (let i = 0; i < preRenderFns.length; i++) preRenderFns[i](renderer, scene, camera, tc);
      bloom.render(scene, camera, tc);
    });

    return api;
  }

  global.Studio3D = {
    clamp: clamp,
    lerp: lerp,
    smoothstep: smoothstep,
    smootherstep: smootherstep,
    env: env,
    seededRng: seededRng,
    shakeVec: shakeVec,
    buildGeo: buildGeo,
    loadAsset: loadAsset,
    cameraSpline: cameraSpline,
    registerAct: registerAct,
    create: createStudio,
  };
})(typeof window !== "undefined" ? window : globalThis);
