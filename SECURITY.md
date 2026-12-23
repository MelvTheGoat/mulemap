# Security

MuleMap has no server. Your file is opened in your own browser and never sent anywhere. The [privacy page](https://melvthegoat.github.io/mulemap/#/privacy) explains this, and how to check it yourself.

## Report a problem

**Never put real names, account numbers or files in a report.** Use the sample file, or made-up data, to show the problem.

- **Something that could put a visitor's file at risk:** please report it in private. Open the [Security tab](https://github.com/MelvTheGoat/mulemap/security) and choose **Report a vulnerability**.
- **Anything else:** open an [issue](https://github.com/MelvTheGoat/mulemap/issues). Everyone can read issues.

This is a free project looked after by one person, so an answer may take some days.

## What is checked before every new version

- [No request goes to another website](web/tests/privacy.spec.ts) while a file is used, and the browser blocks any that try.
- The site works with the internet turned off once its tools are loaded.
- Nothing is saved in the browser, and no account name reaches the browser's history.
- [Code hidden in a name is only shown as text](web/tests/own-file.spec.ts), and the download is safe to open in Excel.

## What this does not cover

- GitHub hosts the site and [records the IP address of each visitor](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) for security.
- GitHub Pages does not let a site set its own security headers. The rules are written in the page itself instead, and the page refuses to run inside another website.
- No outside security company has checked this project.
