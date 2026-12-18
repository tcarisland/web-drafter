# Web-Drafter

A small polygon drafting tool in the browser, built on [SVG.js](https://svgdotjs.github.io/).

## Running

Open `index.html` in a browser. No server or build step is needed.

To serve it on localhost instead, run `./serve.sh` and open http://localhost:8000. Give a port number to use another port, for example `./serve.sh 3000`. Stop it with Ctrl+C.

## Usage

Pick a tool from the toolbar or with its key:

- **Draw (P):** click to place points. Click the first point again, press **Enter** or double-click to finish the polygon. **Backspace** removes the last point, **Esc** cancels. Hold **Shift** to lock the next point horizontally or vertically to the previous one.
- **Move (V):** click a polygon to select it, drag it to move it (hold **Shift** to lock the drag horizontally or vertically). The arrow keys nudge the selection (Shift for 10 px).
- **Edit (A):** click a polygon, then drag its vertices (hold **Shift** to lock the drag horizontally or vertically). Double-click an edge to add a vertex, Alt-click a vertex to remove it.

Switching tools mid-polygon finishes it if it has 3 or more points, and discards it otherwise.

Everywhere:

- Clicking a polygon in the list selects it.
- The style panel edits the selected polygon, or the style for new polygons when nothing is selected.
- **Delete** removes the selected polygon. **Cmd/Ctrl+Z** undoes anything.
- **Export SVG** downloads the drawing as `drawing.svg`.
