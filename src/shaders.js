import * as THREE from 'three';

/**
 * Shared reactive uniforms updated from HUD controls.
 * uStyleMode:
 *   0 = MANGA INK (stark B&W ink pools + halftone screentone dots + cross-hatching + thick black outlines)
 *   1 = HYBRID (B&W manga halftone cathedral + vivid glowing color stained glass)
 *   2 = ANIME COLOR (Cowboy Bebop stepped cel shading + pink/blue rim + real-time black ink outlines)
 */
export const sharedUniforms = {
  uTime: { value: 0 },
  uCelBands: { value: 3.0 },
  uHatchStrength: { value: 0.85 },
  uHalftoneStrength: { value: 0.95 },
  uStyleMode: { value: 0.0 },
};

/**
 * Custom Manga Ink / Halftone Screentone / Stepped Cel Shading Material.
 */
export function createToonInkMaterial({
  baseColor = 0x26243d,
  shadowColor = 0x090714,
  rimColor = 0x998cff,
  rimIntensity = 0.55,
  rimPower = 3.2,
  isSilhouette = false,
} = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uCelBands: sharedUniforms.uCelBands,
      uHatchStrength: sharedUniforms.uHatchStrength,
      uHalftoneStrength: sharedUniforms.uHalftoneStrength,
      uStyleMode: sharedUniforms.uStyleMode,
      uBaseColor: { value: new THREE.Color(baseColor) },
      uShadowColor: { value: new THREE.Color(shadowColor) },
      uRimColor: { value: new THREE.Color(rimColor) },
      uRimIntensity: { value: rimIntensity },
      uRimPower: { value: rimPower },
      uIsSilhouette: { value: isSilhouette ? 1.0 : 0.0 },
      uRosePos: { value: new THREE.Vector3(0.0, 5.2, 0.8) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uCelBands;
      uniform float uHatchStrength;
      uniform float uHalftoneStrength;
      uniform float uStyleMode;
      uniform vec3 uBaseColor;
      uniform vec3 uShadowColor;
      uniform vec3 uRimColor;
      uniform float uRimIntensity;
      uniform float uRimPower;
      uniform float uIsSilhouette;
      uniform vec3 uRosePos;

      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewDir;

      // Rotated 45-degree manga halftone screentone dot matrix
      float halftoneDot(vec2 fragCoord, float cellSize, float darkness) {
        float c = 0.70710678;
        vec2 rot = vec2(fragCoord.x * c - fragCoord.y * c, fragCoord.x * c + fragCoord.y * c);
        vec2 cell = fract(rot / cellSize) - 0.5;
        float dist = length(cell);
        float radius = sqrt(clamp(darkness, 0.0, 1.0)) * 0.56;
        return 1.0 - smoothstep(radius - 0.06, radius + 0.06, dist);
      }

      void main() {
        vec3 N = normalize(vWorldNormal);
        vec3 V = normalize(vViewDir);

        // Primary light from Giant Rose Window
        vec3 toRose = uRosePos - vWorldPos;
        float distRose = length(toRose);
        vec3 L_rose = toRose / max(distRose, 0.001);
        float attenRose = 1.0 / (1.0 + 0.014 * distRose * distRose);
        float ndlRose = max(dot(N, L_rose), 0.0);

        // Side lancet directional fill
        vec3 L_left = normalize(vec3(-9.0, 5.4, vWorldPos.z) - vWorldPos);
        vec3 L_right = normalize(vec3(9.0, 5.4, vWorldPos.z) - vWorldPos);
        float ndlSide = max(dot(N, L_left), 0.0) * smoothstep(10.0, 1.0, abs(vWorldPos.x + 8.95))
                      + max(dot(N, L_right), 0.0) * smoothstep(10.0, 1.0, abs(vWorldPos.x - 8.95));

        // Radial light halo around the rose window on the back wall
        float radialHalo = exp(-0.085 * max(0.0, length(vWorldPos.xy - vec2(0.0, 5.2)) - 4.35))
                         * smoothstep(4.5, 0.0, abs(vWorldPos.z));

        float rawLight = ndlRose * attenRose * 2.5 + ndlSide * 0.65 + radialHalo * 0.92;
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), uRimPower);
        float rimStep = smoothstep(0.32, 0.56, fresnel);

        // Manga Pen Cross-Hatching lines (screen-space)
        float h1 = smoothstep(0.62, 0.86, sin((gl_FragCoord.x + gl_FragCoord.y) * 1.05));
        float h2 = smoothstep(0.66, 0.90, sin((gl_FragCoord.x - gl_FragCoord.y) * 1.05));

        // ============================================================
        // MODE 0 (MANGA INK) & MODE 1 (HYBRID) — Stark B&W Manga Paper
        // ============================================================
        if (uStyleMode < 1.5) {
          vec3 paperWhite = vec3(0.95, 0.94, 0.91);
          vec3 solidInk   = vec3(0.025, 0.022, 0.032);

          if (uIsSilhouette > 0.5) {
            // Stark solid-black ink silhouette with razor-thin white rim highlight (EVA-01 manga look!)
            vec3 figCol = mix(solidInk, paperWhite, rimStep * 0.92);
            gl_FragColor = vec4(figCol, 1.0);
            return;
          }

          // Quantize brightness for manga paper / screentone / solid black ink pools
          float lum = clamp(rawLight + rimStep * 0.35, 0.0, 1.0);
          float darkness = 1.0 - lum;

          // Solid black ink pool in deepest shadows
          float inkPool = smoothstep(0.76, 0.84, darkness);
          // Halftone dot-matrix screentone in midtones (like the manga sky & stone walls)
          float dotMask = halftoneDot(gl_FragCoord.xy, 6.2, smoothstep(0.12, 0.82, darkness) * uHalftoneStrength);
          // Cross-hatching strokes on shaded stone & columns
          float hatchMask = (h1 * smoothstep(0.30, 0.55, darkness) + h2 * smoothstep(0.58, 0.78, darkness)) * uHatchStrength * 0.72;

          float inkAmount = clamp(max(inkPool, max(dotMask * 0.88, hatchMask)), 0.0, 1.0);
          vec3 mangaCol = mix(paperWhite, solidInk, inkAmount);
          gl_FragColor = vec4(mangaCol, 1.0);
          return;
        }

        // ============================================================
        // MODE 2 (ANIME COLOR) — Hard-Edged Cel Shading + Ink Hatching
        // ============================================================
        float bands = max(2.0, uCelBands);
        float cel = floor(clamp(rawLight, 0.0, 0.999) * bands) / (bands - 1.0);
        vec3 col = mix(uShadowColor, uBaseColor, cel);

        // Cool blue halo from side lancets + backwall
        col += vec3(0.26, 0.40, 0.92) * (ndlSide * 0.24 + radialHalo * 0.32);

        // Ink cross-hatching + subtle screentone in deep shadow bands
        float shadowMask = 1.0 - smoothstep(0.08, 0.50, rawLight);
        float hatch = (h1 * shadowMask + h2 * smoothstep(0.26, 0.02, rawLight) * 0.75);
        float dots = halftoneDot(gl_FragCoord.xy, 6.5, shadowMask * 0.45 * uHalftoneStrength);
        col *= (1.0 - clamp(max(hatch * uHatchStrength * 0.48, dots * 0.25), 0.0, 0.72));

        // Crisp Anime Rim Light
        vec3 rimTint = mix(uRimColor, vec3(1.0, 0.55, 0.86), clamp(attenRose * 1.6, 0.0, 1.0));
        col += rimTint * rimStep * uRimIntensity * (0.35 + 0.65 * (ndlRose + ndlSide + radialHalo));

        if (uIsSilhouette > 0.5) {
          col = mix(vec3(0.008, 0.006, 0.016), col, 0.18);
          col += vec3(1.0, 0.52, 0.84) * rimStep * 0.45;
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * 100% Procedural GLSL Rose Window Stained-Glass Shader.
 * Supports MANGA INK (crisp monochrome inked stained glass) & COLOR/HYBRID (vivid glowing Cowboy Bebop palette).
 */
export function createRoseGlassMaterial(radius = 4.55) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uStyleMode: sharedUniforms.uStyleMode,
      uHalftoneStrength: sharedUniforms.uHalftoneStrength,
      uRadius: { value: radius },
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uStyleMode;
      uniform float uHalftoneStrength;
      uniform float uRadius;
      varying vec3 vLocalPos;

      vec3 hash33(vec3 p) {
        p = vec3(
          dot(p, vec3(127.1, 311.7, 74.7)),
          dot(p, vec3(269.5, 183.3, 246.1)),
          dot(p, vec3(113.5, 271.9, 124.6))
        );
        return fract(sin(p) * 43758.5453123);
      }

      vec3 voronoi3d(vec3 x) {
        vec3 n = floor(x);
        vec3 f = fract(x);
        float f1 = 8.0, f2 = 8.0, id = 0.0;
        for (int k = -1; k <= 1; k++) {
          for (int j = -1; j <= 1; j++) {
            for (int i = -1; i <= 1; i++) {
              vec3 g = vec3(float(i), float(j), float(k));
              vec3 o = hash33(n + g);
              vec3 r = g + o - f;
              float d = dot(r, r);
              if (d < f1) { f2 = f1; f1 = d; id = o.x; }
              else if (d < f2) { f2 = d; }
            }
          }
        }
        return vec3(sqrt(f1), sqrt(f2) - sqrt(f1), id);
      }

      float halftoneDot(vec2 fragCoord, float cellSize, float darkness) {
        float c = 0.70710678;
        vec2 rot = vec2(fragCoord.x * c - fragCoord.y * c, fragCoord.x * c + fragCoord.y * c);
        vec2 cell = fract(rot / cellSize) - 0.5;
        float radius = sqrt(clamp(darkness, 0.0, 1.0)) * 0.54;
        return 1.0 - smoothstep(radius - 0.06, radius + 0.06, length(cell));
      }

      vec3 radialPalette(float r) {
        vec3 c0 = vec3(1.00, 0.45, 0.30);
        vec3 c1 = vec3(0.95, 0.16, 0.24);
        vec3 c2 = vec3(0.22, 0.84, 1.00);
        vec3 c3 = vec3(1.00, 0.76, 0.28);
        vec3 c4 = vec3(0.32, 0.86, 1.00);
        vec3 c5 = vec3(0.98, 0.36, 0.65);
        vec3 c6 = vec3(0.14, 0.10, 0.32);
        vec3 c7 = vec3(1.00, 0.50, 0.84);
        vec3 col = mix(c0, c1, smoothstep(0.00, 0.14, r));
        col = mix(col, c2, smoothstep(0.14, 0.25, r));
        col = mix(col, c3, smoothstep(0.25, 0.38, r));
        col = mix(col, c4, smoothstep(0.38, 0.56, r));
        col = mix(col, c5, smoothstep(0.56, 0.72, r));
        col = mix(col, c6, smoothstep(0.72, 0.85, r));
        col = mix(col, c7, smoothstep(0.85, 0.95, r));
        return col;
      }

      vec3 jewelTint(float id) {
        if (id < 0.25) return vec3(0.18, 0.16, 0.48);
        if (id < 0.55) return vec3(0.28, 0.86, 1.00);
        if (id < 0.80) return vec3(1.00, 0.80, 0.38);
        return vec3(1.00, 0.36, 0.58);
      }

      void main() {
        vec2 p = vLocalPos.xy / uRadius;
        float r = length(p);
        float theta = atan(p.y, p.x);

        vec3 symCoord = vec3(r * 3.4, cos(12.0 * theta) * 0.7, sin(12.0 * theta) * 0.7) * 3.6;
        vec3 vor = voronoi3d(symCoord);
        float leadMask = smoothstep(0.035, 0.085, vor.y);

        // MODE 0: Pure High-Contrast Manga Ink Rose Window (white radiant sun + halftone panes + black lead lines)
        if (uStyleMode < 0.5) {
          float tone = mix(0.02, 0.42, smoothstep(0.18, 0.85, r)) * (0.45 + 0.55 * vor.z);
          // Bright pure-white outer halo ring & center core
          tone *= (1.0 - smoothstep(0.88, 0.95, r));
          float dotInk = halftoneDot(gl_FragCoord.xy, 5.4, tone * uHalftoneStrength);
          vec3 paper = vec3(1.02, 1.01, 0.98);
          vec3 ink   = vec3(0.02, 0.02, 0.03);
          vec3 col = mix(paper, ink, dotInk * 0.65);
          col = mix(ink, col, leadMask);
          gl_FragColor = vec4(col, 1.0);
          return;
        }

        // MODE 1 (HYBRID) & MODE 2 (ANIME COLOR): Vivid Glowing Stained Glass
        vec3 baseCol = radialPalette(r);
        vec3 paneCol = jewelTint(vor.z);
        vec3 col = mix(baseCol, paneCol, 0.42);
        float paint = 0.78 + 0.22 * sin(p.x * 26.0 + sin(p.y * 19.0)) * cos(p.y * 23.0);
        col *= paint;
        col *= mix(0.05, 1.0, leadMask);

        float shimmer = 0.96 + 0.04 * sin(uTime * 1.4 + r * 6.0);
        float boost = mix(1.75, 1.25, smoothstep(0.0, 0.6, r));
        boost = mix(boost, 0.85, smoothstep(0.65, 0.84, r));
        boost = mix(boost, 2.25, smoothstep(0.88, 0.98, r));

        gl_FragColor = vec4(col * boost * shimmer, 1.0);
      }
    `,
  });
}

/**
 * Procedural GLSL Lancet Stained-Glass Shader (B&W Manga or Blue-Dominant Color).
 */
export function createLancetGlassMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: sharedUniforms.uTime,
      uStyleMode: sharedUniforms.uStyleMode,
    },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uStyleMode;
      varying vec3 vWorldPos;

      vec2 hash22(vec2 p) {
        p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)));
        return fract(sin(p) * 43758.5453);
      }

      vec3 voronoi2d(vec2 x) {
        vec2 n = floor(x);
        vec2 f = fract(x);
        float f1 = 8.0, f2 = 8.0, id = 0.0;
        for (int j = -1; j <= 1; j++) {
          for (int i = -1; i <= 1; i++) {
            vec2 g = vec2(float(i), float(j));
            vec2 o = hash22(n + g);
            vec2 r = g + o - f;
            float d = dot(r, r);
            if (d < f1) { f2 = f1; f1 = d; id = o.x; }
            else if (d < f2) { f2 = d; }
          }
        }
        return vec3(sqrt(f1), sqrt(f2) - sqrt(f1), id);
      }

      void main() {
        vec2 uv = vWorldPos.zy * 2.4;
        vec3 vor = voronoi2d(uv);
        float lead = smoothstep(0.04, 0.11, vor.y);

        if (uStyleMode < 0.5) {
          vec3 col = mix(vec3(0.02), vec3(0.96, 0.95, 0.92), lead);
          gl_FragColor = vec4(col, 1.0);
          return;
        }

        vec3 col = vec3(0.08, 0.22, 0.72);
        if (vor.z > 0.30) col = vec3(0.22, 0.62, 1.00);
        if (vor.z > 0.68) col = vec3(0.58, 0.88, 1.00);
        if (vor.z > 0.86) col = vec3(0.95, 0.28, 0.40);
        if (vor.z > 0.94) col = vec3(1.00, 0.80, 0.35);

        col *= mix(0.05, 1.0, lead);
        float shimmer = 0.96 + 0.04 * sin(uTime * 1.1 + vWorldPos.z * 0.5);
        gl_FragColor = vec4(col * 1.45 * shimmer, 1.0);
      }
    `,
  });
}

