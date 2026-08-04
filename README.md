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

## Depth-aware tiles

Enable **Depth-aware size** to use relative image depth as a tile-size field. Distant areas keep the selected tile density while nearer areas use progressively larger tiles. Near scale, depth bands, smoothing, feathering, inversion, and edge protection are adjustable.

Depth analysis uses Depth Anything V2 Small. Optional subject emphasis uses ORMBG. Each model is downloaded only after confirmation, runs locally through WebGPU or the WASM fallback, and may remain in the browser's model cache. The first downloads are approximately 27 MB and 44 MB respectively. Images, inferred maps, and brush edits remain in memory.

The depth editor can paint near/far corrections and add/remove the primary subject. Preview modes expose the inferred depth, effective tile scale, and subject mask. PNG export uses the same layer compositing as the preview; SVG export keeps the tiles as vector polygons and embeds depth masks as PNG images.

## Geometry notes

- Penrose and Ammann–Beenker patches use cut-and-project constructions and emit their rhomb/square faces directly.
- Spectre patches use the hierarchical metatile transforms published by David Smith, Joseph Samuel Myers, Craig S. Kaplan, and Chaim Goodman-Strauss. The implementation was checked against the authors’ [paper and interactive reference](https://cs.uwaterloo.ca/~csk/spectre/).
- Mixed mode clips complete tiling systems into seeded Voronoi regions. The result is an artistic composition rather than one globally valid tiling.

## Supported images

PNG, JPEG, WebP, first-frame GIF, and AVIF when the browser can decode it. Working images larger than 25 megapixels are downsampled before sampling.
