import { useEffect, useState } from "react";
import { followCouncil } from "../api/client";

/** The newest judge panel session, updated with every vote. */
export default function useCouncil() {
  const [session, setSession] = useState(null);
  const [status, setStatus] = useState("connecting");
  useEffect(() => followCouncil(setSession, setStatus), []);
  return { session, status };
}
