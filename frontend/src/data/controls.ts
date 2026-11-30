import type * as FrondReact from "@frondruntime/react";
import { ignoreGraphFailure } from "../reporting";

/**
 * Re-reads a node for a Refresh or Try again button: a ready node refreshes, a failed or not yet
 * read one retries its read. Resolves when it settles and never rejects: the outcome shows through
 * the node's own read (its boundary, or the inline state of a useNodeRead), not through the click.
 */
export function reread(controls: FrondReact.UseNodeControls): Promise<void> {
  return controls.refresh()
    .then((result) => result._tag === "Failure" ? controls.ensureReady() : undefined)
    .catch(ignoreGraphFailure);
}