/**
 * Post-Processing Shader: Bold View-Dependent Sobel Ink Outlines (Depth + Normal) + Subtle Paper Grain.
 */
export const InkOutlinePostShader = {
  uniforms: {
    tDiffuse: { value: null },
    tNormal: { value: null },
    tDepth: { value: null },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uInkStrength: { value: 1.45 },
    uStyleMode: { value: 0.0 },
    uTime: { value: 0 },
    uCameraNear: { value: 0.2 },
    uCameraFar: { value: 120.0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tDiffuse;
    uniform sampler2D tNormal;
    uniform sampler2D tDepth;
    uniform vec2 uResolution;
    uniform float uInkStrength;
    uniform float uStyleMode;
    uniform float uTime;
    uniform float uCameraNear;
    uniform float uCameraFar;

    varying vec2 vUv;

    float getLinearDepth(vec2 uv) {
      float fragCoordZ = texture2D(tDepth, uv).x;
      float viewZ = perspectiveDepthToViewZ(fragCoordZ, uCameraNear, uCameraFar);
      return viewZToOrthographicDepth(viewZ, uCameraNear, uCameraFar);
    }

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 texel = (1.0 + 0.35 * clamp(uInkStrength, 0.0, 2.0)) / uResolution;
      vec4 sceneCol = texture2D(tDiffuse, vUv);

      // Roberts Cross on Depth + Normal — crisp manga ink contours at every camera angle!
      float dTL = getLinearDepth(vUv + texel * vec2(-1.0,  1.0));
      float dTR = getLinearDepth(vUv + texel * vec2( 1.0,  1.0));
      float dBL = getLinearDepth(vUv + texel * vec2(-1.0, -1.0));
      float dBR = getLinearDepth(vUv + texel * vec2( 1.0, -1.0));
      float depthEdge = abs(dTL - dBR) + abs(dTR - dBL);
      depthEdge = smoothstep(0.0025, 0.011, depthEdge);

      vec3 nTL = texture2D(tNormal, vUv + texel * vec2(-1.0,  1.0)).rgb;
      vec3 nTR = texture2D(tNormal, vUv + texel * vec2( 1.0,  1.0)).rgb;
      vec3 nBL = texture2D(tNormal, vUv + texel * vec2(-1.0, -1.0)).rgb;
      vec3 nBR = texture2D(tNormal, vUv + texel * vec2( 1.0, -1.0)).rgb;
      float normalEdge = length(nTL - nBR) + length(nTR - nBL);
      normalEdge = smoothstep(0.26, 0.62, normalEdge);

      float edge = clamp(max(depthEdge, normalEdge * 0.92) * uInkStrength, 0.0, 1.0);
      vec3 inkColor = vec3(0.015, 0.012, 0.025);
      vec3 col = mix(sceneCol.rgb, inkColor, edge * 0.95);

      // Subtle paper/film grain
      float grain = (rand(vUv * uResolution * 0.5 + fract(uTime * 8.0)) - 0.5) * 0.035;
      col += grain;

      // Vignette (stronger in color mode, lighter in manga paper mode)
      vec2 centered = vUv - 0.5;
      float vigStrength = uStyleMode < 0.5 ? 0.22 : 0.48;
      float vig = 1.0 - dot(centered, centered) * vigStrength;
      col *= clamp(vig, 0.55, 1.0);

      gl_FragColor = vec4(max(col, 0.0), 1.0);
    }
  `,
};
