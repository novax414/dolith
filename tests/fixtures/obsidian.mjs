// Host API doubles with actual YAML parsing. Native host behavior is tested separately.
import { parse, stringify } from "yaml";
export class App {}
export class TFolder {}
export class TFile { constructor(path) { this.path=path; this.extension='md'; this.basename=path.split('/').at(-1).slice(0,-3); } }
export const parseYaml = parse;
export const stringifyYaml = stringify;
