import { useCallback, useEffect, useRef, useState } from "react";
import { errorText } from "../api/client";

/**
 * Load something and (optionally) again every few seconds.
 * Waits while the tab is hidden. `every` can be a function of the data.
 */
export default function useLoad(load, every = 0) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const options = useRef();
  options.current = { load, every };
  const reload = useRef(() => {});

  useEffect(() => {
    let stopped = false;
    let timer;
    const run = async () => {
      clearTimeout(timer);
      let latest = null;
      if (!document.hidden) {
        try {
          latest = (await options.current.load()).data;
          if (stopped) return;
          setData(latest);
          setError("");
        } catch (problem) {
          if (stopped) return;
          setError(errorText(problem));
        }
      }
      const { every: wait } = options.current;
      const delay = typeof wait === "function" ? wait(latest) : wait;
      clearTimeout(timer);
      if (delay) timer = setTimeout(run, delay);
    };
    reload.current = run;
    run();
    document.addEventListener("visibilitychange", run);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, []);

  const again = useCallback(() => reload.current(), []);
  return { data, error, reload: again, setData };
}
