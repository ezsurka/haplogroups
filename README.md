# Haplogroup atlas

[Open the atlas](https://haplogroups.vercel.app/) · [Update log](https://haplogroups.vercel.app/#update-log)

The atlas compares published paternal and maternal haplogroup frequencies across Europe and neighboring regions. The source and sampling notes travel with the map.

## Build and preview

Run `node build.mjs` with Node.js 18 or newer. The build uses only built-in Node modules. Open `public/index.html` in a browser to test the self-contained site. The same file works offline.

The local and Vercel builds run the same checks for invalid frequencies, missing samples or map references, incomplete study citations in the update log, and JavaScript syntax errors. A failed build keeps the previous production version online.

## Publish an update

1. Edit the atlas in `src/`. The interface lives in `layout.html`, `atlas.css` and `atlas.js`. The two JSON files `dataset.json` and `map.json` hold the samples, study references, mapped areas and base geography.
2. For a user-visible change, prepend a concise entry to `src/updates.json` with its UTC timestamp. Use one source ID per new paper, even if it supplies both paternal and maternal records.
3. Build locally. Check both lineages, study links, the update log, and the affected map or filters.
4. Push a branch for a Vercel preview. Merging or pushing to `main` publishes to [haplogroups.vercel.app](https://haplogroups.vercel.app/). Verify the live page after deployment.

Vercel builds the repository with `node build.mjs` and serves only `public/`. Everything embedded in the resulting HTML is public. Keep raw research files and credentials outside this repository.

D3 is included with its license in `src/geo/`. See **Data & methods** in the atlas for study citations, map credits and boundary licenses.
