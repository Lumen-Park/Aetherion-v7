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
          function person(x, z, robeColor, skinColor, scale = 1) {
            const root = new THREE.Group();
            root.position.set(x, 0, z);
            root.scale.setScalar(scale);
            scene.add(root);
            const skin = material(skinColor, 0.02, 0.72);
            const robe = material(robeColor, 0.12, 0.78);
            const dark = material(0x122035, 0.08, 0.68);
            const eyeWhite = material(0xf4f0e7, 0, 0.5);
            const iris = material(0x284d5b, 0, 0.4);
            function part(geometry, mat, px, py, pz, parent = root) {
              geometries.push(geometry);
              const shape = new THREE.Mesh(geometry, mat);
              shape.position.set(px, py, pz);
              parent.add(shape);
              return shape;
            }
            part(new THREE.CylinderGeometry(0.37, 0.44, 0.86, 16), robe, 0, 0.73, 0);
            part(new THREE.SphereGeometry(0.38, 16, 12), robe, 0, 1.15, 0);
            part(new THREE.CylinderGeometry(0.12, 0.15, 0.16, 12), skin, 0, 1.42, 0);
            const head = new THREE.Group();
            head.position.set(0, 1.72, 0);
            root.add(head);
            part(new THREE.SphereGeometry(0.25, 24, 16), skin, 0, 0, 0, head);
            const hair = part(new THREE.SphereGeometry(0.255, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.38), dark, 0, 0.065, 0, head);
            hair.scale.z = 1.02;
            const irises = [], brows = [];
            for (const side of [-1, 1]) {
              part(new THREE.SphereGeometry(0.052, 10, 8), eyeWhite, side * 0.095, 0.025, 0.224, head);
              irises.push(part(new THREE.SphereGeometry(0.028, 10, 8), iris, side * 0.095, 0.025, 0.266, head));
              brows.push(part(new THREE.BoxGeometry(0.1, 0.017, 0.016), dark, side * 0.095, 0.106, 0.226, head));
            }
            part(new THREE.SphereGeometry(0.042, 8, 8), skin, 0, -0.055, 0.245, head);
            const mouth = part(new THREE.BoxGeometry(0.105, 0.014, 0.016), dark, 0, -0.135, 0.208, head);
            const leftArm = new THREE.Group(), rightArm = new THREE.Group();
            leftArm.position.set(-0.39, 1.18, 0);
            rightArm.position.set(0.39, 1.18, 0);
            root.add(leftArm, rightArm);
            for (const [arm, side] of [[leftArm, -1], [rightArm, 1]]) {
              const sleeve = part(new THREE.CapsuleGeometry(0.11, 0.35, 6, 12), robe, side * 0.09, -0.27, 0, arm);
              sleeve.rotation.z = side * 0.25;
              part(new THREE.SphereGeometry(0.09, 12, 10), skin, side * 0.16, -0.58, 0.04, arm);
            }
            root.rotation.y = Math.atan2(-x, -z);
            return { root, head, leftArm, rightArm, mouth, irises, brows };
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
            const personModel = person(x, z, i === 6 ? 0x263f67 : 0x465d77, [0xb98865,0xe3bc9c,0x8c5946,0xc98d71,0x765243,0xdfab82,0xa8755e][i]);
            const tablet = mesh(
              new THREE.BoxGeometry(0.45, 0.045, 0.32),
              material(0x3c536e, 0.3, 0.2),
              x * 0.71,
              1,
              z * 0.66,
            );
            tablet.rotation.y = -angle;
            seats.push({ halo, haloMat, person: personModel, base });
          }
          const president = person(-5.5, -3.3, 0x567466, 0xc89572, 0.83);
          const clerk = person(4.8, -2.8, 0x72829b, 0x9c684f, 0.83);
          const presenter = person(0, 3.7, 0x648d9c, 0xd3a37f, 0.9);
          presenter.root.rotation.y = Math.PI;
          const peerTorso = new THREE.CapsuleGeometry(0.2, 0.4, 4, 8);
          const peerHead = new THREE.SphereGeometry(0.16, 10, 8);
          const peerEye = new THREE.SphereGeometry(0.025, 6, 6);
          geometries.push(peerTorso, peerHead, peerEye);
          const peerRobes = [0x54717b,0x596c60,0x786c80,0x65738c].map(color => material(color,0.1,0.75));
          const peerSkin = [0xb47e60,0xe1b99b,0x88644f].map(color => material(color,0,0.72));
          const peerIris = material(0x1f3346,0,0.6);
          const peers = Array.from({length:42}, (_, i) => {
            const angle = i * Math.PI * 2 / 42;
            const root = new THREE.Group();
            root.position.set(Math.cos(angle) * 8.4,0,Math.sin(angle) * 6.7);
            root.rotation.y = Math.atan2(-root.position.x,-root.position.z);
            scene.add(root);
            const body = new THREE.Mesh(peerTorso,peerRobes[Math.floor(i/3)%4]);
            body.position.y = 0.56;
            root.add(body);
            const head = new THREE.Mesh(peerHead,peerSkin[i%3]);
            head.position.y = 1.18;
            root.add(head);
            for(const side of [-1,1]) {
              const eye = new THREE.Mesh(peerEye,peerIris);
              eye.position.set(side*0.065,0.025,0.151);
              head.add(eye);
            }
            return {root,head};
          });
          const dossier = mesh(new THREE.BoxGeometry(0.56, 0.055, 0.38), material(0xe3d5aa, 0.05, 0.75), 4.5, 0.95, -2.1);
          const copies = Array.from({length:7}, (_,i) => mesh(new THREE.BoxGeometry(0.32, 0.025, 0.26), material(0xd4dfeb,0.03,0.8), Math.cos(i * Math.PI * 2 / 7) * 2.7, 0.97, Math.sin(i * Math.PI * 2 / 7) * 1.65));
          const spotlight = new THREE.SpotLight(0x97caff, 22, 12, Math.PI / 7, 0.65);
          spotlight.position.set(0, 6, 3);
          spotlight.target.position.set(0, 0.8, 3.7);
          scene.add(spotlight, spotlight.target);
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
          const pulseMat = new THREE.MeshBasicMaterial({color:0xb5ddff,transparent:true,opacity:0,depthWrite:false});
          materials.push(pulseMat);
          const pulse = mesh(new THREE.TorusGeometry(0.22,0.018,8,48),pulseMat,2,0.95,0.8);
          pulse.rotation.x = Math.PI / 2;
          let lastStatus = snapshot.current.review.status,
            strikeStarted = -Infinity;
          let cameraYaw = 0, dragX = null;
          const pointerDown = (event) => { dragX = event.clientX; renderer.domElement.setPointerCapture(event.pointerId); };
          const pointerMove = (event) => { if (dragX !== null) { cameraYaw = Math.max(-0.48, Math.min(0.48, cameraYaw + (event.clientX - dragX) * 0.004)); dragX = event.clientX; update.current?.(); } };
          const pointerUp = () => { dragX = null; };
          renderer.domElement.addEventListener("pointerdown", pointerDown);
          renderer.domElement.addEventListener("pointermove", pointerMove);
          renderer.domElement.addEventListener("pointerup", pointerUp);
          let screenKey = "";
          const draw = () => {
            if (disposed || !active || document.hidden) return;
            const { review: state, selected: focus } = snapshot.current;
            const flow = state.handoff || {};
            const now = performance.now();
            const motion = preferences.motion && !reduced.matches;
            camera.position.x = Math.sin(cameraYaw) * 14.8;
            camera.position.z = Math.cos(cameraYaw) * 14.8;
            camera.lookAt(0, 0.8, 0);
            president.root.visible = Boolean(flow.president);
            clerk.root.visible = Boolean(flow.delivered);
            presenter.root.visible = Boolean(flow.delivered);
            peers.forEach((peer, i) => { peer.root.visible = i < (flow.colleges?.length || 0) * 3; peer.head.rotation.y = motion ? Math.sin(now / 1100 + i) * 0.08 : 0; });
            dossier.visible = Boolean(flow.president);
            copies.forEach((copy) => { copy.visible = Boolean(flow.delivered); });
            if (motion) {
              presenter.rightArm.rotation.x = flow.presentations?.length ? -0.45 + Math.sin(now / 380) * 0.12 : 0;
              presenter.mouth.scale.y = flow.presentations?.length ? 1 + Math.sin(now / 170) * 0.45 : 1;
              clerk.rightArm.rotation.x = flow.delivered ? -0.7 : 0;
              president.leftArm.rotation.x = flow.president ? -0.5 : 0;
            }
            if (state.status !== lastStatus) {
              lastStatus = state.status;
              if (["APPROVED", "REJECTED", "WAITLISTED"].includes(state.status))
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
            const pulsePhase = Math.max(0, Math.min(1, (performance.now() - strikeStarted - 400) / 700));
            pulse.scale.setScalar(1 + pulsePhase * 7);
            pulseMat.opacity = motion && pulsePhase > 0 && pulsePhase < 1 ? (1 - pulsePhase) * 0.7 : 0;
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
              seat.person.head.rotation.y = motion ? Math.sin(now / 900 + index) * (index === focus ? 0.15 : 0.045) : 0;
              seat.person.head.rotation.x = vote ? -0.11 : 0;
              seat.person.rightArm.rotation.x = motion && (index === focus || vote) ? -0.32 + Math.sin(now / 430 + index) * 0.13 : 0;
              seat.person.mouth.scale.y = motion && index === focus && state.status === "DELIBERATING" ? 1 + Math.sin(now / 120) * 0.6 : 1;
              const gaze = index === focus ? 0 : Math.sign(focus - index) * 0.012;
              seat.person.irises.forEach((eye, side) => { eye.position.x = (side ? 1 : -1) * 0.095 + gaze; });
              seat.person.brows.forEach((brow, side) => { brow.rotation.z = vote?.verdict === "reject" ? (side ? -1 : 1) * 0.18 : vote?.verdict === "accept" ? (side ? 1 : -1) * 0.08 : 0; });
              seat.person.mouth.rotation.z = vote?.verdict === "reject" ? -0.13 : vote?.verdict === "accept" ? 0.07 : 0;
            });
            const nextScreenKey = `${state.status}:${state.votes?.length || 0}:${flow.presentations?.length || 0}:${flow.delivered ? 1 : 0}`;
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
              c.fillText(flow.delivered && state.status === "DRAFT" ? "AGENT PRESENTATIONS" : state.status.replaceAll("_", " "), 512, 132);
              c.fillStyle = "#a6bedb";
              c.font = "22px sans-serif";
              c.fillText(
                `${flow.presentations?.length || 0} AGENT PRESENTATIONS  ·  ${state.votes?.length || 0} / 7 REVIEWS`,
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
            camera.position.set(Math.sin(cameraYaw) * 14.8, 8.4, Math.cos(cameraYaw) * Math.max(14.8, 14 / camera.aspect));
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
            renderer.domElement.removeEventListener("pointerdown", pointerDown);
            renderer.domElement.removeEventListener("pointermove", pointerMove);
            renderer.domElement.removeEventListener("pointerup", pointerUp);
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
      aria-label="Interactive 3D Council chamber with seven judges, college peers, president, clerk, presenter and live status wall. Drag to rotate the camera."
    >
      {error && (
        <p>
          3D is unavailable on this device. All review controls and records
          remain below.
        </p>
      )}
      <div className="cr-scene-caption" aria-live="polite">
        <strong>{review.handoff?.delivered && review.status === "DRAFT" ? "Presentation floor" : review.status.replaceAll("_", " ")}</strong>
        <span>{review.handoff?.presentations?.at(-1)?.agent
          ? `Last presenter: ${review.handoff.presentations.at(-1).agent} · ${review.handoff.presentations.at(-1).college}`
          : review.handoff?.president && !review.handoff?.delivered
            ? "President submitted approved college dossiers"
            : review.handoff?.delivered
              ? "Clerk delivered the original to the chair and six copies to the judges"
              : "Drag the room to look around · choose a judge below"}</span>
      </div>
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
