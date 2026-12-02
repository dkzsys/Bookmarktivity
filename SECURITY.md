# Security policy

Bookmarktivity reads private data: the bookmarks in your browser profiles, and on macOS the Keychain entries that unlock encrypted Chromium bookmark stores. Security reports are taken seriously and handled privately.

## Supported versions

Bookmarktivity is in test releases (0.x). Security fixes are made only in the latest release. Please check that a problem still happens on the [latest release](https://github.com/dkzsys/Bookmarktivity/releases/latest) before reporting it.

| Version | Supported |
|---|---|
| Latest 0.x release | Yes |
| Older releases | No |

## Report a vulnerability

**Do not open a public issue, discussion or pull request for a security problem.**

Report it privately through GitHub instead:

1. Go to the repository's [Security tab](https://github.com/dkzsys/Bookmarktivity/security).
2. Choose **Report a vulnerability**.
3. Include:
   - the affected version and operating system;
   - what an attacker could do, and under what conditions;
   - steps to reproduce, or a proof of concept that uses synthetic data only.

Never include real bookmarks, browser profiles, Keychain contents or other personal data in a report.

## What to expect

Bookmarktivity is maintained by one person in their spare time, so these are aims, not guarantees:

- An acknowledgement within 7 days.
- An assessment, and a fix or a plan for one, within 30 days of confirming the problem.
- Credit in the release notes once the fix ships, unless you'd rather stay anonymous.

Please keep the details private until a fixed release is available.

## Scope

In scope, for example:

- reading browser profiles the user has not enabled;
- writing to or changing browser profile files in any way;
- exposing bookmark data, or the keys that unlock encrypted bookmark stores, beyond the running app (for example in logs, crash output or files on disk);
- opening, or running code from, a crafted bookmark, URL or profile file in a way the user didn't ask for;
- bypassing the time limit on regular-expression search to freeze the app.

Out of scope:

- problems that need an attacker to already control your user account or your browser profile folders;
- the security of the browsers themselves;
- unsigned test installers being flagged by operating-system warnings. This is a known limit of the current test releases.
