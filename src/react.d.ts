import type { CSSProperties, ReactElement } from 'react';
import type { Drafter, Shape } from './index.js';

export interface WebDrafterProps {
  /** Drawing to start with. Only read on mount. */
  initialShapes?: Shape[];
  /** Called with the shapes whenever they change. */
  onChange?: (shapes: Shape[]) => void;
  /** Receives the drafter API (getShapes, setShapes, toSvg, exportSvg) once mounted. */
  onReady?: (drafter: Drafter) => void;
  /** File name for "Export SVG" downloads. Default "drawing.svg". */
  filename?: string;
  className?: string;
  /** Merged over the default { height: '100%' }. */
  style?: CSSProperties;
}

export function WebDrafter(props: WebDrafterProps): ReactElement;
export default WebDrafter;
