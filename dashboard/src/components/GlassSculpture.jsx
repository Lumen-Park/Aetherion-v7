import React, { useState } from "react";
import { Sparkles, ShieldCheck, Layers3 } from "lucide-react";
import SignatureSculpture from "./SignatureSculpture";

const perspectives = [
  {
    title: "Chief of Staff",
    icon: Sparkles,
    detail: "A spark of curiosity. A considered way forward.",
  },
  {
    title: "The Council",
    icon: ShieldCheck,
    detail: "Different perspectives. A decision that stays yours.",
  },
  {
    title: "The colleges",
    icon: Layers3,
    detail: "74 specialist definitions. Space to think beyond one discipline.",
  },
];
export default function GlassSculpture({ moving }) {
  const [active, setActive] = useState(0);
  return (
    <div className="gl-observatory" data-perspective={active}>
      <div className="gl-orbital-coordinate">
        <span>THE AETHERION SIGNATURE</span>
        <span>NEXUS / SHARED POSSIBILITY</span>
      </div>
      <div className="gl-sculpture">
        <SignatureSculpture moving={moving} perspective={active} />
      </div>
      <div
        className="gl-perspectives"
        role="group"
        aria-label="Explore the institution"
      >
        {perspectives.map(({ title, icon: Icon }, index) => (
          <button
            type="button"
            key={title}
            aria-pressed={active === index}
            onClick={() => setActive(index)}
          >
            <Icon size={14} />
            {title}
          </button>
        ))}
      </div>
      <p className="gl-perspective-detail" aria-live="polite">
        {perspectives[active].detail}
      </p>
    </div>
  );
}
