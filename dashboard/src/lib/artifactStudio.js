// Bound the comparison work for long reports; preserve every line even when
// the changed middle is too large for a minimal line-by-line alignment.
export function compareArtifact(before = "", after = "") {
  if (before === after) return [];
  const a = before === "" ? [] : before.split("\n");
  const b = after === "" ? [] : after.split("\n");
  let start = 0,
    end = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  const left = a.slice(start, a.length - end),
    right = b.slice(start, b.length - end);
  const rows = a.slice(0, start).map((text) => ({ type: "same", text }));
  if (left.length * right.length > 160_000) {
    for (const text of left) rows.push({ type: "removed", text });
    for (const text of right) rows.push({ type: "added", text });
  } else {
    const width = right.length + 1;
    const table = new Uint32Array((left.length + 1) * width);
    for (let i = left.length - 1; i >= 0; i--) {
      for (let j = right.length - 1; j >= 0; j--) {
        table[i * width + j] =
          left[i] === right[j]
            ? table[(i + 1) * width + j + 1] + 1
            : Math.max(table[(i + 1) * width + j], table[i * width + j + 1]);
      }
    }
    let i = 0,
      j = 0;
    while (i < left.length || j < right.length) {
      if (i < left.length && j < right.length && left[i] === right[j]) {
        rows.push({ type: "same", text: left[i++] });
        j++;
      } else if (
        i < left.length &&
        (j === right.length ||
          table[(i + 1) * width + j] >= table[i * width + j + 1])
      ) {
        rows.push({ type: "removed", text: left[i++] });
      } else rows.push({ type: "added", text: right[j++] });
    }
  }
  for (const text of a.slice(a.length - end)) rows.push({ type: "same", text });
  return rows;
}

// Unsaved edits survive switching artifacts in this tab. Nothing is written
// to persistent browser storage, and the caller scopes keys to the account.
export function createArtifactDrafts(page) {
  const entries = new Map();
  const warn = (event) => {
    event.preventDefault();
    event.returnValue = "";
  };
  return {
    get: (key) => entries.get(key),
    keep(key, entry) {
      if (!entries.size) page?.addEventListener("beforeunload", warn);
      entries.set(key, entry);
    },
    forget(key) {
      entries.delete(key);
      if (!entries.size) page?.removeEventListener("beforeunload", warn);
    },
    dispose() {
      entries.clear();
      page?.removeEventListener("beforeunload", warn);
    },
  };
}

export function savedArtifactDraft(currentDraft, submittedDraft, saved) {
  return currentDraft === submittedDraft ? saved.content : currentDraft;
}

export function artifactFilename(title) {
  return `${
    (title || "aetherion-document")
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "-")
      .trim()
      .slice(0, 100) || "aetherion-document"
  }.md`;
}
