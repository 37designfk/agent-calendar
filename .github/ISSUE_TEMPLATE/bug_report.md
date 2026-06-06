---
name: Bug report
about: Report something that is not working correctly
title: "[Bug] "
labels: bug
assignees: ''
---

## Description

A clear and concise description of the bug.

## Steps to Reproduce

1. Go to '...'
2. Click on '...'
3. See error

## Expected Behavior

What you expected to happen.

## Actual Behavior

What actually happened. Include any error messages, log output, or screenshots.

## Execution Logs

If the bug relates to a scheduled job, paste the relevant rows from the execution log panel or from the `execution_logs` table:

```
exit_code:
stderr:
stdout (truncated if long):
```

## Environment

- OS:
- Node.js version (`node --version`):
- Agent Calendar version (git commit or tag):
- Job type affected: claude / webhook / both
- Running via: npm dev / Docker / other

## Additional Context

Any other context about the problem (cron expression used, prompt, webhook URL pattern, etc.).
