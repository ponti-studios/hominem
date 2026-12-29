---
name: hominem-production-check
description: Check the health of Hominem’s production Fly apps and public domains without mutating infrastructure. Use for production smoke checks, outage triage, or release verification.
---

# Hominem Production Check

Read-only: never change variables, deployments, domains, service configuration,
or source code.

The current procedure and expected app/domain inventory live in the private
Notion page **Hominem Production Operations (Private)**. Use the GitHub
`Production` environment values and that reference. Report the timestamp, failed
services/domains, machine states, and observed status/location. This skill does
not authorize remediation — ask separately before any production change.
