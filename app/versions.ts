// A calculation release describes result semantics, not SQLite schema revisions.
// Change only the relevant component when an algorithm changes its answers.
export const legacyVersion='inventory-speed-pve-v2';
export const legacyRelease={speed:1,local:1,fast:1,team:2,rules:'yyshub-68d30cbe-1',templates:24};
export const release={speed:2,local:1,fast:1,team:2,rules:'yyshub-68d30cbe-1',templates:24};
export type Release=typeof release;
export function releaseId(r:Release){
  return `s${r.speed}-p${r.local}-f${r.fast}-t${r.team}x${r.templates}-${r.rules}`;
}
export const analysisVersion=releaseId(release);
export const rulesVersion=release.rules;
