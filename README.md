# Portfolio Builder

An editable version of the supplied academic site. Each deployment has its own password and one portfolio. To use it for another person, deploy a separate copy and choose **Start a blank portfolio** in the Profile screen.

## Run it locally

1. Unzip the project and open the `portfolio-builder` directory in your terminal.
2. Copy the original site's `assets/` folder into `public/assets/` so its images, logos, favicon and PDFs load. The six supplied files referenced those assets but did not include them.
3. Run with Node.js 20 or newer. The example below prompts for your password without printing it or putting it directly in shell history. Use at least 12 characters.

   ```bash
   read -rsp 'Editor password: ' EDITOR_PASSWORD; echo
   export EDITOR_PASSWORD
   node server.mjs
   ```

4. Open [http://127.0.0.1:3000](http://127.0.0.1:3000). Click **Edit site** in the bottom right and enter that password.

## Edit a portfolio

- **Profile** has the name, search description, introduction, biography, headshot upload or URL, social links and ORCID iD. Social links use one line per link, such as `Email | mailto:you@example.com`.
- **Design** has four palettes, three custom colour pickers and angular or curved styling.
- **Sections** lets you show, hide, reorder, rename or delete sections, and choose which ones get a separate link in the navigation. Expand a section to change its headings, text, links, images and popup content. You can add custom sections and insert headings, paragraphs, links and images. The Publications section supports ORCID import or a manual list.
- Use **Preview draft** to inspect a snapshot in a new tab. Use **Publish changes** to update the public site. Draft changes are held in the editor tab until published.

## Host it

Run `node server.mjs` on a Node-capable host with HTTPS and a persistent disk. Set `EDITOR_PASSWORD` in the host's secret settings. Set `SITE_DATA_DIR` to a writable directory on the persistent disk. Use the host's `PORT` and set `HOST=0.0.0.0` when the host needs to reach the process over the network. Run one server process per portfolio. Back up the data directory and the original assets.

The existing `CNAME` is included for reference. Point your domain to the Node host after deployment. GitHub Pages can serve the original static pages but cannot run the editor or publish its changes. This package provides the editor and reusable starter, with separate deployments for separate portfolios.
