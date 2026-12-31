import * as THREE from 'three';
import {
  sharedUniforms,
  createToonInkMaterial,
  createRoseGlassMaterial,
  createLancetGlassMaterial,
} from './shaders.js';

/**
 * Coordinate convention (Three.js Y-up, mirrored 1:1 from our Blender scene):
 *   X: left (-) to right (+)
 *   Y: vertical height (Rose Window centered at Y = 5.2, R = 4.55)
 *   Z: depth (Back wall at Z = 0, Nave extends toward +Z, Camera at Z ≈ +17.2 looking toward -Z)
 */
const ROSE_Y = 5.2;
const ROSE_R = 4.55;

function addTorusXY(parent, cx, cy, cz, majorR, minorR, mat, majorSegs = 64, minorSegs = 10) {
  const geo = new THREE.TorusGeometry(majorR, minorR, minorSegs, majorSegs);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(cx, cy, cz);
  parent.add(mesh);
  return mesh;
}

function addRadialStrutXY(parent, cx, cy, cz, r0, r1, ang, width, depth, mat) {
  const len = r1 - r0;
  const geo = new THREE.BoxGeometry(len, width, depth);
  const mesh = new THREE.Mesh(geo, mat);
  const rm = (r0 + r1) * 0.5;
  mesh.position.set(cx + rm * Math.cos(ang), cy + rm * Math.sin(ang), cz);
  mesh.rotation.z = ang;
  parent.add(mesh);
  return mesh;
}

function gothicArchCurve(p0, p1, apexY, steps = 24) {
  const pts = [];
  const mid = new THREE.Vector3().addVectors(p0, p1).multiplyScalar(0.5);
  const apex = new THREE.Vector3(mid.x, apexY, mid.z);
  const half = Math.floor(steps / 2);

  for (let i = 0; i <= half; i++) {
    const t = i / half;
    const a = t * (Math.PI * 0.5);
    const h = 1.0 - Math.cos(a);
    const v = Math.sin(a);
    pts.push(new THREE.Vector3(
      p0.x + (apex.x - p0.x) * h,
      p0.y + (apex.y - p0.y) * v,
      p0.z + (apex.z - p0.z) * h,
    ));
  }
  for (let i = 1; i <= half; i++) {
    const t = i / half;
    const a = t * (Math.PI * 0.5);
    const h = Math.sin(a);
    const v = Math.cos(a);
    pts.push(new THREE.Vector3(
      apex.x + (p1.x - apex.x) * h,
      p1.y + (apex.y - p1.y) * v,
      apex.z + (p1.z - apex.z) * h,
    ));
  }
  return new THREE.CatmullRomCurve3(pts);
}

function addVaultRib(parent, p0, p1, apexY, radius, mat, tubularSegs = 28) {
  const curve = gothicArchCurve(p0, p1, apexY, 24);
  const geo = new THREE.TubeGeometry(curve, tubularSegs, radius, 8, false);
  const mesh = new THREE.Mesh(geo, mat);
  parent.add(mesh);
  return mesh;
}

function addLimb(parent, p0, p1, r0, r1, mat) {
  const v0 = new THREE.Vector3(...p0);
  const v1 = new THREE.Vector3(...p1);
  const dir = new THREE.Vector3().subVectors(v1, v0);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r1, r0, len, 14);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(v0).addScaledVector(dir, 0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  parent.add(mesh);
  return mesh;
}

function addEllipsoid(parent, pos, radii, mat) {
  const geo = new THREE.SphereGeometry(1, 16, 12);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...pos);
  mesh.scale.set(...radii);
  parent.add(mesh);
  return mesh;
}

