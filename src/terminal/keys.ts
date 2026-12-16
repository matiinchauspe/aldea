/** A phone keyboard or a browser shortcut cannot type these, so the panel sends the bytes. */
export const KEYS = [
  { label: "Esc", bytes: "\x1b" },
  { label: "↑", bytes: "\x1b[A" },
  { label: "↓", bytes: "\x1b[B" },
  { label: "Enter", bytes: "\r" },
  { label: "Tab", bytes: "\t" },
  { label: "Shift-Tab", bytes: "\x1b[Z" },
  { label: "1", bytes: "1" },
  { label: "2", bytes: "2" },
  { label: "3", bytes: "3" },
  { label: "Ctrl-C", bytes: "\x03" },
] as const;
