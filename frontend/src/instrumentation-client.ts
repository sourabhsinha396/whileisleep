import { isSignedIn } from "@/lib/api";
import { startReplay } from "@/lib/replay";

startReplay(isSignedIn());
