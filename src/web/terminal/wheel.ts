const LINE = 1;
const PAGE = 2;

export function wheelLines(wheel: { deltaY: number; deltaMode: number }, cellHeight: number, rows: number): number {
  if (wheel.deltaMode === LINE) return wheel.deltaY;
  if (wheel.deltaMode === PAGE) return wheel.deltaY * rows;
  return wheel.deltaY / cellHeight;
}
