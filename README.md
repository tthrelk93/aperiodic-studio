# Aperiodic Studio

A local-first web app that turns images into mosaics made from Penrose rhombs, Ammann–Beenker tiles, and Spectre monotiles.

## Run it

```sh
npm install
npm run dev
```

Production and test commands:

```sh
npm run build
npm test
npm run test:e2e
```

All image decoding, geometry generation, color sampling, and export happen in the browser. Imported image data is held in memory and is never sent to a server or stored by the service worker.

## Geometry notes

- Penrose and Ammann–Beenker patches use cut-and-project constructions and emit their rhomb/square faces directly.
- Spectre patches use the hierarchical metatile transforms published by David Smith, Joseph Samuel Myers, Craig S. Kaplan, and Chaim Goodman-Strauss. The implementation was checked against the authors’ [paper and interactive reference](https://cs.uwaterloo.ca/~csk/spectre/).
- Mixed mode clips complete tiling systems into seeded Voronoi regions. The result is an artistic composition rather than one globally valid tiling.

## Supported images

PNG, JPEG, WebP, first-frame GIF, and AVIF when the browser can decode it. Working images larger than 25 megapixels are downsampled before sampling.
