import React from "react";
import BrandMark, { BrandLockup } from "./BrandMark";
import "./boot-experience.css";

export default function BootScreen({ label = "Opening your space" }) {
  return (
    <main className="ae-boot" aria-label="Loading Aetherion" aria-busy="true">
      <div className="ae-boot-wash" aria-hidden="true" />
      <header className="ae-boot-header">
        <BrandLockup caption="BY LUMEN-PARK" />
        <span>INDEPENDENT MINDS. SHARED POSSIBILITY.</span>
      </header>
      <section className="ae-boot-center">
        <div className="ae-boot-object" aria-hidden="true">
          <div className="ae-boot-halo halo-outer" />
          <div className="ae-boot-halo halo-inner" />
          <div className="ae-boot-glass">
            <BrandMark size={142} active />
          </div>
          <span className="ae-boot-satellite" />
          <div className="ae-boot-reflection" />
        </div>
        <span className="ae-boot-kicker">WELCOME TO AETHERION</span>
        <h1>
          A world of thought.
          <br />
          <em>Coming together.</em>
        </h1>
        <p>Make room for your next extraordinary idea.</p>
        <div className="ae-boot-status" role="status">
          <span className="ae-boot-track" aria-hidden="true">
            <i />
          </span>
          <span>{label}</span>
        </div>
      </section>
      <footer className="ae-boot-footer">
        <span>DESIGNED FOR CURIOSITY</span>
        <i />
        <span>GROUNDED IN HUMAN JUDGMENT</span>
      </footer>
    </main>
  );
}
