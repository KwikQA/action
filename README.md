# KwikQA for GitHub Actions

When your Playwright, Cypress, WebdriverIO, Java, pytest, or Cucumber-JVM tests fail, this Action
runs [KwikQA](https://kwikqa.com) on the run:

- **Diagnosis.** It groups the failures by shared cause and diagnoses each group: who owns it (test
  code, application, or environment) and how strong the evidence is.
- **Failure report.** It writes `kwikqa-report.html`, with each group's evidence, and keeps it as
  an artifact of the run.
- **Summary.** It adds a summary to the run's page, and keeps it as one comment on the pull
  request. A re-run updates the comment instead of adding another.
- **Chat.** Optionally, it posts the run to Slack or Microsoft Teams through your own webhooks.

It never fails your build. Anything it can't publish is reported in the log and skipped.

- **Job identity.** With `id-token: write`, KwikQA sends the job's identity token, which GitHub
  signs, so the KwikQA service can verify the repository and who triggered a pull request's run.
  The token isn't stored.
- **Node.js.** KwikQA runs on the job's Node.js when it is one KwikQA supports (any release of the
  long-term support lines 22, 24, and 26, or later). Otherwise the Action sets up Node.js 24
  first, for the rest of the job, and says so in the log.

## Usage

```yaml
permissions:
  contents: read
  pull-requests: write # only for the comment
  id-token: write # lets KwikQA prove which repository the job runs for

jobs:
  e2e:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - run: npm ci && npx playwright install --with-deps
      - run: npx playwright test
      - if: failure()
        uses: kwikqa/action@v1
        with:
          kwikqa-token: ${{ secrets.KWIKQA_TOKEN }}
```

### Without a stored KwikQA token

An organization admin can bind the workflow to a team on the KwikQA dashboard, under
Organization → CI tokens → **GitHub Actions without a stored token**. A binding names the
repository, the workflow file on a protected branch, and optionally same-repository pull requests
into that branch. Pass the binding's policy ID instead of a token. The job needs `id-token: write`:
KwikQA exchanges the job's GitHub identity for a credential that lasts ten minutes and renews it
while the job runs. Nothing is stored in the repository's secrets, and a fork's pull request never
gets a credential.

```yaml
      - if: failure()
        uses: kwikqa/action@v1
        with:
          kwikqa-workload-policy: cip_0123456789abcdef01234567 # the binding's ID, not a secret
```

The binding covers diagnosis, result counts, and shard deduplication. It needs an Enterprise
contract or a hosted organization CI plan.

Playwright needs its JSON reporter, which KwikQA reads:

```ts
reporter: [["list"], ["json", { outputFile: "test-results/kwikqa-report.json" }]],
use: { trace: "retain-on-failure" },
```

