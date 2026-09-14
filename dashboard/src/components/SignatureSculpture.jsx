import React, { useEffect, useRef, useState } from "react";
import BrandMark from "./BrandMark";
import useWorkspacePreferences from "../hooks/useWorkspacePreferences";
import "./signature-sculpture.css";

// Closed, lenticular ribbon sections create a soft sculptural edge, without a
// flat extrusion or a visible join along the front of each sail.
function createSail(THREE, points, width, twist, thickness = 0.085) {
  const curve = new THREE.CatmullRomCurve3(
    points.map((point) => new THREE.Vector3(...point)),
    false,
    "centripetal",
  );
  const lengthSegments = 136;
  const roundSegments = 32;
  const vertices = [];
  const indices = [];
  const zAxis = new THREE.Vector3(0, 0, 1);
  for (let i = 0; i <= lengthSegments; i += 1) {
    const t = i / lengthSegments;
    const center = curve.getPoint(t);
    const tangent = curve.getTangent(t).normalize();
    const across = new THREE.Vector3().crossVectors(tangent, zAxis).normalize();
    across.applyAxisAngle(tangent, twist(t));
    const normal = new THREE.Vector3()
      .crossVectors(tangent, across)
      .normalize();
    const taper = Math.pow(Math.sin(Math.PI * t), 0.57);
    const halfWidth = width * taper + 0.008;
    const halfDepth = thickness * Math.pow(taper, 0.8) + 0.004;
    for (let j = 0; j <= roundSegments; j += 1) {
      const angle = (j / roundSegments) * Math.PI * 2;
      const point = center
        .clone()
        .addScaledVector(across, Math.cos(angle) * halfWidth)
        .addScaledVector(normal, Math.sin(angle) * halfDepth);
      vertices.push(point.x, point.y, point.z);
      if (i < lengthSegments && j < roundSegments) {
        const a = i * (roundSegments + 1) + j;
        const b = a + roundSegments + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  // Close the tiny polished tips so every sail is a complete solid.
  const firstTip = vertices.length / 3;
  vertices.push(...curve.getPoint(0).toArray());
  const lastTip = vertices.length / 3;
  vertices.push(...curve.getPoint(1).toArray());
  for (let j = 0; j < roundSegments; j += 1) {
    const end = lengthSegments * (roundSegments + 1) + j;
    indices.push(firstTip, j + 1, j, lastTip, end, end + 1);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // Match the normals at the invisible cylindrical seam exactly.
  const normals = geometry.getAttribute("normal");
  const blendedNormal = new THREE.Vector3();
  for (let i = 0; i <= lengthSegments; i += 1) {
    const start = i * (roundSegments + 1);
    const end = start + roundSegments;
    blendedNormal
      .set(
        normals.getX(start) + normals.getX(end),
        normals.getY(start) + normals.getY(end),
        normals.getZ(start) + normals.getZ(end),
      )
      .normalize();
    normals.setXYZ(start, ...blendedNormal.toArray());
    normals.setXYZ(end, ...blendedNormal.toArray());
  }
  return geometry;
}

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

        const sails = [
          {
            points: [
              [0.03, 1.53, -0.03],
              [-0.41, 0.93, 0.13],
              [-0.8, 0.02, 0.2],
              [-1.41, -1.32, -0.12],
            ],
            width: 0.34,
            twist: (t) => -0.34 + Math.sin(t * Math.PI) * 0.64,
            material: pearl,
          },
          {
            points: [
              [0.18, 1.5, -0.18],
              [0.65, 0.88, -0.25],
              [1.02, -0.16, 0.18],
              [1.4, -1.32, 0.24],
            ],
            width: 0.36,
            twist: (t) => 0.85 - t * 1.35,
            material: pearl,
          },
          {
            points: [
              [-0.93, -0.7, 0.37],
              [-0.34, -0.36, 0.57],
              [0.37, -0.37, 0.55],
              [1.05, -0.82, 0.15],
            ],
            width: 0.22,
            twist: (t) => -0.65 + Math.sin(t * Math.PI) * 1.35,
            material: silver,
          },
        ];
        sails.forEach(({ points, width, twist, material }) => {
          const geometry = createSail(THREE, points, width, twist);
          geometries.push(geometry);
          sculpture.add(new THREE.Mesh(geometry, material));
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
      aria-label="Aetherion: three flowing pearl-chrome sails forming an open A. Use left and right arrow keys to explore, and Home to reset."
      tabIndex={0}
    >
      <div className="ae-signature-fallback">
        <BrandMark size={320} />
      </div>
    </div>
  );
}
