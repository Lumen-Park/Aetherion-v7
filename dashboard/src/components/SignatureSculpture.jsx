import React, { useEffect, useRef, useState } from "react";
import BrandMark from "./BrandMark";
import useWorkspacePreferences from "../hooks/useWorkspacePreferences";
import "./signature-sculpture.css";

export default function SignatureSculpture({
  active = false,
  moving = true,
  perspective = 0,
  className = "",
}) {
  const preferences = useWorkspacePreferences();
  moving = moving && preferences.motion;
  const host = useRef(null);
  const configuration = useRef({ active, moving, perspective });
  const controls = useRef(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    configuration.current = { active, moving, perspective };
    controls.current?.refresh();
  }, [active, moving, perspective]);

  useEffect(() => {
    const element = host.current;
    let disposed = false;
    let initializing = false;
    let visible = false;
    let renderer;
    let scene;
    let camera;
    let sculpture;
    let environment;
    let frame = 0;
    let usable = false;
    let lastFrame = 0;
    let elapsed = 0;
    let activity = 0;
    let keyboardOffset = 0;
    const pointer = { x: 0, y: 0 };
    const materials = [];
    const geometries = [];
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = media.matches;

    const canMove = () =>
      configuration.current.moving &&
      !reducedMotion &&
      visible &&
      !document.hidden;

    function draw(timestamp = performance.now(), immediate = false) {
      if (!usable || disposed || !visible || document.hidden) return;
      const delta = Math.min(
        (timestamp - (lastFrame || timestamp)) / 1000,
        0.05,
      );
      lastFrame = timestamp;
      if (canMove()) elapsed += delta;
      const { active: isActive, perspective: selected } = configuration.current;
      const easing = immediate ? 1 : 1 - Math.exp(-delta * 5);
      activity += ((isActive ? 1 : 0) - activity) * easing;
      const angle = [0, -0.28, 0.3][selected] ?? 0;
      const drift = canMove() ? Math.sin(elapsed * (0.24 + activity * 0.1)) : 0;
      const yaw =
        angle - 0.065 + keyboardOffset + pointer.x * 0.18 + drift * 0.07;
      const pitch = -0.02 + pointer.y * 0.1;
      sculpture.rotation.y += (yaw - sculpture.rotation.y) * easing;
      sculpture.rotation.x += (pitch - sculpture.rotation.x) * easing;
      sculpture.rotation.z =
        -0.015 + (canMove() ? Math.sin(elapsed * 0.2) * 0.015 : 0);
      sculpture.position.y = canMove() ? Math.sin(elapsed * 0.65) * 0.028 : 0;
      scene.environmentIntensity = 1.05 + activity * 0.16;
      renderer.render(scene, camera);
    }

    function tick(timestamp) {
      frame = 0;
      if (!canMove() || !usable || disposed) return;
      draw(timestamp);
      frame = window.requestAnimationFrame(tick);
    }

    function refresh() {
      window.cancelAnimationFrame(frame);
      frame = 0;
      lastFrame = 0;
      if (usable && visible && !document.hidden) {
        draw(performance.now(), !canMove());
        if (canMove()) frame = window.requestAnimationFrame(tick);
      }
    }

    function resize() {
      if (!renderer || !camera) return;
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      // Preserve breathing room around the mark on narrow and wide surfaces.
      camera.position.z = Math.max(6.15, 4.3 / camera.aspect);
      camera.updateProjectionMatrix();
      if (visible && !document.hidden) draw(performance.now(), true);
    }

    function onMotionChange(event) {
      reducedMotion = event.matches;
      pointer.x = 0;
      pointer.y = 0;
      refresh();
    }

    function onPointerMove(event) {
      if (event.pointerType === "touch" || !canMove()) return;
      const rect = element.getBoundingClientRect();
      pointer.x = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      pointer.y = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    }

    function onPointerLeave() {
      pointer.x = 0;
      pointer.y = 0;
    }

    function onKeyDown(event) {
      if (
        event.key !== "ArrowLeft" &&
        event.key !== "ArrowRight" &&
        event.key !== "Home"
      )
        return;
      event.preventDefault();
      keyboardOffset =
        event.key === "Home"
          ? 0
          : Math.max(
              -0.65,
              Math.min(
                0.65,
                keyboardOffset + (event.key === "ArrowLeft" ? -0.12 : 0.12),
              ),
            );
      refresh();
    }

    function onContextLost(event) {
      event.preventDefault();
      usable = false;
      window.cancelAnimationFrame(frame);
      setReady(false);
    }

    function onContextRestored() {
      if (disposed) return;
      usable = true;
      setReady(true);
      refresh();
    }

    async function initialize() {
      if (initializing || disposed) return;
      initializing = true;
      try {
        const [THREE, { RoomEnvironment }] = await Promise.all([
          import("three"),
          import("three/examples/jsm/environments/RoomEnvironment.js"),
        ]);
        if (disposed) return;
        renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          powerPreference: "low-power",
        });
        renderer.setClearColor(0x000000, 0);
        renderer.outputColorSpace = THREE.SRGBColorSpace;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 0.93;
        renderer.domElement.setAttribute("aria-hidden", "true");
        renderer.domElement.addEventListener("webglcontextlost", onContextLost);
        renderer.domElement.addEventListener(
          "webglcontextrestored",
          onContextRestored,
        );
        element.appendChild(renderer.domElement);

        scene = new THREE.Scene();
        camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
        camera.position.set(0, 0.12, 6.15);
        camera.lookAt(0, 0.09, 0);
        const studio = new RoomEnvironment();
        const softbox = new THREE.Mesh(
          new THREE.PlaneGeometry(8, 12),
          new THREE.MeshBasicMaterial({
            color: new THREE.Color(0.66, 0.7, 1).multiplyScalar(3),
            side: THREE.DoubleSide,
          }),
        );
        softbox.position.set(-7, 4, 3);
        softbox.lookAt(0, 0, 0);
        studio.add(softbox);
        // A studio flag interrupts the broad softbox reflection with one quiet,
        // dark edge. This gives platinum depth without chrome-like visual noise.
        const flag = new THREE.Mesh(
          new THREE.PlaneGeometry(2.5, 9),
          new THREE.MeshBasicMaterial({
            color: 0x10192a,
            side: THREE.DoubleSide,
          }),
        );
        flag.position.set(5, 2, 5);
        flag.lookAt(0, 0, 0);
        studio.add(flag);
        const pmrem = new THREE.PMREMGenerator(renderer);
        try {
          environment = pmrem.fromScene(studio, 0.025);
        } finally {
          studio.dispose();
          pmrem.dispose();
        }
        scene.environment = environment.texture;
        scene.environmentIntensity = 1.05;

        const pearl = new THREE.MeshPhysicalMaterial({
          color: 0xc8d3e4,
          metalness: 0.94,
          roughness: 0.2,
          clearcoat: 1,
          clearcoatRoughness: 0.14,
          iridescence: 0.15,
          iridescenceIOR: 1.3,
          iridescenceThicknessRange: [100, 240],
        });
        const silver = pearl.clone();
        silver.color.set(0xd2cddd);
        silver.roughness = 0.19;
        materials.push(pearl, silver);
        sculpture = new THREE.Group();

        // Match the Nexus SVG precisely: three softly beveled, interlocking ribbons.
        const left = new THREE.Shape();
        left.moveTo(13, 72);
        left.lineTo(42, 17);
        left.quadraticCurveTo(50, 2, 59, 18);
        left.lineTo(72, 42);
        left.lineTo(55, 42);
        left.lineTo(50, 31);
        left.lineTo(26, 76);
        left.quadraticCurveTo(21, 85, 14, 80);
        left.quadraticCurveTo(10, 77, 13, 72);
        const right = new THREE.Shape();
        right.moveTo(59, 18);
        right.lineTo(88, 72);
        right.quadraticCurveTo(96, 88, 78, 88);
        right.lineTo(50, 88);
        right.lineTo(58, 73);
        right.lineTo(75, 73);
        right.lineTo(53, 31);
        right.quadraticCurveTo(47, 21, 53, 16);
        right.quadraticCurveTo(56, 14, 59, 18);
        const base = new THREE.Shape();
        base.moveTo(78, 88);
        base.lineTo(20, 88);
        base.quadraticCurveTo(4, 88, 13, 72);
        base.lineTo(28, 44);
        base.lineTo(36, 59);
        base.lineTo(28, 73);
        base.lineTo(73, 73);
        base.quadraticCurveTo(85, 73, 86, 80);
        base.quadraticCurveTo(87, 87, 78, 88);
        [left, right, base].forEach((shape, index) => {
          const geometry = new THREE.ExtrudeGeometry(shape, {
            depth: 4,
            bevelEnabled: true,
            bevelSegments: 5,
            steps: 1,
            bevelSize: 1.3,
            bevelThickness: 1.3,
            curveSegments: 32,
          });
          geometry.translate(-50, -48, -2);
          geometry.scale(0.036, -0.036, 0.036);
          geometry.computeVertexNormals();
          geometries.push(geometry);
          const ribbon = new THREE.Mesh(geometry, index === 2 ? silver : pearl);
          ribbon.position.z = index * 0.035;
          sculpture.add(ribbon);
        });
        scene.add(sculpture);
        const key = new THREE.DirectionalLight(0xe6efff, 2.2);
        key.position.set(-3, 4, 5);
        const rim = new THREE.DirectionalLight(0xc8c0ff, 2.8);
        rim.position.set(4, 1, -2);
        scene.add(key, rim, new THREE.HemisphereLight(0xe1ebff, 0x10101a, 0.7));
        usable = true;
        resize();
        setReady(true);
        refresh();
      } catch {
        if (!disposed) setReady(false);
        usable = false;
      }
    }

    controls.current = { refresh };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (visible) initialize();
        refresh();
      },
      { rootMargin: "40px" },
    );
    observer.observe(element);
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(element);
    media.addEventListener("change", onMotionChange);
    document.addEventListener("visibilitychange", refresh);
    element.addEventListener("pointermove", onPointerMove);
    element.addEventListener("pointerleave", onPointerLeave);
    element.addEventListener("keydown", onKeyDown);

    return () => {
      disposed = true;
      usable = false;
      controls.current = null;
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      resizeObserver.disconnect();
      media.removeEventListener("change", onMotionChange);
      document.removeEventListener("visibilitychange", refresh);
      element.removeEventListener("pointermove", onPointerMove);
      element.removeEventListener("pointerleave", onPointerLeave);
      element.removeEventListener("keydown", onKeyDown);
      renderer?.domElement.removeEventListener(
        "webglcontextlost",
        onContextLost,
      );
      renderer?.domElement.removeEventListener(
        "webglcontextrestored",
        onContextRestored,
      );
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      environment?.dispose();
      scene?.clear();
      renderer?.dispose();
      renderer?.domElement.remove();
    };
  }, []);

  return (
    <div
      ref={host}
      className={`ae-signature-sculpture ${ready ? "is-rendered" : ""} ${active ? "is-active" : ""} ${className}`}
      role="img"
      aria-label="Aetherion: three interlocking pearl-chrome ribbons forming the Nexus A. Use left and right arrow keys to explore, and Home to reset."
      tabIndex={0}
    >
      <div className="ae-signature-fallback">
        <BrandMark size={320} />
      </div>
    </div>
  );
}