Setup for Cypress, WebdriverIO, and JUnit reports from Maven, Gradle, or pytest, and every other
report format KwikQA reads, is in the [KwikQA guide](https://kwikqa.com/docs/).

## Count every participating suite

Run a second invocation after the test command with `if: ${{ !cancelled() }}` and
`mode: suite-summary`. Keep the diagnosis invocation on `if: failure()` and place it before
the summary step. Use the same reporter file for both steps. The Action uses its pinned CLI
version unless you set the `version` input.

To find flaky Playwright tests, set `flake-environment` to a stable ID for the runner and
browser setup. The summary then also records each test that passed on a retry, at the
checked-out commit. Keep each run's manifest and summaries, and run
`npx kwikqa flakes runs/*/manifest.json`. A test is recurrent after it passes on a retry in two
separate complete runs of the same commit and environment within 30 days.

```yaml
      - name: Measure the browser suite
        if: ${{ !cancelled() }}
        continue-on-error: true
        uses: kwikqa/action@v1
        with:
          mode: suite-summary
          suite: browser
          shard: ${{ matrix.shard }}
          report: test-results/kwikqa-report.json
```

Use `shard: "1"` for an unsharded suite. Summary mode needs no KwikQA credentials, model calls,
or pull-request permissions. It records reporter counts and coverage in
`$RUNNER_TEMP/kwikqa-suite-summaries/<attempt>/<suite>/<shard>/suite-summary.json`.
By default GitHub keeps it as `kwikqa-summary-<attempt>-<suite>@<shard>`. After the workflow
finishes, pass the expected shards, their CI conclusions, and the downloaded summaries to
`kwikqa summarize --manifest <path>`. A canceled job can have no artifact. Keep its expected
shard and CI conclusion in the manifest.

## Inputs

| Input | Default | What it does |
| --- | --- | --- |
| `mode` | `diagnose` | Use `suite-summary` for runner-local reporter counts. |
| `suite` | none | Stable ID for the participating suite. Required in summary mode. |
| `shard` | `1` | Stable ID for the job or shard within the suite. |
| `flake-environment` | none | In summary mode, a stable ID for the runner and browser setup, such as `linux-chromium`. When set, the summary also records Playwright retry passes at the checked-out commit, for `kwikqa flakes`. |
| `kwikqa-token` | none | A KwikQA CI token, from a secret. Create one at https://kwikqa.com/dashboard/account/. Without it, the run is analyzed locally and isn't diagnosed. |
| `kwikqa-workload-policy` | none | Instead of `kwikqa-token`, a workflow binding's policy ID from the dashboard's CI tokens page. The job needs `id-token: write`. `kwikqa-token` wins when both are set. |
| `github-token` | `github.token` | Writes the pull-request comment. The job needs `pull-requests: write`. |
| `report` | found | The test report, a file or a directory. |
| `framework` | none | For a JUnit report, the framework that wrote it: `playwright`, `cypress`, or `webdriverio`. |
| `working-directory` | `.` | The package that holds your tests. |
| `output` | `kwikqa-report.html` | Where to write the failure report, relative to `working-directory`. |
| `local` | `false` | `true` analyzes without asking a model, even with a token. |
| `notify` | `on-failure` | When to post to Slack and Teams: `on-failure` or `always`. |
| `slack-webhook-url` | none | A Slack incoming webhook's URL, from a secret. |
| `teams-webhook-url` | none | A Teams Workflows webhook's URL, from a secret. |
| `upload-report` | `true` | Keep the generated file as an artifact of the run. |
| `artifact-name` | by mode | Override `kwikqa-report` or `kwikqa-summary-<attempt>-<suite>@<shard>`. Give each job of a matrix its own name. |
| `version` | pinned | The kwikqa version to run. Each release of this Action names the one it was tested with. |

## Pull requests from forks

GitHub gives a fork's workflows no secrets and a read-only token. On such a pull request, KwikQA
analyzes the run locally, writes the report and the summary, and skips the comment. Don't switch to
`pull_request_target` to get the token: that event runs the fork's code with your repository's
secrets.

## Slack and Microsoft Teams

```yaml
        with:
          kwikqa-token: ${{ secrets.KWIKQA_TOKEN }}
          slack-webhook-url: ${{ secrets.KWIKQA_SLACK_WEBHOOK_URL }}
          teams-webhook-url: ${{ secrets.KWIKQA_TEAMS_WEBHOOK_URL }}
```

- **Slack.** Create an incoming webhook for the channel.
- **Teams.** In the channel, add the Workflows template "Post to a channel when a webhook request is
  received".

The message names the repository and branch, and links the pull request and the run. It lists each
failure group by its category, where it fails, its size, and its owner. It holds no error text,
evidence, or source code, because a channel is a wider audience than a build log. KwikQA keeps no
webhook, and never prints one.

## What leaves your runner

- **Your own systems.** The summary goes to your job, the comment to your pull request, and
  messages to your webhooks.
- **KwikQA.** With a token, KwikQA's diagnosis requests carry a redacted evidence packet, and each
  request's preview is printed in the job's log. The KwikQA service keeps account, usage, and
  request metadata, and the run's result counts: codes and numbers such as the kind of failure and
  whether a fix held, and hashes that tie a result to its requests' model cost, never test names,
  file paths, or code. A company's admins can turn result
  counts off for everyone at https://kwikqa.com/dashboard/organization/#settings, you can for a
  personal account at https://kwikqa.com/dashboard/account/, and a job can by setting
  `KWIKQA_RESULTS: off` in its `env`. Without a token, or with `local: true`, nothing goes
  to KwikQA.
- **The details.** See [Security and data handling](https://kwikqa.com/security/) and the
  [privacy policy](https://kwikqa.com/privacy/).

## Without the Action

The Action runs `npx kwikqa ci` in diagnosis mode and `npx kwikqa summarize` in suite-summary
mode. Upload the generated artifact as a separate CI step when running either command directly.
See the [KwikQA guide](https://kwikqa.com/docs/).

## License

This repository's files are under the [MIT license](LICENSE). The Action downloads and runs the
`kwikqa` npm package, which is proprietary software licensed under its own end user license
agreement, the `LICENSE` file in that package. The KwikQA service is covered by the
[terms of service](https://kwikqa.com/terms/).
