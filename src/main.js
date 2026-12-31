import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { buildCathedralScene } from './geometry.js';
import { sharedUniforms, InkOutlinePostShader } from './shaders.js';

const container = document.getElementById('canvas-container');

// 1. Renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
container.appendChild(renderer.domElement);

// 2. Scene & Camera
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x06050c);

const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.2, 120);
camera.position.set(0, 4.65, 17.2);

// 3. Build Procedural Cathedral
const { dustPoints } = buildCathedralScene(scene);

// 4. OrbitControls (locked until user clicks the manga panel to enter!)
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 4.65, 0.0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.enablePan = false;
controls.enabled = false; // Enabled once panel is clicked
controls.minDistance = 4.2;
controls.maxDistance = 20.5;
controls.minAzimuthAngle = -Math.PI * 0.42;
controls.maxAzimuthAngle = Math.PI * 0.42;
controls.minPolarAngle = Math.PI * 0.16;
controls.maxPolarAngle = Math.PI * 0.68;
controls.update();

// 5. Normal + Depth Pre-Pass RenderTarget for Real-Time Sobel Ink Outlines
const dpr = renderer.getPixelRatio();
const rtW = Math.floor(window.innerWidth * dpr);
const rtH = Math.floor(window.innerHeight * dpr);

const depthTexture = new THREE.DepthTexture(rtW, rtH);
depthTexture.type = THREE.UnsignedShortType;

const normalTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
  minFilter: THREE.NearestFilter,
  magFilter: THREE.NearestFilter,
  depthTexture,
});
const normalOverrideMaterial = new THREE.MeshNormalMaterial();

// 6. EffectComposer: Scene -> Sobel Ink Outlines -> Bloom -> Output
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

const inkPass = new ShaderPass(InkOutlinePostShader);
inkPass.uniforms.tNormal.value = normalTarget.texture;
inkPass.uniforms.tDepth.value = depthTexture;
inkPass.uniforms.uResolution.value.set(rtW, rtH);
inkPass.uniforms.uCameraNear.value = camera.near;
inkPass.uniforms.uCameraFar.value = camera.far;
composer.addPass(inkPass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.22, // subtle in Manga mode, boosted in Hybrid/Color
  0.52,
  0.94,
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

// 7. Framed Manga Panel Entry ("CLICK THE PANEL TO ENTER")
const mangaEntry = document.getElementById('manga-entry');
const enterBtn = document.getElementById('enter-btn');
let hasEntered = false;

function enterScene() {
  if (hasEntered) return;
  hasEntered = true;
  mangaEntry.classList.add('entered');
  document.body.classList.add('is-entered');
  controls.enabled = true;
  // Subtle dramatic push-in upon entering the manga panel!
  goToPreset(0, true);
}

enterBtn.addEventListener('click', enterScene);

// 8. Style Mode Switcher (0: MANGA INK, 1: HYBRID, 2: ANIME COLOR)
const modeBtns = document.querySelectorAll('.mode-btn');
const bloomSlider = document.getElementById('ctrl-bloom');

function setStyleMode(mode) {
  sharedUniforms.uStyleMode.value = mode;
  inkPass.uniforms.uStyleMode.value = mode;
  modeBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.mode) === mode));

  if (mode === 0) {
    // Stark Manga Ink
    scene.background.setHex(0x09080f);
    bloomPass.strength = 0.16;
    bloomSlider.value = '0.16';
  } else if (mode === 1) {
    // Hybrid: B&W manga cathedral + glowing colored stained glass
    scene.background.setHex(0x07060e);
    bloomPass.strength = 0.55;
    bloomSlider.value = '0.55';
  } else {
    // Cowboy Bebop Anime Color Cel + Ink Outlines
    scene.background.setHex(0x040309);
    bloomPass.strength = 0.62;
    bloomSlider.value = '0.62';
  }
}

modeBtns.forEach((btn) => {
  btn.addEventListener('click', () => setStyleMode(Number(btn.dataset.mode)));
});

// Start in MANGA INK mode so the framed manga panel matches the exact reference!
setStyleMode(0);

// 9. Camera Presets & Smooth Transitions
const PRESETS = [
  { pos: new THREE.Vector3(0.0, 4.65, 16.4), target: new THREE.Vector3(0.0, 4.65, 0.0), fov: 42 },
  { pos: new THREE.Vector3(0.0, 3.80, 18.6), target: new THREE.Vector3(0.0, 5.80, 0.0), fov: 56 },
  { pos: new THREE.Vector3(-4.4, 3.10, 11.8), target: new THREE.Vector3(1.2, 5.40, 0.8), fov: 50 },
];

let activeTransition = null;
const presetBtns = document.querySelectorAll('.preset-btn');

