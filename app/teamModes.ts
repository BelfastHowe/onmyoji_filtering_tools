export const teamModes = ['严格快速', '宽容快速', '严格精确', '宽容精确'] as const;
export type TeamMode = (typeof teamModes)[number];

export function teamMode(raw: unknown): TeamMode {
  const mode = teamModes.find(value => value === raw);
  if (!mode) throw Error('无效的阵容计算模式');
  return mode;
}
