export function getSwitchTrackClasses(checked: boolean): string {
  return `relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card ${
    checked ? "bg-primary" : "bg-input"
  }`;
}

export function getSwitchThumbClasses(checked: boolean): string {
  return `pointer-events-none inline-block h-5 w-5 transform rounded-full bg-card shadow-sm ring-1 ring-black/5 dark:ring-white/10 transition-transform duration-200 ease-out ${
    checked ? "translate-x-5" : "translate-x-0"
  }`;
}
