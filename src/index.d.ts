export type Point = [number, number];

/** A point on a shape. `in` and `out` are bezier handles relative to `p`. */
export interface ShapeNode {
  p: Point;
  in: Point | null;
  out: Point | null;
  /** Dragging one handle mirrors the other. */
  smooth: boolean;
}

export interface ShapeStyle {
  fill: string;
  fillOpacity: number;
  stroke: string;
  strokeOpacity: number;
  strokeWidth: number;
}

export interface Shape {
  id: number;
  name: string;
  nodes: ShapeNode[];
  style: ShapeStyle;
}

export interface DrafterOptions {
  /** Initial drawing, as returned by getShapes(). */
  shapes?: Shape[];
  /** Called with the shapes whenever they change. */
  onChange?: (shapes: Shape[]) => void;
  /** File name for "Export SVG" downloads. Default "drawing.svg". */
  filename?: string;
}

export interface Drafter {
  getShapes(): Shape[];
  /** Replace the drawing. Undoable. */
  setShapes(shapes: Shape[]): void;
  /** The drawing as an SVG document string. */
  toSvg(): string;
  /** Download the drawing as an SVG file. */
  exportSvg(): void;
  /** Remove the editor and all its listeners. */
  destroy(): void;
}

export function createDrafter(root: HTMLElement, options?: DrafterOptions): Drafter;
