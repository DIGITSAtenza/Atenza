# Development team

| Contact | GitHub accounts | Branch | Responsibility |
|---|---|---|---|
| [Project lead](PROJECT_LEAD.md) | [STR4T-coder](https://github.com/STR4T-coder) | Reviews `staging` and `main` | Architecture, permissions, database, security and releases |
| [Jairus](JAIRUS.md) | [OXYGEN143NOTAVAILABLE](https://github.com/OXYGEN143NOTAVAILABLE), [oxcii](https://github.com/oxcii) | `Jairus` | Interface and responsive layouts |
| [Jan](JAN.md) | [Zary-bot](https://github.com/Zary-bot) | `Jan` | Events, attendance and offline recovery |
| [JD](JD.md) | [KumaKumerrs](https://github.com/KumaKumerrs), [KumaPaws](https://github.com/KumaPaws) | `JD` | Finance, clearance and reporting |

One developer can have two GitHub accounts. Treat each issue as one assignment. Use one account consistently for the PR. Branch names are team conventions, not per-user write restrictions. GitHub access does not confer a role in Atenza.

## Working together

Use [Issues](https://github.com/DIGITSAtenza/Atenza/issues) as the task record. The lead triages newly opened issues. Confirm the acceptance criteria and target date before starting. Move work through **Backlog → Ready → In Progress → In Review → Testing → Done**. Until the board is available, note status on the issue and add `needs-review` when the PR is ready. Record module, priority, person, agreed date and PR. Keep chat decisions in the issue.

```text
Status / branch / PR:
Completed and verified:
Next step:
Blocker or decision needed:
```

Coordinate before touching another module. Jan confirms attendance semantics with JD before changing sanction inputs. Jairus checks both workflows before changing shared components. Escalate permissions and contract changes to the lead. [Development rules](../development/DEVELOPMENT_RULES.md)
