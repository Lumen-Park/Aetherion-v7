import React, { useEffect, useRef, useState } from "react";
import useTheme from "../hooks/useTheme";
import useWorkspacePreferences from "../hooks/useWorkspacePreferences";

// Procedural role sculptures. No remote models, textures, or tracking requests.
export default function CouncilChamber({ review, selected = 0, onSelect }) {
  const host = useRef(null),
    update = useRef(null),
    snapshot = useRef({ review, selected });
  const [error, setError] = useState(false);
  const preferences = useWorkspacePreferences();
  const black = useTheme().look === "black";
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
          const room = black ? "#000000" : "#12233c";
          scene = new THREE.Scene();
          scene.background = new THREE.Color(room);
          scene.fog = new THREE.Fog(room, 18, 42);
          const camera = new THREE.PerspectiveCamera(39, 1, 0.1, 80);
          camera.position.set(0, 8.4, 14.8);
          camera.lookAt(0, 0.4, 0);
          scene.add(new THREE.HemisphereLight(0xdee4ee, 0x1a2c4a, 2));
          const light = new THREE.DirectionalLight(0xf4f7f6, 3.5);
          light.position.set(4, 9, 3);
          scene.add(light);
          const rim = new THREE.PointLight(0xaebacd, 40, 20);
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
            material(0x1c2f4d, 0.6, 0.5),
            0,
            -0.15,
            0,
          );
          const table = mesh(
            new THREE.CylinderGeometry(3.65, 3.8, 0.28, 96),
            material(0x2a4570, 0.78, 0.25),
            0,
            0.75,
            0,
          );
          table.scale.z = 0.6;
          const inlay = mesh(
            new THREE.TorusGeometry(3.2, 0.025, 8, 120),
            material(0xaab4c4, 0.55, 0.24),
            0,
            0.91,
            0,
          );
          inlay.rotation.x = Math.PI / 2;
          inlay.scale.y = 0.58;
          mesh(
            new THREE.CylinderGeometry(0.9, 1.35, 0.9, 48),
            material(0x213a60, 0.6, 0.3),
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
              material(0x213a60),
              x,
              0.05,
              z,
            );
            const haloMat = material(0x93a0b4, 0.7, 0.2);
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
              material(0xc3cad6, 0.82, 0.28),
              x,
              0.8,
              z,
            );
            const head = mesh(
              new THREE.SphereGeometry(0.235, 24, 24),
              material(0xd9dee7, 0.72, 0.25),
              x,
              1.6,
              z,
            );
            const tablet = mesh(
              new THREE.BoxGeometry(0.45, 0.045, 0.32),
              material(0x3a5f96, 0.3, 0.2),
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
            material(0x294571, 0.65, 0.3),
            0,
            3.2,
            -5.62,
          );
          const gavel = mesh(
            new THREE.CylinderGeometry(0.15, 0.15, 0.5, 24),
            material(0x95a2b6, 0.7, 0.32),
            2,
            0.99,
            0.5,
          );
          gavel.rotation.z = Math.PI / 2;
          const handle = mesh(
            new THREE.CylinderGeometry(0.045, 0.045, 0.65, 16),
            material(0x8d9ab0, 0.25, 0.42),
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
                  ? 0x91d0b0
                  : vote?.verdict === "reject"
                    ? 0xea9a91
                    : vote
                      ? 0xdcbb74
                      : 0xa2aec0;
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
              c.fillStyle = "#162a48";
              c.fillRect(0, 0, 1024, 256);
              c.textAlign = "center";
              c.fillStyle = "#afb7c4";
              c.font = "18px sans-serif";
              c.fillText("Asch", 512, 60);
              c.fillStyle = "#f4f6f8";
              c.font = "46px sans-serif";
              c.fillText(state.status.replaceAll("_", " "), 512, 132);
              c.fillStyle = "#b7bfca";
              c.font = "22px sans-serif";
              c.fillText(
                `${state.votes?.length || 0} / 7 REVIEWS  ·  ${["APPROVED", "REJECTED", "WAITLISTED", "ARCHIVED"].includes(state.status) ? "Decision recorded" : "Human decision required"}`,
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
  }, [preferences.motion, black]);
  return (
    <div
      className="cr-scene"
      data-theme="dark"
      data-look={black ? "black" : "navy"} // the 3D room is dark, also in light mode
      ref={host}
      role="region"
      aria-label="Seven silver role sculptures seated around the judge panel table, with a live status wall."
    >
      {error && (
        <p>
          3D is unavailable on this device. All review controls and records
          remain below.
        </p>
      )}
      <div className="cr-seat-controls" aria-label="Judge panel seats">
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
