# Security

## Report a problem

Please don't open a public issue. Use the repository's **Security** tab and choose **Report a vulnerability**. Only the maintainers can read it.

Say what you found, how to make it happen, and what somebody could do with it. You will get an answer as soon as a maintainer has read it, and credit in the changelog if you want it.

Fixes go into the newest version. Older versions are not updated.

## What to look for

The library has no dependencies, makes no network requests, and only stores a person's stride, in the browser's own storage. Motion data can say a lot about a person, so any way that readings could leave the device is treated as a security problem.
