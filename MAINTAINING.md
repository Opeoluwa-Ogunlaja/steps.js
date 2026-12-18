# Maintaining steps.js

Notes for whoever runs the project. Contributors don't need any of this.

## First time

1. **Create the repository** on GitHub as `steps.js`, public and empty. Then, in this folder:

   ```sh
   git init -b main
   git add .
   git commit -m "First version of steps.js"
   git remote add origin https://github.com/opeoluwa-ogunlaja/steps.js.git
   git push -u origin main
   ```

2. **Turn on GitHub Pages.** Open **Settings**, then **Pages**. Under **Build and deployment**, set **Source** to **Deploy from a branch**, choose `main` and `/docs`, and save. The site appears at <https://opeoluwa-ogunlaja.github.io/steps.js/> after a minute or two. Check that **Enforce HTTPS** is ticked, because phones need it.

3. **Make reporting private.** Under **Settings**, open the security page, called **Advanced Security** at the time of writing, and turn on **Private vulnerability reporting**. The security policy and the code of conduct both rely on it.

4. **Help people find it.** On the repository's front page, choose the gear next to **About**. Add the description and the site address, and topics such as `pedometer`, `step-counter`, `devicemotion`, `accelerometer`, `react-hooks` and `javascript`. Under **Settings**, **General**, **Social preview**, upload `docs/assets/img/share.png`.

5. **Protect `main`.** Under **Settings**, then **Rules**, add a rule that asks for a pull request and for the `Check` jobs to pass.

6. **Open a few issues** from "Good first jobs" in `CONTRIBUTING.md`, and label them `good first issue`. GitHub shows that label to people looking for a project. Create the labels `phone report` and `idea` too, because the issue forms use them.

## Google Search Console

1. Open [Search Console](https://search.google.com/search-console) and add a property. Choose **URL prefix**, and enter `https://opeoluwa-ogunlaja.github.io/steps.js/` with the slash at the end. The **Domain** kind won't work, because GitHub owns `github.io`.
2. Choose the **HTML file** method. Put the file Google gives you in `docs/`, push it, wait for Pages to update, then choose **Verify**. Leave the file there for good.
3. Open **Sitemaps** and submit `sitemap.xml`.
4. Open **URL inspection**, paste the home page address and choose **Request indexing**. Do the same for the guide and the blog posts. New sites can take days or weeks to show up.

There is no `robots.txt` on purpose. Search engines only read it at the root of a domain, so one under `/steps.js/` would do nothing. Without one, everything may be indexed. The page `404.html` asks not to be.

After that, what helps most is new posts and links from other sites. When you change a page in a way readers would notice, update its `lastmod` in `docs/sitemap.xml`.

## Release

1. Move the version in `package.json` with `npm version --no-git-tag-version minor`, or `patch`, or `major`.
2. Give `CHANGELOG.md` the version and the date.
3. Run `npm run build` and `npm run docs:sync`, because the version is written in the browser file.
4. Run `npm run check` and `npm run check:install`.
5. Commit, then publish with `npm publish`. It runs the checks again first.
6. Tag it: `git tag v0.1.0`, then `git push --tags`. On GitHub, make a release from the tag with the changelog entry as its text.

Before the very first release, decide on the licence. `LICENSE` is a draft of MIT. If you change it, change `license` in `package.json` as well, and the words in `README.md`, `CONTRIBUTING.md` and the page footers.

## Change the npm name

The package is `@opeoluwa-ogunlaja/steps`, because `steps.js` is taken on npm. The project is still called steps.js. One command moves everything to another name:

```sh
node scripts/rename.mjs @your-name/steps
npm run check
```

## Change the site address

Set `homepage` in `package.json`, and `repository` and `bugs` if the repository moved. Then run `npm run docs:sync`. It updates every page, the sitemap, the feed, the QR code and the README. In Search Console, the new address is a new property.

## Publish measurements

When field tests come in, put the raw tables in the repository first, then update `docs/accuracy.html`, the "Know the limits" part of the README, and the browser table. Move a browser to "Tested" only with a link to the report. `docs/field-test.md` says what an accuracy figure needs before it can be published.
