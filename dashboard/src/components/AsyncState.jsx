import React from "react";
import BrandMark from "./BrandMark";

export function LoadingState({ label = "Loading" }) {
  return (
    <div
      className="flex min-h-44 flex-col items-center justify-center gap-4 text-muted"
      role="status"
    >
      <BrandMark active size={56} />
      <p>{label}</p>
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="panel max-w-xl p-6" role="alert">
      <h2 className="section-title">This didn't load</h2>
      <p className="mt-2 text-muted">{message}</p>
      {onRetry && (
        <button className="btn-secondary mt-5" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
