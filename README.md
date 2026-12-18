# Web-Drafter

A small shape drafting tool in the browser, with straight edges and bezier curves, built on [SVG.js](https://svgdotjs.github.io/).

## Running

Open `index.html` in a browser. No server or build step is needed.

To serve it on localhost instead, run `./serve.sh` and open http://localhost:8000. Give a port number to use another port, for example `./serve.sh 3000`. Stop it with Ctrl+C.

## Usage

Pick a tool from the toolbar or with its key:

- **Draw (P):** click to place a corner, or click and drag to place a smooth point and pull out its curve. Click the first point again, press **Enter** or double-click to finish the shape. Dragging on the first point closes the shape with a curve.
  - **Shift** while clicking locks the next point horizontally or vertically to the previous one. **Shift** while dragging snaps the curve's angle to 45° steps.
  - Hold **Alt** at any time while dragging to move only the outgoing half of the curve: the incoming half stays where it is. Holding Alt from the start gives a point with only an outgoing handle. Pressing on the last point again and dragging pulls out just its outgoing handle.
  - **Backspace** removes the last point, **Esc** cancels.
- **Move (V):** click a shape to select it. **Shift**-click adds or removes shapes, and dragging on empty space selects every shape the box touches (**Shift** + drag adds to the selection). Drag a selected shape to move the whole selection (hold **Shift** to lock the drag horizontally or vertically). The arrow keys nudge the selection (Shift for 10 px).
- **Edit (A):** click a shape to show its points (squares are corners, circles are smooth) and curve handles.
  - Click a point to select it, **Shift**-click to add or remove points, or drag a box on empty space to select every point inside it, across several shapes (**Shift** + drag adds). Selected points are blue.
  - Drag any selected point to move them all (**Shift** locks horizontally or vertically). The arrow keys nudge them, **Delete** removes them; a shape left with too few points to close is removed. Drag a handle to reshape the curve: on a smooth point the opposite handle mirrors it. Hold **Alt** at any time during the drag to break the mirror and move only that half. **Shift** snaps its angle to 45°.
  - Double-click a point to switch it between corner and smooth. Double-click an edge to add a point without changing the shape.
  - **Alt**-click a point or a handle to remove it.

Switching tools mid-shape finishes it if it can be closed (3 or more points, or 2 with a curve), and discards it otherwise.

Everywhere:

- Clicking a shape in the list selects it; **Shift**- or **Cmd/Ctrl**-click adds or removes it.
- **Cmd/Ctrl+A** selects all shapes (in the Edit tool, all their points too). **Esc** clears the point selection, then the shape selection.
- **Cmd/Ctrl+C**, **X** and **V** copy, cut and paste shapes. Each paste is offset by 20 px; a paste right after a cut goes back in place. Copying also puts the SVG on the system clipboard, so it can be pasted into other apps.
- The style panel edits all selected shapes, or the style for new shapes when nothing is selected.
- **Delete** removes the selection. **Cmd/Ctrl+Z** undoes anything.
- **Export SVG** downloads the drawing as `drawing.svg`, with each shape as a `<path>`.
