import React from "react";
import useGreetingExperience from "../hooks/useGreetingExperience";
import BrandMark from "./BrandMark";
import "./workspace-experience.css";

export default function WorkspaceWelcome({ nickname = "", freeze = false }) {
  const { greeting } = useGreetingExperience({ freeze });
  return (
    <div className="aw-personal-welcome">
      <BrandMark size={128} />
      <h1>
        {greeting}
        {nickname && nickname !== "Operator" && `, ${nickname}`}
      </h1>
      <p>
        Ask a question, or pick Judge panel to have seven judges check the
        answer.
      </p>
    </div>
  );
}