function goToPreset(index, gentle = false) {
  const p = PRESETS[index];
  if (!p) return;
  activeTransition = {
    startPos: camera.position.clone(),
    endPos: p.pos.clone(),
    startTarget: controls.target.clone(),
    endTarget: p.target.clone(),
    startFov: camera.fov,
    endFov: p.fov,
    speed: gentle ? 1.1 : 1.7,
    progress: 0,
  };
  presetBtns.forEach((b, i) => b.classList.toggle('active', i === index));
}

presetBtns.forEach((btn) => {
  btn.addEventListener('click', () => goToPreset(Number(btn.dataset.preset)));
});

window.addEventListener('keydown', (e) => {
  if (!hasEntered && (e.key === 'Enter' || e.key === ' ')) {
    enterScene();
    return;
  }
  if (e.key === '1') goToPreset(0);
  if (e.key === '2') goToPreset(1);
  if (e.key === '3') goToPreset(2);
  if (e.key.toLowerCase() === 'm') {
    const next = (Math.round(sharedUniforms.uStyleMode.value) + 1) % 3;
    setStyleMode(next);
  }
});

controls.addEventListener('start', () => {
  activeTransition = null;
});

// 10. Subtle Mouse Parallax
let parallaxEnabled = true;
const pointer = { x: 0, y: 0 };
const smoothPointer = { x: 0, y: 0 };

window.addEventListener('pointermove', (e) => {
  pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
  pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
});

// 11. HUD Controls Wiring
const panel = document.getElementById('control-panel');
document.getElementById('panel-toggle').addEventListener('click', () => {
  panel.classList.toggle('collapsed');
});

document.getElementById('ctrl-ink').addEventListener('input', (e) => {
  inkPass.uniforms.uInkStrength.value = parseFloat(e.target.value);
});
document.getElementById('ctrl-halftone').addEventListener('input', (e) => {
  sharedUniforms.uHalftoneStrength.value = parseFloat(e.target.value);
});
document.getElementById('ctrl-hatch').addEventListener('input', (e) => {
  sharedUniforms.uHatchStrength.value = parseFloat(e.target.value);
});
document.getElementById('ctrl-bands').addEventListener('input', (e) => {
  sharedUniforms.uCelBands.value = parseFloat(e.target.value);
});
bloomSlider.addEventListener('input', (e) => {
  bloomPass.strength = parseFloat(e.target.value);
});
document.getElementById('ctrl-parallax').addEventListener('change', (e) => {
  parallaxEnabled = e.target.checked;
});
document.getElementById('ctrl-dust').addEventListener('change', (e) => {
  dustPoints.visible = e.target.checked;
});

// 12. Resize Handling
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const pr = Math.min(window.devicePixelRatio, 2);

  camera.aspect = w / h;
  camera.updateProjectionMatrix();

  renderer.setPixelRatio(pr);
  renderer.setSize(w, h);
  composer.setSize(w, h);

  const rw = Math.floor(w * pr);
  const rh = Math.floor(h * pr);
  normalTarget.setSize(rw, rh);
  inkPass.uniforms.uResolution.value.set(rw, rh);
});

// 13. Animation Loop
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.getElapsedTime();

  sharedUniforms.uTime.value = elapsed;
  inkPass.uniforms.uTime.value = elapsed;

  if (activeTransition) {
    activeTransition.progress = Math.min(1, activeTransition.progress + dt * activeTransition.speed);
    const t = 1 - Math.pow(1 - activeTransition.progress, 3);
    camera.position.lerpVectors(activeTransition.startPos, activeTransition.endPos, t);
    controls.target.lerpVectors(activeTransition.startTarget, activeTransition.endTarget, t);
    camera.fov = THREE.MathUtils.lerp(activeTransition.startFov, activeTransition.endFov, t);
    camera.updateProjectionMatrix();
    if (activeTransition.progress >= 1) activeTransition = null;
  }

  controls.update();

  smoothPointer.x += (pointer.x - smoothPointer.x) * 0.05;
  smoothPointer.y += (pointer.y - smoothPointer.y) * 0.05;
  const savedPos = camera.position.clone();
  if (parallaxEnabled && !activeTransition) {
    camera.position.x += smoothPointer.x * 0.32;
    camera.position.y -= smoothPointer.y * 0.20;
    camera.lookAt(controls.target);
  }

  if (dustPoints.visible) {
    dustPoints.position.y = Math.sin(elapsed * 0.35) * 0.18;
    dustPoints.rotation.y = Math.sin(elapsed * 0.12) * 0.03;
  }

  // Pass 1: Normal + Depth pre-pass for Sobel Ink Outlines
  const dustVis = dustPoints.visible;
  dustPoints.visible = false;
  scene.overrideMaterial = normalOverrideMaterial;
  renderer.setRenderTarget(normalTarget);
  renderer.render(scene, camera);
  scene.overrideMaterial = null;
  renderer.setRenderTarget(null);
  dustPoints.visible = dustVis;

  // Pass 2: Main Composer Render
  composer.render();

  camera.position.copy(savedPos);
}

animate();
