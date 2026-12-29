import type { Match, Transfer } from "./transfer.ts";

type Decision = Pick<Match, "selected" | "undecided">;
type Edit = { id: string; before: Decision; after: Decision };

// Only local review decisions can be undone. History is session-local and
// discarded when the source, selection or destination changes or a write starts.
export class Decisions {
  private past: Edit[][] = [];
  private future: Edit[][] = [];
  get canUndo() {
    return this.past.length > 0;
  }
  get canRedo() {
    return this.future.length > 0;
  }
  clear() {
    this.past = [];
    this.future = [];
  }
  edit(job: Transfer, locked: Set<string>, ids: string[], selected: string) {
    const edits: Edit[] = [];
    for (const id of ids) {
      const m = job.matches[id];
      if (
        !m ||
        locked.has(id) ||
        (!m.undecided && m.selected === selected) ||
        (selected && !m.choices.some((c) => c.id === selected))
      )
        continue;
      const before = { selected: m.selected, undecided: m.undecided };
      const after = { selected, undecided: false };
      edits.push({ id, before, after });
      Object.assign(m, after);
    }
    if (!edits.length) return;
    this.past.push(edits);
    if (this.past.length > 20) this.past.shift();
    this.future = [];
  }
  move(job: Transfer, locked: Set<string>, redo: boolean) {
    const from = redo ? this.future : this.past;
    const to = redo ? this.past : this.future;
    const batch = from.at(-1);
    if (!batch) return;
    if (batch.some(({ id }) => locked.has(id) || !job.matches[id])) {
      this.clear();
      return;
    }
    for (const { id, before, after } of batch)
      Object.assign(job.matches[id], redo ? after : before);
    from.pop();
    to.push(batch);
  }
}
