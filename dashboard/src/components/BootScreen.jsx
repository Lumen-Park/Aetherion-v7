import React from "react";
import BrandMark, { BrandLockup } from "./BrandMark";
import "./boot-experience.css";

export default function BootScreen({ label = "Opening your space" }) {
  return (
    <main className="ae-boot" aria-label="Loading Aetherion">
      <div className="ae-boot-wash" aria-hidden="true" />
      <header className="ae-boot-header">
        <BrandLockup caption="" />
        <span>A SPACE FOR POSSIBILITY</span>
      </header>
      <section className="ae-boot-center">
        <div className="ae-boot-object" aria-hidden="true">
          <div className="ae-boot-orbit ae-boot-orbit-one" />
          <div className="ae-boot-orbit ae-boot-orbit-two" />
          <div className="ae-boot-core" />
          <div className="ae-boot-reflection" />
          <BrandMark size={172} active />
        </div>
        <span className="ae-boot-kicker">YOUR IDEAS HAVE A HOME.</span>
        <h1>
          A little space.
          <br />
          <em>Infinite possibility.</em>
        </h1>
        <p>For the thought that becomes something extraordinary.</p>
        <div className="ae-boot-status" role="status">
          <span className="ae-boot-track" aria-hidden="true">
            <i />
          </span>
          <span>{label}</span>
        </div>
      </section>
      <footer className="ae-boot-footer">
        <span>HUMAN CURIOSITY.</span>
        <i />
        <span>SHARED INTELLIGENCE.</span>
      </footer>
    </main>
  );
}
