// When the panel checks the project's skills again: a refresh or a set-up run through another RPC changes them, and
// every panel open on that folder must hear of it, so the notice it shows clears or changes.

export interface SkillsChecks {
  /** Tell every panel on `directory` to check its skills again. */
  recheck(directory: string): void;
  /** Hear of each `recheck` for the directory. Returns the way to stop hearing. */
  onRecheck(directory: string, listener: () => void): () => void;
}

export function createSkillsChecks(): SkillsChecks {
  const listeners = new Map<string, Set<() => void>>();
  return {
    recheck(directory) {
      for (const listener of [...(listeners.get(directory) ?? [])]) listener();
    },
    onRecheck(directory, listener) {
      let set = listeners.get(directory);
      if (!set) { set = new Set(); listeners.set(directory, set); }
      set.add(listener);
      return () => {
        set.delete(listener);
        if (!set.size && listeners.get(directory) === set) listeners.delete(directory);
      };
    },
  };
}
