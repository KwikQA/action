# KwikQA Action repository instructions

Follow the [KwikQA lead and approval rules](https://github.com/KwikQA/kwikqa/blob/main/AGENTS.md#how-work-flows).
Claude Code normally leads. Codex takes over when Claude Code reaches its usage limit.
Use the named branch and commit only when authorized. Keep credentials and secret files private.

Run `python3 test/check-readme.py` and `python3 test/check-diagnose-output.py` locally.
The [test workflow](.github/workflows/test.yml) owns the hosted integration checks.