export function buildCathedralScene(scene) {
  const root = new THREE.Group();
  scene.add(root);

  // Shared Toon + Ink Materials
  const matWall = createToonInkMaterial({
    baseColor: 0x262544,
    shadowColor: 0x070612,
    rimColor: 0x627aff,
    rimIntensity: 0.45,
    rimPower: 3.4,
  });

  const matTrim = createToonInkMaterial({
    baseColor: 0x35345c,
    shadowColor: 0x0a0818,
    rimColor: 0x7c92ff,
    rimIntensity: 0.65,
    rimPower: 2.8,
  });

  const matIron = createToonInkMaterial({
    baseColor: 0x181529,
    shadowColor: 0x05040b,
    rimColor: 0xf08cd0,
    rimIntensity: 0.55,
    rimPower: 2.5,
    isSilhouette: true,
  });

  const matFigure = createToonInkMaterial({
    baseColor: 0x100c1e,
    shadowColor: 0x030208,
    rimColor: 0xff8ad8,
    rimIntensity: 0.85,
    rimPower: 2.2,
    isSilhouette: true,
  });

  const matRoseGlass = createRoseGlassMaterial(ROSE_R);
  const matLancetGlass = createLancetGlassMaterial();
  const matPinkHalo = new THREE.ShaderMaterial({
    uniforms: { uStyleMode: sharedUniforms.uStyleMode },
    vertexShader: `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform float uStyleMode;
      void main() {
        vec3 col = uStyleMode < 0.5 ? vec3(1.04, 1.03, 1.0) : vec3(2.2, 0.92, 1.75);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  // =========================================================
  // 1. CATHEDRAL BACK WALL WITH CIRCULAR ROSE WINDOW OPENING
  // =========================================================
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-12, -2.5);
  wallShape.lineTo(12, -2.5);
  wallShape.lineTo(12, 15.5);
  wallShape.lineTo(-12, 15.5);
  wallShape.closePath();

  const hole = new THREE.Path();
  hole.absarc(0, ROSE_Y, ROSE_R, 0, Math.PI * 2, true);
  wallShape.holes.push(hole);

  const wallGeo = new THREE.ExtrudeGeometry(wallShape, {
    depth: 1.2,
    bevelEnabled: false,
    curveSegments: 64,
  });
  wallGeo.translate(0, 0, -0.6);
  const backWall = new THREE.Mesh(wallGeo, matWall);
  root.add(backWall);

  // 3 Stepped Stone Archivolts around the Rose Window
  addTorusXY(root, 0, ROSE_Y, 0.68, ROSE_R + 0.34, 0.22, matTrim, 72, 12);
  addTorusXY(root, 0, ROSE_Y, 0.56, ROSE_R + 0.14, 0.14, matTrim, 72, 10);
  addTorusXY(root, 0, ROSE_Y, 0.40, ROSE_R - 0.02, 0.10, matTrim, 72, 10);

  // Flanking Back-Wall Gothic Piers & Spandrel Oculi
  for (const side of [-1, 1]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.65, 13.5, 0.75), matTrim);
    pier.position.set(side * 5.25, 5.2, 0.75);
    root.add(pier);

    const pilaster = new THREE.Mesh(new THREE.BoxGeometry(0.22, 13.5, 0.35), matTrim);
    pilaster.position.set(side * 4.88, 5.2, 0.82);
    root.add(pilaster);

    addTorusXY(root, side * 4.45, 1.2, 0.62, 0.72, 0.09, matTrim, 36, 10);

    const upperSpandrel = new THREE.Mesh(new THREE.BoxGeometry(0.45, 3.0, 0.55), matTrim);
    upperSpandrel.position.set(side * 4.7, 9.6, 0.75);
    upperSpandrel.rotation.z = -side * 0.28;
    root.add(upperSpandrel);
  }

  // Enclosure Side Walls, Ceiling & Floor
  const sideWallGeo = new THREE.BoxGeometry(0.6, 18.0, 28.0);
  const wallL = new THREE.Mesh(sideWallGeo, matWall);
  wallL.position.set(-9.25, 6.0, 11.0);
  root.add(wallL);

  const wallR = new THREE.Mesh(sideWallGeo, matWall);
  wallR.position.set(9.25, 6.0, 11.0);
  root.add(wallR);

  const ceiling = new THREE.Mesh(new THREE.BoxGeometry(22.0, 0.6, 28.0), matWall);
  ceiling.position.set(0, 14.5, 11.0);
  root.add(ceiling);

  const floor = new THREE.Mesh(new THREE.BoxGeometry(22.0, 0.6, 28.0), matWall);
  floor.position.set(0, -2.2, 11.0);
  root.add(floor);

  // =========================================================
  // 2. GIANT ROSE WINDOW (3D TRACERY + PROCEDURAL GLASS + HALO)
  // =========================================================
  const roseGroup = new THREE.Group();
  root.add(roseGroup);

  const TZ = 0.14;
  // Concentric rings
  addTorusXY(roseGroup, 0, ROSE_Y, TZ, 0.72, 0.055, matIron, 48, 8);
  addTorusXY(roseGroup, 0, ROSE_Y, TZ, 1.18, 0.060, matIron, 56, 8);
  addTorusXY(roseGroup, 0, ROSE_Y, TZ, 1.68, 0.070, matIron, 64, 8);
  addTorusXY(roseGroup, 0, ROSE_Y, TZ, 3.20, 0.075, matIron, 72, 8);
  addTorusXY(roseGroup, 0, ROSE_Y, TZ, 4.22, 0.065, matIron, 80, 8);
  addTorusXY(roseGroup, 0, ROSE_Y, TZ, 4.50, 0.085, matIron, 80, 8);

  // Radial ribs (stopping cleanly at circular medallion borders!)
  for (let i = 0; i < 12; i++) {
    const aMain = (2 * Math.PI * i) / 12;
    const aMid = aMain + Math.PI / 12;
    addRadialStrutXY(roseGroup, 0, ROSE_Y, TZ, 0.72, 3.29, aMain, 0.075, 0.18, matIron);
    addRadialStrutXY(roseGroup, 0, ROSE_Y, TZ, 4.15, 4.50, aMain, 0.070, 0.16, matIron);
    addRadialStrutXY(roseGroup, 0, ROSE_Y, TZ, 1.68, 1.88, aMid, 0.055, 0.14, matIron);
    addRadialStrutXY(roseGroup, 0, ROSE_Y, TZ, 3.00, 4.50, aMid, 0.055, 0.14, matIron);

    // 12 inner petal rings
    addTorusXY(roseGroup, 0.95 * Math.cos(aMid), ROSE_Y + 0.95 * Math.sin(aMid), TZ, 0.21, 0.030, matIron, 20, 6);

    // 12 mid-ring circular medallions
    const mx = 2.44 * Math.cos(aMid);
    const my = ROSE_Y + 2.44 * Math.sin(aMid);
    addTorusXY(roseGroup, mx, my, TZ, 0.56, 0.052, matIron, 28, 8);
    addTorusXY(roseGroup, mx, my, TZ, 0.45, 0.024, matIron, 24, 6);

    // 12 outer-ring circular medallions
    addTorusXY(roseGroup, 3.72 * Math.cos(aMain), ROSE_Y + 3.72 * Math.sin(aMain), TZ, 0.43, 0.048, matIron, 26, 8);
  }

  // 24 outer border jewel rings
  for (let i = 0; i < 24; i++) {
    const a = (2 * Math.PI * i) / 24 + Math.PI / 24;
    addTorusXY(roseGroup, 4.36 * Math.cos(a), ROSE_Y + 4.36 * Math.sin(a), TZ, 0.10, 0.022, matIron, 14, 6);
  }

  // Procedural Stained-Glass Disc
  const glassDisc = new THREE.Mesh(new THREE.CircleGeometry(ROSE_R, 72), matRoseGlass);
  glassDisc.position.set(0, ROSE_Y, -0.02);
  roseGroup.add(glassDisc);

  // Iconic Glowing Pink-Lavender Outer Rim Halo
  addTorusXY(roseGroup, 0, ROSE_Y, 0.06, 4.46, 0.095, matPinkHalo, 80, 10);

  // =========================================================
  // 3. CLUSTERED GOTHIC COLUMNS & CROSS-RIBBED VAULT CEILING
  // =========================================================
  const naveGroup = new THREE.Group();
  root.add(naveGroup);

  const BAY_ZS = [0.75, 4.4, 8.4, 12.4, 16.4, 20.4];
  const COL_X = 6.15;
  const WALL_X = 8.95;
  const SPRING_Y = 8.4;
  const APEX_Y = 13.5;
  const ARCADE_Y = 4.5;
  const ARCADE_APEX_Y = 6.8;

  for (let b = 1; b < BAY_ZS.length; b++) {
    const bz = BAY_ZS[b];
    for (const side of [-1, 1]) {
      const cx = side * COL_X;
      // Base plinth
      const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.8, 1.15), matTrim);
      plinth.position.set(cx, -1.2, bz);
      naveGroup.add(plinth);

      // Core shaft
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, SPRING_Y + 0.3, 14), matTrim);
      shaft.position.set(cx, (SPRING_Y - 0.3) * 0.5, bz);
      naveGroup.add(shaft);

      // 4 engaged colonnettes
      for (let k = 0; k < 4; k++) {
        const ang = k * Math.PI * 0.5;
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, SPRING_Y + 0.3, 10), matTrim);
        col.position.set(cx + 0.36 * Math.cos(ang), (SPRING_Y - 0.3) * 0.5, bz + 0.36 * Math.sin(ang));
        naveGroup.add(col);
      }

      // Capitals
      const cap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.52, 0.35, 14), matTrim);
      cap1.position.set(cx, ARCADE_Y, bz);
      naveGroup.add(cap1);

      const cap2 = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.56, 0.50, 14), matTrim);
      cap2.position.set(cx, SPRING_Y, bz);
      naveGroup.add(cap2);

      // Upper pilaster
      const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, APEX_Y - SPRING_Y + 0.6, 10), matTrim);
      upper.position.set(cx, (SPRING_Y + APEX_Y + 0.6) * 0.5, bz);
      naveGroup.add(upper);
    }

    // Transverse pointed arch across nave
    addVaultRib(
      naveGroup,
      new THREE.Vector3(-COL_X, SPRING_Y, bz),
      new THREE.Vector3(COL_X, SPRING_Y, bz),
      APEX_Y,
      0.22,
      matTrim,
      26,
    );
  }

  for (let i = 0; i < BAY_ZS.length - 1; i++) {
    const z0 = BAY_ZS[i];
    const z1 = BAY_ZS[i + 1];
    const zm = (z0 + z1) * 0.5;

    // Diagonal cross ribs
    addVaultRib(naveGroup, new THREE.Vector3(-COL_X, SPRING_Y, z0), new THREE.Vector3(COL_X, SPRING_Y, z1), APEX_Y, 0.14, matTrim, 22);
    addVaultRib(naveGroup, new THREE.Vector3(COL_X, SPRING_Y, z0), new THREE.Vector3(-COL_X, SPRING_Y, z1), APEX_Y, 0.14, matTrim, 22);

    // Boss keystone
    const boss = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 8), matTrim);
    boss.position.set(0, APEX_Y, zm);
    naveGroup.add(boss);

    // Ridge rib
    const ridge = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, z1 - z0, 8), matTrim);
    ridge.rotation.x = Math.PI * 0.5;
    ridge.position.set(0, APEX_Y, zm);
    naveGroup.add(ridge);

    for (const side of [-1, 1]) {
      const sx = side * COL_X;
      addVaultRib(naveGroup, new THREE.Vector3(sx, ARCADE_Y, z0), new THREE.Vector3(sx, ARCADE_Y, z1), ARCADE_APEX_Y, 0.20, matTrim, 18);
      addVaultRib(naveGroup, new THREE.Vector3(sx, SPRING_Y, z0), new THREE.Vector3(sx, SPRING_Y, z1), 11.4, 0.16, matTrim, 18);
      addVaultRib(naveGroup, new THREE.Vector3(sx, ARCADE_Y, z1), new THREE.Vector3(side * WALL_X, ARCADE_Y, z1), 6.9, 0.15, matTrim, 14);
    }
  }

  // =========================================================
  // 4. SIDE-WALL PAIRED LANCET STAINED-GLASS WINDOWS + OCULUS
  // =========================================================
  const lancetShape = new THREE.Shape();
  const hw = 0.52;
  const rectH = 3.9;
  const archH = 1.3;
  lancetShape.moveTo(-hw, 0);
  lancetShape.lineTo(-hw, rectH);
  for (let k = 1; k <= 8; k++) {
    const a = (k / 8) * Math.PI * 0.5;
    lancetShape.lineTo(-hw + hw * (1 - Math.cos(a)), rectH + archH * Math.sin(a));
  }
  for (let k = 1; k <= 8; k++) {
    const a = (k / 8) * Math.PI * 0.5;
    lancetShape.lineTo(hw * Math.sin(a), rectH + archH * Math.cos(a));
  }
  lancetShape.lineTo(hw, 0);
  lancetShape.closePath();

  const lancetGlassGeo = new THREE.ShapeGeometry(lancetShape);
  const oculusGlassGeo = new THREE.CircleGeometry(0.46, 24);
  const BAY_CENTERS_Z = [2.6, 6.4, 10.4, 14.4];

  for (const bz of BAY_CENTERS_Z) {
    for (const side of [-1, 1]) {
      const wx = side * WALL_X;
      const rotY = side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      const inward = -side;

      for (const dz of [-0.72, 0.72]) {
        const g = new THREE.Mesh(lancetGlassGeo, matLancetGlass);
        g.position.set(wx, 2.5, bz + dz);
        g.rotation.y = rotY;
        naveGroup.add(g);

        // Horizontal & vertical mullion bars
        for (const frac of [0.25, 0.5, 0.75, 1.0]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.055, hw * 2.0), matIron);
          bar.position.set(wx + inward * 0.06, 2.5 + rectH * frac, bz + dz);
          naveGroup.add(bar);
        }
        const vbar = new THREE.Mesh(new THREE.BoxGeometry(0.12, rectH + archH * 0.9, 0.055), matIron);
        vbar.position.set(wx + inward * 0.06, 2.5 + (rectH + archH * 0.9) * 0.5, bz + dz);
        naveGroup.add(vbar);
      }

      // Upper circular oculus
      const oc = new THREE.Mesh(oculusGlassGeo, matLancetGlass);
      oc.position.set(wx, 8.75, bz);
      oc.rotation.y = rotY;
      naveGroup.add(oc);

      const ocFrame = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.06, 8, 24), matIron);
      ocFrame.position.set(wx + inward * 0.07, 8.75, bz);
      ocFrame.rotation.y = rotY;
      naveGroup.add(ocFrame);
    }
  }

  // =========================================================
  // 5. FOREGROUND BALCONY DECK & GRID RAILING
  // =========================================================
  const balcGroup = new THREE.Group();
  root.add(balcGroup);

  const BALC_Z = 4.2;
  const RAIL_Z = 4.65;

  const deck = new THREE.Mesh(new THREE.BoxGeometry(20.0, 0.70, 2.2), matIron);
  deck.position.set(0, 0.60, BALC_Z);
  balcGroup.add(deck);

  for (const [ry, rh, rd] of [
    [1.07, 0.08, 0.09],
    [1.43, 0.045, 0.05],
    [1.78, 0.045, 0.05],
    [1.99, 0.08, 0.12],
  ]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(20.0, rh, rd), matIron);
    rail.position.set(0, ry, RAIL_Z);
    balcGroup.add(rail);
  }

  const spacing = 0.30;
  const count = Math.floor(18.0 / spacing);
  for (let idx = -Math.floor(count / 2); idx <= Math.floor(count / 2); idx++) {
    const x = idx * spacing;
    const isPost = idx % 5 === 0;
    const w = isPost ? 0.075 : 0.036;
    const h = isPost ? 1.06 : 0.96;
    const bal = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), matIron);
    bal.position.set(x, 0.95 + h * 0.5 + 0.04, RAIL_Z);
    balcGroup.add(bal);
    if (isPost) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.07, 0.10), matIron);
      cap.position.set(x, 0.95 + 1.11, RAIL_Z);
      balcGroup.add(cap);
    }
  }

  // =========================================================
  // 6. TWO DRAMATIC BACKLIT SILHOUETTE FIGURES ON BALCONY
  // =========================================================
  const figGroup = new THREE.Group();
  figGroup.position.set(0, 0.95, 3.85);
  root.add(figGroup);

  // Figure 1: Tall leaning silhouette in long dark coat
  addLimb(figGroup, [-0.52, 0.02, 0], [-0.36, 0.58, 0], 0.075, 0.095, matFigure);
  addLimb(figGroup, [-0.36, 0.58, 0], [-0.18, 1.02, 0], 0.095, 0.115, matFigure);
  addLimb(figGroup, [0.02, 0.02, 0], [-0.02, 0.56, 0], 0.075, 0.095, matFigure);
  addLimb(figGroup, [-0.02, 0.56, 0], [-0.12, 1.02, 0], 0.095, 0.115, matFigure);
  addLimb(figGroup, [-0.42, 0.25, 0], [-0.18, 1.15, 0], 0.34, 0.18, matFigure); // flaring coat
  addLimb(figGroup, [-0.15, 1.00, 0], [0.02, 1.56, 0], 0.16, 0.20, matFigure);  // torso
  addEllipsoid(figGroup, [0.04, 1.58, 0], [0.24, 0.13, 0.14], matFigure);       // shoulders
  addEllipsoid(figGroup, [0.14, 1.80, 0], [0.12, 0.15, 0.13], matFigure);       // head
  addLimb(figGroup, [0.10, 1.84, 0], [-0.02, 1.56, 0], 0.11, 0.14, matFigure);  // hair/collar
  addLimb(figGroup, [0.12, 1.54, 0.04], [0.28, 1.24, 0.04], 0.068, 0.055, matFigure);
  addLimb(figGroup, [0.28, 1.24, 0.04], [0.36, 0.98, 0.02], 0.055, 0.042, matFigure);
  addLimb(figGroup, [-0.05, 1.50, -0.05], [0.16, 1.20, -0.05], 0.068, 0.055, matFigure);
  addLimb(figGroup, [0.16, 1.20, -0.05], [0.26, 0.95, -0.02], 0.055, 0.042, matFigure);

  // Figure 2: Kneeling / fallen silhouette on right
  addLimb(figGroup, [0.12, 0.05, 0], [0.48, 0.18, 0], 0.16, 0.22, matFigure);
  addLimb(figGroup, [0.42, 0.12, 0], [0.72, 0.06, 0], 0.18, 0.12, matFigure);
  addLimb(figGroup, [0.34, 0.22, 0], [0.28, 0.88, 0], 0.17, 0.15, matFigure);
  addEllipsoid(figGroup, [0.27, 0.90, 0], [0.17, 0.12, 0.13], matFigure);
  addEllipsoid(figGroup, [0.22, 1.12, 0], [0.11, 0.14, 0.12], matFigure);
  addLimb(figGroup, [0.24, 0.86, 0.04], [0.10, 1.08, 0.04], 0.055, 0.045, matFigure);
  addLimb(figGroup, [0.10, 1.08, 0.04], [0.16, 1.30, 0.02], 0.045, 0.038, matFigure);

  // =========================================================
  // 7. FLOATING CATHEDRAL DUST MOTES (ATMOSPHERE)
  // =========================================================
  const dustCount = 260;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPos[i * 3 + 0] = (Math.random() - 0.5) * 15.0;
    dustPos[i * 3 + 1] = 0.5 + Math.random() * 11.5;
    dustPos[i * 3 + 2] = 0.8 + Math.random() * 17.5;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xe6c8ff,
    size: 0.055,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  return { root, dustPoints };
}
