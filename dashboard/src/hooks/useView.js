import { useCallback, useState } from "react";
import { readView, saveView } from "../lib/view";

/** Your own view of a task, and a function to save it. */
export default function useView(id) {
  const [changed, setChanged] = useState({});
  const choose = useCallback(
    (view) => {
      saveView(id, view);
      setChanged({ id, view });
    },
    [id],
  );
  const view = changed.id === id ? changed.view : id ? readView(id) : null;
  return [view, choose];
}
