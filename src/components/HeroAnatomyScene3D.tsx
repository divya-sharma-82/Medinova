import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { ThemeMode } from '../types/medinova';

export type OrganKey = 'brain' | 'heart' | 'lungs' | 'digestive';

interface HeroAnatomyScene3DProps {
  theme: ThemeMode;
  selectedOrgan: OrganKey;
}

const _dummyPos = new THREE.Vector3();

function createCrossGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const arm = 0.17;
  const len = 0.44;
  shape.moveTo(-arm, len);
  shape.lineTo(arm, len);
  shape.lineTo(arm, arm);
  shape.lineTo(len, arm);
  shape.lineTo(len, -arm);
  shape.lineTo(arm, -arm);
  shape.lineTo(arm, -len);
  shape.lineTo(-arm, -len);
  shape.lineTo(-arm, -arm);
  shape.lineTo(-len, -arm);
  shape.lineTo(-len, arm);
  shape.lineTo(-arm, arm);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.03,
    bevelSegments: 3,
  });
  geo.center();
  return geo;
}

function buildEcgCurve(): THREE.CatmullRomCurve3 {
  const pts: THREE.Vector3[] = [];
  const samples = [
    [-2.8, 0],
    [-2.2, 0],
    [-1.95, 0.08],
    [-1.75, 0],
    [-1.4, 0],
    [-1.25, -0.18],
    [-1.08, 0.82],
    [-0.9, -0.42],
    [-0.74, 0],
    [-0.45, 0],
    [-0.25, 0.2],
    [0, 0],
    [0.5, 0],
    [0.65, -0.16],
    [0.82, 0.78],
    [1.0, -0.38],
    [1.16, 0],
    [1.45, 0],
    [1.68, 0.19],
    [1.92, 0],
    [2.8, 0],
  ];
  for (const [x, y] of samples) {
    pts.push(new THREE.Vector3(x, y - 1.65, 1.35));
  }
  return new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.12);
}

