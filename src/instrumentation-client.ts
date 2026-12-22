// Register before Next's router so a guarded traversal can keep the editor
// mounted. Window listeners can run in registration order at the target.
import { handleGuardedPopState } from "@/lib/navigation-guard";

window.addEventListener("popstate", handleGuardedPopState, true);
