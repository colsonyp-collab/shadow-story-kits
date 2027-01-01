# Shadow story kits

Turn a silhouette picture into a shadow puppet you can 3D print or cut from card. Free story kits are included. Made for small churches, classrooms and anyone with a sheet and a lamp.

Everything runs in the browser. Pictures are never uploaded, and the converter uses no AI.

## Try it

Open `index.html` in a browser. There is nothing to install. `tutorial.html` shows each step with pictures.

## What it does

- Finds each figure in a picture and separates them
- Joins loose pieces, thickens thin parts and adds a holder for a stick
- Shows every repair in color before you download
- Makes STL files for 3D printing, or a full-size PDF to cut out
- Converts many pictures at once
- Includes two shows with scripts: The Good Samaritan, and The Fox and the Crow

## Files

| File                   | What it is                                                           |
| ---------------------- | -------------------------------------------------------------------- |
| `index.html`, `app.js` | the page and its controls                                            |
| `engine.js`            | the converter                                                        |
| `stories/`, `art/`     | scripts and puppet pictures                                          |
| `kits.js`              | made from those two by `node tools/build-kits.js` (needs Playwright) |
| `tests/`               | run with `node --test tests/*.test.js`                               |

## How AI was used

Claude, an AI assistant by Anthropic, wrote the code, drew the Good Samaritan puppets and drafted the scripts, working from the author's idea, workflow, test pictures and reviews.

## History

The first version was made on December 27, 2026. This repository was started on January 1, 2027, so its history begins with that version.

## Credits

- The Fox and the Crow: crow, cheese and tree icons by Lorc, fox icon by Caro Asercion, from [game-icons.net](https://game-icons.net), [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Adapted: recolored, bridged, thickened, and the crow combined with the cheese.
- The Good Samaritan script is retold from the World English Bible, which is in the public domain.
- `earcut.min.js` is by Mapbox, ISC License.

No license has been chosen for the rest yet.