export const HeroAnatomyScene3D: React.FC<HeroAnatomyScene3DProps> = ({ theme, selectedOrgan }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const organRef = useRef<OrganKey>(selectedOrgan);
  const themeRef = useRef<ThemeMode>(theme);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    organRef.current = selectedOrgan;
  }, [selectedOrgan]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas');
        const gl = probe.getContext('webgl2') || probe.getContext('webgl');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setFallback(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);

    const width = container.clientWidth || 500;
    const height = container.clientHeight || 500;
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.cursor = 'grab';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(0, 0.25, 7.6);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    // Lighting rig
    const hemi = new THREE.HemisphereLight(0x60a5fa, 0x0f766e, 1.0);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffffff, 2.0);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x2dd4bf, 1.8);
    rimLight.position.set(-5, 2, -4);
    scene.add(rimLight);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const geometriesToDispose: THREE.BufferGeometry[] = [];
    const materialsToDispose: THREE.Material[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometriesToDispose.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materialsToDispose.push(m);
      return m;
    };

    // --- 1. Holographic Human Anatomical Silhouette ---
    const bodyGroup = new THREE.Group();
    bodyGroup.position.set(0, -0.05, 0);
    rootGroup.add(bodyGroup);

    const shellMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x3b82f6,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.22,
        roughness: 0.18,
        metalness: 0.1,
        transparent: true,
        opacity: 0.34,
        clearcoat: 1.0,
        depthWrite: false,
      }),
    );

    const wireMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x2dd4bf,
        wireframe: true,
        transparent: true,
        opacity: 0.12,
        depthWrite: false,
      }),
    );

    const addBodyPart = (geo: THREE.BufferGeometry, pos: [number, number, number], rot?: [number, number, number]) => {
      trackGeo(geo);
      const mesh = new THREE.Mesh(geo, shellMat);
      mesh.position.set(...pos);
      if (rot) mesh.rotation.set(...rot);
      bodyGroup.add(mesh);
      const wire = new THREE.Mesh(geo, wireMat);
      wire.position.set(...pos);
      if (rot) wire.rotation.set(...rot);
      wire.scale.setScalar(1.015);
      bodyGroup.add(wire);
    };

    // Head + Neck
    addBodyPart(new THREE.SphereGeometry(0.36, 28, 22), [0, 1.85, 0]);
    addBodyPart(new THREE.CylinderGeometry(0.14, 0.18, 0.28, 20), [0, 1.42, 0]);

    // Torso (sculpted tapered Lathe profile for realistic silhouette)
    const torsoProfile = [
      new THREE.Vector2(0.01, -0.78),
      new THREE.Vector2(0.46, -0.68),
      new THREE.Vector2(0.52, -0.35),
      new THREE.Vector2(0.42, 0.05),
      new THREE.Vector2(0.56, 0.45),
      new THREE.Vector2(0.68, 0.85),
      new THREE.Vector2(0.56, 1.02),
      new THREE.Vector2(0.19, 1.12),
    ];
    addBodyPart(new THREE.LatheGeometry(torsoProfile, 28), [0, 0.25, 0]);

    // Arms (upper + lower)
    addBodyPart(new THREE.CapsuleGeometry(0.14, 0.65, 10, 16), [-0.82, 0.68, 0], [0, 0, 0.22]);
    addBodyPart(new THREE.CapsuleGeometry(0.14, 0.65, 10, 16), [0.82, 0.68, 0], [0, 0, -0.22]);
    addBodyPart(new THREE.CapsuleGeometry(0.11, 0.6, 10, 16), [-0.98, -0.1, 0.08], [-0.14, 0, 0.14]);
    addBodyPart(new THREE.CapsuleGeometry(0.11, 0.6, 10, 16), [0.98, -0.1, 0.08], [-0.14, 0, -0.14]);

    // Legs
    addBodyPart(new THREE.CapsuleGeometry(0.2, 0.9, 10, 16), [-0.28, -1.02, 0], [0, 0, 0.04]);
    addBodyPart(new THREE.CapsuleGeometry(0.2, 0.9, 10, 16), [0.28, -1.02, 0], [0, 0, -0.04]);

    // --- 2. Highlighted Internal Organs ---
    // Brain
    const brainMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x60a5fa,
        emissive: 0x2563eb,
        emissiveIntensity: 1.4,
        roughness: 0.35,
        metalness: 0.2,
      }),
    );
    const brainGroup = new THREE.Group();
    brainGroup.position.set(0, 1.89, 0.02);
    const brainL = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.18, 18, 14)), brainMat);
    brainL.scale.set(0.82, 0.92, 1.1);
    brainL.position.set(-0.08, 0, 0);
    const brainR = brainL.clone();
    brainR.position.set(0.08, 0, 0);
    brainGroup.add(brainL, brainR);
    bodyGroup.add(brainGroup);

    // Heart
    const heartMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfb7185,
        emissive: 0xe11d48,
        emissiveIntensity: 1.7,
        roughness: 0.25,
        metalness: 0.15,
      }),
    );
    const heartMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.16, 20, 16)), heartMat);
    heartMesh.position.set(0.11, 0.68, 0.18);
    heartMesh.scale.set(0.92, 1.12, 0.9);
    bodyGroup.add(heartMesh);

    // Lungs
    const lungMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5eead4,
        emissive: 0x0d9488,
        emissiveIntensity: 1.1,
        roughness: 0.38,
        metalness: 0.1,
        transparent: true,
        opacity: 0.85,
      }),
    );
    const lungsGroup = new THREE.Group();
    lungsGroup.position.set(0, 0.72, 0.02);
    const lungGeo = trackGeo(new THREE.CapsuleGeometry(0.14, 0.28, 10, 16));
    const lungL = new THREE.Mesh(lungGeo, lungMat);
    lungL.position.set(-0.22, 0, 0);
    lungL.rotation.z = -0.1;
    const lungR = new THREE.Mesh(lungGeo, lungMat);
    lungR.position.set(0.22, 0, 0);
    lungR.rotation.z = 0.1;
    lungsGroup.add(lungL, lungR);
    bodyGroup.add(lungsGroup);

    // Digestive / Metabolic core
    const digestMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfcd34d,
        emissive: 0xd97706,
        emissiveIntensity: 1.0,
        roughness: 0.35,
        metalness: 0.15,
        transparent: true,
        opacity: 0.86,
      }),
    );
    const digestMesh = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.22, 20, 16)), digestMat);
    digestMesh.position.set(-0.04, 0.12, 0.1);
    digestMesh.scale.set(1.3, 0.75, 0.8);
    bodyGroup.add(digestMesh);

    // Vertical holographic spine line
    const spinePts = [
      new THREE.Vector3(0, 1.48, -0.1),
      new THREE.Vector3(0, 0.75, -0.12),
      new THREE.Vector3(0, -0.25, -0.08),
    ];
    const spineCurve = new THREE.CatmullRomCurve3(spinePts);
    const spineMesh = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(spineCurve, 20, 0.025, 8, false)),
      trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 })),
    );
    bodyGroup.add(spineMesh);

    // --- 3. Floating DNA Double Helix (left side) ---
    const dnaGroup = new THREE.Group();
    dnaGroup.position.set(-2.05, 0.3, -0.2);
    dnaGroup.rotation.z = 0.22;
    rootGroup.add(dnaGroup);

    const strandMatA = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2563eb,
        emissive: 0x1d4ed8,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.7,
      }),
    );
    const strandMatB = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x14b8a6,
        emissive: 0x0d9488,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.7,
      }),
    );
    const nodeGeo = trackGeo(new THREE.SphereGeometry(0.068, 12, 10));
    const rungGeo = trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.62, 8));
    rungGeo.rotateZ(Math.PI / 2);
    const rungMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.65 }));

    const pairs = 15;
    for (let i = 0; i < pairs; i++) {
      const y = (i - pairs / 2) * 0.22;
      const angle = i * 0.52;
      const x = Math.cos(angle) * 0.31;
      const z = Math.sin(angle) * 0.31;

      const nodeA = new THREE.Mesh(nodeGeo, strandMatA);
      nodeA.position.set(x, y, z);
      dnaGroup.add(nodeA);

      const nodeB = new THREE.Mesh(nodeGeo, strandMatB);
      nodeB.position.set(-x, y, -z);
      dnaGroup.add(nodeB);

      const rung = new THREE.Mesh(rungGeo, rungMat);
      rung.position.set(0, y, 0);
      rung.rotation.y = -angle;
      dnaGroup.add(rung);
    }

    // --- 4. Glowing 3D Beveled Medical Cross (upper right) ---
    const crossGeo = trackGeo(createCrossGeometry());
    const crossMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x0ea5e9,
        emissive: 0x0d9488,
        emissiveIntensity: 0.85,
        metalness: 0.78,
        roughness: 0.18,
        clearcoat: 1.0,
      }),
    );
    const crossMesh = new THREE.Mesh(crossGeo, crossMat);
    crossMesh.position.set(2.05, 1.15, 0.3);
    rootGroup.add(crossMesh);

    // Floating diagnostic orbital rings around body
    const ring1 = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.55, 0.018, 14, 96)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x2dd4bf, emissive: 0x0d9488, emissiveIntensity: 0.6, metalness: 0.85, roughness: 0.2 })),
    );
    ring1.rotation.x = Math.PI * 0.44;
    ring1.position.y = -0.35;
    rootGroup.add(ring1);

    const ring2 = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.88, 0.012, 12, 96)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x60a5fa, emissive: 0x2563eb, emissiveIntensity: 0.5, metalness: 0.8, roughness: 0.28 })),
    );
    ring2.rotation.set(Math.PI * 0.38, 0.3, 0.12);
    ring2.position.y = 0.25;
    rootGroup.add(ring2);

    // --- 5. Animated 3D Heartbeat ECG Line ---
    const ecgCurve = buildEcgCurve();
    const ecgGeo = trackGeo(new THREE.TubeGeometry(ecgCurve, 120, 0.022, 6, false));
    const ecgMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x14b8a6,
        transparent: true,
        opacity: 0.9,
      }),
    );
    const ecgLine = new THREE.Mesh(ecgGeo, ecgMat);
    rootGroup.add(ecgLine);

    const pulseBeacon = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.085, 16, 12)),
      trackMat(new THREE.MeshBasicMaterial({ color: 0x5eead4 })),
    );
    rootGroup.add(pulseBeacon);

    // --- 6. Subtle Ambient Medical Particles ---
    const particleCount = 110;
    const pPositions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const r = 2.1 + Math.random() * 2.4;
      const theta = Math.random() * Math.PI * 2;
      const y = -2.0 + Math.random() * 4.4;
      pPositions[i * 3] = Math.cos(theta) * r;
      pPositions[i * 3 + 1] = y;
      pPositions[i * 3 + 2] = Math.sin(theta) * r * 0.7;
    }
    const pGeo = trackGeo(new THREE.BufferGeometry());
    pGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    const pMat = trackMat(
      new THREE.PointsMaterial({
        color: 0x14b8a6,
        size: 0.075,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
    );
    const particles = new THREE.Points(pGeo, pMat);
    scene.add(particles);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Smooth interactive drag & hover parallax
    let isDragging = false;
    let prevX = 0;
    let dragRotY = 0;
    let targetRotY = 0;
    let targetRotX = 0.05;
    let curRotY = 0;
    let curRotX = 0.05;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      prevX = e.clientX;
      renderer.domElement.style.cursor = 'grabbing';
    };
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (isDragging) {
        dragRotY += (e.clientX - prevX) * 0.009;
        prevX = e.clientX;
        targetRotY = dragRotY;
      } else {
        const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
        targetRotY = dragRotY + nx * 0.25;
        targetRotX = ny * 0.1 + 0.05;
      }
    };
    const onPointerUp = () => {
      isDragging = false;
      renderer.domElement.style.cursor = 'grab';
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    const resizeObs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(1, entry.contentRect.width);
        const h = Math.max(1, entry.contentRect.height);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      }
    });
    resizeObs.observe(container);

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let disposed = false;
    let frameId = 0;
    let lastTime = performance.now();
    let elapsed = 0;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const m = prefersReduced ? 0.12 : 1;
      elapsed += dt * m;

      // Adapt shell contrast for light vs dark mode smoothly
      const isDark = themeRef.current === 'dark';
      shellMat.opacity = isDark ? 0.36 : 0.28;
      shellMat.color.setHex(isDark ? 0x3b82f6 : 0x1d4ed8);
      wireMat.opacity = isDark ? 0.15 : 0.11;
      pMat.color.setHex(isDark ? 0x2dd4bf : 0x2563eb);

      // Gentle auto-rotation + damped user orbit
      if (!isDragging) {
        bodyGroup.rotation.y = Math.sin(elapsed * 0.45) * 0.32;
      }
      curRotY = THREE.MathUtils.damp(curRotY, targetRotY, 5, dt);
      curRotX = THREE.MathUtils.damp(curRotX, targetRotX, 5, dt);
      rootGroup.rotation.y = curRotY;
      rootGroup.rotation.x = curRotX;
      bodyGroup.position.y = -0.05 + Math.sin(elapsed * 1.1) * 0.06;

      // Organ rhythmic animations & selected highlight boost
      const active = organRef.current;
      const beat = 1 + Math.pow(Math.sin(elapsed * 3.8), 6) * 0.22;
      heartMesh.scale.set(0.92 * beat, 1.12 * beat, 0.9 * beat);
      heartMat.emissiveIntensity = active === 'heart' ? 2.6 * beat : 1.1;

      const breath = 1 + Math.sin(elapsed * 1.6) * 0.09;
      lungsGroup.scale.set(breath, 1 + Math.sin(elapsed * 1.6) * 0.04, breath);
      lungMat.emissiveIntensity = active === 'lungs' ? 2.2 : 0.75;

      brainMat.emissiveIntensity = active === 'brain' ? 2.5 + Math.sin(elapsed * 4) * 0.4 : 0.9;
      digestMat.emissiveIntensity = active === 'digestive' ? 2.3 : 0.7;

      // DNA helix spin
      dnaGroup.rotation.y += dt * 0.75 * m;
      dnaGroup.position.y = 0.3 + Math.sin(elapsed * 1.3) * 0.12;

      // Medical cross float + spin
      crossMesh.rotation.y += dt * 0.85 * m;
      crossMesh.position.y = 1.15 + Math.cos(elapsed * 1.4) * 0.12;

      // Orbital diagnostic rings
      ring1.rotation.z += dt * 0.38 * m;
      ring2.rotation.z -= dt * 0.24 * m;

      // Sweeping ECG beacon along pulse curve
      const t = (elapsed * 0.28) % 1;
      ecgCurve.getPointAt(t, _dummyPos);
      pulseBeacon.position.copy(_dummyPos);

      // Particles drift
      particles.rotation.y += dt * 0.08 * m;

      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObs.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (fallback) {
    return (
      <div className="flex h-[380px] w-full items-center justify-center sm:h-[460px]">
        <div className="flex h-64 w-64 flex-col items-center justify-center rounded-full bg-gradient-to-br from-blue-600/20 to-teal-500/20 border border-teal-400/30 anim-medi-float">
          <div className="h-24 w-24 rounded-full bg-gradient-to-br from-blue-600 to-teal-500 shadow-xl" />
          <p className="mt-4 text-xs font-medium text-slate-600 dark:text-sky-200">
            Interactive Anatomical Preview
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex w-full flex-col items-center">
      <div
        ref={mountRef}
        className="h-[380px] w-full sm:h-[460px] lg:h-[520px] touch-none select-none"
        role="img"
        aria-label="Interactive 3D anatomical human model with highlighted organs, DNA double helix, medical cross, and heartbeat pulse line"
      />
      <p className="mt-1 text-center text-xs text-slate-500 dark:text-sky-200/60">
        Drag to rotate 3D anatomy · Live pulse visualization
      </p>
    </div>
  );
};
