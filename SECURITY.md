# Security

MuleMap has no server. Your file is opened in your own browser and never sent anywhere. The [privacy page](https://melvthegoat.github.io/mulemap/#/privacy) explains this, and how to check it yourself.

## Report a problem

Email [mlvyn.t@gmail.com](mailto:mlvyn.t@gmail.com?subject=MuleMap). Say what happened, and which browser you use.

**Never send real names, account numbers or files.** Use the sample file, or made-up data, to show the problem.

If the problem could put a visitor's file at risk, please send an email and do not open a public issue. This is a free project looked after by one person, so an answer may take some days.

## What is checked before every new version

- [No request goes to another website](web/tests/privacy.spec.ts) while a file is used, and the browser blocks any that try.
- The site works with the internet turned off once its tools are loaded.
- Nothing is saved in the browser, and no account name reaches the browser's history.
- [Code hidden in a name is only shown as text](web/tests/own-file.spec.ts), and the download is safe to open in Excel.

## What this does not cover

- GitHub hosts the site and [records the IP address of each visitor](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) for security.
- GitHub Pages does not let a site set its own security headers. The rules are written in the page itself instead, and the page refuses to run inside another website.
- No outside security company has checked this project.
