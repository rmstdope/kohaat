/** Preloaded before the server by the commands that run Kohaat on one's own machine, never in production. */
import { localSettings } from "./localSettings";

Object.assign(process.env, localSettings(process.env));
