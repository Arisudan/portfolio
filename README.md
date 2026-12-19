# Portfolio

Personal portfolio of Arisudan TH.: <https://arisudan.github.io/portfolio/>

Static site built with [Astro](https://astro.build). All content is in `src/data/site.ts`.

```sh
npm install --ignore-scripts
npm run dev      # local dev server
npm run build    # static output in dist/
```

Deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`.

3D world: three.js (MIT). Every model is built in code; there are no external assets. The page falls back to the plain layout without WebGL2, on reduced motion or Save-Data, and has a visible switch.

Fonts: Space Grotesk, JetBrains Mono and Pixelify Sans, SIL Open Font License 1.1, via Fontsource.
No trackers, cookies or third-party requests at runtime.
