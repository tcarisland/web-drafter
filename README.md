# Web-Drafter

A small shape drafting tool in the browser, with straight edges and bezier curves. Plain JavaScript with no dependencies, plus a React component for embedding in Next.js and other React apps.

## Running the demo

Run `./serve.sh` (or `npm start`) and open http://localhost:8000. Give a port number to use another port, for example `./serve.sh 3000`. Stop it with Ctrl+C.

The demo has to be served: browsers don't load ES modules from `file://`, so opening `index.html` directly won't work.

## Using it in a Next.js app

Install from GitHub at a version tag:

```sh
npm install github:tcarisland/web-drafter#v1.1.0
```

Then use the component in any page. It's a client component, so it can be imported straight into a server component page:

```tsx
// app/drafter/page.tsx
import { WebDrafter } from '@tcarisland/web-drafter/react';
import '@tcarisland/web-drafter/style.css';

export default function DrafterPage() {
  return (
    <div style={{ height: 600 }}>
      <WebDrafter onChange={(shapes) => console.log(shapes)} />
    </div>
  );
}
```

The drafter fills its container, so give the container a height. In the Pages Router, import the stylesheet in `pages/_app.tsx` instead.

Props, all optional:

| Prop | |
|---|---|
| `initialShapes` | Drawing to start with (an array from `onChange` or `getShapes()`). Only read on mount. |
| `onChange(shapes)` | Called whenever the shapes change. The shapes are plain JSON, ready to store. |
| `onReady(drafter)` | Receives the API below once mounted. |
| `filename` | Name for "Export SVG" downloads. Default `drawing.svg`. |
| `className`, `style` | Applied to the container. |

### Without React

```js
import { createDrafter } from '@tcarisland/web-drafter';
import '@tcarisland/web-drafter/style.css';

const drafter = createDrafter(document.getElementById('app'), { onChange: (shapes) => {} });
drafter.getShapes();        // current shapes as plain data
drafter.setShapes(shapes);  // replace the drawing (undoable)
drafter.toSvg();            // SVG document string
drafter.exportSvg();        // download it
drafter.destroy();          // remove the editor and its listeners
```

Keyboard shortcuts only apply while the drafter has focus (click it), so they don't interfere with the rest of the page. Several drafters can live on one page.

### Releasing a new version

Bump `version` in `package.json`, commit, tag it (`git tag v1.0.1`) and push the tag (`git push origin v1.0.1`). Apps update with `npm install github:tcarisland/web-drafter#v1.0.1`.

## Usage

Pick a tool from the toolbar or with its key:

- **Draw (P):** click to place a corner, or click and drag to place a smooth point and pull out its curve. Click the first point again, press **Enter** or double-click to finish the shape. Dragging on the first point closes the shape with a curve.
  - **Shift** while clicking locks the next point horizontally or vertically to the previous one. **Shift** while dragging snaps the curve's angle to 45° steps.
  - Hold **Alt** at any time while dragging to move only the outgoing half of the curve: the incoming half stays where it is. Holding Alt from the start gives a point with only an outgoing handle. Pressing on the last point again and dragging pulls out just its outgoing handle.
  - **Backspace** removes the last point, **Esc** cancels.
  - With a shape selected (and no shape in progress), Draw edits it: click one of its edges to add a point there (keep the mouse down to drag it straight away), or **Alt**-click an edge to give it curve handles. Drag a point to move it. Clicking anywhere else starts a new shape.
- **Move (V):** click a shape to select it. **Shift**-click adds or removes shapes, and dragging on empty space selects every shape the box touches (**Shift** + drag adds to the selection). Drag a selected shape to move the whole selection (hold **Shift** to lock the drag horizontally or vertically). The arrow keys nudge the selection (Shift for 10 px).
- **Transform (R):** select shapes as with Move (drag inside the selection to move it). A box with eight squares surrounds the selection, with an origin point (⊕) at its center.
  - Drag a square to resize from the opposite side. **Shift** keeps the proportions. Hold **Cmd/Ctrl** (or **Alt**) to resize in all directions from the origin point. Dragging past the opposite side flips the shape.
  - Drag just outside the box, at a corner or along a side, to rotate around the origin point. **Shift** snaps to 15° steps.
  - Drag the origin point to move it; it snaps to the box's corners, edge middles and center. **Alt**-click anywhere to place it, double-click it to put it back in the center.
  - **Shift+H** / **Shift+V** flip the selection horizontally / vertically around the origin point (in any tool).
  - **Esc** during a drag cancels it. The status bar shows the size and scale, or the angle, while dragging.
- **Edit (A):** click a shape to show its points (squares are corners, circles are smooth) and curve handles.
  - Click a point to select it, **Shift**-click to add or remove points, or drag a box (starting anywhere but on a point or handle, even inside a shape) to select every point inside it, across several shapes (**Shift** + drag adds). Selected points are blue.
  - Drag any selected point to move them all (**Shift** locks horizontally or vertically). The arrow keys nudge them, **Delete** removes them; a shape left with too few points to close is removed. Drag a handle to reshape the curve: on a smooth point the opposite handle mirrors it. Hold **Alt** at any time during the drag to break the mirror and move only that half. **Shift** snaps its angle to 45°.
  - Double-click a point to switch it between corner and smooth. Double-click an edge to add a point without changing the shape.
  - **Curve points** in the toolbar gives every straight edge touching the selected points curve handles, ready to drag. Edges that are already curved are left alone. When the selected points have curved edges, **Straighten points** appears beside it and does the opposite: it removes those edges' handles so they become straight lines. With a mix of straight and curved edges, both buttons show.
  - **Alt**-click a point to remove it. **Alt**-click an edge to give it curve handles, as in Draw.

In every tool but Transform, a selected shape shows its curve handles. Click a handle to select it and drag it to bend the edge. **Shift**-click adds or removes handles and points (in Edit and Draw), so one selection can mix both: dragging or the arrow keys move them all together. **Delete** removes the selected points, and removes each selected handle (or an **Alt**-clicked one) together with its partner at the other end of the edge, so the edge becomes a straight line again. Switching tools keeps the selection.

Switching tools mid-shape finishes it if it can be closed (3 or more points, or 2 with a curve), and discards it otherwise.

Everywhere:

- Clicking a shape in the list selects it; **Shift**- or **Cmd/Ctrl**-click adds or removes it.
- **Cmd/Ctrl+A** selects all shapes (in the Edit tool, all their points too). **Esc** clears the point selection, then the shape selection.
- **Cmd/Ctrl+C**, **X** and **V** copy, cut and paste shapes. Each paste is offset by 20 px; a paste right after a cut goes back in place. Copying also puts the SVG on the system clipboard, so it can be pasted into other apps.
- The style panel edits all selected shapes, or the style for new shapes when nothing is selected.
- **Delete** removes the selection. **Cmd/Ctrl+Z** undoes anything.
- **Export SVG** downloads the drawing as `drawing.svg`, with each shape as a `<path>`.
