/* Neo-Minimalist 3D Architectural Metaphor Kit for agy-auto-video (Mode: 3d / hybrid)
 * Auto-injected after studio3d.js and bound onto `studio.kit`.
 * 100% deterministic (seeded PRNG only; zero Math.random()), zero external assets,
 * theme-tokenized (inherits studio.palette), WebGL2 + WebGL1 safe.
 */
(function (global) {
  "use strict";
  if (global.Studio3DKit) return;

  function bind(api) {
    const THREE = api.THREE;
    const clamp = api.clamp;
    const lerp = api.lerp;
    const smoothstep = api.smoothstep;
    const seededRng = api.seededRng;
    const pal = api.palette || {
      background: "#040406",
      surface: "#0C0C10",
      text: "#F6EFE2",
      muted: "#7E7A72",
      accent: "#E2AE58",
      accent2: "#C83828",
    };

    // 1. Anti-aliased GLSL architectural floors: "rect" | "polar" | "slatted-water"
    function makeGridFloor(gopts) {
      const o = gopts || {};
      const kind = (o.kind || o.mode || "rect").toLowerCase();
      const size = o.size || 64;
      const colMain = new THREE.Color(o.color || pal.accent || "#E2AE58");
      const colSub = new THREE.Color(o.subColor || pal.text || "#F6EFE2");
      const bgCol = new THREE.Color(o.bgColor || pal.background || "#040406");
      const modeInt = kind === "polar" ? 1 : (kind.indexOf("water") >= 0 || kind.indexOf("slat") >= 0 ? 2 : 0);

      const ripplesArr = [];
      for (let i = 0; i < 6; i++) ripplesArr.push(new THREE.Vector4(0, 0, -99, 1));
      if (Array.isArray(o.ripples)) {
        for (let i = 0; i < Math.min(6, o.ripples.length); i++) {
          const r = o.ripples[i];
          ripplesArr[i].set(r.x || 0, r.z || 0, r.t0 === undefined ? 0 : r.t0, r.amp || 1);
        }
      }

      const uniforms = {
        uColor: { value: colMain },
        uSubColor: { value: colSub },
        uBg: { value: bgCol },
        uScale: { value: o.gridScale || 1.6 },
        uRadius: { value: o.fadeRadius || size * 0.46 },
        uOpacity: { value: o.opacity === undefined ? 0.92 : o.opacity },
        uTime: { value: 0 },
        uMode: { value: modeInt },
        uRipples: { value: ripplesArr },
      };

      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: o.depthWrite !== undefined ? o.depthWrite : true,
        extensions: { derivatives: true },
        uniforms: uniforms,
        vertexShader: "varying vec3 vW; void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vW = wp.xyz; gl_Position = projectionMatrix * viewMatrix * wp; }",
        fragmentShader: [
          "uniform vec3 uColor; uniform vec3 uSubColor; uniform vec3 uBg; uniform float uScale; uniform float uRadius;",
          "uniform float uOpacity; uniform float uTime; uniform int uMode; uniform vec4 uRipples[6];",
          "varying vec3 vW;",
          "float aaGrid(vec2 coord, float spacing, float widthPx){",
          "  vec2 q = coord / max(spacing, 0.001);",
          "  vec2 g = abs(fract(q - 0.5) - 0.5) / max(fwidth(q), vec2(0.0005));",
          "  float line = min(g.x, g.y);",
          "  return 1.0 - smoothstep(0.0, max(1.0, widthPx), line);",
          "}",
          "void main(){",
          "  vec2 p = vW.xz;",
          "  float distFade = 1.0 - smoothstep(uRadius * 0.35, uRadius, length(p));",
          "  vec3 col = uBg * 0.6;",
          "  float alpha = 0.0;",
          "  if (uMode == 0) {",
          "    float minor = aaGrid(p, uScale, 1.35);",
          "    float major = aaGrid(p, uScale * 4.0, 1.85);",
          "    float g = max(minor * 0.38, major * 0.92);",
          "    col += mix(uColor, uSubColor, major * 0.35) * (g * 1.15);",
          "    alpha = g * distFade * uOpacity;",
          "  } else if (uMode == 1) {",
          "    float r = length(p);",
          "    float ang = atan(p.y, p.x) / 3.14159265 * 6.0;",
          "    float ring = 1.0 - smoothstep(0.0, 1.4, abs(fract(r / uScale - 0.5) - 0.5) / max(fwidth(r / uScale), 0.001));",
          "    float spoke = 1.0 - smoothstep(0.0, 1.4, abs(fract(ang - 0.5) - 0.5) / max(fwidth(ang), 0.001));",
          "    float g = max(ring * 0.85, spoke * 0.55);",
          "    float axisX = 1.0 - smoothstep(0.0, 0.035, abs(p.y));",
          "    float axisZ = 1.0 - smoothstep(0.0, 0.035, abs(p.x));",
          "    g = max(g, max(axisX, axisZ) * 0.95);",
          "    col += uColor * (g * 1.25);",
          "    alpha = g * distFade * uOpacity;",
          "  } else {",
          "    float slat = 0.5 + 0.5 * sin(p.y * 14.0);",
          "    float sheen = smoothstep(0.1, 0.92, slat) * 0.14;",
          "    float ripGlow = 0.0;",
          "    for (int i = 0; i < 6; i++) {",
          "      vec4 rp = uRipples[i];",
          "      float dt = uTime - rp.z;",
          "      if (dt > 0.0 && dt < 3.6) {",
          "        float d = length(p - rp.xy);",
          "        float rad = dt * 2.6;",
          "        float envR = exp(-abs(d - rad) * 3.8) * exp(-dt * 1.05);",
          "        float ring2 = exp(-abs(d - rad * 0.68) * 5.2) * exp(-dt * 1.25);",
          "        ripGlow += (envR + ring2 * 0.72) * rp.w;",
          "      }",
          "    }",
          "    col += mix(uSubColor, uColor, 0.65) * (sheen + ripGlow * 1.45);",
          "    alpha = clamp((sheen + ripGlow * 0.95) * distFade * uOpacity, 0.0, 1.0);",
          "  }",
          "  gl_FragColor = vec4(col, alpha);",
          "}",
        ].join("\n"),
      });

      const geo = new THREE.PlaneGeometry(size, size, 1, 1);
      geo.rotateX(-Math.PI * 0.5);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = o.y === undefined ? -1.4 : o.y;
      return {
        mesh: mesh,
        uniforms: uniforms,
        setTime: function (t) { uniforms.uTime.value = t; },
        setRipples: function (list) {
          for (let i = 0; i < 6; i++) {
            const r = list && list[i];
            if (r) ripplesArr[i].set(r.x || 0, r.z || 0, r.t0 === undefined ? 0 : r.t0, r.amp || 1);
            else ripplesArr[i].set(0, 0, -99, 1);
          }
        },
      };
    }

    // 2. 3D Swept Calligraphic Ribbon (supports custom points OR auto Make Me a Hanzi glyph strokes!)
    function _buildStrokeRibbonMesh(pts3d, widths, ropts) {
      const curvePts = pts3d.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2] || 0); });
      const curve = new THREE.CatmullRomCurve3(curvePts.length >= 2 ? curvePts : [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.1, 0, 0)]);
      const segs = ropts.segments || 44;
      const sampled = curve.getSpacedPoints(segs);
      const pos = new Float32Array((segs + 1) * 2 * 3);
      const uvs = new Float32Array((segs + 1) * 2 * 2);
      const nrm = new Float32Array((segs + 1) * 2 * 3);
      const idx = [];
      const tang = new THREE.Vector3();
      const side = new THREE.Vector3();
      const up = new THREE.Vector3(0, 0, 1);

      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        curve.getTangent(u, tang).normalize();
        side.crossVectors(tang, up);
        if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
        side.normalize();
        const w = Array.isArray(widths)
          ? lerp(widths[0] || 0.14, widths[widths.length - 1] || 0.06, u)
          : (widths || 0.12) * (0.45 + 0.75 * Math.sin(u * Math.PI));
        const p = sampled[i];
        const vOff = i * 2;
        pos[vOff * 3] = p.x - side.x * w;
        pos[vOff * 3 + 1] = p.y - side.y * w;
        pos[vOff * 3 + 2] = p.z - side.z * w;
        pos[(vOff + 1) * 3] = p.x + side.x * w;
        pos[(vOff + 1) * 3 + 1] = p.y + side.y * w;
        pos[(vOff + 1) * 3 + 2] = p.z + side.z * w;
        uvs[vOff * 2] = u; uvs[vOff * 2 + 1] = 0;
        uvs[(vOff + 1) * 2] = u; uvs[(vOff + 1) * 2 + 1] = 1;
        nrm[vOff * 3 + 2] = 1; nrm[(vOff + 1) * 3 + 2] = 1;
        if (i < segs) {
          const a = vOff, b = vOff + 1, c = vOff + 2, d = vOff + 3;
          idx.push(a, b, c, b, d, c);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
      geo.setAttribute("normal", new THREE.BufferAttribute(nrm, 3));
      geo.setIndex(idx);

      const uniforms = {
        uProgress: { value: 1.0 },
        uColor: { value: new THREE.Color(ropts.color || pal.accent || "#E2AE58") },
        uEdgeColor: { value: new THREE.Color(ropts.edgeColor || pal.text || "#FFF8EC") },
        uOpacity: { value: ropts.opacity === undefined ? 0.92 : ropts.opacity },
      };
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: uniforms,
        vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
        fragmentShader: [
          "uniform float uProgress; uniform vec3 uColor; uniform vec3 uEdgeColor; uniform float uOpacity;",
          "varying vec2 vUv;",
          "void main(){",
          "  float vis = 1.0 - smoothstep(max(0.0, uProgress - 0.04), uProgress + 0.001, vUv.x);",
          "  if (uProgress <= 0.001) vis = 0.0;",
          "  float edge = pow(abs(vUv.y - 0.5) * 2.0, 1.8);",
          "  float head = exp(-abs(vUv.x - uProgress) * 28.0) * step(0.01, uProgress) * step(uProgress, 0.995);",
          "  vec3 col = mix(uColor * 0.72, uEdgeColor * 1.85, clamp(edge * 0.85 + head, 0.0, 1.0));",
          "  float a = vis * (0.28 + 0.72 * edge + head * 0.65) * uOpacity;",
          "  gl_FragColor = vec4(col, a);",
          "}",
        ].join("\n"),
      });
      const mesh = new THREE.Mesh(geo, mat);
      return { mesh: mesh, curve: curve, uniforms: uniforms };
    }

    function makeCalligraphicRibbon(pointsOrChar, widths, ropts) {
      const o = ropts || {};
      const grp = new THREE.Group();
      const strokeList = [];
      const size = o.size || 4.2;

      if (typeof pointsOrChar === "string") {
        const gData = api.glyphData ? api.glyphData(pointsOrChar) : null;
        const medians3d = (gData && gData.medians3d) || [];
        if (medians3d.length) {
          for (let s = 0; s < medians3d.length; s++) {
            const poly = medians3d[s];
            const pts3d = poly.map(function (pt, idx) {
              const zDepth = (o.zSpread || 0.28) * Math.sin((s + idx * 0.3) * 1.1);
              return [pt[0] * size, pt[1] * size, zDepth];
            });
            const sm = _buildStrokeRibbonMesh(pts3d, o.width || 0.11, o);
            grp.add(sm.mesh);
            strokeList.push(sm);
          }
        } else {
          const fallbackPts = [[-0.8, 0.8, 0], [0.4, 0.9, 0.15], [0.0, -0.2, 0.25], [0.9, -0.9, -0.1]];
          const sm = _buildStrokeRibbonMesh(fallbackPts, widths || 0.14, o);
          grp.add(sm.mesh);
          strokeList.push(sm);
        }
      } else {
        const sm = _buildStrokeRibbonMesh(pointsOrChar, widths, o);
        grp.add(sm.mesh);
        strokeList.push(sm);
      }

      const _tipLocal = new THREE.Vector3();
      const _tipWorld = new THREE.Vector3();
      function getTip(progress) {
        if (!strokeList.length) return [0, 0, 0];
        const p = clamp(progress, 0, 1);
        const total = strokeList.length;
        const scaled = p * total;
        const idx = Math.min(total - 1, Math.floor(scaled));
        const localU = clamp(scaled - idx, 0, 1);
        strokeList[idx].curve.getPoint(localU, _tipLocal);
        _tipWorld.copy(_tipLocal);
        grp.localToWorld(_tipWorld);
        return [_tipWorld.x, _tipWorld.y, _tipWorld.z];
      }

      function setProgress(progress) {
        const p = clamp(progress, 0, 1);
        const total = strokeList.length;
        for (let i = 0; i < total; i++) {
          const localP = clamp(p * total - i, 0, 1);
          strokeList[i].uniforms.uProgress.value = localP;
        }
      }

      return { group: grp, strokes: strokeList, setProgress: setProgress, getTip: getTip };
    }

    // 3. Infinite Perspective Wireframe Corridor
    function makeWireframeCorridor(copts) {
      const o = copts || {};
      const count = o.frames || 18;
      const spacing = o.spacing || 3.2;
      const w = (o.width || 7.2) * 0.5;
      const h = (o.height || 4.4) * 0.5;
      const depthSpan = count * spacing;
      const grp = new THREE.Group();
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(o.color || pal.accent || "#E2AE58"),
        transparent: true,
        opacity: o.opacity === undefined ? 0.52 : o.opacity,
      });
      const boxPts = [
        -w, -h, 0, w, -h, 0,
        w, -h, 0, w, h, 0,
        w, h, 0, -w, h, 0,
        -w, h, 0, -w, -h, 0,
      ];
      const frameGeo = new THREE.BufferGeometry();
      frameGeo.setAttribute("position", new THREE.Float32BufferAttribute(boxPts, 3));
      const frames = [];
      for (let i = 0; i < count; i++) {
        const ln = new THREE.LineSegments(frameGeo, mat);
        ln.position.z = -i * spacing;
        grp.add(ln);
        frames.push(ln);
      }
      function setTravel(zTravel) {
        for (let i = 0; i < count; i++) {
          let z = (-i * spacing + zTravel) % depthSpan;
          if (z > spacing) z -= depthSpan;
          if (z < -depthSpan + spacing) z += depthSpan;
          frames[i].position.z = z;
        }
      }
      return { group: grp, setTravel: setTravel };
    }

    // 4. Obsidian Museum Stele / Monolith Gallery (with dynamic Pedestal Odometer engraving)
    function makeMonolithGallery(items, mopts) {
      const o = mopts || {};
      const list = items || [];
      const grp = new THREE.Group();
      const steleW = o.width || 3.2;
      const steleH = o.height || 4.8;
      const steleD = o.depth || 0.28;
      const bodyMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(o.stoneColor || "#07080D"),
        metalness: 0.42,
        roughness: 0.28,
      });
      const accentHex = o.accent || pal.accent || "#E2AE58";
      const sealHex = o.sealColor || pal.accent2 || "#C83828";
      let pedestalTex = null;

      for (let i = 0; i < list.length; i++) {
        const item = list[i] || {};
        const stGrp = new THREE.Group();
        const pos = item.pos || [(i - (list.length - 1) * 0.5) * 4.2, 0.3, -i * 2.2];
        stGrp.position.set(pos[0], pos[1], pos[2]);
        if (item.rotY) stGrp.rotation.y = item.rotY;

        const w = item.width || steleW;
        const h = item.height || steleH;
        const slab = new THREE.Mesh(new THREE.BoxGeometry(w, h, steleD), bodyMat);
        stGrp.add(slab);

        const ct = api.createCanvasTexture(1024, Math.round(1024 * (h / w)), function (g, cw, ch) {
          g.clearRect(0, 0, cw, ch);
          // Double hairline trim
          g.strokeStyle = accentHex;
          g.lineWidth = 4;
          g.strokeRect(24, 24, cw - 48, ch - 48);
          g.strokeStyle = "rgba(246, 239, 226, 0.36)";
          g.lineWidth = 2;
          g.strokeRect(42, 42, cw - 84, ch - 84);

          if (Array.isArray(item.grid) && item.grid.length) {
            const cols = item.cols || 5;
            const rows = Math.ceil(item.grid.length / cols);
            const padX = 78, padTop = 92;
            const gridW = cw - padX * 2, gridH = ch * 0.66;
            const cellW = gridW / cols, cellH = gridH / rows;
            const centerIdx = Math.floor(item.grid.length / 2);
            for (let k = 0; k < item.grid.length; k++) {
              const cx = padX + (k % cols + 0.5) * cellW;
              const cy = padTop + (Math.floor(k / cols) + 0.5) * cellH;
              if (k === centerIdx && item.centerSeal) {
                g.fillStyle = sealHex;
                g.beginPath();
                g.roundRect(cx - cellW * 0.42, cy - cellH * 0.36, cellW * 0.84, cellH * 0.72, 12);
                g.fill();
                g.fillStyle = "#F6EFE2";
                g.font = '800 42px "Fserif", serif';
                g.textAlign = "center";
                g.textBaseline = "middle";
                g.fillText(item.centerSeal, cx, cy);
              } else {
                g.fillStyle = "#F6EFE2";
                g.font = '600 32px "Fserif", serif';
                g.textAlign = "center";
                g.textBaseline = "middle";
                g.fillText(String(item.grid[k]), cx, cy);
              }
            }
          } else {
            g.fillStyle = item.highlight ? sealHex : accentHex;
            g.font = '800 180px "Fserif", serif';
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillText(String(item.title || item.char || ""), cw * 0.5, ch * 0.34);

            const def = item.gloss || (api.glyphData && item.char && api.glyphData(item.char) ? api.glyphData(item.char).definition : "");
            if (def) {
              g.fillStyle = "rgba(246, 239, 226, 0.76)";
              g.font = '500 34px "Fkai", "Fserif", serif';
              g.fillText(String(def).slice(0, 26), cw * 0.5, ch * 0.68);
            }
          }
        });
        const faceMesh = new THREE.Mesh(
          new THREE.PlaneGeometry(w * 0.96, h * 0.96),
          new THREE.MeshBasicMaterial({ map: ct.texture, transparent: true, toneMapped: false })
        );
        faceMesh.position.z = steleD * 0.5 + 0.012;
        stGrp.add(faceMesh);

        if (item.pedestal !== undefined) {
          const pw = w * 1.18, ph = h * 0.22;
          const baseBox = new THREE.Mesh(new THREE.BoxGeometry(pw, ph, steleD * 2.2), bodyMat);
          baseBox.position.y = -(h * 0.5 + ph * 0.5 + 0.05);
          stGrp.add(baseBox);
          pedestalTex = api.createCanvasTexture(768, 192, function (g, cw, ch) {
            g.clearRect(0, 0, cw, ch);
            g.strokeStyle = accentHex;
            g.lineWidth = 4;
            g.strokeRect(18, 18, cw - 36, ch - 36);
            g.fillStyle = accentHex;
            g.font = '800 72px "Fnum", "Fserif", monospace';
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillText(String(item.pedestal || ""), cw * 0.5, ch * 0.52);
          });
          const pFace = new THREE.Mesh(
            new THREE.PlaneGeometry(pw * 0.88, ph * 0.84),
            new THREE.MeshBasicMaterial({ map: pedestalTex.texture, transparent: true, toneMapped: false })
          );
          pFace.position.set(0, baseBox.position.y, steleD * 1.1 + 0.014);
          stGrp.add(pFace);
        }

        grp.add(stGrp);
      }

      function updatePedestal(text) {
        if (!pedestalTex) return;
        pedestalTex.update(function (g, cw, ch) {
          g.clearRect(0, 0, cw, ch);
          g.strokeStyle = accentHex;
          g.lineWidth = 4;
          g.strokeRect(18, 18, cw - 36, ch - 36);
          g.fillStyle = accentHex;
          g.font = '800 68px "Fnum", "Fserif", monospace';
          g.textAlign = "center";
          g.textBaseline = "middle";
          g.fillText(String(text || ""), cw * 0.5, ch * 0.52);
        });
      }

      return { group: grp, updatePedestal: updatePedestal };
    }

    // 5. 3D Vermilion Seal Stamp Slam Rig + Sparks + Shockwave Rings
    function makeStampImpact(glyph, sopts) {
      const o = sopts || {};
      const tHit = o.tHit === undefined ? 1.0 : o.tHit;
      const floorY = o.floorY === undefined ? -1.35 : o.floorY;
      const dropH = o.dropHeight === undefined ? 4.4 : o.dropHeight;
      const sealHex = o.sealColor || pal.accent2 || "#C83828";
      const goldHex = o.sparkColor || pal.accent || "#E2AE58";
      const grp = new THREE.Group();

      // Obsidian lacquer stamp block with crimson rim edges
      const blockMat = new THREE.MeshStandardMaterial({
        color: 0x09080B,
        emissive: 0x260606,
        emissiveIntensity: 0.25,
        metalness: 0.72,
        roughness: 0.24,
        transparent: true,
        opacity: 1,
      });
      const block = new THREE.Mesh(new THREE.BoxGeometry(1.75, 1.35, 1.75), blockMat);
      const wireMat = new THREE.LineBasicMaterial({ color: new THREE.Color(sealHex).multiplyScalar(1.4), transparent: true, opacity: 1 });
      const wire = new THREE.LineSegments(new THREE.EdgesGeometry(block.geometry), wireMat);
      block.add(wire);
      grp.add(block);

      // Glowing carved imprint on floor
      const texImprint = api.createCanvasTexture(512, 512, function (g, cw, ch) {
        g.clearRect(0, 0, cw, ch);
        g.strokeStyle = sealHex;
        g.lineWidth = 18;
        g.strokeRect(24, 24, cw - 48, ch - 48);
        g.fillStyle = sealHex;
        g.shadowColor = sealHex;
        g.shadowBlur = 24;
        g.font = '900 320px "Fserif", serif';
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(glyph || "卬"), cw * 0.5, ch * 0.52);
      });
      const imprintMat = new THREE.MeshBasicMaterial({ map: texImprint.texture, transparent: true, opacity: 0, toneMapped: false, side: THREE.DoubleSide });
      const imprint = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5), imprintMat);
      imprint.rotation.x = -Math.PI * 0.5;
      imprint.position.y = floorY + 0.02;
      grp.add(imprint);

      // Concentric shockwave rings
      const rings = [];
      for (let i = 0; i < 3; i++) {
        const rm = new THREE.MeshBasicMaterial({ color: new THREE.Color(i === 0 ? sealHex : goldHex).multiplyScalar(1.5), transparent: true, opacity: 0, side: THREE.DoubleSide, toneMapped: false });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.86, 0.98, 48), rm);
        ring.rotation.x = -Math.PI * 0.5;
        ring.position.y = floorY + 0.025 + i * 0.005;
        grp.add(ring);
        rings.push({ mesh: ring, mat: rm, delay: i * 0.08 });
      }

      // Deterministic spark lines
      const rng = seededRng(o.seed || 7731);
      const sparks = [];
      const sparkMat = new THREE.LineBasicMaterial({ color: new THREE.Color(goldHex).multiplyScalar(1.8), transparent: true, opacity: 0 });
      const sparkPos = new Float32Array(28 * 2 * 3);
      const sparkGeo = new THREE.BufferGeometry();
      sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3));
      const sparkLines = new THREE.LineSegments(sparkGeo, sparkMat);
      grp.add(sparkLines);
      for (let i = 0; i < 28; i++) {
        sparks.push({ ang: (i / 28) * Math.PI * 2 + (rng() - 0.5) * 0.16, spd: 3.6 + rng() * 4.4, vy: 1.4 + rng() * 2.8 });
      }

      function update(t) {
        const dropDur = o.dropDur || 0.42;
        if (t < tHit) {
          const pre = tHit - dropDur;
          block.visible = t >= pre - 0.18;
          blockMat.opacity = 1;
          wireMat.opacity = 1;
          const u = clamp(1 - (tHit - t) / dropDur, 0, 1);
          const ease = u * u * u * u * u;
          block.position.y = lerp(floorY + 0.68 + dropH, floorY + 0.68, ease);
          imprintMat.opacity = 0;
          sparkMat.opacity = 0;
          for (let i = 0; i < rings.length; i++) rings[i].mat.opacity = 0;
          return 0;
        }
        const dt = t - tHit;
        const pressHold = dt < 0.32 ? 0 : smoothstep(0.32, 0.95, dt);
        block.visible = pressHold < 0.99;
        block.position.y = lerp(floorY + 0.68, floorY + 3.6, pressHold);
        blockMat.opacity = 1 - pressHold;
        wireMat.opacity = 1 - pressHold;
        imprintMat.opacity = clamp(dt * 8.0, 0, 0.96);

        for (let i = 0; i < rings.length; i++) {
          const rdt = dt - rings[i].delay;
          if (rdt > 0 && rdt < 1.35) {
            const k = rdt / 1.35;
            rings[i].mesh.scale.setScalar(0.9 + k * 5.2);
            rings[i].mat.opacity = (1 - k) * (1 - k) * 0.92;
          } else {
            rings[i].mat.opacity = 0;
          }
        }

        if (dt < 0.95) {
          sparkMat.opacity = clamp(1 - dt / 0.95, 0, 1);
          const pArr = sparkGeo.attributes.position;
          for (let i = 0; i < sparks.length; i++) {
            const sp = sparks[i];
            const r1 = 0.8 + sp.spd * dt;
            const r0 = Math.max(0.6, r1 - 0.65 * (1 - dt));
            const y1 = floorY + 0.15 + sp.vy * dt - 2.4 * dt * dt;
            const y0 = Math.max(floorY + 0.04, y1 - 0.18);
            pArr.setXYZ(i * 2, Math.cos(sp.ang) * r0, y0, Math.sin(sp.ang) * r0);
            pArr.setXYZ(i * 2 + 1, Math.cos(sp.ang) * r1, Math.max(floorY + 0.04, y1), Math.sin(sp.ang) * r1);
          }
          pArr.needsUpdate = true;
        } else {
          sparkMat.opacity = 0;
        }
        return dt < 0.85 ? Math.exp(-dt * 7.2) : 0;
      }

      return { group: grp, update: update };
    }

    // 6. Plucked Guzheng/Harmonic Strings -> Volumetric Luminous 3D Ribbons -> Standing Wave Physics -> 5-Line Staff
    function makeHarmonicStrings(count, hopts) {
      const o = hopts || {};
      const nStr = count || 5;
      const segs = o.segments || 72;
      const baseHex = o.color || pal.accent || "#E2AE58";
      const hotHex = o.hotColor || pal.text || "#FFF8EC";
      const baseHalfW = o.width || 0.036;
      const grp = new THREE.Group();
      const strings = [];

      const cBase = new THREE.Color(baseHex);
      const cHot = new THREE.Color(hotHex);

      for (let i = 0; i < nStr; i++) {
        const pos = new Float32Array((segs + 1) * 2 * 3);
        const uvs = new Float32Array((segs + 1) * 2 * 2);
        const idx = [];
        for (let j = 0; j <= segs; j++) {
          const u = j / segs;
          uvs[j * 4] = u; uvs[j * 4 + 1] = 0;
          uvs[j * 4 + 2] = u; uvs[j * 4 + 3] = 1;
          if (j < segs) {
            const a = j * 2, b = a + 1, c = a + 2, d = a + 3;
            idx.push(a, b, c, b, d, c);
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
        geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
        geo.setIndex(idx);
        const uniforms = {
          uColor: { value: cBase.clone() },
          uHotColor: { value: cHot.clone() },
          uEnergy: { value: 0.0 },
          uOpacity: { value: o.opacity === undefined ? 0.94 : o.opacity },
        };
        const mat = new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
          blending: THREE.AdditiveBlending,
          uniforms: uniforms,
          vertexShader: "varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
          fragmentShader: [
            "uniform vec3 uColor; uniform vec3 uHotColor; uniform float uEnergy; uniform float uOpacity;",
            "varying vec2 vUv;",
            "void main(){",
            "  float d = abs(vUv.y - 0.5) * 2.0;",
            "  float core = exp(-d * d * 18.0);",
            "  float halo = exp(-d * 3.2) * 0.55;",
            "  float endFade = smoothstep(0.0, 0.05, vUv.x) * smoothstep(1.0, 0.95, vUv.x);",
            "  vec3 col = mix(uColor * (1.15 + uEnergy * 0.9), uHotColor * (1.75 + uEnergy * 0.85), clamp(core + uEnergy * 0.45, 0.0, 1.0));",
            "  float a = clamp((core + halo) * endFade * uOpacity * (0.78 + 0.35 * uEnergy), 0.0, 1.0);",
            "  gl_FragColor = vec4(col, a);",
            "}",
          ].join("\n"),
        });
        const mesh = new THREE.Mesh(geo, mat);
        grp.add(mesh);
        strings.push({ geo: geo, uniforms: uniforms, idx: i });
      }

      const _ptsX = new Float32Array(segs + 1);
      const _ptsY = new Float32Array(segs + 1);
      const _ptsZ = new Float32Array(segs + 1);

      function update(t, plucks, staffMix) {
        const sm = clamp(staffMix === undefined ? 0 : staffMix, 0, 1);
        const pList = Array.isArray(plucks) ? plucks : [];
        for (let s = 0; s < nStr; s++) {
          const st = strings[s];
          const lane = s - (nStr - 1) * 0.5;
          let vibAmp = 0;
          for (let k = 0; k < pList.length; k++) {
            const pk = pList[k];
            if (pk.idx === s && t >= pk.t0) {
              const dt = t - pk.t0;
              if (dt < 2.2) {
                const wave = Math.exp(-dt * 2.6) * Math.cos(dt * (28 + s * 4.5));
                vibAmp += (pk.amp || 0.24) * wave;
              }
            }
          }
          const energyBoost = clamp(Math.abs(vibAmp) * 3.8, 0, 1);
          st.uniforms.uEnergy.value = energyBoost;
          const hw = baseHalfW * (1.0 + energyBoost * 1.15);

          for (let j = 0; j <= segs; j++) {
            const u = j / segs;
            const xPersp = lane * lerp(1.05, 0.22, u);
            const zPersp = lerp(4.8, -14.0, u);
            const yPersp = -0.75 + vibAmp * Math.sin(u * Math.PI);

            const xStaff = lerp(-5.8, 5.8, u);
            const zStaff = -1.2;
            const yStaff = lane * 0.42 + vibAmp * 0.72 * Math.sin(u * Math.PI * 3.0) + 0.14 * Math.sin(u * 8.0 + t * 2.4 + s * 0.5);

            _ptsX[j] = lerp(xPersp, xStaff, sm);
            _ptsY[j] = lerp(yPersp, yStaff, sm);
            _ptsZ[j] = lerp(zPersp, zStaff, sm);
          }

          const pArr = st.geo.attributes.position;
          const offX = lerp(hw, 0.0, sm);
          const offY = lerp(hw * 0.55, hw, sm);
          for (let j = 0; j <= segs; j++) {
            const px = _ptsX[j], py = _ptsY[j], pz = _ptsZ[j];
            pArr.setXYZ(j * 2, px - offX, py - offY, pz);
            pArr.setXYZ(j * 2 + 1, px + offX, py + offY, pz);
          }
          pArr.needsUpdate = true;
        }
      }

      return { group: grp, update: update };
    }

    // 7. Radial Mechanical & Typography Wireframes: "fan" | "radar" | "spiral" | "cardSwarm"
    function makeRadialMechanics(kind, ropts) {
      const o = ropts || {};
      const k = (kind || "radar").toLowerCase();
      const colMain = new THREE.Color(o.color || pal.accent || "#E2AE58");
      const colAlt = new THREE.Color(o.subColor || pal.text || "#F6EFE2");
      const grp = new THREE.Group();

      if (k === "fan") {
        const ribs = [];
        const nRibs = o.ribs || 15;
        const len = o.radius || 3.4;
        for (let i = 0; i < nRibs; i++) {
          const pts = [0, 0, 0, 0, len, 0, 0.32, len * 0.96, 0, 0, 0, 0];
          const g = new THREE.BufferGeometry();
          g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
          const ln = new THREE.Line(g, new THREE.LineBasicMaterial({ color: i % 3 === 0 ? colAlt : colMain, transparent: true, opacity: 0.78 }));
          grp.add(ln);
          ribs.push(ln);
        }
        return {
          group: grp,
          setProgress: function (p) {
            const spread = lerp(0.02, Math.PI * 0.88, clamp(p, 0, 1));
            for (let i = 0; i < ribs.length; i++) {
              const u = i / Math.max(1, ribs.length - 1) - 0.5;
              ribs[i].rotation.z = -u * spread;
              ribs[i].position.z = i * 0.015;
            }
          },
        };
      }

      if (k === "cardswarm") {
        const nCards = o.count || 64;
        const cw = o.cardWidth || 0.72, ch = o.cardHeight || 0.96;
        const planeGeo = new THREE.EdgesGeometry(new THREE.PlaneGeometry(cw, ch));
        const cards = [];
        const rng = seededRng(o.seed || 3319);
        const mat = new THREE.LineBasicMaterial({ color: colMain, transparent: true, opacity: 0.65 });
        for (let i = 0; i < nCards; i++) {
          const m = new THREE.LineSegments(planeGeo, mat);
          grp.add(m);
          cards.push({
            mesh: m,
            ang: rng() * Math.PI * 2,
            rad: 1.5 + rng() * 5.8,
            z0: -18 * rng(),
            spd: 2.2 + rng() * 3.2,
            rx: rng() * 3, ry: rng() * 3,
          });
        }
        return {
          group: grp,
          update: function (t) {
            for (let i = 0; i < cards.length; i++) {
              const c = cards[i];
              const a = c.ang + t * 0.35;
              let z = ((c.z0 + t * c.spd) % 18) - 12;
              c.mesh.position.set(Math.cos(a) * c.rad, Math.sin(a) * (c.rad * 0.68), z);
              c.mesh.rotation.set(c.rx + t * 0.7, c.ry + t * 0.9, a * 0.3);
            }
          },
        };
      }

      // Default: orbital "radar" / "spiral" concentric rings + sweep line
      const rings = o.rings || 5;
      for (let i = 0; i < rings; i++) {
        const r = 0.75 + i * 0.68;
        const pts = [];
        for (let a = 0; a <= 64; a++) {
          const th = (a / 64) * Math.PI * 2;
          pts.push(Math.cos(th) * r, Math.sin(th) * r, 0);
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
        grp.add(new THREE.Line(g, new THREE.LineBasicMaterial({ color: i % 2 === 0 ? colMain : colAlt, transparent: true, opacity: 0.58 - i * 0.06 })));
      }
      const handGeo = new THREE.BufferGeometry();
      handGeo.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, 0, rings * 0.72, 0, 0], 3));
      const hand = new THREE.Line(handGeo, new THREE.LineBasicMaterial({ color: colAlt, transparent: true, opacity: 0.92 }));
      grp.add(hand);
      return {
        group: grp,
        update: function (t) {
          hand.rotation.z = -t * (o.speed || 1.4);
          grp.rotation.z = t * 0.08;
        },
      };
    }

    // 8a. 3D Parabolic Milky-Way Arch of Glowing Glyphs (InstancedMesh)
    function makeGlyphArch(chars, aopts) {
      const o = aopts || {};
      const count = o.count || 320;
      const atlas = api.makeGlyphAtlas(chars || "永生僻字魑魅魍魉龙行龘龘麟次栉比", { mode: o.atlasMode || "gold-silk", cellSize: 128 });
      const planeGeo = new THREE.PlaneGeometry(o.glyphSize || 0.42, o.glyphSize || 0.42);
      const uvs = new Float32Array(count * 4);
      const posSeed = [];
      const rng = seededRng(o.seed || 5150);
      const spanX = o.spanX || 16.0;
      const archH = o.archHeight || 5.2;

      for (let i = 0; i < count; i++) {
        const uv = atlas.uvFor(i);
        uvs[i * 4] = uv.u0;
        uvs[i * 4 + 1] = uv.v0;
        uvs[i * 4 + 2] = uv.uScale;
        uvs[i * 4 + 3] = uv.vScale;
        const u = (i / count) * 2 - 1;
        const jitterX = (rng() - 0.5) * 2.2;
        const jitterY = (rng() - 0.5) * 1.8;
        const jitterZ = (rng() - 0.5) * 3.8;
        const x = u * (spanX * 0.5) + jitterX;
        const y = archH * (1 - u * u * 0.85) + jitterY;
        const z = -4.0 - Math.abs(u) * 3.5 + jitterZ;
        posSeed.push({ x: x, y: y, z: z, phase: rng() * Math.PI * 2, sc: 0.6 + rng() * 0.8 });
      }
      planeGeo.setAttribute("aTile", new THREE.InstancedBufferAttribute(uvs, 4));
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uMap: { value: atlas.texture },
          uOpacity: { value: o.opacity === undefined ? 0.86 : o.opacity },
        },
        vertexShader: [
          "attribute vec4 aTile;",
          "varying vec2 vUv;",
          "void main(){",
          "  vUv = aTile.xy + uv * aTile.zw;",
          "  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);",
          "  gl_Position = projectionMatrix * mv;",
          "}",
        ].join("\n"),
        fragmentShader: [
          "uniform sampler2D uMap; uniform float uOpacity; varying vec2 vUv;",
          "void main(){ vec4 c = texture2D(uMap, vUv); if(c.a < 0.05) discard; gl_FragColor = vec4(c.rgb * 1.35, c.a * uOpacity); }",
        ].join("\n"),
      });

      const inst = new THREE.InstancedMesh(planeGeo, mat, count);
      const dummy = new THREE.Object3D();
      function update(t) {
        for (let i = 0; i < count; i++) {
          const p = posSeed[i];
          dummy.position.set(p.x + Math.sin(t * 0.4 + p.phase) * 0.14, p.y + Math.cos(t * 0.35 + p.phase) * 0.12, p.z);
          dummy.quaternion.copy(api.camera.quaternion);
          dummy.scale.setScalar(p.sc);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
      }
      update(0);
      return { mesh: inst, update: update };
    }

    // 8b. Seeded Midpoint-Displacement Jagged Lightning Crack
    function makeLightningCrack(lopts) {
      const o = lopts || {};
      const start = o.start || [-4.5, 3.0, 0];
      const end = o.end || [4.5, -2.2, 0];
      const rng = seededRng(o.seed || 8821);

      function subdivide(p0, p1, depth, disp) {
        if (depth <= 0) return [p0, p1];
        const mid = [
          (p0[0] + p1[0]) * 0.5 + (rng() - 0.5) * disp,
          (p0[1] + p1[1]) * 0.5 + (rng() - 0.5) * disp,
          (p0[2] + p1[2]) * 0.5 + (rng() - 0.5) * disp * 0.3,
        ];
        const left = subdivide(p0, mid, depth - 1, disp * 0.52);
        const right = subdivide(mid, p1, depth - 1, disp * 0.52);
        return left.slice(0, -1).concat(right);
      }

      const mainPts = subdivide(start, end, 5, o.jitter || 1.65);
      const segPts = [];
      for (let i = 0; i < mainPts.length - 1; i++) {
        segPts.push(mainPts[i][0], mainPts[i][1], mainPts[i][2], mainPts[i + 1][0], mainPts[i + 1][1], mainPts[i + 1][2]);
        if (i % 5 === 2 && rng() > 0.35) {
          const brEnd = [
            mainPts[i][0] + (rng() - 0.5) * 2.4,
            mainPts[i][1] - 0.5 - rng() * 1.6,
            mainPts[i][2],
          ];
          const br = subdivide(mainPts[i], brEnd, 3, 0.45);
          for (let j = 0; j < br.length - 1; j++) {
            segPts.push(br[j][0], br[j][1], br[j][2], br[j + 1][0], br[j + 1][1], br[j + 1][2]);
          }
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(segPts, 3));
      const mat = new THREE.LineBasicMaterial({
        color: new THREE.Color(o.color || pal.accent || "#F6D38A").multiplyScalar(1.9),
        transparent: true,
        opacity: 1.0,
      });
      const lines = new THREE.LineSegments(geo, mat);
      lines.geometry.setDrawRange(0, 0);
      const totalVerts = segPts.length / 3;
      return {
        mesh: lines,
        setProgress: function (p, flickerT) {
          const drawCount = Math.floor(clamp(p, 0, 1) * totalVerts);
          lines.geometry.setDrawRange(0, drawCount - (drawCount % 2));
          const flick = flickerT === undefined ? 1.0 : (0.72 + 0.28 * Math.sin(flickerT * 48.0));
          mat.opacity = clamp(p > 0.01 ? flick : 0, 0, 1);
        },
      };
    }

    // 9. Cinema-4D True Beveled 3D Extruded Hanzi Solid from Make Me a Hanzi SVG strokes
    function _svgStrokeToShape(dStr, size) {
      const toks = String(dStr || "").match(/[MLQCZ]|-?\d+(?:\.\d+)?/g) || [];
      const sh = new THREE.Shape();
      const tx = function (x) { return (Number(x) / 1024 - 0.5) * size; };
      const ty = function (y) { return ((Number(y) - 388) / 1024) * size; };
      let i = 0;
      while (i < toks.length) {
        const c = toks[i++];
        if (c === "M" && i + 1 < toks.length) {
          sh.moveTo(tx(toks[i++]), ty(toks[i++]));
        } else if (c === "L" && i + 1 < toks.length) {
          sh.lineTo(tx(toks[i++]), ty(toks[i++]));
        } else if (c === "Q" && i + 3 < toks.length) {
          sh.quadraticCurveTo(tx(toks[i++]), ty(toks[i++]), tx(toks[i++]), ty(toks[i++]));
        } else if (c === "C" && i + 5 < toks.length) {
          sh.bezierCurveTo(tx(toks[i++]), ty(toks[i++]), tx(toks[i++]), ty(toks[i++]), tx(toks[i++]), ty(toks[i++]));
        } else if (c === "Z") {
          sh.closePath();
        }
      }
      return sh;
    }

    function _createMoltenFireMaterial(mopts) {
      const o = mopts || {};
      const uniforms = {
        uTime: { value: 0.0 },
        uHeat: { value: o.heat === undefined ? 1.0 : o.heat },
        uCrust: { value: new THREE.Color(o.crustColor || "#180503").convertSRGBToLinear() },
        uCore: { value: new THREE.Color(o.coreColor || "#A82414").convertSRGBToLinear() },
        uGold: { value: new THREE.Color(o.goldColor || "#E88B1A").convertSRGBToLinear() },
        uHot: { value: new THREE.Color(o.hotColor || "#FFE8A8").convertSRGBToLinear() },
      };
      return new THREE.ShaderMaterial({
        uniforms: uniforms,
        vertexShader: [
          "varying vec3 vLocal;",
          "varying vec3 vNormV;",
          "varying vec3 vViewDir;",
          "void main(){",
          "  vLocal = position;",
          "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
          "  vNormV = normalize(normalMatrix * normal);",
          "  vViewDir = normalize(-mv.xyz);",
          "  gl_Position = projectionMatrix * mv;",
          "}",
        ].join("\n"),
        fragmentShader: [
          "uniform float uTime; uniform float uHeat; uniform vec3 uCrust; uniform vec3 uCore; uniform vec3 uGold; uniform vec3 uHot;",
          "varying vec3 vLocal; varying vec3 vNormV; varying vec3 vViewDir;",
          "float h3(vec3 p){ p = fract(p * 0.3183099 + vec3(0.11, 0.17, 0.23)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }",
          "float n3(vec3 x){",
          "  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);",
          "  return mix(",
          "    mix(mix(h3(i+vec3(0,0,0)), h3(i+vec3(1,0,0)), f.x), mix(h3(i+vec3(0,1,0)), h3(i+vec3(1,1,0)), f.x), f.y),",
          "    mix(mix(h3(i+vec3(0,0,1)), h3(i+vec3(1,0,1)), f.x), mix(h3(i+vec3(0,1,1)), h3(i+vec3(1,1,1)), f.x), f.y),",
          "    f.z);",
          "}",
          "float fbm(vec3 p){",
          "  float v = 0.0; float a = 0.52;",
          "  for (int i = 0; i < 4; i++) { v += a * n3(p); p = p * 2.04 + vec3(1.7, 9.2, 3.4); a *= 0.5; }",
          "  return v;",
          "}",
          "void main(){",
          "  vec3 q = vLocal * 1.55 - vec3(0.0, uTime * 0.72, 0.0);",
          "  float f = fbm(q + vec3(fbm(q * 1.35 + uTime * 0.22) * 0.65));",
          "  vec3 n = normalize(vNormV);",
          "  vec3 v = normalize(vViewDir);",
          "  vec3 lDir = normalize(vec3(-0.48, 0.72, 0.52));",
          "  float diff = clamp(dot(n, lDir), 0.0, 1.0);",
          "  float ndv = abs(dot(n, v));",
          "  float fresnel = pow(1.0 - ndv, 2.6);",
          "  float bevelSpec = pow(max(0.0, dot(reflect(-lDir, n), v)), 18.0);",
          "  float cracks = pow(clamp(f, 0.0, 1.0), 1.95);",
          "  float heat = clamp(cracks * 1.25 + fresnel * 0.42, 0.0, 1.25) * uHeat;",
          "  vec3 base = mix(uCrust * (0.55 + 0.85 * diff), uCore * (0.75 + 0.55 * diff), smoothstep(0.18, 0.54, heat));",
          "  vec3 col = mix(base, uGold * 1.15, smoothstep(0.50, 0.82, heat));",
          "  col = mix(col, uHot * 1.35, smoothstep(0.84, 1.18, heat));",
          "  col += uGold * (fresnel * 0.55 + bevelSpec * 0.48) * uHeat;",
          "  gl_FragColor = vec4(col, 1.0);",
          "}",
        ].join("\n"),
      });
    }

    function makeExtrudedGlyph(charStr, eopts) {
      const o = eopts || {};
      const ch = String(charStr || "永").slice(0, 1);
      const size = o.size || 4.0;
      const depth = o.depth || 0.28;
      const bevel = o.bevel === undefined ? 0.036 : o.bevel;
      const preset = (o.material || o.preset || "imperial-gold").toLowerCase();
      const flyZ = o.flyZ === undefined ? 0.95 : o.flyZ;
      const gData = api.glyphData ? api.glyphData(ch) : null;
      const strokes = (gData && gData.strokes) || [];
      const medians3d = (gData && gData.medians3d) || [];
      const radSet = {};
      if (o.highlightRadical && gData && Array.isArray(gData.radicalStrokes)) {
        for (let r = 0; r < gData.radicalStrokes.length; r++) radSet[gData.radicalStrokes[r]] = true;
      }

      const grp = new THREE.Group();
      const strokeEntries = [];
      let moltenMat = null;
      let mainMat = null;
      let radMat = null;

      if (preset === "molten-fire" || preset === "fire" || preset === "magma") {
        moltenMat = _createMoltenFireMaterial(o);
        mainMat = moltenMat;
        radMat = moltenMat;
      } else if (preset === "obsidian-jade" || preset === "obsidian") {
        mainMat = api.materials.obsidianLacquer(o.materialOpts);
        radMat = api.materials.imperialGold(o.radicalOpts);
      } else {
        mainMat = api.materials.imperialGold(o.materialOpts);
        radMat = api.materials.cinnabarSeal(o.radicalOpts);
      }

      const rimCol = new THREE.Color(
        preset === "molten-fire" ? "#FFD27D" : (o.rimColor || pal.accent || "#E2AE58")
      ).multiplyScalar(preset === "obsidian-jade" ? 1.55 : 1.15);
      const rimMat = new THREE.LineBasicMaterial({
        color: rimCol,
        transparent: true,
        opacity: o.rimOpacity !== undefined ? o.rimOpacity : (preset === "obsidian-jade" ? 0.82 : (preset === "molten-fire" ? 0.18 : 0.28)),
      });

      if (strokes.length) {
        const extCfg = {
          depth: depth,
          bevelEnabled: bevel > 0.001,
          bevelThickness: bevel,
          bevelSize: bevel * 0.82,
          bevelSegments: o.bevelSegments || 2,
          curveSegments: o.curveSegments || 7,
        };
        for (let i = 0; i < strokes.length; i++) {
          const shape = _svgStrokeToShape(strokes[i], size);
          const geo = new THREE.ExtrudeGeometry(shape, extCfg);
          geo.translate(0, 0, -depth * 0.5);
          geo.computeBoundingBox();
          const bb = geo.boundingBox;
          const cx = (bb.min.x + bb.max.x) * 0.5;
          const cy = (bb.min.y + bb.max.y) * 0.5;
          geo.translate(-cx, -cy, 0);

          const pivot = new THREE.Group();
          pivot.position.set(cx, cy, 0);
          const mesh = new THREE.Mesh(geo, radSet[i] ? radMat : mainMat);
          pivot.add(mesh);
          if (rimMat.opacity > 0.02) {
            const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 38), rimMat);
            pivot.add(edges);
          }
          grp.add(pivot);

          let curve = null;
          if (medians3d[i] && medians3d[i].length >= 2) {
            const cpts = medians3d[i].map(function (pt) {
              return new THREE.Vector3(pt[0] * size, pt[1] * size, depth * 0.55);
            });
            curve = new THREE.CatmullRomCurve3(cpts);
          }
          strokeEntries.push({ pivot: pivot, mesh: mesh, cx: cx, cy: cy, curve: curve, isRadical: Boolean(radSet[i]) });
        }
      } else {
        // Fallback relief plaque when strokes are unavailable (e.g., ASCII)
        const kg = api.makeKineticGlyph(ch, { width: size * 0.9, fillTop: pal.text, fillBottom: pal.accent });
        kg.setState(0.95, 1.0, 1.0);
        grp.add(kg.group);
        strokeEntries.push({ pivot: kg.group, mesh: kg.group, cx: 0, cy: 0, curve: null, isRadical: false });
      }

      const _tipL = new THREE.Vector3();
      const _tipW = new THREE.Vector3();
      function getTip(progress) {
        if (!strokeEntries.length) return [0, 0, 0];
        const p = clamp(progress, 0, 1);
        const total = strokeEntries.length;
        const scaled = p * total;
        const idx = Math.min(total - 1, Math.floor(scaled));
        const localU = clamp(scaled - idx, 0, 1);
        const entry = strokeEntries[idx];
        if (entry.curve) {
          entry.curve.getPoint(localU, _tipL);
        } else {
          _tipL.set(entry.cx, entry.cy, depth * 0.55);
        }
        _tipW.copy(_tipL);
        grp.localToWorld(_tipW);
        return [_tipW.x, _tipW.y, _tipW.z];
      }

      function setProgress(progress, tNow) {
        if (moltenMat && tNow !== undefined) moltenMat.uniforms.uTime.value = tNow;
        const p = clamp(progress, 0, 1);
        const total = strokeEntries.length;
        const stepSpan = total > 1 ? 0.72 : 1.0;
        const normDiv = 1.0 + (total - 1) * stepSpan;
        for (let i = 0; i < total; i++) {
          const lp = clamp(p * normDiv - i * stepSpan, 0, 1);
          const e = strokeEntries[i];
          if (lp <= 0.002) {
            e.pivot.visible = false;
          } else {
            e.pivot.visible = true;
            const ease = 1 - Math.pow(1 - lp, 3);
            const pop = ease + Math.sin(lp * Math.PI) * 0.045 * (1 - lp);
            e.pivot.scale.setScalar(Math.max(0.001, pop));
            e.pivot.position.set(e.cx, e.cy, (1 - ease) * flyZ);
          }
        }
      }

      setProgress(1, 0);
      return {
        group: grp,
        strokes: strokeEntries,
        material: mainMat,
        moltenUniforms: moltenMat ? moltenMat.uniforms : null,
        setProgress: setProgress,
        getTip: getTip,
      };
    }

    // 10. Real Planar Mirror Reflection Floor (WebGLRenderTarget mirror camera + roughness blur + ripples + micro-grid)
    function _isWorldVisible(obj) {
      let cur = obj;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    }

    function makeReflectorFloor(ropts) {
      const o = ropts || {};
      const size = o.size || 68;
      const floorY = o.y === undefined ? -1.85 : o.y;
      const rw = Math.max(1, Math.floor((api.W || 1920) * (o.resScale || 0.5)));
      const rh = Math.max(1, Math.floor((api.H || 1080) * (o.resScale || 0.5)));
      const isWebGL2 = api.renderer.capabilities.isWebGL2;
      const canFloat = (isWebGL2 && api.renderer.extensions.has("EXT_color_buffer_float")) || api.renderer.extensions.has("EXT_color_buffer_half_float");
      const rtMirror = new THREE.WebGLRenderTarget(rw, rh, {
        type: canFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        depthBuffer: true,
        stencilBuffer: false,
      });

      const mirrorCam = api.camera.clone();
      const mirrorMatrix = new THREE.Matrix4();
      const _camFwd = new THREE.Vector3();
      const _camTgt = new THREE.Vector3();
      const _prevClear = new THREE.Color();

      const ripplesArr = [];
      for (let i = 0; i < 6; i++) ripplesArr.push(new THREE.Vector4(0, 0, -99, 1));
      if (Array.isArray(o.ripples)) {
        for (let i = 0; i < Math.min(6, o.ripples.length); i++) {
          const r = o.ripples[i];
          ripplesArr[i].set(r.x || 0, r.z || 0, r.t0 === undefined ? 0 : r.t0, r.amp || 1);
        }
      }

      const uniforms = {
        tMirror: { value: rtMirror.texture },
        uMirrorMatrix: { value: mirrorMatrix },
        uTint: { value: new THREE.Color(o.tint || "#E2AE58").convertSRGBToLinear() },
        uBaseColor: { value: new THREE.Color(o.baseColor || pal.background || "#040406").convertSRGBToLinear() },
        uGridColor: { value: new THREE.Color(o.gridColor || pal.accent || "#E2AE58").convertSRGBToLinear() },
        uReflectivity: { value: o.reflectivity === undefined ? 0.58 : o.reflectivity },
        uRoughness: { value: o.roughness === undefined ? 0.0022 : o.roughness },
        uGridScale: { value: o.gridScale || 2.0 },
        uGridOpacity: { value: o.gridOpacity === undefined ? 0.12 : o.gridOpacity },
        uFadeRadius: { value: o.fadeRadius || size * 0.42 },
        uTime: { value: 0.0 },
        uRipples: { value: ripplesArr },
      };

      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: true,
        extensions: { derivatives: true },
        uniforms: uniforms,
        vertexShader: [
          "uniform mat4 uMirrorMatrix;",
          "varying vec4 vMirClip;",
          "varying vec3 vWorldPos;",
          "void main(){",
          "  vec4 wp = modelMatrix * vec4(position, 1.0);",
          "  vWorldPos = wp.xyz;",
          "  vMirClip = uMirrorMatrix * wp;",
          "  gl_Position = projectionMatrix * viewMatrix * wp;",
          "}",
        ].join("\n"),
        fragmentShader: [
          "uniform sampler2D tMirror; uniform vec3 uTint; uniform vec3 uBaseColor; uniform vec3 uGridColor;",
          "uniform float uReflectivity; uniform float uRoughness; uniform float uGridScale; uniform float uGridOpacity;",
          "uniform float uFadeRadius; uniform float uTime; uniform vec4 uRipples[6];",
          "varying vec4 vMirClip; varying vec3 vWorldPos;",
          "float aaGrid(vec2 coord, float spacing, float widthPx){",
          "  vec2 q = coord / max(spacing, 0.001);",
          "  vec2 g = abs(fract(q - 0.5) - 0.5) / max(fwidth(q), vec2(0.0005));",
          "  float line = min(g.x, g.y);",
          "  return 1.0 - smoothstep(0.0, max(1.0, widthPx), line);",
          "}",
          "void main(){",
          "  vec2 p = vWorldPos.xz;",
          "  float dist = length(p);",
          "  float distFade = 1.0 - smoothstep(uFadeRadius * 0.28, uFadeRadius, dist);",
          "  vec2 uv = (vMirClip.xy / max(vMirClip.w, 0.0001)) * 0.5 + 0.5;",
          "  vec2 ripOff = vec2(0.0);",
          "  float ripGlow = 0.0;",
          "  for (int i = 0; i < 6; i++) {",
          "    vec4 rp = uRipples[i];",
          "    float dt = uTime - rp.z;",
          "    if (dt > 0.0 && dt < 4.2) {",
          "      vec2 dv = p - rp.xy;",
          "      float d = length(dv);",
          "      float rad = dt * 2.4;",
          "      float envR = exp(-abs(d - rad) * 3.4) * exp(-dt * 0.92) * rp.w;",
          "      float ring2 = exp(-abs(d - rad * 0.65) * 4.8) * exp(-dt * 1.15) * rp.w;",
          "      vec2 nrm = dv / max(d, 0.001);",
          "      ripOff += nrm * (envR * 0.014 + ring2 * 0.009) * sin((d - rad) * 18.0);",
          "      ripGlow += envR * 0.95 + ring2 * 0.60;",
          "    }",
          "  }",
          "  vec2 ruv = clamp(uv + ripOff, vec2(0.002), vec2(0.998));",
          "  float r = uRoughness * (1.0 + dist * 0.08);",
          "  vec3 refl = texture2D(tMirror, ruv).rgb * 0.36;",
          "  refl += texture2D(tMirror, clamp(ruv + vec2(r, 0.0), vec2(0.002), vec2(0.998))).rgb * 0.16;",
          "  refl += texture2D(tMirror, clamp(ruv - vec2(r, 0.0), vec2(0.002), vec2(0.998))).rgb * 0.16;",
          "  refl += texture2D(tMirror, clamp(ruv + vec2(0.0, r * 1.35), vec2(0.002), vec2(0.998))).rgb * 0.16;",
          "  refl += texture2D(tMirror, clamp(ruv - vec2(0.0, r * 1.35), vec2(0.002), vec2(0.998))).rgb * 0.16;",
          "  vec3 viewDir = normalize(cameraPosition - vWorldPos);",
          "  float fresnel = mix(0.42, 1.0, pow(1.0 - max(0.0, viewDir.y), 2.4));",
          "  float grid = 0.0;",
          "  if (uGridOpacity > 0.005) {",
          "    float minor = aaGrid(p, uGridScale, 1.25);",
          "    float major = aaGrid(p, uGridScale * 4.0, 1.7);",
          "    grid = max(minor * 0.32, major * 0.85) * uGridOpacity;",
          "  }",
          "  vec3 col = uBaseColor * 0.85;",
          "  col += refl * mix(vec3(1.0), uTint, 0.16) * (uReflectivity * fresnel * distFade);",
          "  col += uGridColor * (grid * distFade * 0.85 + ripGlow * distFade * 1.25);",
          "  float alpha = clamp(distFade * 0.96, 0.0, 1.0);",
          "  gl_FragColor = vec4(col, alpha);",
          "}",
        ].join("\n"),
      });

      const geo = new THREE.PlaneGeometry(size, size, 1, 1);
      geo.rotateX(-Math.PI * 0.5);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.y = floorY;

      if (typeof api.onPreRender === "function") {
        api.onPreRender(function (renderer, scene, cam) {
          if (!_isWorldVisible(mesh)) return;
          const worldY = mesh.getWorldPosition(new THREE.Vector3()).y;
          mirrorCam.fov = cam.fov;
          mirrorCam.aspect = cam.aspect;
          mirrorCam.near = cam.near;
          mirrorCam.far = cam.far;
          mirrorCam.updateProjectionMatrix();

          cam.getWorldDirection(_camFwd);
          _camTgt.copy(cam.position).add(_camFwd);
          mirrorCam.position.set(cam.position.x, 2 * worldY - cam.position.y, cam.position.z);
          mirrorCam.up.set(-cam.up.x, cam.up.y, -cam.up.z);
          mirrorCam.lookAt(_camTgt.x, 2 * worldY - _camTgt.y, _camTgt.z);
          mirrorCam.updateMatrixWorld();
          mirrorMatrix.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);

          mesh.visible = false;
          const prevTarget = renderer.getRenderTarget();
          renderer.getClearColor(_prevClear);
          const prevClearAlpha = renderer.getClearAlpha();
          renderer.setRenderTarget(rtMirror);
          renderer.setClearColor(0x000000, 1.0);
          renderer.clear();
          renderer.render(scene, mirrorCam);
          renderer.setClearColor(_prevClear, prevClearAlpha);
          renderer.setRenderTarget(prevTarget);
          mesh.visible = true;
        });
      }

      return {
        mesh: mesh,
        uniforms: uniforms,
        renderTarget: rtMirror,
        setTime: function (t) { uniforms.uTime.value = t; },
        setRipples: function (list) {
          for (let i = 0; i < 6; i++) {
            const r = list && list[i];
            if (r) ripplesArr[i].set(r.x || 0, r.z || 0, r.t0 === undefined ? 0 : r.t0, r.amp || 1);
            else ripplesArr[i].set(0, 0, -99, 1);
          }
        },
      };
    }

    // 11. Volumetric Horizon Glow & Chiaroscuro Mist Dome (eliminates dead-black vacuum while holding true obsidian noir)
    function makeAtmosphere(aopts) {
      const o = aopts || {};
      const uniforms = {
        uTime: { value: 0.0 },
        uZenith: { value: new THREE.Color(o.zenithColor || "#030305").convertSRGBToLinear() },
        uHorizon: { value: new THREE.Color(o.horizonColor || "#3D240B").convertSRGBToLinear() },
        uAccent: { value: new THREE.Color(o.accentColor || pal.accent2 || "#7A1D12").convertSRGBToLinear() },
        uIntensity: { value: o.intensity === undefined ? 0.48 : o.intensity },
      };
      const mat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: uniforms,
        vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: [
          "uniform float uTime; uniform vec3 uZenith; uniform vec3 uHorizon; uniform vec3 uAccent; uniform float uIntensity;",
          "varying vec3 vDir;",
          "float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }",
          "float n2(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }",
          "void main(){",
          "  vec3 d = normalize(vDir);",
          "  float hBand = exp(-abs(d.y + 0.03) * 8.2);",
          "  float az = atan(d.x, -d.z);",
          "  float mist = n2(vec2(az * 2.2 + uTime * 0.06, d.y * 5.5 - uTime * 0.03)) * 0.65",
          "             + n2(vec2(az * 4.8 - uTime * 0.09, d.y * 10.0)) * 0.35;",
          "  float centerBeam = exp(-az * az * 2.2) * exp(-abs(d.y - 0.04) * 5.4);",
          "  vec3 col = uZenith;",
          "  col += uHorizon * (hBand * (0.48 + 0.42 * mist) + centerBeam * 0.38) * uIntensity;",
          "  col += uAccent * (hBand * smoothstep(0.48, 0.94, mist) * 0.28) * uIntensity;",
          "  gl_FragColor = vec4(col, 1.0);",
          "}",
        ].join("\n"),
      });
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(o.radius || 115, 32, 20), mat);
      mesh.renderOrder = -10;
      return {
        mesh: mesh,
        uniforms: uniforms,
        update: function (t) { uniforms.uTime.value = t; },
      };
    }

    // 12. 3D Depth-Faded Optical Pinpoint Gold Dust / Rising Fire Embers
    function makeBokehParticles(bopts) {
      const o = bopts || {};
      const count = o.count || 110;
      const mode = (o.mode || "dust").toLowerCase();
      const spreadX = o.spreadX || 15.0;
      const spreadY = o.spreadY || 8.0;
      const spreadZ = o.spreadZ || 14.0;
      const baseSize = o.size || (mode === "embers" ? 13.0 : 10.5);
      const rng = seededRng(o.seed || (mode === "embers" ? 4419 : 2029));

      const seeds = [];
      const pos = new Float32Array(count * 3);
      const sizes = new Float32Array(count);
      const phases = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        const sx = (rng() - 0.5) * spreadX;
        const sy = (rng() - 0.5) * spreadY + (o.yOffset || 0.4);
        const sz = (rng() - 0.5) * spreadZ + (o.zOffset || -1.5);
        seeds.push({
          x: sx, y: sy, z: sz,
          spdY: mode === "embers" ? (0.55 + rng() * 1.45) : (0.08 + rng() * 0.22),
          sway: 0.25 + rng() * 0.75,
          freq: 0.45 + rng() * 1.1,
          ph: rng() * Math.PI * 2,
        });
        pos[i * 3] = sx; pos[i * 3 + 1] = sy; pos[i * 3 + 2] = sz;
        sizes[i] = baseSize * (0.45 + Math.pow(rng(), 1.9) * 1.25);
        phases[i] = rng() * Math.PI * 2;
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
      geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

      const uniforms = {
        uTime: { value: 0.0 },
        uColorA: { value: new THREE.Color(o.color || (mode === "embers" ? "#F59E0B" : (pal.accent || "#E2AE58"))).convertSRGBToLinear() },
        uColorB: { value: new THREE.Color(o.hotColor || (mode === "embers" ? "#FFE8A8" : (pal.text || "#FFF6DE"))).convertSRGBToLinear() },
        uOpacity: { value: o.opacity === undefined ? (mode === "embers" ? 0.68 : 0.52) : o.opacity },
      };

      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: uniforms,
        vertexShader: [
          "attribute float aSize; attribute float aPhase;",
          "uniform float uTime;",
          "varying float vAlpha; varying float vWarm;",
          "void main(){",
          "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
          "  float dist = max(1.8, -mv.z);",
          "  gl_PointSize = clamp(aSize * (6.2 / dist), 2.0, 26.0);",
          "  float tw = 0.48 + 0.52 * sin(uTime * 2.1 + aPhase);",
          "  vAlpha = tw * smoothstep(24.0, 4.5, dist) * smoothstep(1.2, 3.2, dist);",
          "  vWarm = 0.5 + 0.5 * cos(aPhase * 1.7);",
          "  gl_Position = projectionMatrix * mv;",
          "}",
        ].join("\n"),
        fragmentShader: [
          "uniform vec3 uColorA; uniform vec3 uColorB; uniform float uOpacity;",
          "varying float vAlpha; varying float vWarm;",
          "void main(){",
          "  vec2 d = gl_PointCoord - 0.5;",
          "  float r = length(d) * 2.0;",
          "  if (r > 1.0) discard;",
          "  float core = exp(-r * r * 11.5);",
          "  float halo = smoothstep(1.0, 0.32, r) * 0.22;",
          "  vec3 col = mix(uColorA, uColorB, clamp(vWarm * 0.45 + core * 0.75, 0.0, 1.0)) * (1.15 + core * 0.65);",
          "  gl_FragColor = vec4(col, (core * 0.85 + halo) * vAlpha * uOpacity);",
          "}",
        ].join("\n"),
      });

      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;

      function update(t) {
        uniforms.uTime.value = t;
        const pArr = geo.attributes.position;
        const yMin = (o.yOffset || 0.4) - spreadY * 0.5;
        for (let i = 0; i < count; i++) {
          const s = seeds[i];
          let y = s.y + t * s.spdY;
          if (mode === "embers") {
            y = yMin + (((y - yMin) % spreadY) + spreadY) % spreadY;
          } else {
            y = s.y + Math.sin(t * s.freq + s.ph) * 0.45;
          }
          const x = s.x + Math.sin(t * s.freq * 0.8 + s.ph) * s.sway;
          const z = s.z + Math.cos(t * s.freq * 0.65 + s.ph) * (s.sway * 0.7);
          pArr.setXYZ(i, x, y, z);
        }
        pArr.needsUpdate = true;
      }

      update(0);
      return { points: points, uniforms: uniforms, update: update };
    }

    // 13. Anti-CAD Volumetric Glowing 3D Tube (replaces 1px WebGL gl.LINES on hero trails & conduits)
    function makeGlowTube(points3d, topts) {
      const o = topts || {};
      const vecs = (points3d || [[0, 0, 0], [1, 0, 0]]).map(function (p) {
        return p && p.isVector3 ? p : new THREE.Vector3(p[0], p[1], p[2] || 0);
      });
      const curve = new THREE.CatmullRomCurve3(vecs.length >= 2 ? vecs : [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.2, 0, 0)]);
      const geo = new THREE.TubeGeometry(curve, o.segments || 64, o.radius || 0.048, o.radialSegments || 8, false);
      const uniforms = {
        uProgress: { value: 1.0 },
        uColor: { value: new THREE.Color(o.color || pal.accent || "#E2AE58") },
        uHotColor: { value: new THREE.Color(o.hotColor || pal.text || "#FFF8EC") },
        uOpacity: { value: o.opacity === undefined ? 0.92 : o.opacity },
      };
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: uniforms,
        vertexShader: [
          "varying vec2 vUv; varying vec3 vNormV; varying vec3 vView;",
          "void main(){",
          "  vUv = uv;",
          "  vec4 mv = modelViewMatrix * vec4(position, 1.0);",
          "  vNormV = normalize(normalMatrix * normal);",
          "  vView = normalize(-mv.xyz);",
          "  gl_Position = projectionMatrix * mv;",
          "}",
        ].join("\n"),
        fragmentShader: [
          "uniform float uProgress; uniform vec3 uColor; uniform vec3 uHotColor; uniform float uOpacity;",
          "varying vec2 vUv; varying vec3 vNormV; varying vec3 vView;",
          "void main(){",
          "  float vis = 1.0 - smoothstep(max(0.0, uProgress - 0.04), uProgress + 0.001, vUv.x);",
          "  if (uProgress <= 0.001) vis = 0.0;",
          "  float ndv = abs(dot(normalize(vNormV), normalize(vView)));",
          "  float core = pow(ndv, 1.4);",
          "  float head = exp(-abs(vUv.x - uProgress) * 26.0) * step(0.01, uProgress) * step(uProgress, 0.995);",
          "  vec3 col = mix(uColor * 1.15, uHotColor * 1.95, clamp(core * 0.72 + head, 0.0, 1.0));",
          "  float a = vis * clamp(0.32 + core * 0.68 + head * 0.6, 0.0, 1.0) * uOpacity;",
          "  gl_FragColor = vec4(col, a);",
          "}",
        ].join("\n"),
      });
      const mesh = new THREE.Mesh(geo, mat);
      const _p = new THREE.Vector3();
      return {
        mesh: mesh,
        curve: curve,
        uniforms: uniforms,
        setProgress: function (p) { uniforms.uProgress.value = clamp(p, 0, 1); },
        getPoint: function (u) {
          curve.getPoint(clamp(u, 0, 1), _p);
          return [_p.x, _p.y, _p.z];
        },
      };
    }

    return {
      makeGridFloor: makeGridFloor,
      makeCalligraphicRibbon: makeCalligraphicRibbon,
      makeWireframeCorridor: makeWireframeCorridor,
      makeMonolithGallery: makeMonolithGallery,
      makeStampImpact: makeStampImpact,
      makeHarmonicStrings: makeHarmonicStrings,
      makeRadialMechanics: makeRadialMechanics,
      makeGlyphArch: makeGlyphArch,
      makeLightningCrack: makeLightningCrack,
      makeExtrudedGlyph: makeExtrudedGlyph,
      makeReflectorFloor: makeReflectorFloor,
      makeAtmosphere: makeAtmosphere,
      makeBokehParticles: makeBokehParticles,
      makeGlowTube: makeGlowTube,
    };
  }

  global.Studio3DKit = { bind: bind };
})(typeof window !== "undefined" ? window : globalThis);
