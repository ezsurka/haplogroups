# Haplogroup atlas

[Open the atlas](https://haplogroups.vercel.app/) · [Update log](https://haplogroups.vercel.app/#update-log) · [Email updates](https://haplogroups.vercel.app/#subscribe) · [Atom feed](https://haplogroups.vercel.app/updates.xml)

The atlas compares published paternal and maternal haplogroup frequencies across Europe, the Caucasus, North Africa, the Middle East, Iran, Afghanistan and Central Asia. The source and sampling notes travel with the map.

## Reading the data

- **Go to region** centers the map. **Level** filters the geographic unit reported in each study. A hatched outline approximates a study site or sample area.
- A country record may pool selected sites or represent one sampled community. The same people can occur in a local record, a country total and a later paper. Sample sizes across records cannot be added to count individuals.
- For UK Biobank, regional percentages refer to nine maternal groups with a recorded birthplace. The full cohort uses a broader denominator. In the 1,171-person Kazakh survey, region and district refer to birthplace, while local samples refer to residence or place of collection.
- Each entry in `p` uses the full sample as its denominator. A missing key means no comparable rate is available. Single-marker studies appear on the corresponding frequency maps. The 0–100% scale is fixed.
- `mix` stores mutually exclusive composition categories. The slices in `parts` divide each category into reported branches and any remainder. Combined paternal I and J totals never enter the pie alongside I1, I2, J1 or J2.

## Build and preview

Run `node build.mjs` with Node.js 18 or newer. The build uses only built-in Node modules. Open `public/index.html` in a browser to test the self-contained site. The same file works offline.

Run `node --test` to check the daily digest, links and feed endpoint. The HTML embeds the production feed address, so signing up from a preview or offline copy follows the live site.

The local and Vercel builds run the same checks for invalid frequencies, missing samples or map references, incomplete study citations in the update log, and JavaScript syntax errors. A failed build keeps the previous production version online.

## Email updates

The Subscribe button opens Feedrabbit with the [public Atom feed](https://haplogroups.vercel.app/updates.xml) prefilled. Feedrabbit handles delivery and unsubscribing. The atlas stores no subscriber addresses. Existing subscriptions use the same URL. Delivery time depends on [Feedrabbit’s polling interval](https://feedrabbit.com/pricing) and each reader’s settings.

The public Atom feed and each daily digest include the atlas author’s email address. Each digest also includes a direct email link because Feedrabbit controls the message headers, including `Reply-To`. Set the contact address in `feed.mjs`.

The site shows changes immediately. At midnight UTC the feed makes one digest available for the day just ended, skipping empty days. It includes every title, time, note and entry link. The digest link highlights the corresponding entries in the log. Posts already published individually keep their IDs and content, including the two earlier releases on the transition day.

Vercel routes `/updates.xml` to `api/updates.mjs`. Each request uses the current UTC date and the deployed log, so a day closes even without another build or a scheduled job. Digest IDs and timestamps depend only on the date. Keep the original timestamps on corrections and use the actual publication time for each new change. Backdating a new item into a closed day can cause readers to miss it.

## Publish an update

1. Edit the atlas in `src/`. The interface lives in `layout.html`, `atlas.css` and `atlas.js`. The two JSON files `dataset.json` and `map.json` hold the samples, study references, mapped areas and base geography.
2. For a user-visible change, prepend a concise entry to `src/updates.json` with its UTC timestamp. Use one source ID per new publication, even if it supplies both paternal and maternal records.
3. Build locally. Check both lineages, study links, the update log, and the affected map or filters.
4. Push a branch for a Vercel preview. Merging or pushing to `main` publishes to [haplogroups.vercel.app](https://haplogroups.vercel.app/). Verify the live page after deployment.

Vercel builds the repository with `node build.mjs`, serves the static atlas from `public/` and runs the feed function under `api/`. Everything embedded in the resulting HTML is public. Keep raw research files and credentials outside this repository.

D3 is included with its license in `src/geo/`. See **Data & methods** in the atlas for study citations, map credits and boundary licenses.
