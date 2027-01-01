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
- Includes three shows with scripts: The Good Samaritan, Noah and the Dove, and The Tortoise and the Hare

## Files

| File                    | What it is                                                           |
| ----------------------- | -------------------------------------------------------------------- |
| `index.html`, `app.js`  | the page and its controls                                            |
| `engine.js`             | the converter                                                        |
| `stories/`, `art/`      | scripts and puppet pictures                                          |
| `kits.js`               | made from those two by `node tools/build-kits.js` (needs Playwright) |
| `tools/draw-puppets.js` | draws the Bible story puppets                                        |
| `tests/`                | run with `node --test tests/*.test.js`                               |

## How AI was used

Claude, an AI assistant by Anthropic, wrote the code, drew the Bible story puppets and drafted the scripts, working from the author's idea, workflow, test pictures and reviews.

## History

The first version was made on December 27, 2026. This repository was started on January 1, 2027, so its history begins with that version.

## Credits

- The Good Samaritan and Noah and the Dove puppets were drawn for this project by `tools/draw-puppets.js`, which Claude wrote. The raven is listed below.
- The two Bible scripts are retold from the World English Bible, which is in the public domain.
- `earcut.min.js` is by Mapbox, ISC License.
- These pictures are from freesvg.org, where each page marks them CC0 (public domain). They were traced into plain outlines, small holes in the tree were filled, and the resting hare was turned to lie flat.

| Puppet        | Source                                                                                                                   |
| ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Tortoise      | [giant-tortoise-silhouette](https://freesvg.org/giant-tortoise-silhouette)                                               |
| Hare, sitting | [silhouette-vector-illustration-of-rabbit](https://freesvg.org/silhouette-vector-illustration-of-rabbit)                 |
| Hare, running | [jumping-rabbit-silhouette](https://freesvg.org/jumping-rabbit-silhouette)                                               |
| Hare, resting | [sitting-hare-after-albrecht-durer-in-olive-tones](https://freesvg.org/sitting-hare-after-albrecht-durer-in-olive-tones) |
| Fox           | [fox-silhouette](https://freesvg.org/fox-silhouette)                                                                     |
| Tree          | [green-gradient-tree-silhouette](https://freesvg.org/green-gradient-tree-silhouette)                                     |
| Finish flag   | [racing-flag-vector-graphics](https://freesvg.org/racing-flag-vector-graphics)                                           |
| Raven         | [raven-silhouette-vector-image8543](https://freesvg.org/raven-silhouette-vector-image8543)                               |

No license has been chosen for the rest yet.
