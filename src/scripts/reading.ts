// The fixed reading band covers the bottom of the screen; hidden, it measures 0.
export const readingHeight = () =>
  document.querySelector<HTMLElement>('[data-reading]')?.offsetHeight ?? 0
