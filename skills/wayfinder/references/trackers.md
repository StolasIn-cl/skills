# Trackers

## Local Markdown

One directory per effort: `<base>/<effort>/map.md`, with tickets in `<base>/<effort>/issues/NN-<slug>.md`. `<base>` is where the repo already keeps such maps, else `.scratch/`. A map that already uses another layout keeps it.

A ticket file:

```markdown
# <title>

- Type: grilling | research | prototype | task
- Status: open | claimed | closed
- Blocked by: 02, 03

## Question

<the decision this ticket resolves>

## Resolution

<written when closed>
```

| Operation | How |
|---|---|
| Frontier | Files with `Status: open` whose every `Blocked by` ticket is `closed`, lowest number first |
| Claim | Set `Status: claimed` before any work; reread the file first, another session may have it |
| Resolve | Write `## Resolution`, set `Status: closed`, add the line to the map |
| Out of scope | Set `Status: closed`, write why under `## Resolution`, add the line to the map's **Out of scope** |

The user may name a ticket by path or as `<effort path> 03`. Commit the files only when the user or the repo's rules ask for it.

## GitHub

Map and tickets are issues in the repo of the working folder, or the one in the URL the user gave.

| Operation | How |
|---|---|
| Labels | `gh label create "wayfinder:map" --force`, and one per ticket type used |
| Create the map | `gh issue create --title "<name>" --label wayfinder:map --body-file map.md` |
| Create a ticket | `gh issue create --title "<name>" --label "wayfinder:<type>" --parent <map> --body-file q.md` |
| Wire blocking | `gh issue edit <n> --add-blocked-by <m>` |
| Claim | `gh issue edit <n> --add-assignee @me`; reread the assignees first |
| Resolve | `gh issue comment <n> --body-file answer.md`, then `gh issue close <n> --reason completed` |
| Out of scope | `gh issue close <n> --reason "not planned" --comment "<why>"` |

Frontier: list the open children, then drop the assigned and the blocked ones.

```bash
gh api graphql -f owner=<owner> -f name=<repo> -F map=<n> -f query='
query($owner:String!,$name:String!,$map:Int!){repository(owner:$owner,name:$name){issue(number:$map){
  subIssues(first:100){nodes{number title state url labels(first:10){nodes{name}} assignees(first:5){nodes{login}}
    blockedBy(first:50){nodes{number state}}}}}}}'
```

Read back after each write. Before rewriting the map body, fetch its latest version: other sessions may have edited it.
