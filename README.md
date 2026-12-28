# Zinn Hub Jobs and Launches

Keeps a list of new tech jobs, or today's product launches, up to date in your README. The entries come from
[Zinn Hub](https://zinnhub.com), a marketplace for freelance tech services, product launches and tech jobs. You need no account
and no key.

## Use it

1. Put these two lines in your `README.md`, where the list should stand:

   ```html
   <!-- zinn-hub-jobs:start -->
   <!-- zinn-hub-jobs:end -->
   ```

2. Add `.github/workflows/zinn-hub.yml`:

   ```yaml
   name: Zinn Hub list
   on:
     schedule:
       - cron: "17 6 * * *"
     workflow_dispatch:
   permissions:
     contents: write
   jobs:
     update:
       runs-on: ubuntu-latest
       steps:
         - uses: actions/checkout@v5
         - uses: Zinn-Digital/jobs-and-launches-action@v1
           id: list
           with:
             show: jobs
             search: react
         - if: steps.list.outputs.changed == 'true'
           run: |
             git config user.name "github-actions[bot]"
             git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
             git commit -m "Update the job list" -- README.md
             git push
   ```

For launches, set `show: launches` and use the marker lines `zinn-hub-launches:start` and `zinn-hub-launches:end`.

## Settings

- `show`: `jobs` (default) or `launches`
- `search`: only entries with these words. Empty: the newest jobs, or today's launches with the most votes
- `count`: 1 to 20, default 5
- `file`: the file to update, default `README.md`

The output `changed` is `true` when the file was changed. When nothing is found, the old list stays.

## What is sent

Your search words go to zinnhub.com. Nothing about your repository is sent. The links carry a label that says they came from this
action. The action changes only the text between the two marker lines and never commits by itself.

Made by Zinn Digital, the company that runs Zinn Hub. [Privacy policy](https://zinnhub.com/privacy-policy/) |
[Contact](https://zinnhub.com/contact-us/)
