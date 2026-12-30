type CanvasBox = {
  width: number
  height: number
  clientWidth: number
  clientHeight: number
  clientLeft: number
  clientTop: number
  getBoundingClientRect: () => { left: number; top: number }
}

/** The pointer position in the canvas's own pixels, which differ from screen pixels. */
export function canvasPoint(pointer: { clientX: number; clientY: number }, canvas: CanvasBox) {
  const box = canvas.getBoundingClientRect()
  return {
    x: (pointer.clientX - box.left - canvas.clientLeft) * (canvas.width / canvas.clientWidth),
    y: (pointer.clientY - box.top - canvas.clientTop) * (canvas.height / canvas.clientHeight),
  }
}
