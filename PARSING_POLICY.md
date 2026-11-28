# Parsing Policy

`bash` uses [Bash 5.3](https://www.gnu.org/software/bash/manual/bash.html)
default settings throughout the document.

These commands are parsed without changing how subsequent source is parsed.

| Command            | Effects not applied                 |
| ------------------ | ----------------------------------- |
| `alias`, `unalias` | Alias substitution and definitions. |
| `set`, `shopt`     | Shell option changes.               |

## Type-Dependent Syntax

Array subscripts retain arithmetic candidates without distinguishing indices
from associative array keys.

```bash
${items[1+2]}
```
