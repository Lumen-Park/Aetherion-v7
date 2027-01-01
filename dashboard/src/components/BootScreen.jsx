import React from "react";
import BrandMark from "./BrandMark";

export default function BootScreen({ label = "Opening Aetherion" }) {
  return (
    <main className="ae-boot" role="status">
      <BrandMark size={84} active />
      <span>{label}</span>
    </main>
  );
}
