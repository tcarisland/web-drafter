'use client';

// React wrapper around createDrafter. Written without JSX so the package
// needs no build step.
//
//   import { WebDrafter } from '@tcarisland/web-drafter/react';
//   import '@tcarisland/web-drafter/style.css';
//
//   <div style={{ height: 600 }}>
//     <WebDrafter onChange={(shapes) => save(shapes)} />
//   </div>

import { createElement, useEffect, useRef } from 'react';
import { createDrafter } from './drafter.js';

export function WebDrafter({ initialShapes, onChange, onReady, filename, className, style }) {
  const ref = useRef(null);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    const drafter = createDrafter(ref.current, {
      shapes: initialShapes,
      filename,
      onChange: (shapes) => { if (onChangeRef.current) onChangeRef.current(shapes); }
    });
    if (onReady) onReady(drafter);
    return () => drafter.destroy();
    // the drafter owns its state after mount; initialShapes is only read once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return createElement('div', { ref, className, style: Object.assign({ height: '100%' }, style) });
}

export default WebDrafter;
