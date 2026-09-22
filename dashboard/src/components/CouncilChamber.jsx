import React, { useEffect, useRef, useState } from "react";
import useWorkspacePreferences from "../hooks/useWorkspacePreferences";

// Procedural role sculptures. No remote models, textures, or tracking requests.
export default function CouncilChamber({ review, selected = 0, onSelect }) {
  const host = useRef(null),
    update = useRef(null),
    snapshot = useRef({ review, selected });
  const [error, setError] = useState(false);
  const preferences = useWorkspacePreferences();
  useEffect(() => {
    snapshot.current = { review, selected };
    update.current?.();
  }, [review, selected]);
  useEffect(() => {
    let disposed = false,
      renderer,
      scene,
      frame,
      observer;
    let active = true;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const element = host.current;
    const materials = [],
      geometries = [],
      textures = [];
    import("three")
      .then((THREE) => {
        if (disposed) return;
        try {
          renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
          renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.2;
          element.appendChild(renderer.domElement);
          scene = new THREE.Scene();
          scene.background = new THREE.Color("#0a1222");
          scene.fog = new THREE.Fog("#0a1222", 18, 42);
          const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 80);
          camera.position.set(0, 8.4, 14.8);
          camera.lookAt(0, 0.4, 0);
          scene.add(new THREE.HemisphereLight(0xc7deff, 0x151c30, 2));
          const light = new THREE.DirectionalLight(0xecf2ff, 3.5);
          light.position.set(4, 9, 3);
          scene.add(light);
          const rim = new THREE.PointLight(0x709bff, 40, 20);
          rim.position.set(-5, 4, -4);
          scene.add(rim);
          function material(color, metalness = 0.45, roughness = 0.35) {
            const m = new THREE.MeshStandardMaterial({
              color,
              metalness,
              roughness,
            });
            materials.push(m);
            return m;
          }
          function mesh(geometry, mat, x = 0, y = 0, z = 0) {
            geometries.push(geometry);
            const obj = new THREE.Mesh(geometry, mat);
            obj.position.set(x, y, z);
            scene.add(obj);
            return obj;
          }
          const floor = mesh(
            new THREE.CylinderGeometry(12, 12, 0.15, 96),
            material(0x121d2f, 0.6, 0.5),
            0,
            -0.15,
            0,
          );
          const table = mesh(
            new THREE.CylinderGeometry(3.65, 3.8, 0.28, 96),
            material(0x26374e, 0.78, 0.25),
            0,
            0.75,
            0,
          );
          table.scale.z = 0.6;
          const inlay = mesh(
            new THREE.TorusGeometry(3.2, 0.025, 8, 120),
            material(0x8eb5db, 0.55, 0.24),
            0,
            0.91,
            0,
          );
          inlay.rotation.x = Math.PI / 2;
          inlay.scale.y = 0.58;
          mesh(
            new THREE.CylinderGeometry(0.9, 1.35, 0.9, 48),
            material(0x182234, 0.6, 0.3),
            0,
            0.3,
            0,
          );
          const seats = [];
          for (let i = 0; i < 7; i++) {
            const angle = Math.PI * 0.14 + (i * Math.PI * 2) / 7,
              x = Math.cos(angle) * 4.4,
              z = Math.sin(angle) * 3.1;
            const base = mesh(
              new THREE.CylinderGeometry(0.62, 0.75, 0.22, 48),
              material(0x172236),
              x,
              0.05,
              z,
            );
            const haloMat = material(0x69839f, 0.7, 0.2);
            const halo = mesh(
              new THREE.TorusGeometry(0.64, 0.035, 8, 48),
              haloMat,
              x,
              0.19,
              z,
            );
            halo.rotation.x = Math.PI / 2;
            const body = mesh(
              new THREE.CapsuleGeometry(0.26, 0.6, 8, 24),
              material(0xb7c4d6, 0.82, 0.28),
              x,
              0.8,
              z,
            );
            const head = mesh(
              new THREE.SphereGeometry(0.235, 24, 24),
              material(0xd0d9e7, 0.72, 0.25),
              x,
              1.6,
              z,
            );
            const tablet = mesh(
              new THREE.BoxGeometry(0.45, 0.045, 0.32),
              material(0x3c536e, 0.3, 0.2),
              x * 0.71,
              1,
              z * 0.66,
            );
            tablet.rotation.y = -angle;
            seats.push({ halo, haloMat, body, head, base });
          }
          // The physical screen uses the same source-of-truth status as the HTML wall.
          const canvas = document.createElement("canvas");
          canvas.width = 1024;
          canvas.height = 256;
          const texture = new THREE.CanvasTexture(canvas);
          textures.push(texture);
          const screenMat = new THREE.MeshBasicMaterial({ map: texture });
          materials.push(screenMat);
          const screen = mesh(
            new THREE.PlaneGeometry(8, 2),
            screenMat,
            0,
            3.2,
            -5.5,
          );
          screen.rotation.x = -0.06;
          const backdrop = mesh(
            new THREE.BoxGeometry(8.4, 2.4, 0.15),
            material(0x25344d, 0.65, 0.3),
            0,
            3.2,
            -5.62,
          );
          const gavel = mesh(
            new THREE.CylinderGeometry(0.15, 0.15, 0.5, 24),
            material(0xb8a786, 0.7, 0.32),
            2,
            0.99,
            0.5,
          );
          gavel.rotation.z = Math.PI / 2;
          const handle = mesh(
            new THREE.CylinderGeometry(0.045, 0.045, 0.65, 16),
            material(0x846e52, 0.25, 0.42),
            2,
            1.02,
            0.8,
          );
          handle.rotation.x = Math.PI / 2;
          const gavelPivot = new THREE.Group();
          gavelPivot.position.set(2, 0.99, 0.8);
          scene.add(gavelPivot);
          gavelPivot.attach(gavel);
          gavelPivot.attach(handle);
          let lastStatus = snapshot.current.review.status,
            strikeStarted = -Infinity;
          let screenKey = "";
          const draw = () => {
            if (disposed || !active || document.hidden) return;
            const { review: state, selected: focus } = snapshot.current;
            if (state.status !== lastStatus) {
              lastStatus = state.status;
              if (state.status === "APPROVED")
                strikeStarted = performance.now();
            }
            const strike = Math.min(
              1,
              (performance.now() - strikeStarted) / 850,
            );
            gavelPivot.rotation.x =
              preferences.motion && !reduced.matches
                ? -Math.sin(strike * Math.PI) * 0.65
                : 0;
            seats.forEach((seat, index) => {
              const vote = state.votes?.find(
                (item) => item.seat === String(index + 1),
              );
              const color =
                vote?.verdict === "accept"
                  ? 0x88d9b1
                  : vote?.verdict === "reject"
                    ? 0xe39898
                    : vote
                      ? 0xd7c494
                      : 0x7491b2;
              seat.haloMat.color.setHex(color);
              seat.haloMat.emissive.setHex(color);
              seat.haloMat.emissiveIntensity = index === focus ? 0.8 : 0.15;
              seat.head.position.y =
                1.6 +
                (index === focus && preferences.motion && !reduced.matches
                  ? Math.sin(performance.now() / 1100) * 0.035
                  : 0);
            });
            const nextScreenKey = `${state.status}:${state.votes?.length || 0}`;
            if (screenKey !== nextScreenKey) {
              screenKey = nextScreenKey;
              const c = canvas.getContext("2d");
              c.fillStyle = "#111d31";
              c.fillRect(0, 0, 1024, 256);
              c.textAlign = "center";
              c.fillStyle = "#9fb6d4";
              c.font = "18px sans-serif";
              c.fillText("A E T H E R I O N   /   C O U N C I L", 512, 60);
              c.fillStyle = "#edf3ff";
              c.font = "46px sans-serif";
              c.fillText(state.status.replaceAll("_", " "), 512, 132);
              c.fillStyle = "#a6bedb";
              c.font = "22px sans-serif";
              c.fillText(
                `${state.votes?.length || 0} / 7 REVIEWS  ·  ${["APPROVED", "REJECTED", "WAITLISTED", "ARCHIVED"].includes(state.status) ? "DECISION RECORDED" : "HUMAN DECISION REQUIRED"}`,
                512,
                194,
              );
              texture.needsUpdate = true;
            }
            renderer.render(scene, camera);
          };
          const tick = () => {
            draw();
            if (
              !disposed &&
              active &&
              !document.hidden &&
              preferences.motion &&
              !reduced.matches
            )
              frame = requestAnimationFrame(tick);
          };
          const refresh = () => {
            cancelAnimationFrame(frame);
            tick();
          };
          update.current = draw;
          observer = new ResizeObserver(() => {
            const { width, height } = element.getBoundingClientRect();
            renderer.setSize(width, height);
            camera.aspect = width / Math.max(height, 1);
            camera.position.set(0, 8.4, Math.max(14.8, 14 / camera.aspect));
            camera.lookAt(0, 0.4, 0);
            camera.updateProjectionMatrix();
            draw();
          });
          observer.observe(element);
          const visibility = () => {
            active = !document.hidden;
            refresh();
          };
          document.addEventListener("visibilitychange", visibility);
          reduced.addEventListener("change", refresh);
          renderer.domElement._cleanup = () => {
            document.removeEventListener("visibilitychange", visibility);
            reduced.removeEventListener("change", refresh);
          };
          refresh();
        } catch {
          if (!disposed) setError(true);
        }
      })
      .catch(() => {
        if (!disposed) setError(true);
      });
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      observer?.disconnect();
      update.current = null;
      renderer?.domElement._cleanup?.();
      renderer?.dispose();
      renderer?.domElement.remove();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    };
  }, [preferences.motion]);
  return (
    <div
      className="cr-scene"
      ref={host}
      role="region"
      aria-label="Seven silver role sculptures seated around the Council table, with a live status wall."
    >
      {error && (
        <p>
          3D is unavailable on this device. All review controls and records
          remain below.
        </p>
      )}
      <div className="cr-seat-controls" aria-label="Council seats">
        {review.pack.seats.map((seat, index) => (
          <button
            key={seat.id}
            aria-label={`Focus ${seat.role}`}
            aria-pressed={selected === index}
            onClick={() => onSelect(index)}
          >
            {seat.id}
          </button>
        ))}
      </div>
    </div>
  );
}
