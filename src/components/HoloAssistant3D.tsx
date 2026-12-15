import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export type AssistantVisualState = 'idle' | 'listening' | 'processing' | 'speaking';

interface HoloAssistant3DProps {
  state: AssistantVisualState;
  size?: 'sm' | 'md';
}

export const HoloAssistant3D: React.FC<HoloAssistant3DProps> = ({ state, size = 'md' }) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const stateRef = useRef<AssistantVisualState>(state);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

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
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setClearColor(0x000000, 0);

    const w = container.clientWidth || 240;
    const h = container.clientHeight || 240;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
    camera.position.set(0, 0, 5.4);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight(0x38bdf8, 0x0f766e, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.0);
    key.position.set(4, 4, 5);
    scene.add(key);

    const root = new THREE.Group();
    scene.add(root);

    // Neural core icosahedron
    const coreGeo = new THREE.IcosahedronGeometry(0.95, 2);
    const coreMat = new THREE.MeshPhysicalMaterial({
      color: 0x2563eb,
      emissive: 0x0d9488,
      emissiveIntensity: 0.75,
      roughness: 0.2,
      metalness: 0.4,
      clearcoat: 1.0,
      wireframe: false,
    });
    const core = new THREE.Mesh(coreGeo, coreMat);
    root.add(core);

    const wireGeo = new THREE.IcosahedronGeometry(1.16, 1);
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
    });
    const wire = new THREE.Mesh(wireGeo, wireMat);
    root.add(wire);

    // Holographic concentric rings
    const ring1Geo = new THREE.TorusGeometry(1.5, 0.032, 16, 96);
    const ring1Mat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x2563eb,
      emissiveIntensity: 0.8,
      metalness: 0.85,
      roughness: 0.2,
    });
    const ring1 = new THREE.Mesh(ring1Geo, ring1Mat);
    ring1.rotation.x = Math.PI * 0.35;
    root.add(ring1);

    const ring2Geo = new THREE.TorusGeometry(1.78, 0.02, 16, 96);
    const ring2Mat = new THREE.MeshStandardMaterial({
      color: 0x2dd4bf,
      emissive: 0x0d9488,
      emissiveIntensity: 0.8,
      metalness: 0.78,
      roughness: 0.28,
    });
    const ring2 = new THREE.Mesh(ring2Geo, ring2Mat);
    ring2.rotation.set(Math.PI * 0.55, 0.4, 0.2);
    root.add(ring2);

    // Reactive Voice Wave Bars circling equator
    const barCount = 24;
    const barGeo = new THREE.BoxGeometry(0.06, 0.42, 0.06);
    const barMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      transparent: true,
      opacity: 0.85,
    });
    const waveBars: THREE.Mesh[] = [];
    const waveGroup = new THREE.Group();
    for (let i = 0; i < barCount; i++) {
      const a = (i / barCount) * Math.PI * 2;
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.position.set(Math.cos(a) * 1.32, Math.sin(a) * 1.32, 0);
      bar.rotation.z = a - Math.PI / 2;
      waveGroup.add(bar);
      waveBars.push(bar);
    }
    root.add(waveGroup);

    const resizeObs = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const nw = Math.max(1, entry.contentRect.width);
        const nh = Math.max(1, entry.contentRect.height);
        camera.aspect = nw / nh;
        camera.updateProjectionMatrix();
        renderer.setSize(nw, nh, false);
      }
    });
    resizeObs.observe(container);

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
          const s = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (s === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
          else {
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
      elapsed += dt;

      const s = stateRef.current;
      const speed = s === 'processing' ? 2.6 : s === 'listening' ? 1.8 : s === 'speaking' ? 1.45 : 0.7;

      core.rotation.y += dt * 0.45 * speed;
      core.rotation.x += dt * 0.25 * speed;
      wire.rotation.y -= dt * 0.35 * speed;
      ring1.rotation.z += dt * 0.65 * speed;
      ring2.rotation.x += dt * 0.45 * speed;
      ring2.rotation.y -= dt * 0.55 * speed;

      const pulseScale =
        s === 'listening'
          ? 1 + Math.sin(elapsed * 7) * 0.08
          : s === 'processing'
            ? 1 + Math.sin(elapsed * 5) * 0.06
            : s === 'speaking'
              ? 1 + Math.sin(elapsed * 8) * 0.07
              : 1 + Math.sin(elapsed * 2) * 0.025;
      core.scale.setScalar(pulseScale);

      if (s === 'listening') {
        coreMat.emissive.setHex(0x0d9488);
        barMat.color.setHex(0x2dd4bf);
      } else if (s === 'processing') {
        coreMat.emissive.setHex(0x2563eb);
        barMat.color.setHex(0x60a5fa);
      } else if (s === 'speaking') {
        coreMat.emissive.setHex(0x0ea5e9);
        barMat.color.setHex(0x38bdf8);
      } else {
        coreMat.emissive.setHex(0x1d4ed8);
        barMat.color.setHex(0x5eead4);
      }

      for (let i = 0; i < barCount; i++) {
        const amp =
          s === 'idle'
            ? 0.28 + Math.sin(elapsed * 2.2 + i * 0.4) * 0.14
            : s === 'processing'
              ? 0.65 + Math.sin(elapsed * 7 + i * 0.55) * 0.45
              : 0.78 + Math.sin(elapsed * 10 + i * 0.65) * 0.58;
        waveBars[i].scale.y = Math.max(0.18, amp);
      }
      waveGroup.rotation.z += dt * 0.22 * speed;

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
      coreGeo.dispose();
      coreMat.dispose();
      wireGeo.dispose();
      wireMat.dispose();
      ring1Geo.dispose();
      ring1Mat.dispose();
      ring2Geo.dispose();
      ring2Mat.dispose();
      barGeo.dispose();
      barMat.dispose();
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const heightCls = size === 'sm' ? 'h-36 w-36' : 'h-48 w-48 sm:h-56 sm:w-56';

  if (fallback) {
    return (
      <div
        className={`${heightCls} mx-auto flex items-center justify-center rounded-full bg-gradient-to-br from-blue-600 to-teal-500 shadow-xl`}
      >
        <div className="h-16 w-16 rounded-full border-4 border-white/60 animate-spin" />
      </div>
    );
  }

  return (
    <div
      ref={mountRef}
      className={`${heightCls} mx-auto select-none`}
      aria-label={`MediNova AI holographic orb (${state})`}
      role="img"
    />
  );
};
